package com.example.coordi.analysis;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AnalysisRepository extends JpaRepository<Analysis, UUID> {

    List<Analysis> findTop20ByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<Analysis> findByIdAndUserId(UUID id, UUID userId);

    /** images에 키 하나를 원자적으로 더한다 (동시에 다른 코디 이미지를 만들어도 서로 덮어쓰지 않는다) */
    @Modifying
    @Transactional
    @Query(value = "update public.analyses set images = images || jsonb_build_object(:key, :path)"
            + " where id = :id and user_id = :userId", nativeQuery = true)
    int putImage(@Param("id") UUID id, @Param("userId") UUID userId,
                 @Param("key") String key, @Param("path") String path);
}
