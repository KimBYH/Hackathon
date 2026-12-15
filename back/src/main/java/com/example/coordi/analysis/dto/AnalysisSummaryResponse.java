package com.example.coordi.analysis.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/** GET /api/analyses 목록 항목 */
public record AnalysisSummaryResponse(
        UUID analysisId,
        String thumbnailUrl,   // 전신 사진 2분 signed URL. 서명 실패 시 null
        String bodyType,       // analysis.body_type
        String occasion,
        OffsetDateTime createdAt
) {
}
