package com.example.coordi.analysis.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/** GET /api/analyses 목록 항목 */
public record AnalysisSummaryResponse(
        UUID analysisId,
        String source,         // photo | avatar
        String thumbnailUrl,   // 아바타 분석이면 null
        String bodyType,       // analysis.body_type
        String occasion,
        OffsetDateTime createdAt
) {
}
