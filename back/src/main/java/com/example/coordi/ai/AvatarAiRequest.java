package com.example.coordi.ai;

import java.util.List;

/** FastAPI /ai/coordi/avatar 요청 값. 검증은 AnalysisInputValidator에서 끝난 상태다. */
public record AvatarAiRequest(
        String gender,
        int heightCm,
        String build,
        String skin,
        String occasion,
        List<String> stylePrefs,
        String bodyConcern,    // nullable
        Integer feelsLikeC,    // nullable
        Integer weightKg       // nullable
) {
}
