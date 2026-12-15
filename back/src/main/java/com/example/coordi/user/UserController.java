package com.example.coordi.user;

import com.example.coordi.common.ErrorResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Users")
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;

    @Operation(summary = "사용자 등록·프로필 갱신",
            description = "처음 보는 deviceId면 사용자를 만들고 token을 한 번만 돌려준다. "
                    + "이미 등록된 deviceId는 Authorization: Bearer <token>이 있어야 성별·키를 갱신한다(이때 token은 응답에 없음).")
    @ApiResponse(responseCode = "200", description = "성공")
    @ApiResponse(responseCode = "401", description = "UNAUTHORIZED: 등록된 기기인데 토큰이 없거나 틀림. 앱은 새 deviceId로 다시 등록한다.",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @PostMapping
    public UserResponse register(
            @Valid @RequestBody UserRequest request,
            @Parameter(description = "이미 등록된 기기를 갱신할 때만: Bearer <token>")
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return userService.register(request, authorization);
    }
}
