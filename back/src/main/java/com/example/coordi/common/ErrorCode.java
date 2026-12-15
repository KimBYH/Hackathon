package com.example.coordi.common;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    BAD_REQUEST(HttpStatus.BAD_REQUEST, "입력값을 확인해 주세요"),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "처음부터 다시 시작해 주세요"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "기록을 찾을 수 없어요"),
    INVALID_PHOTO(HttpStatus.UNPROCESSABLE_CONTENT, "사진을 다시 확인해 주세요"),
    AI_PARSE_FAILED(HttpStatus.BAD_GATEWAY, "분석에 실패했어요. 다시 시도해 주세요"),
    AI_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "분석 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요"),
    AI_TIMEOUT(HttpStatus.GATEWAY_TIMEOUT, "분석이 오래 걸리고 있어요. 다시 시도해 주세요"),
    IMAGE_FAILED(HttpStatus.BAD_GATEWAY, "이미지를 만들지 못했어요. 잠시 후 다시 시도해 주세요"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "잠시 후 다시 시도해 주세요");

    private final HttpStatus status;
    private final String defaultMessage;

    ErrorCode(HttpStatus status, String defaultMessage) {
        this.status = status;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus status() {
        return status;
    }

    public String defaultMessage() {
        return defaultMessage;
    }
}
