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
import java.io.OutputStream;
import java.io.IOException;

@CapacitorPlugin(name = "VndbestDocuments")
public class DocumentsPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mime", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "VNDBest.json"));
        try {
            startActivityForResult(call, intent, "writeDocument");
        } catch (Exception error) {
            call.reject("Document picker unavailable", error);
        }
    }

    @ActivityCallback
    private void writeDocument(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("Cancelled", "CANCELLED");
            return;
        }
        getBridge().execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Empty output stream");
                out.write(Base64.decode(call.getString("base64", ""), Base64.DEFAULT));
            } catch (Exception error) {
                call.reject("Export failed", error);
                return;
            }
            call.resolve();
        });
    }

    @Override public void load() { share(getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent intent) { share(intent); }

    private void share(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        intent.removeExtra(Intent.EXTRA_TEXT);
        JSObject event = new JSObject();
        event.put("text", text.subSequence(0, Math.min(text.length(), 8192)).toString());
        notifyListeners("sharedText", event, true);
    }
}
