package com.example.coordi.user;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.UUID;

/** token은 처음 등록할 때만 내려간다. 앱은 안전한 저장소(SecureStore 등)에 보관한다. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record UserResponse(UUID userId, String token) {
}
