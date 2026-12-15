package com.example.coordi.common;

import java.util.Set;

/** 1_Supabase_DB.md "공통 계약"과 동일하게 유지한다. */
public final class AllowedValues {

    public static final Set<String> GENDERS = Set.of("male", "female", "unspecified");
    public static final Set<String> OCCASIONS = Set.of("work", "date", "weekend", "daily", "wedding");
    /** ai-server/schemas.py BodyConcern. 앱의 "보완 고민 없음"(none)은 보내지 않거나 none으로 보낸다. */
    public static final Set<String> BODY_CONCERNS = Set.of("legs", "shoulder", "belly", "skinny", "height");
    /** ai-server/schemas.py AvatarBuild / AvatarSkin (앱 '가상의 나') */
    public static final Set<String> AVATAR_BUILDS = Set.of("slim", "standard", "athletic", "curve");
    public static final Set<String> AVATAR_SKINS = Set.of("pale", "natural", "sand", "bronze");
    /** 한 분석의 코디 수 (outfits 배열 길이) */
    public static final int OUTFIT_COUNT = 3;
    /** 사용자가 직접 입력한 몸무게(kg) 범위. ai-server/schemas.py WEIGHT_RANGE, DB CHECK와 같다 */
    public static final int MIN_WEIGHT_KG = 30;
    public static final int MAX_WEIGHT_KG = 200;
    public static final int MIN_FEELS_LIKE_C = -30;
    public static final int MAX_FEELS_LIKE_C = 45;
    /** ai-server/schemas.py StylePref와 같은 12종. 비어 있으면 AI 추천 모드. */
    public static final Set<String> STYLE_PREFS = Set.of(
            "minimal", "casual", "street", "hiphop", "amekaji", "preppy",
            "classic", "dandy", "sporty", "gorpcore", "feminine", "vintage");
    public static final int MAX_STYLE_PREFS = 3;

    public static final String GENDER_REGEX = "male|female|unspecified";

    private AllowedValues() {
    }
}
