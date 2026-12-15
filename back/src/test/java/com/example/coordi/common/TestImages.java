package com.example.coordi.common;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;

/** 테스트용 실제 이미지와 메타데이터 세그먼트를 만든다. */
public final class TestImages {

    public static final String SECRET = "SECRET-GPS-37.5665N-126.9780E";

    private TestImages() {
    }

    static BufferedImage picture(int w, int h) {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, w, h);
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, w / 2, h / 3);
        g.dispose();
        return img;
    }

    public static byte[] jpeg(int w, int h) {
        return jpeg(w, h, false);
    }

    public static byte[] jpeg(int w, int h, boolean progressive) {
        try {
            ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
            ImageWriteParam param = writer.getDefaultWriteParam();
            if (progressive) {
                param.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);
            }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            try (MemoryCacheImageOutputStream out = new MemoryCacheImageOutputStream(bos)) {
                writer.setOutput(out);
                writer.write(null, new IIOImage(picture(w, h), null, null), param);
            }
            writer.dispose();
            return bos.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    public static byte[] png(int w, int h) {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            ImageIO.write(picture(w, h), "png", bos);
            return bos.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** JPEG 세그먼트: FF marker len payload */
    public static byte[] segment(int marker, byte[] payload) {
        ByteBuffer b = ByteBuffer.allocate(4 + payload.length);
        b.put((byte) 0xFF).put((byte) marker).putShort((short) (payload.length + 2)).put(payload);
        return b.array();
    }

    public static byte[] segment(int marker, String payload) {
        return segment(marker, payload.getBytes(StandardCharsets.ISO_8859_1));
    }

    /** IFD0에 Orientation과 ImageDescription(SECRET)을 담은 EXIF APP1 세그먼트 */
    public static byte[] exifApp1(int orientation, boolean littleEndian) {
        byte[] text = (SECRET + "\0").getBytes(StandardCharsets.ISO_8859_1);
        ByteOrder order = littleEndian ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN;
        int ifdSize = 2 + 2 * 12 + 4;
        ByteBuffer tiff = ByteBuffer.allocate(8 + ifdSize + text.length).order(order);
        tiff.put((byte) (littleEndian ? 'I' : 'M')).put((byte) (littleEndian ? 'I' : 'M'));
        tiff.putShort((short) 42).putInt(8);
        tiff.putShort((short) 2);
        tiff.putShort((short) 0x010E).putShort((short) 2).putInt(text.length).putInt(8 + ifdSize); // ImageDescription
        tiff.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientation).putShort((short) 0);
        tiff.putInt(0);
        tiff.put(text);
        ByteArrayOutputStream payload = new ByteArrayOutputStream();
        payload.writeBytes("Exif\0\0".getBytes(StandardCharsets.ISO_8859_1));
        payload.writeBytes(tiff.array());
        return segment(0xE1, payload.toByteArray());
    }

    /** SOI(+APP0) 바로 뒤에 세그먼트들을 끼워 넣는다. */
    public static byte[] insertAfterApp0(byte[] jpeg, byte[]... segments) {
        int pos = 2;
        if ((jpeg[2] & 0xFF) == 0xFF && (jpeg[3] & 0xFF) == 0xE0) {
            pos = 4 + (((jpeg[4] & 0xFF) << 8) | (jpeg[5] & 0xFF));
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, pos);
        for (byte[] s : segments) {
            out.writeBytes(s);
        }
        out.write(jpeg, pos, jpeg.length - pos);
        return out.toByteArray();
    }

    public static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] p : parts) {
            out.writeBytes(p);
        }
        return out.toByteArray();
    }

    /** PNG IHDR 뒤에 청크를 끼워 넣는다(CRC 계산 포함). */
    public static byte[] pngWithChunks(byte[] png, String... typeAndData) {
        int ihdrEnd = 8 + 12 + 13;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(png, 0, ihdrEnd);
        for (int i = 0; i < typeAndData.length; i += 2) {
            byte[] type = typeAndData[i].getBytes(StandardCharsets.ISO_8859_1);
            byte[] data = typeAndData[i + 1].getBytes(StandardCharsets.ISO_8859_1);
            CRC32 crc = new CRC32();
            crc.update(type);
            crc.update(data);
            ByteBuffer b = ByteBuffer.allocate(12 + data.length);
            b.putInt(data.length).put(type).put(data).putInt((int) crc.getValue());
            out.writeBytes(b.array());
        }
        out.write(png, ihdrEnd, png.length - ihdrEnd);
        return out.toByteArray();
    }

    public static boolean contains(byte[] haystack, String needle) {
        return new String(haystack, StandardCharsets.ISO_8859_1).contains(needle);
    }
}
