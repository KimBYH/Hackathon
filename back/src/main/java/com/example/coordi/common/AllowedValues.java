package com.example.coordi.common;

import java.util.Set;

/** 1_Supabase_DB.md "공통 계약"과 동일하게 유지한다. */
public final class AllowedValues {

    public static final Set<String> GENDERS = Set.of("male", "female", "unspecified");
    public static final Set<String> OCCASIONS = Set.of("work", "date", "weekend", "daily");
    /** ai-server/schemas.py StylePref와 같은 12종. 비어 있으면 AI 추천 모드. */
    public static final Set<String> STYLE_PREFS = Set.of(
            "minimal", "casual", "street", "hiphop", "amekaji", "preppy",
            "classic", "dandy", "sporty", "gorpcore", "feminine", "vintage");
    public static final int MAX_STYLE_PREFS = 3;

    public static final String GENDER_REGEX = "male|female|unspecified";

    private AllowedValues() {
    }
}
