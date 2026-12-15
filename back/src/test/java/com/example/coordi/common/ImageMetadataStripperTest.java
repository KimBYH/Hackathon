package com.example.coordi.common;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;

import static com.example.coordi.common.TestImages.SECRET;
import static com.example.coordi.common.TestImages.contains;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImageMetadataStripperTest {

    static BufferedImage decode(byte[] b) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(b));
    }

    static byte[] stripJpeg(byte[] b) {
        return ImageMetadataStripper.strip(new ImageFile(b, ImageFile.ImageType.JPEG)).bytes();
    }

    /** 결과에 들어 있는 APP1(EXIF)의 Orientation. 없으면 1 */
    static int orientationOf(byte[] jpeg) {
        int pos = 2;
        while (pos + 4 <= jpeg.length && (jpeg[pos] & 0xFF) == 0xFF) {
            int marker = jpeg[pos + 1] & 0xFF;
            int len = ((jpeg[pos + 2] & 0xFF) << 8) | (jpeg[pos + 3] & 0xFF);
            if (marker == 0xE1) {
                return ImageMetadataStripper.readExifOrientation(jpeg, pos + 4 + 6, pos + 2 + len);
            }
            if (marker == 0xDA) {
                break;
            }
            pos += 2 + len;
        }
        return 1;
    }

    static int countMarker(byte[] jpeg, int marker) {
        int count = 0, pos = 2;
        while (pos + 4 <= jpeg.length && (jpeg[pos] & 0xFF) == 0xFF) {
            int m = jpeg[pos + 1] & 0xFF;
            if (m == 0xDA) break;
            if (m == marker) count++;
            pos += 2 + (((jpeg[pos + 2] & 0xFF) << 8) | (jpeg[pos + 3] & 0xFF));
        }
        return count;
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void removesAllJpegMetadataAndKeepsOrientation(boolean progressive) throws IOException {
        byte[] clean = TestImages.jpeg(64, 48, progressive);
        byte[] dirty = TestImages.concat(
                TestImages.insertAfterApp0(clean,
                        TestImages.exifApp1(6, false),
                        TestImages.segment(0xE1, "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>" + SECRET + "</x:xmpmeta>"),
                        TestImages.segment(0xED, "Photoshop 3.0\0" + SECRET),
                        TestImages.segment(0xE2, "MPF\0" + SECRET),
                        TestImages.segment(0xE9, "VENDOR " + SECRET),
                        TestImages.segment(0xFE, "comment " + SECRET)),
                // EOI 뒤에 붙은 보조 이미지(EXIF 포함)
                TestImages.insertAfterApp0(TestImages.jpeg(8, 8), TestImages.exifApp1(1, false)));
        assertThat(contains(dirty, SECRET)).isTrue();

        byte[] out = stripJpeg(dirty);

        assertThat(contains(out, SECRET)).isFalse();
        assertThat(out.length).isLessThan(dirty.length);
        BufferedImage img = decode(out);
        assertThat(img.getWidth()).isEqualTo(64);
        assertThat(img.getHeight()).isEqualTo(48);
        assertThat(orientationOf(out)).isEqualTo(6);
        assertThat(countMarker(out, 0xE1)).isEqualTo(1);
        assertThat((out[out.length - 2] & 0xFF)).isEqualTo(0xFF);
        assertThat((out[out.length - 1] & 0xFF)).isEqualTo(0xD9);
    }

    @Test
    void readsLittleEndianExifOrientation() throws IOException {
        byte[] dirty = TestImages.insertAfterApp0(TestImages.jpeg(32, 32), TestImages.exifApp1(8, true));
        byte[] out = stripJpeg(dirty);
        assertThat(contains(out, SECRET)).isFalse();
        assertThat(orientationOf(out)).isEqualTo(8);
        assertThat(decode(out)).isNotNull();
    }

    @Test
    void orientationOneMeansNoExifAtAll() {
        byte[] clean = TestImages.jpeg(32, 32);
        byte[] out = stripJpeg(TestImages.insertAfterApp0(clean, TestImages.exifApp1(1, false)));
        assertThat(out).isEqualTo(clean);
    }

    @Test
    void cleanJpegIsUnchanged() {
        byte[] clean = TestImages.jpeg(40, 30);
        assertThat(stripJpeg(clean)).isEqualTo(clean);
    }

    @Test
    void keepsIccProfileSegment() {
        byte[] icc = TestImages.segment(0xE2, "ICC_PROFILE\0\1\1fake-profile");
        byte[] out = stripJpeg(TestImages.insertAfterApp0(TestImages.jpeg(16, 16), icc));
        assertThat(contains(out, "ICC_PROFILE")).isTrue();
    }

    @Test
    void removesPngTextAndExifChunks() throws IOException {
        byte[] clean = TestImages.png(20, 10);
        byte[] dirty = TestImages.concat(TestImages.pngWithChunks(clean,
                "tEXt", "Comment\0" + SECRET,
                "iTXt", "XML:com.adobe.xmp\0\0\0\0\0" + SECRET,
                "zTXt", "Raw\0\0" + SECRET,
                "eXIf", "MM\0*" + SECRET,
                "tIME", "\7\352\14\17\1\2\3"), "trailing " .getBytes(), SECRET.getBytes());

        byte[] out = ImageMetadataStripper.strip(new ImageFile(dirty, ImageFile.ImageType.PNG)).bytes();

        assertThat(contains(out, SECRET)).isFalse();
        assertThat(out).isEqualTo(clean);
        assertThat(decode(out).getWidth()).isEqualTo(20);
    }

    @Test
    void brokenFilesAreRejected() {
        byte[] truncatedSegment = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE1, 0x10, 0x00, 1, 2};
        assertBadRequest(truncatedSegment, ImageFile.ImageType.JPEG);
        byte[] png = TestImages.png(8, 8);
        byte[] pngNoIend = java.util.Arrays.copyOf(png, png.length - 12);
        assertBadRequest(pngNoIend, ImageFile.ImageType.PNG);
    }

    private static void assertBadRequest(byte[] b, ImageFile.ImageType type) {
        assertThatThrownBy(() -> ImageMetadataStripper.strip(new ImageFile(b, type)))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).getErrorCode()).isEqualTo(ErrorCode.BAD_REQUEST);
    }
}
