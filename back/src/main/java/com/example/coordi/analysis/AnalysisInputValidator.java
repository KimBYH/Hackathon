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
