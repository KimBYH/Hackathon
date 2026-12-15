package com.example.coordi.analysis;

import com.example.coordi.ai.AiClient;
import com.example.coordi.ai.AiRequest;
import com.example.coordi.ai.AiResponse;
import com.example.coordi.analysis.dto.AnalysisResponse;
import com.example.coordi.analysis.dto.AnalysisSummaryResponse;
import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.common.ImageFile;
import com.example.coordi.common.ImageMetadataStripper;
import com.example.coordi.storage.SupabaseStorageClient;
import com.example.coordi.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AnalysisService {

    private final AnalysisInputValidator validator;
    private final AiClient aiClient;
    private final SupabaseStorageClient storage;
    private final AnalysisRepository analysisRepository;
    private final JsonMapper jsonMapper;

    /**
     * 3_Spring_Backend.md 4장 처리 순서.
     * FastAPI 호출(최대 30초) 동안 DB 커넥션을 잡지 않도록 메서드 전체에 트랜잭션을 걸지 않는다.
     */
    public AnalysisResponse create(User user, MultipartFile bodyImageFile, MultipartFile faceImageFile,
                                   String occasionRaw, String stylePrefsRaw) {
        // 1. 사용자: 컨트롤러에서 토큰으로 이미 확인됨(@AuthUser)
        UUID userId = user.getId();

        // 2. 입력 검증 + 메타데이터(GPS 위치 등) 제거. 이후 FastAPI·Storage에는 제거된 사진만 간다.
        ImageFile bodyImage = ImageMetadataStripper.strip(validator.requireImage(bodyImageFile));
        ImageFile faceImageRaw = validator.optionalImage(faceImageFile);
        ImageFile faceImage = faceImageRaw == null ? null : ImageMetadataStripper.strip(faceImageRaw);
        String occasion = validator.occasion(occasionRaw);
        List<String> stylePrefs = validator.stylePrefs(stylePrefsRaw);

        // 3. FastAPI 호출
        AiResponse ai = aiClient.requestCoordi(new AiRequest(
                bodyImage, faceImage, user.getGender(), user.getHeightCm(), occasion, stylePrefs));

        // 4. 사진 부적합 → 저장 없이 422
        if (!ai.valid()) {
            String reason = ai.reason() == null || ai.reason().isBlank()
                    ? ErrorCode.INVALID_PHOTO.defaultMessage()
                    : ai.reason();
            throw new ApiException(ErrorCode.INVALID_PHOTO, reason);
        }

        // 5. Storage 업로드
        UUID analysisId = UUID.randomUUID();
        String bodyPath = objectPath(userId, analysisId, "body", bodyImage);
        String facePath = faceImage == null ? null : objectPath(userId, analysisId, "face", faceImage);

        List<String> uploaded = new ArrayList<>();
        Analysis saved;
        try {
            storage.upload(bodyPath, bodyImage.bytes(), bodyImage.type().mediaType());
            uploaded.add(bodyPath);
            if (faceImage != null) {
                storage.upload(facePath, faceImage.bytes(), faceImage.type().mediaType());
                uploaded.add(facePath);
            }

            // 6. DB 저장
            saved = analysisRepository.save(Analysis.done(
                    analysisId, userId, bodyPath, facePath, occasion,
                    stylePrefs.toArray(String[]::new),
                    ai.analysis().toString(), ai.outfits().toString()));
        } catch (RuntimeException e) {
            // 업로드 또는 저장 실패 → 이미 올린 사진을 지워 고아 파일을 남기지 않는다
            storage.deleteQuietly(uploaded);
            throw e;
        }

        // 7. signed URL을 붙여 반환
        String bodyImageUrl = storage.createSignedUrl(bodyPath);
        return new AnalysisResponse(
                saved.getId(), saved.getCreatedAt(), bodyImageUrl, saved.getOccasion(),
                ai.analysis(), ai.outfits());
    }

    /** BE-05: 내 분석 최신순 20개. 썸네일은 한 번의 요청으로 일괄 서명한다. */
    public List<AnalysisSummaryResponse> list(User user) {
        UUID userId = user.getId();
        List<Analysis> analyses = analysisRepository.findTop20ByUserIdOrderByCreatedAtDesc(userId);

        Map<String, String> urls;
        try {
            urls = storage.createSignedUrls(analyses.stream().map(Analysis::getBodyImagePath).distinct().toList());
        } catch (ApiException e) {
            // 썸네일 때문에 목록 전체를 실패시키지 않는다
            log.warn("Thumbnail signing failed, returning list without thumbnails");
            urls = Map.of();
        }

        List<AnalysisSummaryResponse> result = new ArrayList<>(analyses.size());
        for (Analysis a : analyses) {
            result.add(new AnalysisSummaryResponse(
                    a.getId(), urls.get(a.getBodyImagePath()), bodyType(a), a.getOccasion(), a.getCreatedAt()));
        }
        return result;
    }

    /** BE-06: 분석 1건. 없거나 다른 사용자 것이면 NOT_FOUND */
    public AnalysisResponse get(User user, UUID analysisId) {
        Analysis a = findMine(user.getId(), analysisId);
        return new AnalysisResponse(
                a.getId(), a.getCreatedAt(), storage.createSignedUrl(a.getBodyImagePath()), a.getOccasion(),
                readJson(a.getAnalysis()), readJson(a.getOutfits()));
    }

    /**
     * BE-11: Storage 사진을 먼저 지우고 DB 행을 지운다.
     * 사진 삭제가 실패하면 행을 남겨 다시 시도할 수 있게 한다(신체 사진이 남지 않는 쪽을 우선).
     */
    public void delete(User user, UUID analysisId) {
        Analysis a = findMine(user.getId(), analysisId);
        storage.delete(java.util.stream.Stream.of(a.getBodyImagePath(), a.getFaceImagePath())
                .filter(Objects::nonNull).toList());
        analysisRepository.delete(a);
    }

    private Analysis findMine(UUID userId, UUID analysisId) {
        return analysisRepository.findByIdAndUserId(analysisId, userId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private JsonNode readJson(String json) {
        return json == null ? null : jsonMapper.readTree(json);
    }

    private String bodyType(Analysis a) {
        JsonNode node = readJson(a.getAnalysis());
        if (node == null) {
            return null;
        }
        JsonNode bodyType = node.get("body_type");
        return bodyType == null || bodyType.isNull() ? null : bodyType.asString();
    }

    /** {userId}/{analysisId}_body.jpg (PNG면 .png) */
    private static String objectPath(UUID userId, UUID analysisId, String kind, ImageFile image) {
        return userId + "/" + analysisId + "_" + kind + "." + image.type().extension();
    }
}
