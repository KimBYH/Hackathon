package com.example.coordi.analysis;

import com.example.coordi.analysis.dto.AnalysisResponse;
import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.user.User;
import com.example.coordi.user.UserController;
import com.example.coordi.user.UserResponse;
import com.example.coordi.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 컨트롤러 + GlobalExceptionHandler: 응답 형식과 오류 JSON을 DB 없이 검증한다. */
@WebMvcTest(controllers = {AnalysisController.class, UserController.class},
        properties = {"SUPABASE_URL=http://localhost", "SUPABASE_SERVICE_ROLE_KEY=x", "INTERNAL_API_KEY=x"})
class ApiWebLayerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    AnalysisService analysisService;

    @MockitoBean
    UserService userService;

    final UUID userId = UUID.randomUUID();
    final User user = User.create(userId, "male", 175, "hash");
    static final String AUTH = "Bearer good-token";

    @BeforeEach
    void auth() {
        given(userService.authenticate(AUTH)).willReturn(user);
        given(userService.authenticate(org.mockito.ArgumentMatchers.argThat(h -> !AUTH.equals(h))))
                .willThrow(new ApiException(ErrorCode.UNAUTHORIZED));
    }
    final MockMultipartFile body = new MockMultipartFile("bodyImage", "b.jpg", "image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF});

    @Test
    void createReturns201AndKeepsSnakeCaseInside() throws Exception {
        JsonMapper m = JsonMapper.builder().build();
        UUID id = UUID.randomUUID();
        given(analysisService.create(eq(user), any(), any(), eq("work"), any(), any(), any(), any())).willReturn(new AnalysisResponse(
                id, OffsetDateTime.parse("2026-12-14T10:00:00+09:00"), "photo", "https://signed", "work", null, null, null, null,
                m.readTree("{\"body_type\":\"역삼각형\"}"), m.readTree("[{\"title\":\"a\"}]"),
                java.util.Arrays.asList(null, null, null), java.util.Arrays.asList(null, null, null)));

        mvc.perform(multipart("/api/analyses").file(body).param("occasion", "work").header("Authorization", AUTH))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.analysisId").value(id.toString()))
                .andExpect(jsonPath("$.createdAt").value("2026-12-14T10:00:00+09:00"))
                .andExpect(jsonPath("$.bodyImageUrl").value("https://signed"))
                .andExpect(jsonPath("$.analysis.body_type").value("역삼각형"))
                .andExpect(jsonPath("$.outfits[0].title").value("a"));
    }

    @Test
    void missingTokenIs401() throws Exception {
        mvc.perform(multipart("/api/analyses").file(body).param("occasion", "work"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("처음부터 다시 시작해 주세요"));
    }

    @Test
    void wrongTokenIs401EvenWhenInputIsAlsoInvalid() throws Exception {
        // 인증이 입력 검증보다 먼저: 사진이 없어도 401
        mvc.perform(multipart("/api/analyses").param("occasion", "work").header("Authorization", "Bearer nope"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void oldUserIdHeaderNoLongerWorks() throws Exception {
        mvc.perform(get("/api/analyses").header("X-User-Id", userId.toString()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void missingBodyImageIs400() throws Exception {
        mvc.perform(multipart("/api/analyses").param("occasion", "work").header("Authorization", AUTH))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"));
    }

    @Test
    void invalidPhotoIs422WithFastApiReason() throws Exception {
        given(analysisService.create(any(), any(), any(), any(), any(), any(), any(), any()))
                .willThrow(new ApiException(ErrorCode.INVALID_PHOTO, "전신이 보이지 않아요"));
        mvc.perform(multipart("/api/analyses").file(body).param("occasion", "work").header("Authorization", AUTH))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errorCode").value("INVALID_PHOTO"))
                .andExpect(jsonPath("$.message").value("전신이 보이지 않아요"));
    }

    @Test
    void unexpectedExceptionIs500Json() throws Exception {
        given(analysisService.create(any(), any(), any(), any(), any(), any(), any(), any())).willThrow(new IllegalStateException("boom"));
        mvc.perform(multipart("/api/analyses").file(body).param("occasion", "work").header("Authorization", AUTH))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.errorCode").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.message").value("잠시 후 다시 시도해 주세요"));
    }

    @Test
    void registerUser() throws Exception {
        UUID deviceId = UUID.randomUUID();
        given(userService.register(any(), eq(null))).willReturn(new UserResponse(deviceId, "new-token"));
        mvc.perform(post("/api/users").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"" + deviceId + "\",\"gender\":\"male\",\"heightCm\":175}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(deviceId.toString()))
                .andExpect(jsonPath("$.token").value("new-token"));
    }

    @Test
    void profileUpdateResponseHasNoToken() throws Exception {
        UUID deviceId = UUID.randomUUID();
        given(userService.register(any(), eq(AUTH))).willReturn(new UserResponse(deviceId, null));
        mvc.perform(post("/api/users").contentType(MediaType.APPLICATION_JSON).header("Authorization", AUTH)
                        .content("{\"deviceId\":\"" + deviceId + "\",\"gender\":\"male\",\"heightCm\":175}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    void registerUserRejectsBadGenderAndHeight() throws Exception {
        mvc.perform(post("/api/users").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"" + UUID.randomUUID() + "\",\"gender\":\"x\",\"heightCm\":175}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"));
        mvc.perform(post("/api/users").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"" + UUID.randomUUID() + "\",\"gender\":\"male\",\"heightCm\":20}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/users").contentType(MediaType.APPLICATION_JSON).content("{broken"))
                .andExpect(status().isBadRequest());
    }

    /** 같은 와이파이의 휴대폰 브라우저(http://PC IP:8081)에서 연 웹 버전은 허용, 외부 사이트는 거부 */
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({
            "http://localhost:8081, true",
            "http://192.168.10.105:8081, true",
            "http://10.0.0.5:8081, true",
            "http://172.20.1.3:8081, true",
            "https://evil.example.com, false",
            "http://example.com:8081, false",
    })
    void corsAllowsLocalNetworkWebOnly(String origin, boolean allowed) throws Exception {
        var result = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .options("/api/analyses")
                .header("Origin", origin)
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "Authorization"));
        if (allowed) {
            result.andExpect(status().isOk())
                    .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers
                            .header().string("Access-Control-Allow-Origin", origin));
        } else {
            result.andExpect(status().isForbidden());
        }
    }
}
