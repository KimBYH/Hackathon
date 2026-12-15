package com.example.coordi.common;

import org.springframework.http.MediaType;

/** 검증을 통과한 이미지. 형식은 파일 앞부분(매직 바이트)으로 판별한 값이다. */
public record ImageFile(byte[] bytes, ImageType type) {

    public enum ImageType {
        JPEG("jpg", MediaType.IMAGE_JPEG),
        PNG("png", MediaType.IMAGE_PNG);

        private final String extension;
        private final MediaType mediaType;

        ImageType(String extension, MediaType mediaType) {
            this.extension = extension;
            this.mediaType = mediaType;
        }

        public String extension() {
            return extension;
        }

        public MediaType mediaType() {
            return mediaType;
        }
    }
}
