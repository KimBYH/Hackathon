package com.example.coordi.analysis;

import com.example.coordi.common.AllowedValues;
import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.common.ImageFile;
import com.example.coordi.common.ImageFile.ImageType;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** BE-04: 이미지 2MB 이하·JPEG/PNG, occasion·style_prefs 허용 값 검사. 실패하면 BAD_REQUEST. */
@Component
public class AnalysisInputValidator {

    public static final long MAX_IMAGE_BYTES = 2L * 1024 * 1024;

    /** 필수 이미지. 비어 있으면 BAD_REQUEST */
    public ImageFile requireImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw badRequest();
        }
        return toImage(file);
    }

    /** 선택 이미지. 없거나 비어 있으면 null */
    public ImageFile optionalImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return null;
        }
        return toImage(file);
    }

    public String occasion(String occasion) {
        String v = occasion == null ? "" : occasion.trim();
        if (!AllowedValues.OCCASIONS.contains(v)) {
            throw badRequest();
        }
        return v;
    }

    /** 아바타 체형 (slim | standard | athletic | curve) */
    public String avatarBuild(String raw) {
        return oneOf(raw, AllowedValues.AVATAR_BUILDS);
    }

    /** 아바타 피부 톤 (pale | natural | sand | bronze) */
    public String avatarSkin(String raw) {
        return oneOf(raw, AllowedValues.AVATAR_SKINS);
    }

    /** JSON 배열로 받은 선호 스타일. 규칙은 쉼표 문자열과 같다. */
    public List<String> stylePrefsList(List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        if (raw.stream().anyMatch(v -> v == null || v.contains(","))) {
            throw badRequest();
        }
        return stylePrefs(String.join(",", raw));
    }

    /** 몸무게(kg). 소수는 반올림. 비었으면 null. 30~200 밖이면 BAD_REQUEST */
    public Integer weightKg(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        double v;
        try {
            v = Double.parseDouble(raw.trim());
        } catch (NumberFormatException e) {
            throw badRequest();
        }
        if (Double.isNaN(v)) {
            throw badRequest();
        }
        long rounded = Math.round(v);
        if (rounded < AllowedValues.MIN_WEIGHT_KG || rounded > AllowedValues.MAX_WEIGHT_KG) {
            throw badRequest();
        }
        return (int) rounded;
    }

    /** JSON 숫자로 받은 몸무게. 규칙은 문자열과 같다. */
    public Integer weightKgNumber(Double raw) {
        return raw == null ? null : weightKg(String.valueOf(raw));
    }

    /** JSON 숫자로 받은 체감 기온. 규칙은 문자열과 같다. */
    public Integer feelsLikeNumber(Double raw) {
        return raw == null ? null : feelsLikeC(String.valueOf(raw));
    }

    private static String oneOf(String raw, Set<String> allowed) {
        String v = raw == null ? "" : raw.trim();
        if (!allowed.contains(v)) {
            throw badRequest();
        }
        return v;
    }

    /** 체형 고민. 비었거나 none이면 null(고민 없음). */
    public String bodyConcern(String raw) {
        if (raw == null || raw.isBlank() || raw.trim().equals("none")) {
            return null;
        }
        String v = raw.trim();
        if (!AllowedValues.BODY_CONCERNS.contains(v)) {
            throw badRequest();
        }
        return v;
    }

    /** 체감 기온(°C). 소수는 반올림. 비었으면 null. */
    public Integer feelsLikeC(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        double v;
        try {
            v = Double.parseDouble(raw.trim());
        } catch (NumberFormatException e) {
            throw badRequest();
        }
        if (Double.isNaN(v)) {
            throw badRequest();
        }
        long rounded = Math.round(v);
        if (rounded < AllowedValues.MIN_FEELS_LIKE_C || rounded > AllowedValues.MAX_FEELS_LIKE_C) {
            throw badRequest();
        }
        return (int) rounded;
    }

    /** "minimal, casual" → [minimal, casual]. 빈 값이면 빈 목록. 중복 제거, 최대 3개. */
    public List<String> stylePrefs(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        Set<String> prefs = new LinkedHashSet<>();
        for (String token : raw.split(",")) {
            String v = token.trim();
            if (v.isEmpty()) {
                continue;
            }
            if (!AllowedValues.STYLE_PREFS.contains(v)) {
                throw badRequest();
            }
            prefs.add(v);
        }
        if (prefs.size() > AllowedValues.MAX_STYLE_PREFS) {
            throw badRequest();
        }
        return new ArrayList<>(prefs);
    }

    private ImageFile toImage(MultipartFile file) {
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw badRequest();
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw badRequest();
        }
        if (bytes.length == 0 || bytes.length > MAX_IMAGE_BYTES) {
            throw badRequest();
        }
        return new ImageFile(bytes, detectType(bytes));
    }

    /** 클라이언트가 보낸 Content-Type은 믿지 않고 파일 시그니처로 판별한다. */
    static ImageType detectType(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return ImageType.JPEG;
        }
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
        if (b.length >= png.length && Arrays.equals(Arrays.copyOf(b, png.length), png)) {
            return ImageType.PNG;
        }
        throw badRequest();
    }

    private static ApiException badRequest() {
        return new ApiException(ErrorCode.BAD_REQUEST);
    }
}
