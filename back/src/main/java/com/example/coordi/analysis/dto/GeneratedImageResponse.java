package com.example.coordi.analysis.dto;

/** 코디 이미지·가상 피팅 생성 결과. imageUrl은 2분짜리 signed URL */
public record GeneratedImageResponse(
        String kind,        // outfit | fitting
        int index,          // 코디 세트 번호 0~2
        String imageUrl,
        boolean generated   // 이번 요청에서 새로 만들었으면 true, 이미 있던 이미지면 false
) {
}
