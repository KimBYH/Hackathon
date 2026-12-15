package com.example.coordi.user;

import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;

    /**
     * BE-01
     * - 처음 보는 deviceId: 사용자를 만들고 토큰을 발급한다(응답에 한 번만 포함).
     * - 이미 있는 deviceId: 그 사용자의 토큰이 있어야 성별·키를 갱신할 수 있다. 없거나 틀리면 UNAUTHORIZED.
     *   (deviceId만 아는 사람이 토큰을 새로 받아 가는 것을 막는다)
     */
    @Transactional
    public UserResponse register(UserRequest req, String authorizationHeader) {
        Optional<User> existing = userRepository.findById(req.deviceId());
        if (existing.isEmpty()) {
            String token = UserTokens.generate();
            userRepository.save(User.create(req.deviceId(), req.gender(), req.heightCm(), UserTokens.hash(token)));
            return new UserResponse(req.deviceId(), token);
        }
        User user = existing.get();
        String token = UserTokens.fromAuthorizationHeader(authorizationHeader);
        if (token == null || user.getTokenHash() == null || !hashEquals(UserTokens.hash(token), user.getTokenHash())) {
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        }
        user.updateProfile(req.gender(), req.heightCm());
        return new UserResponse(user.getId(), null);
    }

    /** BE-02: Authorization: Bearer <token> → 사용자. 없거나 틀리면 UNAUTHORIZED */
    @Transactional(readOnly = true)
    public User authenticate(String authorizationHeader) {
        String token = UserTokens.fromAuthorizationHeader(authorizationHeader);
        if (token == null) {
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        }
        return userRepository.findByTokenHash(UserTokens.hash(token))
                .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED));
    }

    private static boolean hashEquals(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.US_ASCII), b.getBytes(StandardCharsets.US_ASCII));
    }
}
