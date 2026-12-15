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

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "body_image_path", nullable = false)
    private String bodyImagePath;

    @Column(name = "face_image_path")
    private String faceImagePath;

    @Column(nullable = false)
    private String occasion;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "style_prefs", nullable = false, columnDefinition = "text[]")
    private String[] stylePrefs;

    /** jsonb. FastAPI가 만든 JSON 원문(snake_case)을 그대로 저장한다. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String analysis;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String outfits;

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
                                String occasion, String[] stylePrefs, String analysisJson, String outfitsJson) {
        Analysis a = new Analysis();
        a.id = id;
        a.userId = userId;
        a.bodyImagePath = bodyImagePath;
        a.faceImagePath = faceImagePath;
        a.occasion = occasion;
        a.stylePrefs = stylePrefs;
        a.analysis = analysisJson;
        a.outfits = outfitsJson;
        a.model = MODEL;
        a.status = STATUS_DONE;
        a.createdAt = OffsetDateTime.now();
        a.isNew = true;
        return a;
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
