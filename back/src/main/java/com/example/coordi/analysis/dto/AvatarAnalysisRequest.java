package com.example.coordi.analysis.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

/** POST /api/analyses/avatar 본문. 성별·키는 사용자 프로필 값을 쓴다. */
public record AvatarAnalysisRequest(
        @Schema(description = "slim | standard | athletic | curve") String build,
        @Schema(description = "pale | natural | sand | bronze") String skin,
        @Schema(description = "work | date | weekend | daily | wedding") String occasion,
        @Schema(description = "0~3개, 비우면 AI 추천") List<String> stylePrefs,
        @Schema(description = "선택: legs | shoulder | belly | skinny | height | none") String bodyConcern,
        @Schema(description = "선택: 체감 기온 °C (-30~45)") Double feelsLikeC,
        @Schema(description = "선택: 몸무게 kg (30~200), 핏·사이즈 추천에 참고") Double weightKg
) {
}
