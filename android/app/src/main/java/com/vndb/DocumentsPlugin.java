package com.vndb;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name = "VndbestDocuments")
public class DocumentsPlugin extends Plugin {
    private static final String EXPORT_DIR = "document-export";
    private static final long STALE_FILE_MS = 60 * 60 * 1000L;

    /**
     * Uploaded bytes stay in a cache file until the user picks a destination.
     * The activity call then only carries the small metadata below, so the
     * payload never has to fit in the saved instance state bundle while the
     * system document picker is in the foreground.
     */
    private final Map<String, ExportSession> sessions = new ConcurrentHashMap<>();

    private static final class ExportSession {
        final File file;
        final OutputStream out;
        long bytes;

        ExportSession(File file, OutputStream out) {
            this.file = file;
            this.out = out;
        }
    }

    private File exportDir() throws IOException {
        File dir = new File(getContext().getCacheDir(), EXPORT_DIR);
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Cannot create export cache directory");
        cleanStaleFiles(dir);
        return dir;
    }

    private void cleanStaleFiles(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - STALE_FILE_MS;
        for (File file : files) {
            if (file.isFile() && file.lastModified() < cutoff) file.delete();
        }
    }

    @PluginMethod
    public void beginSave(PluginCall call) {
        try {
            File dir = exportDir();
            String id = UUID.randomUUID().toString();
            File temp = new File(dir, id + ".tmp");
            OutputStream out = new FileOutputStream(temp);
            sessions.put(id, new ExportSession(temp, out));
            JSObject result = new JSObject();
            result.put("id", id);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Cannot prepare export", error);
        }
    }

    @PluginMethod
    public void appendChunk(PluginCall call) {
        String id = call.getString("id");
        ExportSession session = id == null ? null : sessions.get(id);
        if (session == null) {
            call.reject("Unknown export session", "NO_SESSION");
            return;
        }
        try {
            byte[] data = Base64.decode(call.getString("chunk", ""), Base64.DEFAULT);
            session.out.write(data);
            session.bytes += data.length;
            call.resolve();
        } catch (Exception error) {
            call.reject("Export failed", error);
        }
    }

    @PluginMethod
    public void abortSave(PluginCall call) {
        String id = call.getString("id");
        if (id != null) discard(id);
        call.resolve();
    }

    @PluginMethod
    public void finishSave(PluginCall call) {
        String id = call.getString("id");
        ExportSession session = id == null ? null : sessions.remove(id);
        if (session == null) {
            call.reject("Unknown export session", "NO_SESSION");
            return;
        }
        try {
            session.out.close();
            if (session.bytes <= 0) {
                session.file.delete();
                call.reject("Empty file", "EMPTY_FILE");
                return;
            }
        } catch (Exception error) {
            session.file.delete();
            call.reject("Cannot finish export", error);
            return;
        }
        String filename = call.getString("filename", "VNDBest.json");
        String mime = call.getString("mime", "application/octet-stream");
        JSObject data = call.getData();
        data.remove("id");
        data.remove("base64");
        data.put("filename", filename);
        data.put("mime", mime);
        data.put("tempPath", session.file.getAbsolutePath());
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(call, intent, "writeDocument");
        } catch (Exception error) {
            session.file.delete();
            call.reject("Document picker unavailable", error);
        }
    }

    @ActivityCallback
    private void writeDocument(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String tempPath = call.getString("tempPath");
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            deleteTemp(tempPath);
            call.reject("Cancelled", "CANCELLED");
            return;
        }
        getBridge().execute(() -> {
            File temp = tempPath == null ? null : new File(tempPath);
            if (temp == null || !temp.isFile() || temp.length() <= 0) {
                deleteTemp(tempPath);
                call.reject("Export failed: missing payload", "EMPTY_PAYLOAD");
                return;
            }
            try (InputStream in = new FileInputStream(temp); OutputStream out = openTarget(uri)) {
                byte[] buffer = new byte[8192];
                int read;
                long written = 0;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    written += read;
                }
                out.flush();
                if (written <= 0) throw new IOException("No bytes written");
            } catch (Exception error) {
                call.reject("Export failed", error);
                return;
            } finally {
                deleteTemp(tempPath);
            }
            call.resolve();
        });
    }

    private OutputStream openTarget(Uri uri) throws IOException {
        try {
            OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt");
            if (out != null) return out;
        } catch (Exception ignored) {
            // Some document providers only accept the plain write mode.
        }
        OutputStream out = getContext().getContentResolver().openOutputStream(uri, "w");
        if (out == null) throw new IOException("Empty output stream");
        return out;
    }

    private void discard(String id) {
        ExportSession session = sessions.remove(id);
        if (session == null) return;
        try {
            session.out.close();
        } catch (Exception ignored) {}
        session.file.delete();
    }

    private void deleteTemp(String path) {
        if (path == null) return;
        File temp = new File(path);
        if (temp.isFile()) temp.delete();
    }

    @Override public void load() { share(getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent intent) { share(intent); }

    @PluginMethod
    public void updateWidget(PluginCall call) {
        if (LibraryWidget.installed(getContext())) {
            getContext().getSharedPreferences("widget", android.content.Context.MODE_PRIVATE).edit()
                .putString("title", call.getString("title", "VNDBest"))
                .putString("summary", call.getString("summary", ""))
                .putString("path", call.getString("path", "/"))
                .putLong("start", call.getLong("start", 0L)).apply();
            LibraryWidget.refresh(getContext());
        }
        call.resolve();
    }

    private void share(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            Uri target = intent.getData();
            if ("https".equals(target.getScheme()) && "vndb.org".equals(target.getHost()) && target.getPath() != null
                    && target.getPath().matches("/[vrcspgi][1-9][0-9]{0,9}/?")) {
                JSObject event = new JSObject();
                event.put("text", "https://vndb.org" + target.getPath());
                notifyListeners("sharedText", event, true);
            }
            return;
        }
        if (intent != null && "com.vndb.OPEN".equals(intent.getAction())) {
            String path = intent.getStringExtra("path");
            intent.removeExtra("path");
            if (path != null && path.matches("/(library|browse/image|records|list|discover|calendar|translations|messages|offline|compare|vn/v[0-9]+)?")) {
                JSObject shortcut = new JSObject();
                shortcut.put("path", path);
                notifyListeners("shortcut", shortcut, true);
            }
            return;
        }
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        intent.removeExtra(Intent.EXTRA_TEXT);
        JSObject event = new JSObject();
        event.put("text", text.subSequence(0, Math.min(text.length(), 8192)).toString());
        notifyListeners("sharedText", event, true);
    }
}
