package com.example.coordi.analysis.dto;

import tools.jackson.databind.JsonNode;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** POST 201 / GET 상세 응답. analysis·outfits 안의 키는 FastAPI 원본(snake_case) 그대로다. */
public record AnalysisResponse(
        UUID analysisId,
        OffsetDateTime createdAt,
        String source,                  // photo | avatar
        String bodyImageUrl,            // 아바타 분석이면 null
        String occasion,
        String bodyConcern,             // 분석 때 고른 체형 고민. 없으면 null
        Integer feelsLikeC,             // 분석 당시 체감 기온. 없으면 null
        Integer weightKg,               // 분석 때 입력한 몸무게(kg). 없으면 null
        JsonNode avatar,                // 아바타 입력 {build, skin}. 사진 분석이면 null
        JsonNode analysis,
        JsonNode outfits,
        List<String> outfitImageUrls,   // 코디 3세트 순서, 아직 안 만들었으면 null
        List<String> fittingImageUrls   // 가상 피팅 3세트 순서, 아직 안 만들었으면 null
) {
}
