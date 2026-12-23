package com.vndb;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Android-free bounded copy; the caller owns stream closing and partial-file cleanup. */
final class SharedImageStreams {
    private SharedImageStreams() {}

    static void copy(InputStream in, OutputStream out, long maxBytes) throws IOException {
        byte[] buffer = new byte[8192];
        long totalBytes = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            totalBytes += read;
            if (totalBytes > maxBytes) {
                throw new IOException("Shared image exceeds 20 MiB");
            }
            out.write(buffer, 0, read);
        }
        if (totalBytes == 0) {
            throw new IOException("Shared image is empty");
        }
    }
}
