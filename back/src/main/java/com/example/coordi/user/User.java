package com.example.coordi.user;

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
import org.springframework.data.domain.Persistable;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "users")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User implements Persistable<UUID> {

    /** 기기 UUID를 그대로 PK로 쓴다. */
    @Id
    private UUID id;

    @Column(nullable = false)
    private String gender;

    @Column(name = "height_cm")
    private Integer heightCm;

    /** 접근 토큰의 SHA-256(hex). 평문 토큰은 저장하지 않는다. */
    @Column(name = "token_hash")
    private String tokenHash;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    /** id를 직접 정하므로, 새 사용자는 save() 시 merge가 아니라 insert가 되게 한다(동시 등록 시 덮어쓰기 방지). */
    @Transient
    private boolean isNew = false;

    public static User create(UUID deviceId, String gender, Integer heightCm, String tokenHash) {
        User user = new User();
        user.id = deviceId;
        user.gender = gender;
        user.heightCm = heightCm;
        user.tokenHash = tokenHash;
        user.createdAt = OffsetDateTime.now();
        user.isNew = true;
        return user;
    }

    public void updateProfile(String gender, Integer heightCm) {
        this.gender = gender;
        this.heightCm = heightCm;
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
