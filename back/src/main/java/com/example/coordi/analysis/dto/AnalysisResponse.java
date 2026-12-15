package com.example.coordi.analysis.dto;

import tools.jackson.databind.JsonNode;

import java.time.OffsetDateTime;
import java.util.UUID;

/** POST 201 / GET 상세 응답. analysis·outfits 안의 키는 FastAPI 원본(snake_case) 그대로다. */
public record AnalysisResponse(
        UUID analysisId,
        OffsetDateTime createdAt,
        String bodyImageUrl,
        String occasion,
        JsonNode analysis,
        JsonNode outfits
) {
}
