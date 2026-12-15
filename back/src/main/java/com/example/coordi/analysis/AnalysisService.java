package com.example.coordi.analysis;

import com.example.coordi.ai.AiClient;
import com.example.coordi.ai.AiRequest;
import com.example.coordi.ai.AiResponse;
import com.example.coordi.ai.AvatarAiRequest;
import com.example.coordi.analysis.dto.AvatarAnalysisRequest;
import com.example.coordi.analysis.dto.GeneratedImageResponse;
import com.example.coordi.common.AllowedValues;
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
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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

    public static final String KIND_OUTFIT = "outfit";
    public static final String KIND_FITTING = "fitting";

    /**
     * 3_Spring_Backend.md 4장 처리 순서.
     * FastAPI 호출(최대 30초) 동안 DB 커넥션을 잡지 않도록 메서드 전체에 트랜잭션을 걸지 않는다.
     */
    public AnalysisResponse create(User user, MultipartFile bodyImageFile, MultipartFile faceImageFile,
                                   String occasionRaw, String stylePrefsRaw,
                                   String bodyConcernRaw, String feelsLikeRaw, String weightRaw) {
        // 1. 사용자: 컨트롤러에서 토큰으로 이미 확인됨(@AuthUser)
        UUID userId = user.getId();

        // 2. 입력 검증 + 메타데이터(GPS 위치 등) 제거. 이후 FastAPI·Storage에는 제거된 사진만 간다.
        ImageFile bodyImage = ImageMetadataStripper.strip(validator.requireImage(bodyImageFile));
        ImageFile faceImageRaw = validator.optionalImage(faceImageFile);
        ImageFile faceImage = faceImageRaw == null ? null : ImageMetadataStripper.strip(faceImageRaw);
        String occasion = validator.occasion(occasionRaw);
        List<String> stylePrefs = validator.stylePrefs(stylePrefsRaw);
        String bodyConcern = validator.bodyConcern(bodyConcernRaw);
        Integer feelsLikeC = validator.feelsLikeC(feelsLikeRaw);
        Integer weightKg = validator.weightKg(weightRaw);

        // 3. FastAPI 호출
        AiResponse ai = aiClient.requestCoordi(new AiRequest(
                bodyImage, faceImage, user.getGender(), user.getHeightCm(), occasion, stylePrefs,
                bodyConcern, feelsLikeC, weightKg));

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
                    stylePrefs.toArray(String[]::new), bodyConcern, feelsLikeC,
                    ai.analysis().toString(), ai.outfits().toString()).withWeightKg(weightKg));
        } catch (RuntimeException e) {
            // 업로드 또는 저장 실패 → 이미 올린 사진을 지워 고아 파일을 남기지 않는다
            storage.deleteQuietly(uploaded);
            throw e;
        }

        // 7. signed URL을 붙여 반환
        String bodyImageUrl = storage.createSignedUrl(bodyPath);
        return toResponse(saved, bodyImageUrl, Map.of(), ai.analysis(), ai.outfits());
    }

    /**
     * 3단계: 사진 없이 '가상의 나'(키·체형·피부 톤)로 분석한다.
     * 성별·키는 사진 분석과 같이 사용자 프로필(앱이 분석 직전에 POST /api/users로 맞춘 값)을 쓴다.
     */
    public AnalysisResponse createAvatar(User user, AvatarAnalysisRequest req) {
        if (req == null || user.getHeightCm() == null) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        String build = validator.avatarBuild(req.build());
        String skin = validator.avatarSkin(req.skin());
        String occasion = validator.occasion(req.occasion());
        List<String> stylePrefs = validator.stylePrefsList(req.stylePrefs());
        String bodyConcern = validator.bodyConcern(req.bodyConcern());
        Integer feelsLikeC = validator.feelsLikeNumber(req.feelsLikeC());
        Integer weightKg = validator.weightKgNumber(req.weightKg());

        AiResponse ai = aiClient.requestAvatarCoordi(new AvatarAiRequest(
                user.getGender(), user.getHeightCm(), build, skin, occasion, stylePrefs, bodyConcern, feelsLikeC,
                weightKg));

        Map<String, String> avatar = new LinkedHashMap<>();
        avatar.put("build", build);
        avatar.put("skin", skin);
        Analysis saved = analysisRepository.save(Analysis.avatarDone(
                UUID.randomUUID(), user.getId(), occasion, stylePrefs.toArray(String[]::new), bodyConcern, feelsLikeC,
                jsonMapper.writeValueAsString(avatar), ai.analysis().toString(), ai.outfits().toString())
                .withWeightKg(weightKg));
        return toResponse(saved, null, Map.of(), ai.analysis(), ai.outfits());
    }

    /** BE-05: 내 분석 최신순 20개. 썸네일은 한 번의 요청으로 일괄 서명한다. 아바타 분석은 썸네일이 없다. */
    public List<AnalysisSummaryResponse> list(User user) {
        UUID userId = user.getId();
        List<Analysis> analyses = analysisRepository.findTop20ByUserIdOrderByCreatedAtDesc(userId);

        Map<String, String> urls;
        try {
            urls = storage.createSignedUrls(analyses.stream().map(Analysis::getBodyImagePath)
                    .filter(Objects::nonNull).distinct().toList());
        } catch (ApiException e) {
            // 썸네일 때문에 목록 전체를 실패시키지 않는다
            log.warn("Thumbnail signing failed, returning list without thumbnails");
            urls = Map.of();
        }

        List<AnalysisSummaryResponse> result = new ArrayList<>(analyses.size());
        for (Analysis a : analyses) {
            String thumb = a.getBodyImagePath() == null ? null : urls.get(a.getBodyImagePath());
            result.add(new AnalysisSummaryResponse(
                    a.getId(), a.getSource(), thumb, bodyType(a), a.getOccasion(), a.getCreatedAt()));
        }
        return result;
    }

    /** BE-06: 분석 1건. 없거나 다른 사용자 것이면 NOT_FOUND. 사진·생성 이미지 URL을 한 번에 서명한다. */
    public AnalysisResponse get(User user, UUID analysisId) {
        Analysis a = findMine(user.getId(), analysisId);
        Map<String, String> images = readImages(a);
        List<String> paths = new ArrayList<>(images.values());
        if (a.getBodyImagePath() != null) {
            paths.add(a.getBodyImagePath());
        }
        Map<String, String> urls = storage.createSignedUrls(paths);
        String bodyUrl = a.getBodyImagePath() == null ? null : urls.get(a.getBodyImagePath());
        if (a.getBodyImagePath() != null && bodyUrl == null) {
            throw new ApiException(ErrorCode.INTERNAL_ERROR);
        }
        return toResponse(a, bodyUrl, urls, readJson(a.getAnalysis()), readJson(a.getOutfits()));
    }

    /**
     * 4단계(kind=outfit): 코디 이미지 / 5단계(kind=fitting): 내 전신 사진에 코디를 입힌 이미지.
     * 이미 만든 이미지가 있으면 다시 만들지 않고(비용) 그 URL을 준다. regenerate=true면 새로 만들어 덮어쓴다.
     */
    public GeneratedImageResponse generateImage(User user, UUID analysisId, int index, String kind, boolean regenerate) {
        boolean fitting = KIND_FITTING.equals(kind);
        if (!fitting && !KIND_OUTFIT.equals(kind)) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        if (index < 0 || index >= AllowedValues.OUTFIT_COUNT) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        Analysis a = findMine(user.getId(), analysisId);
        if (fitting && a.isAvatar()) {
            throw new ApiException(ErrorCode.BAD_REQUEST, "사진으로 분석한 기록에서만 입혀 볼 수 있어요");
        }
        String key = kind + index;
        String existing = readImages(a).get(key);
        if (existing != null && !regenerate) {
            return new GeneratedImageResponse(kind, index, storage.createSignedUrl(existing), false);
        }

        JsonNode outfits = readJson(a.getOutfits());
        JsonNode outfit = outfits == null ? null : outfits.get(index);
        if (outfit == null || outfit.isNull()) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }

        byte[] jpeg;
        if (fitting) {
            // 저장된 사진은 업로드 때 이미 메타데이터를 지운 것이다
            byte[] body = storage.download(a.getBodyImagePath());
            ImageFile bodyImage = new ImageFile(body, AnalysisInputValidator.detectType(body));
            jpeg = aiClient.requestFitting(bodyImage, user.getGender(), outfit);
        } else {
            jpeg = aiClient.requestOutfitImage(user.getGender(), outfit);
        }

        String path = generatedPath(a.getUserId(), a.getId(), key);
        storage.upload(path, jpeg, MediaType.IMAGE_JPEG, true);
        analysisRepository.putImage(a.getId(), a.getUserId(), key, path);
        return new GeneratedImageResponse(kind, index, storage.createSignedUrl(path), true);
    }

    /**
     * BE-11: Storage 사진을 먼저 지우고 DB 행을 지운다.
     * 사진 삭제가 실패하면 행을 남겨 다시 시도할 수 있게 한다(신체 사진이 남지 않는 쪽을 우선).
     * 생성 이미지는 기록된 경로와 정해진 경로를 모두 지운다(기록 전에 실패한 파일도 남지 않게).
     */
    public void delete(User user, UUID analysisId) {
        Analysis a = findMine(user.getId(), analysisId);
        Set<String> paths = new LinkedHashSet<>();
        if (a.getBodyImagePath() != null) {
            paths.add(a.getBodyImagePath());
        }
        if (a.getFaceImagePath() != null) {
            paths.add(a.getFaceImagePath());
        }
        paths.addAll(readImages(a).values());
        for (int i = 0; i < AllowedValues.OUTFIT_COUNT; i++) {
            paths.add(generatedPath(a.getUserId(), a.getId(), KIND_OUTFIT + i));
            paths.add(generatedPath(a.getUserId(), a.getId(), KIND_FITTING + i));
        }
        storage.delete(paths);
        analysisRepository.delete(a);
    }

    private AnalysisResponse toResponse(Analysis a, String bodyImageUrl, Map<String, String> signedUrls,
                                        JsonNode analysis, JsonNode outfits) {
        Map<String, String> images = readImages(a);
        return new AnalysisResponse(
                a.getId(), a.getCreatedAt(), a.getSource(), bodyImageUrl, a.getOccasion(),
                a.getBodyConcern(), a.getFeelsLikeC(), a.getWeightKg(), readJson(a.getAvatar()), analysis, outfits,
                imageUrls(images, signedUrls, KIND_OUTFIT), imageUrls(images, signedUrls, KIND_FITTING));
    }

    /** 코디 3세트 순서대로 URL. 아직 만들지 않았으면 null */
    private static List<String> imageUrls(Map<String, String> images, Map<String, String> signedUrls, String kind) {
        List<String> urls = new ArrayList<>(AllowedValues.OUTFIT_COUNT);
        for (int i = 0; i < AllowedValues.OUTFIT_COUNT; i++) {
            String path = images.get(kind + i);
            urls.add(path == null ? null : signedUrls.get(path));
        }
        return urls;
    }

    private Map<String, String> readImages(Analysis a) {
        Map<String, String> result = new LinkedHashMap<>();
        JsonNode node = readJson(a.getImages());
        if (node != null && node.isObject()) {
            for (Map.Entry<String, JsonNode> e : node.properties()) {
                if (e.getValue() != null && e.getValue().isString()) {
                    result.put(e.getKey(), e.getValue().asString());
                }
            }
        }
        return result;
    }

    /** {userId}/{analysisId}_outfit0.jpg, {userId}/{analysisId}_fitting2.jpg */
    private static String generatedPath(UUID userId, UUID analysisId, String key) {
        return userId + "/" + analysisId + "_" + key + ".jpg";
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
