package com.example.coordi;

import com.example.coordi.analysis.Analysis;
import com.example.coordi.analysis.AnalysisRepository;
import com.example.coordi.common.TestImages;
import com.example.coordi.user.User;
import com.example.coordi.user.UserRepository;
import com.example.coordi.user.UserTokens;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * DB 자동 설정만 빼고 앱 전체를 실제 Tomcat으로 띄운다.
 * FastAPI·Supabase Storage는 가짜 HTTP 서버, Repository는 Mock.
 * 실제 Supabase 연결은 이 테스트로 검증되지 않는다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.autoconfigure.exclude="
                + "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration,"
                + "org.springframework.boot.jdbc.autoconfigure.DataSourceTransactionManagerAutoConfiguration,"
                + "org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration,"
                + "org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration",
        "SUPABASE_SERVICE_ROLE_KEY=service-key",
        "INTERNAL_API_KEY=internal-key"
})
class FullFlowIntegrationTest {

    record Req(String method, String path, String contentType, String auth, byte[] body, String upsert) {
        String text() {
            return new String(body, StandardCharsets.UTF_8);
        }
    }

    static final List<Req> storageCalls = new CopyOnWriteArrayList<>();
    static volatile String aiMode = "ok";
    static final HttpServer fake = startFakeServer();

    static final String AI_OK = """
            {"valid":true,"reason":null,
             "analysis":{"body_type":"역삼각형","skin_tone":{"brightness":"밝음","undertone":"쿨"}},
             "outfits":[{"title":"a","occasion":"work","items":[],"reason":"r"},
                        {"title":"b","occasion":"date","items":[],"reason":"r"},
                        {"title":"c","occasion":"daily","items":[],"reason":"r"}]}
            """;

    static HttpServer startFakeServer() {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.createContext("/ai/coordi", ex -> {
                aiImages.add(ex.getRequestBody().readAllBytes());
                switch (aiMode) {
                    case "invalid" -> send(ex, 200, "{\"valid\":false,\"reason\":\"전신이 보이지 않아요\",\"analysis\":null,\"outfits\":null}");
                    case "502" -> send(ex, 502, "{\"error_code\":\"AI_PARSE_FAILED\"}");
                    default -> send(ex, 200, AI_OK);
                }
            });
            // 3~5단계 (더 긴 경로가 /ai/coordi보다 먼저 맞는다)
            s.createContext("/ai/coordi/avatar", ex -> {
                aiCalls.add(new Req("POST", ex.getRequestURI().getPath(),
                        ex.getRequestHeaders().getFirst("Content-Type"), null, ex.getRequestBody().readAllBytes(), null));
                send(ex, 200, AI_OK);
            });
            for (String imagePath : List.of("/ai/outfit-image", "/ai/fitting")) {
                s.createContext(imagePath, ex -> {
                    aiCalls.add(new Req("POST", ex.getRequestURI().getPath(),
                            ex.getRequestHeaders().getFirst("Content-Type"), null, ex.getRequestBody().readAllBytes(), null));
                    if (aiMode.equals("502")) {
                        send(ex, 502, "{\"error_code\":\"IMAGE_FAILED\"}");
                    } else {
                        sendBytes(ex, 200, "image/jpeg", GENERATED);
                    }
                });
            }
            s.createContext("/storage/v1/", ex -> {
                String path = ex.getRequestURI().getPath();
                byte[] body = ex.getRequestBody().readAllBytes();
                storageCalls.add(new Req(ex.getRequestMethod(), path,
                        ex.getRequestHeaders().getFirst("Content-Type"),
                        ex.getRequestHeaders().getFirst("Authorization"), body,
                        ex.getRequestHeaders().getFirst("x-upsert")));
                if (path.equals("/storage/v1/object/sign/photos")) {
                    JsonNode req = JsonMapper.builder().build().readTree(body);
                    StringBuilder sb = new StringBuilder("[");
                    for (JsonNode p : req.get("paths")) {
                        if (sb.length() > 1) sb.append(',');
                        sb.append("{\"error\":null,\"path\":\"").append(p.asString())
                                .append("\",\"signedURL\":\"/object/sign/photos/").append(p.asString()).append("?token=t\"}");
                    }
                    send(ex, 200, sb.append(']').toString());
                } else if (path.startsWith("/storage/v1/object/sign/photos/")) {
                    send(ex, 200, "{\"signedURL\":\"" + path.substring("/storage/v1".length()) + "?token=t\"}");
                } else if (path.startsWith("/storage/v1/object/authenticated/photos/")) {
                    sendBytes(ex, 200, "image/jpeg", JPEG);
                } else if (ex.getRequestMethod().equals("DELETE")) {
                    send(ex, 200, "[]");
                } else {
                    send(ex, 200, "{\"Key\":\"" + path + "\"}");
                }
            });
            s.start();
            return s;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    static void send(HttpExchange ex, int status, String body) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders(status, b.length);
        ex.getResponseBody().write(b);
        ex.close();
    }

