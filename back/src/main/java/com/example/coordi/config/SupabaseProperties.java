package com.example.coordi.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "supabase")
public record SupabaseProperties(
        String url,
        String serviceRoleKey,
        String bucket,
        int signedUrlExpiresSec
) {
    /** Storage REST API 루트: {SUPABASE_URL}/storage/v1 */
    public String storageBaseUrl() {
        return stripTrailingSlash(url) + "/storage/v1";
    }

    private static String stripTrailingSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }
}
