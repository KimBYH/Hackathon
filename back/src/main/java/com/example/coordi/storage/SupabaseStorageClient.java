package com.example.coordi.storage;

import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.config.SupabaseProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Supabase Storage REST 클라이언트.
 * 참고: https://supabase.com/docs/reference/api (storage-api), storage-js의 upload / createSignedUrl(s) / remove
 */
@Slf4j
@Component
public class SupabaseStorageClient {

    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<Map<String, Object>>> LIST_TYPE = new ParameterizedTypeReference<>() {};

    private final WebClient webClient;
    private final SupabaseProperties props;

    public SupabaseStorageClient(@Qualifier("storageWebClient") WebClient webClient, SupabaseProperties props) {
        this.webClient = webClient;
        this.props = props;
    }

    /** POST /object/{bucket}/{path}. 같은 경로가 있으면 실패한다. */
    public void upload(String path, byte[] bytes, MediaType contentType) {
        upload(path, bytes, contentType, false);
    }

    /** upsert=true면 같은 경로의 파일을 덮어쓴다 (생성 이미지 다시 만들기) */
    public void upload(String path, byte[] bytes, MediaType contentType, boolean upsert) {
        try {
            webClient.post()
                    .uri(objectUri("/object/", path))
                    .contentType(contentType)
                    .header("x-upsert", String.valueOf(upsert))
                    .bodyValue(bytes)
                    .retrieve()
                    .toBodilessEntity()
                    .block();
        } catch (Exception e) {
            throw storageError("upload " + path, e);
        }
    }

    /** GET /object/authenticated/{bucket}/{path} → 파일 바이트 (service role 키로 비공개 버킷을 읽는다) */
    public byte[] download(String path) {
        try {
            byte[] bytes = webClient.get()
                    .uri(objectUri("/object/authenticated/", path))
                    .retrieve()
                    .bodyToMono(byte[].class)
                    .block();
            if (bytes == null || bytes.length == 0) {
                throw new IllegalStateException("empty object");
            }
            return bytes;
        } catch (Exception e) {
            throw storageError("download " + path, e);
        }
    }

    /** POST /object/sign/{bucket}/{path} → {SUPABASE_URL}/storage/v1 + signedURL */
    public String createSignedUrl(String path) {
        try {
            Map<String, Object> res = webClient.post()
                    .uri(objectUri("/object/sign/", path))
                    .contentType(MediaType.APPLICATION_JSON)
                    .bodyValue(Map.of("expiresIn", props.signedUrlExpiresSec()))
                    .retrieve()
                    .bodyToMono(MAP_TYPE)
                    .block();
            Object signed = res == null ? null : res.get("signedURL");
            if (signed == null) {
                throw new IllegalStateException("signedURL missing in response: " + res);
            }
            return toAbsoluteUrl(signed.toString());
        } catch (Exception e) {
            throw storageError("sign " + path, e);
        }
    }

    /**
     * POST /object/sign/{bucket} 본문 { expiresIn, paths } → 한 번에 여러 개 서명.
     * 반환: path → 완성된 URL (실패한 path는 빠진다)
     */
    public Map<String, String> createSignedUrls(Collection<String> paths) {
        Map<String, String> result = new LinkedHashMap<>();
        if (paths.isEmpty()) {
            return result;
        }
        try {
            List<Map<String, Object>> res = webClient.post()
                    .uri("/object/sign/{bucket}", props.bucket())
                    .contentType(MediaType.APPLICATION_JSON)
                    .bodyValue(Map.of("expiresIn", props.signedUrlExpiresSec(), "paths", List.copyOf(paths)))
                    .retrieve()
                    .bodyToMono(LIST_TYPE)
                    .block();
            if (res != null) {
                for (Map<String, Object> item : res) {
                    Object path = item.get("path");
                    Object signed = item.get("signedURL");
                    if (path != null && signed != null) {
                        result.put(path.toString(), toAbsoluteUrl(signed.toString()));
                    } else {
                        log.warn("Storage sign failed for item: {}", item);
                    }
                }
            }
            return result;
        } catch (Exception e) {
            throw storageError("sign " + paths.size() + " paths", e);
        }
    }

    /** DELETE /object/{bucket} 본문 { prefixes: [...] } */
    public void delete(Collection<String> paths) {
        if (paths.isEmpty()) {
            return;
        }
        try {
            webClient.method(HttpMethod.DELETE)
                    .uri("/object/{bucket}", props.bucket())
                    .contentType(MediaType.APPLICATION_JSON)
                    .bodyValue(Map.of("prefixes", List.copyOf(paths)))
                    .retrieve()
                    .toBodilessEntity()
                    .block();
        } catch (Exception e) {
            throw storageError("delete " + paths, e);
        }
    }

    /** 보상 처리용: 실패해도 예외를 던지지 않는다. */
    public void deleteQuietly(Collection<String> paths) {
        try {
            delete(paths);
        } catch (Exception e) {
            log.warn("Failed to clean up storage objects {}: {}", paths, e.toString());
        }
    }

    /**
     * path는 "{userId}/{analysisId}_body.jpg"처럼 UUID·영문·'/'·'_'·'.'만 쓰므로 그대로 붙인다.
     * (URI 템플릿 변수로 넘기면 '/'가 %2F로 인코딩된다)
     */
    private String objectUri(String prefix, String path) {
        if (!path.matches("[A-Za-z0-9/_.-]+")) {
            throw new IllegalArgumentException("Unsafe storage path: " + path);
        }
        return prefix + props.bucket() + "/" + path;
    }

    private String toAbsoluteUrl(String signedUrl) {
        String suffix = signedUrl.startsWith("/") ? signedUrl : "/" + signedUrl;
        return props.storageBaseUrl() + suffix;
    }

    private ApiException storageError(String action, Exception e) {
        if (e instanceof ApiException api) {
            return api;
        }
        String detail = e instanceof org.springframework.web.reactive.function.client.WebClientResponseException w
                ? w.getStatusCode() + " " + w.getResponseBodyAsString()
                : e.toString();
        log.error("Supabase Storage {} failed: {}", action, detail);
        return new ApiException(ErrorCode.INTERNAL_ERROR, e);
    }
}
