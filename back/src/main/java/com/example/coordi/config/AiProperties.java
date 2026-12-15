package com.example.coordi.config;

import org.springframework.boot.context.properties.bind.DefaultValue;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "ai")
public record AiProperties(
        String baseUrl,
        String internalKey,
        int timeoutSec,
        /* 코디 이미지·가상 피팅 생성 시간 상한(초). FastAPI GEMINI_IMAGE_TIMEOUT_SEC(50)보다 길게 둔다. */
        @DefaultValue("60") int imageTimeoutSec
) {
}
