package com.example.coordi.analysis;

import com.example.coordi.common.ApiException;
import com.example.coordi.common.ErrorCode;
import com.example.coordi.common.ImageFile.ImageType;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AnalysisInputValidatorTest {

    static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 1, 2, 3};
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0};

    final AnalysisInputValidator v = new AnalysisInputValidator();

    @Test
    void detectsJpegAndPngBySignature() {
        // Content-Type을 일부러 틀리게 줘도 시그니처로 판별
        assertThat(v.requireImage(new MockMultipartFile("f", "a.png", "image/png", JPEG)).type()).isEqualTo(ImageType.JPEG);
        assertThat(v.requireImage(new MockMultipartFile("f", "a.bin", "application/octet-stream", PNG)).type()).isEqualTo(ImageType.PNG);
    }

    @Test
    void rejectsNonImageEmptyAndOversized() {
        assertBadRequest(() -> v.requireImage(new MockMultipartFile("f", "a.gif", "image/gif", "GIF89a".getBytes())));
        assertBadRequest(() -> v.requireImage(new MockMultipartFile("f", new byte[0])));
        assertBadRequest(() -> v.requireImage(null));
        byte[] big = new byte[(int) AnalysisInputValidator.MAX_IMAGE_BYTES + 1];
        System.arraycopy(JPEG, 0, big, 0, JPEG.length);
        assertBadRequest(() -> v.requireImage(new MockMultipartFile("f", big)));
    }

    @Test
    void optionalImageMayBeMissing() {
        assertThat(v.optionalImage(null)).isNull();
        assertThat(v.optionalImage(new MockMultipartFile("f", new byte[0]))).isNull();
    }

    @Test
    void occasion() {
        assertThat(v.occasion(" work ")).isEqualTo("work");
        assertBadRequest(() -> v.occasion("party"));
        assertBadRequest(() -> v.occasion(null));
        assertThat(v.occasion("wedding")).isEqualTo("wedding");
    }

    @Test
    void bodyConcern() {
        assertThat(v.bodyConcern(null)).isNull();
        assertThat(v.bodyConcern(" ")).isNull();
        assertThat(v.bodyConcern("none")).isNull();
        assertThat(v.bodyConcern(" shoulder ")).isEqualTo("shoulder");
        for (String c : List.of("legs", "belly", "skinny", "height")) {
            assertThat(v.bodyConcern(c)).isEqualTo(c);
        }
        assertBadRequest(() -> v.bodyConcern("face"));
    }

    @Test
    void feelsLikeC() {
        assertThat(v.feelsLikeC(null)).isNull();
        assertThat(v.feelsLikeC("")).isNull();
        assertThat(v.feelsLikeC("5.9")).isEqualTo(6);
        assertThat(v.feelsLikeC("-2.4")).isEqualTo(-2);
        assertThat(v.feelsLikeC("-30")).isEqualTo(-30);
        assertThat(v.feelsLikeC("45")).isEqualTo(45);
        assertBadRequest(() -> v.feelsLikeC("-31"));
        assertBadRequest(() -> v.feelsLikeC("46"));
        assertBadRequest(() -> v.feelsLikeC("hot"));
        assertBadRequest(() -> v.feelsLikeC("NaN"));
    }

    @Test
    void weightKg() {
        assertThat(v.weightKg(null)).isNull();
        assertThat(v.weightKg(" ")).isNull();
        assertThat(v.weightKg("62.5")).isEqualTo(63);
        assertThat(v.weightKg("30")).isEqualTo(30);
        assertThat(v.weightKg("200")).isEqualTo(200);
        assertThat(v.weightKgNumber(null)).isNull();
        assertThat(v.weightKgNumber(71.2)).isEqualTo(71);
        assertBadRequest(() -> v.weightKg("29"));
        assertBadRequest(() -> v.weightKg("201"));
        assertBadRequest(() -> v.weightKg("heavy"));
        assertBadRequest(() -> v.weightKg("NaN"));
    }

    @Test
    void stylePrefs() {
        assertThat(v.stylePrefs(null)).isEmpty();
        assertThat(v.stylePrefs(" ")).isEmpty();
        assertThat(v.stylePrefs("minimal, casual,,minimal")).isEqualTo(List.of("minimal", "casual"));
        assertBadRequest(() -> v.stylePrefs("minimal,goth"));
        assertBadRequest(() -> v.stylePrefs("minimal,casual,street,classic"));
        // 12종 확장분
        assertThat(v.stylePrefs("amekaji,preppy,gorpcore")).isEqualTo(List.of("amekaji", "preppy", "gorpcore"));
        assertThat(v.stylePrefs("hiphop,dandy,feminine")).isEqualTo(List.of("hiphop", "dandy", "feminine"));
        assertThat(v.stylePrefs("vintage")).isEqualTo(List.of("vintage"));
    }

    private static void assertBadRequest(Runnable r) {
        assertThatThrownBy(r::run).isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).getErrorCode()).isEqualTo(ErrorCode.BAD_REQUEST);
    }
}
