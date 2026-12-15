package com.example.coordi.common;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * 사진의 메타데이터(GPS 위치, 기기 정보, 촬영 시각, 내장 썸네일 등)를 재인코딩 없이 제거한다.
 *
 * <p>JPEG: APP1(EXIF·XMP), APP13(IPTC), COM, 제조사 APPn, MPF 인덱스, EOI 뒤에 붙은 보조 이미지를 버린다.
 * 색 정보(APP2 ICC, APP14 Adobe)와 APP0(JFIF)는 남긴다. EXIF의 회전 값(Orientation)이 1이 아니면
 * 그 값만 담은 최소 EXIF를 다시 넣어, 세로 사진이 누워 보이지 않게 한다.
 *
 * <p>PNG: eXIf, tEXt, zTXt, iTXt, tIME 청크와 IEND 뒤의 데이터를 버린다.
 *
 * <p>구조가 깨진 파일은 BAD_REQUEST로 거부한다(메타데이터가 남은 채 저장되는 일을 막기 위해).
 */
public final class ImageMetadataStripper {

    private static final Set<String> PNG_DROP_CHUNKS = Set.of("eXIf", "tEXt", "zTXt", "iTXt", "tIME");
    private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    private ImageMetadataStripper() {
    }

    public static ImageFile strip(ImageFile image) {
        byte[] out = switch (image.type()) {
            case JPEG -> stripJpeg(image.bytes());
            case PNG -> stripPng(image.bytes());
        };
        return new ImageFile(out, image.type());
    }

    // ---------------------------------------------------------------- JPEG

    static byte[] stripJpeg(byte[] in) {
        int n = in.length;
        if (n < 4 || u8(in, 0) != 0xFF || u8(in, 1) != 0xD8) {
            throw bad();
        }
        List<int[]> kept = new ArrayList<>();   // 남길 바이트 구간 [start, end)
        boolean firstIsApp0 = false;
        int orientation = 1;
        boolean orientationRead = false;
        boolean sawEoi = false;

        int pos = 2;
        while (pos < n) {
            if (u8(in, pos) != 0xFF) {
                throw bad();
            }
            while (pos < n && u8(in, pos) == 0xFF) {   // 채움 바이트(0xFF) 건너뛰기
                pos++;
            }
            if (pos >= n) {
                throw bad();
            }
            int marker = u8(in, pos);
            int segStart = pos - 1;
            pos++;

            if (marker == 0xD9) {                      // EOI: 뒤에 붙은 데이터(보조 이미지 등)는 버린다
                kept.add(new int[]{segStart, pos});
                sawEoi = true;
                break;
            }
            if ((marker >= 0xD0 && marker <= 0xD7) || marker == 0x01) {   // 길이 없는 마커
                kept.add(new int[]{segStart, pos});
                continue;
            }
            if (pos + 2 > n) {
                throw bad();
            }
            int len = u16be(in, pos);
            int segEnd = pos + len;
            if (len < 2 || segEnd > n) {
                throw bad();
            }
            int dataStart = pos + 2;

            if (marker == 0xE1 && !orientationRead && startsWith(in, dataStart, segEnd, "Exif\0\0")) {
                orientation = readExifOrientation(in, dataStart + 6, segEnd);
                orientationRead = true;
            }
            if (keepJpegSegment(marker, in, dataStart, segEnd)) {
                if (kept.isEmpty() && marker == 0xE0) {
                    firstIsApp0 = true;
                }
                kept.add(new int[]{segStart, segEnd});
            }
            pos = segEnd;

            if (marker == 0xDA) {                      // SOS: 압축 데이터는 그대로 복사
                int scanEnd = skipEntropyData(in, pos);
                kept.add(new int[]{pos, scanEnd});
                pos = scanEnd;
            }
        }

        ByteArrayOutputStream out = new ByteArrayOutputStream(n + 64);
        out.write(0xFF);
        out.write(0xD8);
        int i = 0;
        if (firstIsApp0) {                             // JFIF APP0는 SOI 바로 뒤에 둔다
            write(out, in, kept.get(0));
            i = 1;
        }
        if (orientation != 1) {
            out.writeBytes(minimalExif(orientation));
        }
        for (; i < kept.size(); i++) {
            write(out, in, kept.get(i));
        }
        if (!sawEoi) {                                 // EOI 없이 끝난 파일은 EOI를 붙여 마무리
            out.write(0xFF);
            out.write(0xD9);
        }
        return out.toByteArray();
    }

    private static boolean keepJpegSegment(int marker, byte[] in, int dataStart, int segEnd) {
        if (marker == 0xE0 || marker == 0xEE) {        // APP0(JFIF), APP14(Adobe 색 변환)
            return true;
        }
        if (marker == 0xE2) {                          // APP2: ICC 프로필은 남기고 MPF(보조 이미지 인덱스)는 버린다
            return !startsWith(in, dataStart, segEnd, "MPF\0");
        }
        if (marker >= 0xE1 && marker <= 0xEF) {        // 나머지 APPn: EXIF·XMP·IPTC·제조사 데이터
            return false;
        }
        return marker != 0xFE;                         // COM(주석)
    }

