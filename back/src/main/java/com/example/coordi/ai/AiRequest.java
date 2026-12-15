package com.example.coordi.ai;

import com.example.coordi.common.ImageFile;

import java.util.List;

public record AiRequest(
        ImageFile bodyImage,
        ImageFile faceImage,   // nullable
        String gender,
        Integer heightCm,      // nullable
        String occasion,
        List<String> stylePrefs,
        String bodyConcern,    // nullable
        Integer feelsLikeC,    // nullable
        Integer weightKg       // nullable
) {
}
