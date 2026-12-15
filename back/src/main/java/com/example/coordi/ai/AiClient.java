package com.example.coordi.ai;

import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.common.ImageFile;
import com.example.coordi.config.AiProperties;
import io.netty.handler.timeout.ReadTimeoutException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import tools.jackson.databind.JsonNode;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeoutException;

@Slf4j
@Component
public class AiClient {

    private final WebClient webClient;
    private final Duration timeout;
    private final Duration imageTimeout;

    public AiClient(@Qualifier("aiWebClient") WebClient webClient, AiProperties props) {
        this.webClient = webClient;
        this.timeout = Duration.ofSeconds(props.timeoutSec());
        this.imageTimeout = Duration.ofSeconds(props.imageTimeoutSec());
    }

    /**
     * FastAPI POST /ai/coordi 호출.
     * valid=false 응답은 그대로 돌려주고(INVALID_PHOTO 변환은 호출하는 쪽 책임), 그 외 실패는 ApiException으로 바꾼다.
     */
    public AiResponse requestCoordi(AiRequest req) {
        MultipartBodyBuilder body = new MultipartBodyBuilder();
        addImage(body, "body_image", req.bodyImage());
        if (req.faceImage() != null) {
            addImage(body, "face_image", req.faceImage());
        }
        body.part("gender", req.gender());
        if (req.heightCm() != null) {
            body.part("height_cm", String.valueOf(req.heightCm()));
        }
        body.part("occasion", req.occasion());
        if (!req.stylePrefs().isEmpty()) {
            body.part("style_prefs", String.join(",", req.stylePrefs()));
        }
        if (req.bodyConcern() != null) {
            body.part("body_concern", req.bodyConcern());
        }
        if (req.feelsLikeC() != null) {
            body.part("feels_like_c", String.valueOf(req.feelsLikeC()));
        }
        if (req.weightKg() != null) {
            body.part("weight_kg", String.valueOf(req.weightKg()));
        }

        AiResponse res = webClient.post()
                .uri("/ai/coordi")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(body.build()))
                .retrieve()
                .bodyToMono(AiResponse.class)
                .timeout(timeout)
                .onErrorMap(t -> translate(t, ErrorCode.AI_PARSE_FAILED))
                .block();
        return checked(res);
    }

    /** 3단계: FastAPI POST /ai/coordi/avatar (사진 없이 '가상의 나'로 분석). JSON 본문. */
    public AiResponse requestAvatarCoordi(AvatarAiRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("gender", req.gender());
        body.put("height_cm", req.heightCm());
        body.put("build", req.build());
        body.put("skin", req.skin());
        body.put("occasion", req.occasion());
        body.put("style_prefs", req.stylePrefs());
        if (req.bodyConcern() != null) {
            body.put("body_concern", req.bodyConcern());
        }
        if (req.feelsLikeC() != null) {
            body.put("feels_like_c", req.feelsLikeC());
        }
        if (req.weightKg() != null) {
            body.put("weight_kg", req.weightKg());
        }
        AiResponse res = webClient.post()
                .uri("/ai/coordi/avatar")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(body)
                .retrieve()
                .bodyToMono(AiResponse.class)
                .timeout(timeout)
                .onErrorMap(t -> translate(t, ErrorCode.AI_PARSE_FAILED))
                .block();
        AiResponse checked = checked(res);
        if (!checked.valid()) {
            // 아바타는 사진 판정이 없으므로 valid=false는 FastAPI 구현 문제
            log.warn("FastAPI returned valid=false for avatar request");
            throw new ApiException(ErrorCode.AI_PARSE_FAILED);
        }
        return checked;
    }

    /** 4단계: FastAPI POST /ai/outfit-image → JPEG 바이트 */
    public byte[] requestOutfitImage(String gender, JsonNode outfit) {
        return image(webClient.post()
                .uri("/ai/outfit-image")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("gender", gender, "outfit", outfit)));
    }

    /** 5단계: FastAPI POST /ai/fitting (전신 사진 + 코디 JSON) → JPEG 바이트 */
    public byte[] requestFitting(ImageFile bodyImage, String gender, JsonNode outfit) {
        MultipartBodyBuilder body = new MultipartBodyBuilder();
        addImage(body, "body_image", bodyImage);
        body.part("gender", gender);
        body.part("outfit", outfit.toString());
        return image(webClient.post()
                .uri("/ai/fitting")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(body.build())));
    }

    private byte[] image(WebClient.RequestHeadersSpec<?> spec) {
        byte[] bytes = spec.retrieve()
                .bodyToMono(byte[].class)
                .timeout(imageTimeout)
                .onErrorMap(t -> translate(t, ErrorCode.IMAGE_FAILED))
                .block();
        // FastAPI는 항상 JPEG로 다시 저장해서 보낸다
        if (bytes == null || bytes.length < 3
                || (bytes[0] & 0xFF) != 0xFF || (bytes[1] & 0xFF) != 0xD8 || (bytes[2] & 0xFF) != 0xFF) {
            log.warn("FastAPI image response is not a JPEG");
            throw new ApiException(ErrorCode.IMAGE_FAILED);
        }
        return bytes;
    }

    private AiResponse checked(AiResponse res) {
        if (res == null) {
            throw new ApiException(ErrorCode.AI_PARSE_FAILED);
        }
        if (res.valid() && !res.hasResult()) {
            log.warn("FastAPI returned valid=true without analysis/outfits");
            throw new ApiException(ErrorCode.AI_PARSE_FAILED);
        }
        return res;
    }

    private static void addImage(MultipartBodyBuilder body, String name, ImageFile image) {
        body.part(name, new ByteArrayResource(image.bytes()))
                .filename(name + "." + image.type().extension())
                .contentType(image.type().mediaType());
    }

    /** badGateway: FastAPI 502를 어떤 오류로 볼지 (분석은 AI_PARSE_FAILED, 이미지는 IMAGE_FAILED) */
    private Throwable translate(Throwable t, ErrorCode badGateway) {
        if (t instanceof ApiException) {
            return t;
        }
        if (t instanceof WebClientResponseException e) {
            int status = e.getStatusCode().value();
            if (status == 502) {
                return new ApiException(badGateway, e);
            }
            if (status == 504) {
                return new ApiException(ErrorCode.AI_TIMEOUT, e);
            }
            // 401(내부 키 불일치), 422(필드 형식) 등은 서버 설정·구현 문제
            log.error("FastAPI responded {}: {}", status, e.getResponseBodyAsString());
            return new ApiException(ErrorCode.INTERNAL_ERROR, e);
        }
        if (isTimeout(t)) {
            return new ApiException(ErrorCode.AI_TIMEOUT, t);
        }
        if (t instanceof WebClientRequestException) {
            // 연결 거부, DNS 실패 등: FastAPI가 꺼져 있거나 주소가 틀림
            return new ApiException(ErrorCode.AI_UNAVAILABLE, t);
        }
        if (badGateway == ErrorCode.IMAGE_FAILED) {
            return new ApiException(ErrorCode.IMAGE_FAILED, t);
        }
        if (t instanceof tools.jackson.core.JacksonException
                || t instanceof org.springframework.core.codec.DecodingException) {
            return new ApiException(ErrorCode.AI_PARSE_FAILED, t);
        }
        return new ApiException(ErrorCode.INTERNAL_ERROR, t);
    }

    private static boolean isTimeout(Throwable t) {
        for (Throwable c = t; c != null; c = c.getCause()) {
            if (c instanceof TimeoutException || c instanceof ReadTimeoutException) {
                return true;
            }
        }
        return false;
    }
}