    /** SOS 뒤의 압축 데이터 끝(다음 마커의 0xFF 위치)을 찾는다. 끝까지 없으면 파일 끝. */
    private static int skipEntropyData(byte[] in, int pos) {
        int n = in.length;
        int i = pos;
        while (i < n) {
            if (u8(in, i) == 0xFF && i + 1 < n) {
                int b = u8(in, i + 1);
                if (b == 0x00 || (b >= 0xD0 && b <= 0xD7)) {   // 바이트 스터핑, RST 마커
                    i += 2;
                    continue;
                }
                if (b == 0xFF) {                               // 채움 바이트
                    i++;
                    continue;
                }
                return i;
            }
            i++;
        }
        return n;
    }

    /** TIFF 헤더부터 읽어 IFD0의 Orientation(0x0112)을 찾는다. 못 찾으면 1. */
    static int readExifOrientation(byte[] in, int tiff, int end) {
        if (tiff + 8 > end) {
            return 1;
        }
        boolean le;
        if (in[tiff] == 'I' && in[tiff + 1] == 'I') {
            le = true;
        } else if (in[tiff] == 'M' && in[tiff + 1] == 'M') {
            le = false;
        } else {
            return 1;
        }
        long ifdOffset = u32(in, tiff + 4, le);
        if (ifdOffset < 8 || tiff + ifdOffset + 2 > end) {
            return 1;
        }
        int ifd = (int) (tiff + ifdOffset);
        int count = u16(in, ifd, le);
        for (int k = 0; k < count; k++) {
            int e = ifd + 2 + 12 * k;
            if (e + 12 > end) {
                break;
            }
            if (u16(in, e, le) == 0x0112 && u16(in, e + 2, le) == 3) {   // Orientation, SHORT
                int v = u16(in, e + 8, le);
                return v >= 1 && v <= 8 ? v : 1;
            }
        }
        return 1;
    }

    /** Orientation 태그 하나만 담은 APP1 EXIF 세그먼트(빅 엔디언). */
    static byte[] minimalExif(int orientation) {
        return new byte[]{
                (byte) 0xFF, (byte) 0xE1, 0x00, 0x22,          // APP1, 길이 34
                'E', 'x', 'i', 'f', 0, 0,
                'M', 'M', 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,  // TIFF 헤더, IFD0 오프셋 8
                0x00, 0x01,                                    // 항목 1개
                0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, // Orientation, SHORT, 1개
                0x00, (byte) orientation, 0x00, 0x00,
                0x00, 0x00, 0x00, 0x00                         // 다음 IFD 없음
        };
    }

    // ---------------------------------------------------------------- PNG

    static byte[] stripPng(byte[] in) {
        int n = in.length;
        if (n < PNG_SIGNATURE.length || !startsWith(in, 0, n, PNG_SIGNATURE)) {
            throw bad();
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(n);
        out.write(in, 0, PNG_SIGNATURE.length);
        int pos = PNG_SIGNATURE.length;
        boolean sawIend = false;
        while (pos + 12 <= n) {
            long len = u32(in, pos, false);
            long end = pos + 12L + len;               // 길이(4) + 타입(4) + 데이터 + CRC(4)
            if (end > n) {
                throw bad();
            }
            String type = new String(in, pos + 4, 4, StandardCharsets.ISO_8859_1);
            if (!PNG_DROP_CHUNKS.contains(type)) {
                out.write(in, pos, (int) (end - pos));
            }
            pos = (int) end;
            if (type.equals("IEND")) {                // IEND 뒤의 데이터는 버린다
                sawIend = true;
                break;
            }
        }
        if (!sawIend) {
            throw bad();
        }
        return out.toByteArray();
    }

    // ---------------------------------------------------------------- utils

    private static void write(ByteArrayOutputStream out, byte[] in, int[] range) {
        out.write(in, range[0], range[1] - range[0]);
    }

    private static boolean startsWith(byte[] in, int start, int end, String prefix) {
        return startsWith(in, start, end, prefix.getBytes(StandardCharsets.ISO_8859_1));
    }

    private static boolean startsWith(byte[] in, int start, int end, byte[] prefix) {
        if (start + prefix.length > end) {
            return false;
        }
        for (int k = 0; k < prefix.length; k++) {
            if (in[start + k] != prefix[k]) {
                return false;
            }
        }
        return true;
    }

    private static int u8(byte[] b, int i) {
        return b[i] & 0xFF;
    }

    private static int u16be(byte[] b, int i) {
        return (u8(b, i) << 8) | u8(b, i + 1);
    }

    private static int u16(byte[] b, int i, boolean le) {
        return le ? (u8(b, i + 1) << 8) | u8(b, i) : u16be(b, i);
    }

    private static long u32(byte[] b, int i, boolean le) {
        return le
                ? ((long) u8(b, i + 3) << 24) | (u8(b, i + 2) << 16) | (u8(b, i + 1) << 8) | u8(b, i)
                : ((long) u8(b, i) << 24) | (u8(b, i + 1) << 16) | (u8(b, i + 2) << 8) | u8(b, i + 3);
    }

    private static ApiException bad() {
        return new ApiException(ErrorCode.BAD_REQUEST);
    }
}
