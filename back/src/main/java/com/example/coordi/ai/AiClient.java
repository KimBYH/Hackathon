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

import java.time.Duration;
import java.util.concurrent.TimeoutException;

@Slf4j
@Component
public class AiClient {

    private final WebClient webClient;
    private final Duration timeout;

    public AiClient(@Qualifier("aiWebClient") WebClient webClient, AiProperties props) {
        this.webClient = webClient;
        this.timeout = Duration.ofSeconds(props.timeoutSec());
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

        AiResponse res = webClient.post()
                .uri("/ai/coordi")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(body.build()))
                .retrieve()
                .bodyToMono(AiResponse.class)
                .timeout(timeout)
                .onErrorMap(this::translate)
                .block();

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

    private Throwable translate(Throwable t) {
        if (t instanceof ApiException) {
            return t;
        }
        if (t instanceof WebClientResponseException e) {
            int status = e.getStatusCode().value();
            if (status == 502) {
                return new ApiException(ErrorCode.AI_PARSE_FAILED, e);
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
