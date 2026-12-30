package com.vndb;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.lang.ref.WeakReference;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Run the bundled maintenance entry against the same origin and WebView data
 * directory as Capacitor. No Activity, native JS bridge, exported credentials,
 * duplicated storage schema or credentials in WorkManager inputs are needed. */
public final class MaintenanceWorker extends Worker {
    private static final String ENTRY = "https://localhost/maintenance.html";
    private static WeakReference<MaintenanceWorker> active = new WeakReference<>(null);
    private static boolean visible;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final CountDownLatch done = new CountDownLatch(1);
    private WebView view;
    private boolean started;
    private boolean wifi;
    private boolean success;

    public MaintenanceWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    static void setVisible(boolean value) {
        visible = value;
        MaintenanceWorker current = active.get();
        if (visible && current != null) current.finish(true);
    }

    @NonNull @Override public Result doWork() {
        main.post(() -> {
            try { start(); } catch (RuntimeException unavailable) { finish(false); }
        });
        try {
            if (done.await(5, TimeUnit.MINUTES) && success) return Result.success();
        } catch (InterruptedException cancelled) {
            Thread.currentThread().interrupt();
        } finally {
            main.post(() -> finish(false));
        }
        return getRunAttemptCount() < 2 ? Result.retry() : Result.failure();
    }

    @Override public void onStopped() {
        main.post(() -> finish(false));
    }

    private void finish(boolean ok) {
        if (done.getCount() == 0) return;
        if (active.get() == this) active.clear();
        success = ok;
        done.countDown();
        main.removeCallbacksAndMessages(null);
        if (view != null) {
            WebView old = view;
            view = null;
            old.stopLoading();
            old.destroy();
        }
    }

    private boolean onWifi() {
        ConnectivityManager manager = getApplicationContext().getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps = manager.getNetworkCapabilities(manager.getActiveNetwork());
        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }

    @SuppressLint("SetJavaScriptEnabled") // local packaged modules only, no native bridge
    private void start() {
        if (isStopped() || done.getCount() == 0 || visible || active.get() != null ||
            !getApplicationContext().getSharedPreferences("maintenance", Context.MODE_PRIVATE).contains("config")) {
            finish(true);
            return;
        }
        active = new WeakReference<>(this);
        wifi = onWifi();
        view = new WebView(getApplicationContext());
        var settings = view.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView browser, WebResourceRequest request) {
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView browser, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (ENTRY.equals(url) || url.matches("https://localhost/assets/[a-zA-Z0-9._-]+[.]js")) {
                    try {
                        var input = getApplicationContext().getAssets().open("public" + request.getUrl().getPath());
                        return new WebResourceResponse(ENTRY.equals(url) ? "text/html" : "text/javascript", "utf-8", input);
                    } catch (IOException unavailable) { return blocked(); }
                }
                // Only HTTPS fetches may leave the origin. CSP forbids remote
                // scripts, frames, media, forms and other active content.
                if (request.isForMainFrame() || "localhost".equals(request.getUrl().getHost()) ||
                    !"https".equals(request.getUrl().getScheme())) return blocked();
                return null;
            }

            private WebResourceResponse blocked() {
                return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, null);
            }

            @Override public void onPageFinished(WebView browser, String url) {
                if (started || view == null || !ENTRY.equals(url)) return;
                started = true;
                browser.evaluateJavascript("window.startMaintenance(" + wifi + ")", result -> {
                    if (!"true".equals(result)) finish(false);
                    else poll();
                });
            }
        });
        view.loadUrl(ENTRY);
    }

    private void poll() {
        if (view == null) return;
        if (isStopped() || (wifi && !onWifi())) { finish(false); return; }
        view.evaluateJavascript("window.maintenanceResult", result -> {
            if (view == null) return;
            if ("0".equals(result)) main.postDelayed(this::poll, 500);
            else finish("1".equals(result));
        });
    }
}
