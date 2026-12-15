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

    record Req(String method, String path, String contentType, String auth, byte[] body) {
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
            s.createContext("/storage/v1/", ex -> {
                String path = ex.getRequestURI().getPath();
                byte[] body = ex.getRequestBody().readAllBytes();
                storageCalls.add(new Req(ex.getRequestMethod(), path,
                        ex.getRequestHeaders().getFirst("Content-Type"),
                        ex.getRequestHeaders().getFirst("Authorization"), body));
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

    RestClient http;

    @BeforeEach
    void setUp() {
        storageCalls.clear();
        aiImages.clear();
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
                "date", new String[]{"street"}, "{\"body_type\":\"직사각형\"}", "[{\"title\":\"x\"}]");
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
