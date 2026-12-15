package com.example.coordi.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import tools.jackson.databind.JsonNode;

/** FastAPI /ai/coordi 응답. analysis·outfits는 snake_case 그대로 보관한다. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AiResponse(
        boolean valid,
        String reason,
        JsonNode analysis,
        JsonNode outfits
) {
    public boolean hasResult() {
        return analysis != null && !analysis.isNull()
                && outfits != null && outfits.isArray() && !outfits.isEmpty();
    }
}
