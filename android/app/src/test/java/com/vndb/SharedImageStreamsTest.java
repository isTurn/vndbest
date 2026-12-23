package com.vndb;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

import org.junit.Test;

public class SharedImageStreamsTest {
    private static final int MAX_IMAGE_BYTES = 20 * 1024 * 1024;

    @Test
    public void copiesSmallBinaryImageUnchanged() throws IOException {
        byte[] image = {0, 1, -1, 42, -128, 127};
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        SharedImageStreams.copy(new ByteArrayInputStream(image), out, MAX_IMAGE_BYTES);

        assertArrayEquals(image, out.toByteArray());
    }

    @Test
    public void copiesMultipleBuffersAndShortFinalRead() throws IOException {
        byte[] image = imageBytes(8192 * 2 + 37);
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        SharedImageStreams.copy(new ByteArrayInputStream(image), out, MAX_IMAGE_BYTES);

        assertArrayEquals(image, out.toByteArray());
    }

    @Test
    public void acceptsImageExactlyAtTwentyMiBLimit() throws IOException {
        byte[] image = imageBytes(MAX_IMAGE_BYTES);
        ByteArrayOutputStream out = new ByteArrayOutputStream(image.length);

        SharedImageStreams.copy(new ByteArrayInputStream(image), out, MAX_IMAGE_BYTES);

        assertArrayEquals(image, out.toByteArray());
    }

    @Test
    public void rejectsOneByteOverLimitWithoutWritingExcess() {
        ByteArrayInputStream in = new ByteArrayInputStream(new byte[MAX_IMAGE_BYTES + 1]);
        ByteArrayOutputStream out = new ByteArrayOutputStream(MAX_IMAGE_BYTES);

        IOException error = assertThrows(IOException.class,
            () -> SharedImageStreams.copy(in, out, MAX_IMAGE_BYTES));

        assertEquals("Shared image exceeds 20 MiB", error.getMessage());
        assertEquals(MAX_IMAGE_BYTES, out.size());
    }

    @Test
    public void rejectsWholeChunkThatWouldCrossLimit() {
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        IOException error = assertThrows(IOException.class,
            () -> SharedImageStreams.copy(
                new ByteArrayInputStream(new byte[MAX_IMAGE_BYTES + 8192]), out, MAX_IMAGE_BYTES - 1));

        assertEquals("Shared image exceeds 20 MiB", error.getMessage());
        assertEquals(MAX_IMAGE_BYTES - 8192, out.size());
        assertTrue(out.size() < MAX_IMAGE_BYTES - 1);
    }

    @Test
    public void rejectsEmptyImageWithoutWriting() {
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        IOException error = assertThrows(IOException.class,
            () -> SharedImageStreams.copy(new ByteArrayInputStream(new byte[0]), out, MAX_IMAGE_BYTES));

        assertEquals("Shared image is empty", error.getMessage());
        assertEquals(0, out.size());
    }

    @Test
    public void propagatesReadFailureAfterPartialCopy() {
        IOException failure = new IOException("source failed");
        byte[] prefix = imageBytes(8192);
        ByteArrayInputStream in = new ByteArrayInputStream(prefix);
        InputStream failing = new InputStream() {
            @Override
            public int read() throws IOException {
                throw failure;
            }

            @Override
            public int read(byte[] buffer, int offset, int length) throws IOException {
                if (in.available() == 0) {
                    throw failure;
                }
                return in.read(buffer, offset, length);
            }
        };
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        IOException actual = assertThrows(IOException.class,
            () -> SharedImageStreams.copy(failing, out, MAX_IMAGE_BYTES));

        assertSame(failure, actual);
        assertArrayEquals(prefix, out.toByteArray());
    }

    @Test
    public void propagatesWriteFailureAndStopsReading() {
        IOException failure = new IOException("destination failed");
        byte[] image = imageBytes(8192 * 3);
        ByteArrayInputStream in = new ByteArrayInputStream(image);
        ByteArrayOutputStream written = new ByteArrayOutputStream();
        OutputStream out = new OutputStream() {
            @Override
            public void write(int value) throws IOException {
                throw failure;
            }

            @Override
            public void write(byte[] buffer, int offset, int length) throws IOException {
                if (written.size() > 0) {
                    throw failure;
                }
                written.write(buffer, offset, length);
            }
        };

        IOException actual = assertThrows(IOException.class,
            () -> SharedImageStreams.copy(in, out, MAX_IMAGE_BYTES));

        assertSame(failure, actual);
        assertEquals(8192, written.size());
        assertEquals(8192, in.available());
    }

    @Test
    public void leavesStreamClosingAndFlushingToCaller() throws IOException {
        boolean[] closedOrFlushed = {false};
        ByteArrayInputStream in = new ByteArrayInputStream(new byte[] {1}) {
            @Override
            public void close() {
                closedOrFlushed[0] = true;
            }
        };
        ByteArrayOutputStream out = new ByteArrayOutputStream() {
            @Override
            public void close() {
                closedOrFlushed[0] = true;
            }

            @Override
            public void flush() {
                closedOrFlushed[0] = true;
            }
        };

        SharedImageStreams.copy(in, out, MAX_IMAGE_BYTES);

        assertArrayEquals(new byte[] {1}, out.toByteArray());
        assertFalse(closedOrFlushed[0]);
    }

    private static byte[] imageBytes(int size) {
        byte[] bytes = new byte[size];
        for (int i = 0; i < size; i++) {
            bytes[i] = (byte) (i * 31);
        }
        return bytes;
    }
}