    static void sendBytes(HttpExchange ex, int status, String type, byte[] b) throws IOException {
        ex.getResponseHeaders().add("Content-Type", type);
        ex.sendResponseHeaders(status, b.length);
        ex.getResponseBody().write(b);
        ex.close();
    }

    static String fakeUrl() {
        return "http://127.0.0.1:" + fake.getAddress().getPort();
    }

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("ai.base-url", FullFlowIntegrationTest::fakeUrl);
        r.add("SUPABASE_URL", FullFlowIntegrationTest::fakeUrl);
    }

    @AfterAll
    static void stop() {
        fake.stop(0);
    }

    @LocalServerPort
    int port;

    @MockitoBean
    UserRepository userRepository;

    @MockitoBean
    AnalysisRepository analysisRepository;

    final JsonMapper json = JsonMapper.builder().build();
    final UUID userId = UUID.randomUUID();
    final String token = UserTokens.generate();
    final String bearer = "Bearer " + token;
    static final byte[] JPEG = TestImages.jpeg(32, 24);
    static final List<byte[]> aiImages = new CopyOnWriteArrayList<>();
    static final List<Req> aiCalls = new CopyOnWriteArrayList<>();
    static final byte[] GENERATED = TestImages.jpeg(30, 40);

    RestClient http;

    @BeforeEach
    void setUp() {
        storageCalls.clear();
        aiImages.clear();
        aiCalls.clear();
        aiMode = "ok";
        http = RestClient.builder().baseUrl("http://localhost:" + port)
                .defaultStatusHandler(s -> true, (req, res) -> { })
                .build();
        given(userRepository.findByTokenHash(UserTokens.hash(token)))
                .willReturn(Optional.of(User.create(userId, "male", 175, UserTokens.hash(token))));
        given(analysisRepository.save(any(Analysis.class))).willAnswer(inv -> inv.getArgument(0));
    }

    ResponseEntity<String> postAnalysis(byte[] image, String occasion) {
        MultipartBodyBuilder b = new MultipartBodyBuilder();
        b.part("bodyImage", new ByteArrayResource(image)).filename("body.jpg").contentType(MediaType.IMAGE_JPEG);
        b.part("occasion", occasion);
        b.part("stylePrefs", "minimal,casual");
        b.part("bodyConcern", "shoulder");
        b.part("feelsLikeC", "-2.6");
        return http.post().uri("/api/analyses").header("Authorization", bearer)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(b.build()).retrieve().toEntity(String.class);
    }

    @Test
    void createUploadsSavesAndReturnsSignedUrl() {
        ResponseEntity<String> res = postAnalysis(JPEG, "work");

        assertThat(res.getStatusCode().value()).isEqualTo(201);
        JsonNode body = json.readTree(res.getBody());
        String id = body.get("analysisId").asString();
        String expectedPath = userId + "/" + id + "_body.jpg";

        assertThat(body.get("bodyImageUrl").asString())
                .isEqualTo(fakeUrl() + "/storage/v1/object/sign/photos/" + expectedPath + "?token=t");
        assertThat(body.get("analysis").get("body_type").asString()).isEqualTo("역삼각형");
        assertThat(body.get("outfits").size()).isEqualTo(3);
        assertThat(body.get("createdAt").asString()).isNotBlank();

        Req upload = storageCalls.get(0);
        assertThat(upload.method()).isEqualTo("POST");
        assertThat(upload.path()).isEqualTo("/storage/v1/object/photos/" + expectedPath);
        assertThat(upload.contentType()).isEqualTo("image/jpeg");
        assertThat(upload.auth()).isEqualTo("Bearer service-key");
        assertThat(upload.body()).isEqualTo(JPEG);
        assertThat(storageCalls.get(1).text()).contains("\"expiresIn\":120");

        ArgumentCaptor<Analysis> saved = ArgumentCaptor.forClass(Analysis.class);
        verify(analysisRepository).save(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo("done");
        assertThat(saved.getValue().getModel()).isEqualTo("gemini-3.8-flash");
        assertThat(saved.getValue().getStylePrefs()).containsExactly("minimal", "casual");
        assertThat(saved.getValue().getBodyConcern()).isEqualTo("shoulder");
        assertThat(saved.getValue().getFeelsLikeC()).isEqualTo(-3);
        assertThat(body.get("bodyConcern").asString()).isEqualTo("shoulder");
        assertThat(body.get("feelsLikeC").asInt()).isEqualTo(-3);
        assertThat(saved.getValue().getAnalysis()).contains("\"body_type\"");
    }

    @Test
    void gpsMetadataIsRemovedBeforeFastApiAndStorage() {
        byte[] withGps = TestImages.insertAfterApp0(TestImages.jpeg(32, 24), TestImages.exifApp1(6, false));

        ResponseEntity<String> res = postAnalysis(withGps, "work");

        assertThat(res.getStatusCode().value()).isEqualTo(201);
        assertThat(TestImages.contains(aiImages.get(0), TestImages.SECRET)).isFalse();
        Req upload = storageCalls.get(0);
        assertThat(TestImages.contains(upload.body(), TestImages.SECRET)).isFalse();
        assertThat(upload.body().length).isLessThan(withGps.length);
        assertThat(TestImages.contains(upload.body(), "Exif")).isTrue(); // 회전 값만 담은 최소 EXIF
    }

    @Test
    void imageOver2MbIs400() {
        byte[] big = new byte[2 * 1024 * 1024 + 500_000];
        System.arraycopy(JPEG, 0, big, 0, JPEG.length);
        ResponseEntity<String> res = postAnalysis(big, "work");
        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).contains("\"errorCode\":\"BAD_REQUEST\"");
        assertThat(storageCalls).isEmpty();
    }

    @Test
    void notAllowedOccasionIs400() {
        ResponseEntity<String> res = postAnalysis(JPEG, "party");
        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).contains("BAD_REQUEST");
    }

    @Test
    void invalidPhotoIs422AndNothingStored() {
        aiMode = "invalid";
        ResponseEntity<String> res = postAnalysis(JPEG, "work");
        assertThat(res.getStatusCode().value()).isEqualTo(422);
        assertThat(json.readTree(res.getBody()).get("message").asString()).isEqualTo("전신이 보이지 않아요");
        assertThat(storageCalls).isEmpty();
        verify(analysisRepository, never()).save(any());
    }

    @Test
    void aiParseFailureIs502() {
        aiMode = "502";
        ResponseEntity<String> res = postAnalysis(JPEG, "work");
        assertThat(res.getStatusCode().value()).isEqualTo(502);
        assertThat(res.getBody()).contains("AI_PARSE_FAILED");
        assertThat(storageCalls).isEmpty();
    }

    @Test
    void dbFailureRemovesUploadedPhoto() {
        given(analysisRepository.save(any(Analysis.class))).willThrow(new RuntimeException("db down"));
        ResponseEntity<String> res = postAnalysis(JPEG, "work");
        assertThat(res.getStatusCode().value()).isEqualTo(500);
        assertThat(res.getBody()).contains("INTERNAL_ERROR");
        Req cleanup = storageCalls.get(storageCalls.size() - 1);
        assertThat(cleanup.method()).isEqualTo("DELETE");
        assertThat(cleanup.text()).contains("_body.jpg");
    }

    @Test
    void unknownTokenIs401() {
        ResponseEntity<String> res = http.get().uri("/api/analyses")
                .header("Authorization", "Bearer " + UserTokens.generate()).retrieve().toEntity(String.class);
        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).contains("\"errorCode\":\"UNAUTHORIZED\"");
    }

    ResponseEntity<String> register(UUID deviceId, String authorization) {
        var req = http.post().uri("/api/users").contentType(MediaType.APPLICATION_JSON)
                .body("{\"deviceId\":\"" + deviceId + "\",\"gender\":\"female\",\"heightCm\":160}");
        if (authorization != null) req = req.header("Authorization", authorization);
        return req.retrieve().toEntity(String.class);
    }

    @Test
    void registerIssuesTokenOnceAndStoresOnlyHash() {
        UUID deviceId = UUID.randomUUID();
        given(userRepository.findById(deviceId)).willReturn(Optional.empty());
        given(userRepository.save(any(User.class))).willAnswer(inv -> inv.getArgument(0));

        ResponseEntity<String> res = register(deviceId, null);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        String issued = json.readTree(res.getBody()).get("token").asString();
        assertThat(issued).hasSizeGreaterThanOrEqualTo(43);
        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertThat(saved.getValue().getTokenHash()).isEqualTo(UserTokens.hash(issued)).isNotEqualTo(issued);
    }

    @Test
    void existingDeviceNeedsItsTokenToUpdate() {
        UUID deviceId = UUID.randomUUID();
        User existing = User.create(deviceId, "male", 175, UserTokens.hash(token));
        given(userRepository.findById(deviceId)).willReturn(Optional.of(existing));

        ResponseEntity<String> noToken = register(deviceId, null);
        assertThat(noToken.getStatusCode().value()).isEqualTo(401);
        assertThat(register(deviceId, "Bearer " + UserTokens.generate()).getStatusCode().value()).isEqualTo(401);
        assertThat(existing.getGender()).isEqualTo("male");

        ResponseEntity<String> ok = register(deviceId, bearer);
        assertThat(ok.getStatusCode().value()).isEqualTo(200);
        assertThat(ok.getBody()).doesNotContain("token");
        assertThat(existing.getGender()).isEqualTo("female");
        assertThat(existing.getHeightCm()).isEqualTo(160);
    }

    Analysis stored(UUID id) {
        return Analysis.done(id, userId, userId + "/" + id + "_body.jpg", userId + "/" + id + "_face.jpg",
                "date", new String[]{"street"}, "belly", 4, "{\"body_type\":\"직사각형\"}", "[{\"title\":\"x\"}]");
    }

    @Test
    void listReturnsThumbnailsAndBodyType() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        given(analysisRepository.findTop20ByUserIdOrderByCreatedAtDesc(userId)).willReturn(List.of(stored(a), stored(b)));

        ResponseEntity<String> res = http.get().uri("/api/analyses")
                .header("Authorization", bearer).retrieve().toEntity(String.class);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        JsonNode list = json.readTree(res.getBody());
        assertThat(list.size()).isEqualTo(2);
        assertThat(list.get(0).get("analysisId").asString()).isEqualTo(a.toString());
        assertThat(list.get(0).get("bodyType").asString()).isEqualTo("직사각형");
        assertThat(list.get(0).get("occasion").asString()).isEqualTo("date");
        assertThat(list.get(0).get("thumbnailUrl").asString()).endsWith(a + "_body.jpg?token=t");
        assertThat(storageCalls).hasSize(1); // 일괄 서명 1회
    }

    @Test
    void detailOfOthersIs404AndMineIs200() {
        UUID id = UUID.randomUUID();
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(stored(id)));

        ResponseEntity<String> mine = http.get().uri("/api/analyses/{id}", id)
                .header("Authorization", bearer).retrieve().toEntity(String.class);
        assertThat(mine.getStatusCode().value()).isEqualTo(200);
        JsonNode body = json.readTree(mine.getBody());
        assertThat(body.get("occasion").asString()).isEqualTo("date");
        assertThat(body.get("bodyConcern").asString()).isEqualTo("belly");
        assertThat(body.get("feelsLikeC").asInt()).isEqualTo(4);
        assertThat(body.get("analysis").get("body_type").asString()).isEqualTo("직사각형");
        assertThat(body.get("outfits").get(0).get("title").asString()).isEqualTo("x");

        UUID other = UUID.randomUUID();
        String otherToken = UserTokens.generate();
        given(userRepository.findByTokenHash(UserTokens.hash(otherToken)))
                .willReturn(Optional.of(User.create(other, "female", 160, UserTokens.hash(otherToken))));
        ResponseEntity<String> theirs = http.get().uri("/api/analyses/{id}", id)
                .header("Authorization", "Bearer " + otherToken).retrieve().toEntity(String.class);
        assertThat(theirs.getStatusCode().value()).isEqualTo(404);
        assertThat(theirs.getBody()).contains("\"errorCode\":\"NOT_FOUND\"");
    }

    @Test
    void deleteRemovesPhotosThenRow() {
        UUID id = UUID.randomUUID();
        Analysis a = stored(id);
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(a));

        ResponseEntity<String> res = http.method(HttpMethod.DELETE).uri("/api/analyses/{id}", id)
                .header("Authorization", bearer).retrieve().toEntity(String.class);

        assertThat(res.getStatusCode().value()).isEqualTo(204);
        Req del = storageCalls.get(0);
        assertThat(del.method()).isEqualTo("DELETE");
        assertThat(del.path()).isEqualTo("/storage/v1/object/photos");
        assertThat(del.text()).contains(id + "_body.jpg").contains(id + "_face.jpg").contains("prefixes");
        verify(analysisRepository).delete(a);
    }

    // ---------- 3단계: 아바타 분석 ----------

    ResponseEntity<String> postAvatar(String body) {
        return http.post().uri("/api/analyses/avatar").header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().toEntity(String.class);
    }

    @Test
    void avatarAnalysisUsesProfileAndStoresNoPhoto() {
        ResponseEntity<String> res = postAvatar("""
                {"build":"athletic","skin":"sand","occasion":"wedding","stylePrefs":["classic","dandy"],
                 "bodyConcern":"none","feelsLikeC":12.6,"weightKg":64.6}""");

        assertThat(res.getStatusCode().value()).isEqualTo(201);
        JsonNode body = json.readTree(res.getBody());
        assertThat(body.get("source").asString()).isEqualTo("avatar");
        assertThat(body.get("bodyImageUrl").isNull()).isTrue();
        assertThat(body.get("avatar").get("build").asString()).isEqualTo("athletic");
        assertThat(body.get("outfitImageUrls").size()).isEqualTo(3);
        assertThat(body.get("outfitImageUrls").get(0).isNull()).isTrue();

        JsonNode sent = json.readTree(aiCalls.get(0).body());
        assertThat(aiCalls.get(0).path()).isEqualTo("/ai/coordi/avatar");
        assertThat(sent.get("gender").asString()).isEqualTo("male");     // 프로필 값
        assertThat(sent.get("height_cm").asInt()).isEqualTo(175);        // 프로필 값
        assertThat(sent.get("build").asString()).isEqualTo("athletic");
        assertThat(sent.get("skin").asString()).isEqualTo("sand");
        assertThat(sent.get("occasion").asString()).isEqualTo("wedding");
        assertThat(sent.get("style_prefs").toString()).isEqualTo("[\"classic\",\"dandy\"]");
        assertThat(sent.has("body_concern")).isFalse();                  // none → 보내지 않음
        assertThat(sent.get("feels_like_c").asInt()).isEqualTo(13);
        assertThat(sent.get("weight_kg").asInt()).isEqualTo(65);

        ArgumentCaptor<Analysis> saved = ArgumentCaptor.forClass(Analysis.class);
        verify(analysisRepository).save(saved.capture());
        assertThat(saved.getValue().getSource()).isEqualTo("avatar");
        assertThat(saved.getValue().getBodyImagePath()).isNull();
        assertThat(saved.getValue().getWeightKg()).isEqualTo(65);
        assertThat(saved.getValue().getAvatar()).contains("\"skin\":\"sand\"");
        assertThat(storageCalls).isEmpty();                               // 사진 업로드 없음
        assertThat(aiImages).isEmpty();
    }

    @Test
    void avatarRejectsBadInputBeforeAi() {
        for (String body : List.of(
                "{\"build\":\"fat\",\"skin\":\"sand\",\"occasion\":\"work\"}",
                "{\"build\":\"slim\",\"skin\":\"white\",\"occasion\":\"work\"}",
                "{\"build\":\"slim\",\"skin\":\"sand\",\"occasion\":\"party\"}",
                "{\"build\":\"slim\",\"skin\":\"sand\",\"occasion\":\"work\",\"stylePrefs\":[\"a,b\"]}",
                "{\"build\":\"slim\",\"skin\":\"sand\",\"occasion\":\"work\",\"feelsLikeC\":50}",
                "not json")) {
            assertThat(postAvatar(body).getStatusCode().value()).as(body).isEqualTo(400);
        }
        assertThat(aiCalls).isEmpty();
    }

    @Test
    void avatarNeedsHeightInProfile() {
        given(userRepository.findByTokenHash(UserTokens.hash(token)))
                .willReturn(Optional.of(User.create(userId, "female", null, UserTokens.hash(token))));
        assertThat(postAvatar("{\"build\":\"slim\",\"skin\":\"sand\",\"occasion\":\"work\"}")
                .getStatusCode().value()).isEqualTo(400);
        assertThat(aiCalls).isEmpty();
    }

    // ---------- 4·5단계: 코디 이미지 · 가상 피팅 ----------

    ResponseEntity<String> postImage(UUID id, int index, String kind, boolean regenerate) {
        return http.post().uri("/api/analyses/{id}/outfits/{i}/{k}?regenerate={r}", id, index, kind, regenerate)
                .header("Authorization", bearer).retrieve().toEntity(String.class);
    }

    @Test
    void outfitImageIsGeneratedUploadedAndRecorded() {
        UUID id = UUID.randomUUID();
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(stored(id)));

        ResponseEntity<String> res = postImage(id, 0, "image", false);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        JsonNode body = json.readTree(res.getBody());
        assertThat(body.get("generated").asBoolean()).isTrue();
        assertThat(body.get("imageUrl").asString()).endsWith(id + "_outfit0.jpg?token=t");

        Req ai = aiCalls.get(0);
        assertThat(ai.path()).isEqualTo("/ai/outfit-image");
        JsonNode sent = json.readTree(ai.body());
        assertThat(sent.get("gender").asString()).isEqualTo("male");
        assertThat(sent.get("outfit").get("title").asString()).isEqualTo("x");

        Req upload = storageCalls.get(0);
        assertThat(upload.path()).isEqualTo("/storage/v1/object/photos/" + userId + "/" + id + "_outfit0.jpg");
        assertThat(upload.contentType()).isEqualTo("image/jpeg");
        assertThat(upload.upsert()).isEqualTo("true");
        assertThat(upload.body()).isEqualTo(GENERATED);
        verify(analysisRepository).putImage(id, userId, "outfit0", userId + "/" + id + "_outfit0.jpg");
    }

    @Test
    void existingImageIsReusedUnlessRegenerate() {
        UUID id = UUID.randomUUID();
        Analysis a = stored(id);
        ReflectionTestUtils.setField(a, "images", "{\"outfit0\":\"" + userId + "/" + id + "_outfit0.jpg\"}");
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(a));

        JsonNode reused = json.readTree(postImage(id, 0, "image", false).getBody());
        assertThat(reused.get("generated").asBoolean()).isFalse();
        assertThat(reused.get("imageUrl").asString()).endsWith(id + "_outfit0.jpg?token=t");
        assertThat(aiCalls).isEmpty();

        JsonNode again = json.readTree(postImage(id, 0, "image", true).getBody());
        assertThat(again.get("generated").asBoolean()).isTrue();
        assertThat(aiCalls).hasSize(1);
    }

    @Test
    void fittingSendsStoredBodyPhoto() {
        UUID id = UUID.randomUUID();
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(stored(id)));

        ResponseEntity<String> res = postImage(id, 0, "fitting", false);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(json.readTree(res.getBody()).get("imageUrl").asString()).endsWith(id + "_fitting0.jpg?token=t");
        assertThat(storageCalls.get(0).method()).isEqualTo("GET");
        assertThat(storageCalls.get(0).path())
                .isEqualTo("/storage/v1/object/authenticated/photos/" + userId + "/" + id + "_body.jpg");
        Req ai = aiCalls.get(0);
        assertThat(ai.path()).isEqualTo("/ai/fitting");
        assertThat(ai.contentType()).startsWith("multipart/form-data");
        assertThat(ai.text()).contains("name=\"body_image\"").contains("name=\"gender\"")
                .contains("name=\"outfit\"").contains("{\"title\":\"x\"}");
        verify(analysisRepository).putImage(id, userId, "fitting0", userId + "/" + id + "_fitting0.jpg");
    }

    @Test
    void fittingIsNotAllowedForAvatarAndBadIndexIs404() {
        UUID id = UUID.randomUUID();
        Analysis avatar = Analysis.avatarDone(id, userId, "work", new String[0], null, null,
                "{\"build\":\"slim\",\"skin\":\"pale\"}", "{}", "[{\"title\":\"x\"}]");
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(avatar));

        ResponseEntity<String> fitting = postImage(id, 0, "fitting", false);
        assertThat(fitting.getStatusCode().value()).isEqualTo(400);
        assertThat(fitting.getBody()).contains("사진으로 분석한 기록");
        assertThat(postImage(id, 3, "image", false).getStatusCode().value()).isEqualTo(404);
        assertThat(postImage(id, 1, "image", false).getStatusCode().value()).isEqualTo(404); // 코디가 1세트뿐
        assertThat(aiCalls).isEmpty();
        verify(analysisRepository, never()).putImage(any(), any(), any(), any());
    }

    @Test
    void imageFailureIs502WithoutUpload() {
        UUID id = UUID.randomUUID();
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(stored(id)));
        aiMode = "502";

        ResponseEntity<String> res = postImage(id, 0, "image", false);

        assertThat(res.getStatusCode().value()).isEqualTo(502);
        assertThat(res.getBody()).contains("\"errorCode\":\"IMAGE_FAILED\"");
        assertThat(storageCalls).isEmpty();
        verify(analysisRepository, never()).putImage(any(), any(), any(), any());
    }

    @Test
    void detailSignsGeneratedImagesAndDeleteRemovesThem() {
        UUID id = UUID.randomUUID();
        Analysis a = stored(id);
        ReflectionTestUtils.setField(a, "images", "{\"outfit2\":\"" + userId + "/" + id + "_outfit2.jpg\","
                + "\"fitting0\":\"" + userId + "/" + id + "_fitting0.jpg\"}");
        given(analysisRepository.findByIdAndUserId(id, userId)).willReturn(Optional.of(a));

        JsonNode body = json.readTree(http.get().uri("/api/analyses/{id}", id)
                .header("Authorization", bearer).retrieve().toEntity(String.class).getBody());
        assertThat(body.get("source").asString()).isEqualTo("photo");
        assertThat(body.get("outfitImageUrls").get(0).isNull()).isTrue();
        assertThat(body.get("outfitImageUrls").get(2).asString()).endsWith(id + "_outfit2.jpg?token=t");
        assertThat(body.get("fittingImageUrls").get(0).asString()).endsWith(id + "_fitting0.jpg?token=t");
        assertThat(storageCalls).hasSize(1); // 사진 + 생성 이미지 일괄 서명 1회

        storageCalls.clear();
        http.method(HttpMethod.DELETE).uri("/api/analyses/{id}", id)
                .header("Authorization", bearer).retrieve().toEntity(String.class);
        String deleted = storageCalls.get(0).text();
        for (String suffix : List.of("_body.jpg", "_face.jpg", "_outfit0.jpg", "_outfit2.jpg", "_fitting0.jpg", "_fitting2.jpg")) {
            assertThat(deleted).contains(id + suffix);
        }
    }

    @Test
    void swaggerIsServed() {
        ResponseEntity<String> docs = http.get().uri("/v3/api-docs").retrieve().toEntity(String.class);
        assertThat(docs.getStatusCode().value()).isEqualTo(200);
        assertThat(docs.getBody()).contains("/api/analyses/{id}").contains("/api/users").contains("bearerAuth")
                .doesNotContain("X-User-Id");
        ResponseEntity<String> ui = http.get().uri("/swagger-ui/index.html").retrieve().toEntity(String.class);
        assertThat(ui.getStatusCode().value()).isEqualTo(200);
        assertThat(ui.getHeaders().getContentType().toString()).startsWith(MediaType.TEXT_HTML_VALUE);
    }
}
