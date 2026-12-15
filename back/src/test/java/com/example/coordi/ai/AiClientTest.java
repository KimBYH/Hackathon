package com.example.coordi.ai;

import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.common.ImageFile;
import com.example.coordi.config.AiProperties;
import com.example.coordi.config.WebClientConfig;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 가짜 FastAPI 서버(JDK HttpServer)로 AiClient의 요청 형식과 오류 매핑을 검증한다. */
class AiClientTest {

    static final String OK_BODY = """
            {"valid":true,"reason":null,
             "analysis":{"body_type":"역삼각형","skin_tone":{"brightness":"밝음","undertone":"쿨"}},
             "outfits":[{"title":"a","occasion":"work","items":[],"reason":"r"}]}
            """;

    HttpServer server;

    @AfterEach
    void stop() {
        if (server != null) server.stop(0);
    }

    AiClient clientFor(HttpHandler handler, int timeoutSec) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/ai/coordi", handler);
        server.start();
        return client("http://127.0.0.1:" + server.getAddress().getPort(), timeoutSec);
    }

    static AiClient client(String baseUrl, int timeoutSec) {
        AiProperties props = new AiProperties(baseUrl, "secret-key", timeoutSec, 60);
        return new AiClient(new WebClientConfig().aiWebClient(props), props);
    }

    static AiRequest request() {
        ImageFile jpeg = new ImageFile(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}, ImageFile.ImageType.JPEG);
        return new AiRequest(jpeg, null, "male", 175, "work", List.of("minimal", "casual"), "shoulder", -3, 68);
    }

    static HttpHandler respond(int status, String body) {
        return ex -> {
            ex.getRequestBody().readAllBytes();
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(status, b.length);
            ex.getResponseBody().write(b);
            ex.close();
        };
    }

    @Test
    void sendsMultipartInFastApiContractAndKeepsSnakeCase() throws Exception {
        AtomicReference<String> rawBody = new AtomicReference<>();
        AtomicReference<String> key = new AtomicReference<>();
        AiClient c = clientFor(ex -> {
            key.set(ex.getRequestHeaders().getFirst("X-Internal-Key"));
            rawBody.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.ISO_8859_1));
            respond(200, OK_BODY).handle(ex);
        }, 5);

        AiResponse res = c.requestCoordi(request());

        assertThat(res.valid()).isTrue();
        assertThat(res.analysis().get("body_type").asString()).isEqualTo("역삼각형");
        assertThat(res.analysis().toString()).contains("\"skin_tone\"");
        assertThat(key.get()).isEqualTo("secret-key");
        assertThat(rawBody.get())
                .contains("name=\"body_image\"; filename=\"body_image.jpg\"")
                .contains("Content-Type: image/jpeg")
                .contains("name=\"gender\"").contains("male")
                .contains("name=\"height_cm\"").contains("175")
                .contains("name=\"occasion\"").contains("work")
                .contains("name=\"style_prefs\"").contains("minimal,casual")
                .contains("name=\"body_concern\"").contains("shoulder")
                .contains("name=\"feels_like_c\"").contains("-3")
                .contains("name=\"weight_kg\"").contains("68")
                .doesNotContain("face_image");
    }

    @Test
    void invalidPhotoIsReturnedNotThrown() throws Exception {
        AiClient c = clientFor(respond(200,
                "{\"valid\":false,\"reason\":\"전신이 보이지 않아요\",\"analysis\":null,\"outfits\":null}"), 5);
        AiResponse res = c.requestCoordi(request());
        assertThat(res.valid()).isFalse();
        assertThat(res.reason()).isEqualTo("전신이 보이지 않아요");
    }

    @Test
    void maps502ToParseFailed() throws Exception {
        assertCode(clientFor(respond(502, "{\"error_code\":\"AI_PARSE_FAILED\"}"), 5), ErrorCode.AI_PARSE_FAILED);
    }

    @Test
    void maps504ToTimeout() throws Exception {
        assertCode(clientFor(respond(504, "{\"error_code\":\"AI_TIMEOUT\"}"), 5), ErrorCode.AI_TIMEOUT);
    }

    @Test
    void maps401ToInternalError() throws Exception {
        assertCode(clientFor(respond(401, "{\"error_code\":\"UNAUTHORIZED\"}"), 5), ErrorCode.INTERNAL_ERROR);
    }

    @Test
    void validWithoutResultIsParseFailed() throws Exception {
        assertCode(clientFor(respond(200, "{\"valid\":true,\"analysis\":null,\"outfits\":null}"), 5), ErrorCode.AI_PARSE_FAILED);
    }

    @Test
    void slowServerIsTimeout() throws Exception {
        AiClient c = clientFor(ex -> {
            try {
                Thread.sleep(3_000);
            } catch (InterruptedException ignored) {
            }
            respond(200, OK_BODY).handle(ex);
        }, 1);
        assertCode(c, ErrorCode.AI_TIMEOUT);
    }

    @Test
    void serverDownIsUnavailable() throws Exception {
        int port;
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
        }
        assertCode(client("http://127.0.0.1:" + port, 5), ErrorCode.AI_UNAVAILABLE);
    }

    private static void assertCode(AiClient c, ErrorCode expected) {
        assertThatThrownBy(() -> c.requestCoordi(request()))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).getErrorCode()).isEqualTo(expected);
    }
}
