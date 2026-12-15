package com.example.coordi.analysis;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "analyses")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Analysis implements Persistable<UUID> {

    public static final String STATUS_DONE = "done";
    public static final String MODEL = "gemini-3.8-flash";
    public static final String SOURCE_PHOTO = "photo";
    public static final String SOURCE_AVATAR = "avatar";

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    /** photo: 전신 사진 분석 / avatar: 사진 없이 '가상의 나'로 분석 (DB CHECK) */
    @Column(nullable = false)
    private String source;

    /** 아바타 분석이면 null */
    @Column(name = "body_image_path")
    private String bodyImagePath;

    @Column(name = "face_image_path")
    private String faceImagePath;

    @Column(nullable = false)
    private String occasion;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "style_prefs", nullable = false, columnDefinition = "text[]")
    private String[] stylePrefs;

    /** 사용자가 고른 체형 고민. 없으면 null (DB CHECK: legs|shoulder|belly|skinny|height) */
    @Column(name = "body_concern")
    private String bodyConcern;

    /** 분석 당시 체감 기온(°C). 앱이 보내지 않았으면 null (DB CHECK: -30~45) */
    @Column(name = "feels_like_c")
    private Integer feelsLikeC;

    /** 사용자가 입력한 몸무게(kg). 입력하지 않았으면 null (DB CHECK: 30~200) */
    @Column(name = "weight_kg")
    private Integer weightKg;

    /** jsonb. FastAPI가 만든 JSON 원문(snake_case)을 그대로 저장한다. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String analysis;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String outfits;

    /** 아바타 입력 {"build","skin"}. 사진 분석이면 null */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String avatar;

    /**
     * 생성 이미지 경로 {"outfit0": path, "fitting1": path, ...}.
     * 생성할 때마다 AnalysisRepository.putImage로 키 하나만 원자적으로 더하므로 엔티티 저장으로는 바꾸지 않는다.
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb", nullable = false, updatable = false)
    private String images;

    @Column(nullable = false)
    private String model;

    @Column(nullable = false)
    private String status;

    @Column(name = "error_code")
    private String errorCode;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    /** id를 직접 만들기 때문에 save() 시 불필요한 SELECT(merge)를 막는다. */
    @Transient
    private boolean isNew = false;

    public static Analysis done(UUID id, UUID userId, String bodyImagePath, String faceImagePath,
                                String occasion, String[] stylePrefs, String bodyConcern, Integer feelsLikeC,
                                String analysisJson, String outfitsJson) {
        Analysis a = new Analysis();
        a.id = id;
        a.userId = userId;
        a.source = SOURCE_PHOTO;
        a.images = "{}";
        a.bodyImagePath = bodyImagePath;
        a.faceImagePath = faceImagePath;
        a.occasion = occasion;
        a.stylePrefs = stylePrefs;
        a.bodyConcern = bodyConcern;
        a.feelsLikeC = feelsLikeC;
        a.analysis = analysisJson;
        a.outfits = outfitsJson;
        a.model = MODEL;
        a.status = STATUS_DONE;
        a.createdAt = OffsetDateTime.now();
        a.isNew = true;
        return a;
    }

    /** 3단계: 사진 없이 '가상의 나'로 분석한 결과 */
    public static Analysis avatarDone(UUID id, UUID userId, String occasion, String[] stylePrefs,
                                      String bodyConcern, Integer feelsLikeC, String avatarJson,
                                      String analysisJson, String outfitsJson) {
        Analysis a = done(id, userId, null, null, occasion, stylePrefs, bodyConcern, feelsLikeC,
                analysisJson, outfitsJson);
        a.source = SOURCE_AVATAR;
        a.avatar = avatarJson;
        return a;
    }

    /** 저장 전에 사용자가 입력한 몸무게를 붙인다 (null이면 입력 안 함) */
    public Analysis withWeightKg(Integer weightKg) {
        this.weightKg = weightKg;
        return this;
    }

    public boolean isAvatar() {
        return SOURCE_AVATAR.equals(source);
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    @PostPersist
    @PostLoad
    void markNotNew() {
        this.isNew = false;
    }
}
