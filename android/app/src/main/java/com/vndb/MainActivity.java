package com.vndb;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhotoGalleryPlugin.class);
        registerPlugin(CookieKeeperPlugin.class);
        registerPlugin(ExternalBrowserPlugin.class);
        // 接收其他应用分享进来的图片（相册 / QQ 等），交给「以图搜作品」识别。
        // 冷启动与热启动的 Intent 都由插件的 handleOnNewIntent 接住，这里只注册。
        registerPlugin(ShareImagePlugin.class);
        registerPlugin(DocumentsPlugin.class);
        registerPlugin(DeviceSettingsPlugin.class);
        super.onCreate(savedInstanceState);
        applyPrivacy();
        if (getSharedPreferences("device", MODE_PRIVATE).getBoolean("lock", false)) hideContent();

        // 关掉 WebView 的过度滚动效果：内容滚到边界后继续拖动时，Chromium 会做「拉伸回弹」，
        // 整幅画面（含底部 fixed 的 TabBar）看起来都在弹性变形。CSS 侧已用
        // overscroll-behavior 收敛，这里再从原生层彻底禁掉 WebView 自己的过度滚动。
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
            }
        } catch (Exception ignored) {
            // WebView 尚未就绪时忽略，不影响主流程
        }
    }

    private boolean locked;
    private boolean authenticating;

    @Override public void onStart() {
        MaintenanceWorker.setVisible(true);
        super.onStart();
    }

    void applyPrivacy() {
        android.content.SharedPreferences settings = getSharedPreferences("device", MODE_PRIVATE);
        boolean lock = settings.getBoolean("lock", false);
        if (lock || settings.getBoolean("secure", false)) {
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        } else {
            getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        }
    }

    private void hideContent() {
        locked = true;
        findViewById(android.R.id.content).setVisibility(android.view.View.INVISIBLE);
    }

    @Override public void onStop() {
        if (getSharedPreferences("device", MODE_PRIVATE).getBoolean("lock", false)) hideContent();
        super.onStop();
        MaintenanceWorker.setVisible(false);
    }

    @Override public void onResume() {
        super.onResume();
        if (locked && !authenticating) unlock();
    }

    void unlock() {
        if (!getSystemService(android.app.KeyguardManager.class).isDeviceSecure()) {
            // Keep the content hidden until a system credential has been set up again.
            authenticating = true;
            new androidx.appcompat.app.AlertDialog.Builder(this)
                .setTitle("VNDBest").setMessage(R.string.device_lock_required)
                .setPositiveButton(android.R.string.ok, (dialog, button) -> {
                    authenticating = false;
                    try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_SECURITY_SETTINGS)); }
                    catch (android.content.ActivityNotFoundException error) { finish(); }
                }).setNegativeButton(android.R.string.cancel, (dialog, button) -> finish())
                .setOnCancelListener(dialog -> finish()).show();
            return;
        }
        authenticating = true;
        DeviceSettingsPlugin.authenticate(this, success -> {
            authenticating = false;
            if (!success) { finish(); return; }
            locked = false;
            findViewById(android.R.id.content).setVisibility(android.view.View.VISIBLE);
        });
    }

    @Override
    public void onPause() {
        super.onPause();
        // 退到后台时立刻把 WebView 的 cookie 落盘：Android 在内存吃紧时会直接杀进程，
        // 不走到 onDestroy，未 flush 的会话 cookie 就丢了（表现为「重进软件要重新登录」）。
        try {
            android.webkit.CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // CookieManager 不可用时忽略，不影响主流程
        }
    }
}
