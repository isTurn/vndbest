package com.vndb;

import android.webkit.CookieManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Flush the shared WebView cookie store without changing server-defined cookies.
 * CookieManager.getCookie() exposes only name/value pairs, not Path, Domain,
 * Secure, HttpOnly, SameSite or expiry. Replaying those pairs loses attributes
 * and can create duplicate cookies. Session lifetime remains the site's choice.
 * persist() is kept as a flush-only compatibility entry point for JS callers.
 */
@CapacitorPlugin(name = "CookieKeeper")
public class CookieKeeperPlugin extends Plugin {

    @PluginMethod
    public void flush(PluginCall call) {
        try {
            CookieManager.getInstance().flush();
            call.resolve();
        } catch (Exception e) {
            call.reject("flush failed: " + e.getMessage());
        }
    }

    /** Flush only; retain the urls argument and legacy result fields for callers. */
    @PluginMethod
    public void persist(PluginCall call) {
        JSArray urls = call.getArray("urls");
        if (urls == null) {
            call.reject("urls is required");
            return;
        }

        try {
            CookieManager.getInstance().flush();
        } catch (Exception e) {
            call.reject("persist failed: " + e.getMessage());
            return;
        }

        JSObject result = new JSObject();
        result.put("scanned", 0);
        result.put("rewritten", 0);
        result.put("flushed", true);
        call.resolve(result);
    }

    /** 读出某个 url 的 cookie（调试用，不含 HttpOnly 属性信息） */
    @PluginMethod
    public void read(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        JSObject result = new JSObject();
        String cookieString = CookieManager.getInstance().getCookie(url);
        result.put("cookies", cookieString == null ? "" : cookieString);
        call.resolve(result);
    }

    /** 清空某个站点的 cookie（设置里的「退出所有内置浏览器登录」用） */
    @PluginMethod
    public void clear(PluginCall call) {
        try {
            CookieManager manager = CookieManager.getInstance();
            manager.removeAllCookies(null);
            manager.flush();
            call.resolve();
        } catch (Exception e) {
            call.reject("clear failed: " + e.getMessage());
        }
    }
}
