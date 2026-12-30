package com.vndb;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.ListenableWorker;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

@CapacitorPlugin(name = "DeviceSettings")
public class DeviceSettingsPlugin extends Plugin {
    static void authenticate(MainActivity activity, Consumer<Boolean> finish) {
        int types = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        if (BiometricManager.from(activity).canAuthenticate(types) != BiometricManager.BIOMETRIC_SUCCESS) {
            finish.accept(false);
            return;
        }
        BiometricPrompt prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) { finish.accept(true); }
            @Override public void onAuthenticationError(int code, CharSequence message) { finish.accept(false); }
        });
        prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle("VNDBest").setAllowedAuthenticators(types).build());
    }

    @PluginMethod public void state(PluginCall call) {
        var prefs = getContext().getSharedPreferences("device", Context.MODE_PRIVATE);
        JSObject data = new JSObject();
        data.put("lock", prefs.getBoolean("lock", false));
        data.put("secure", prefs.getBoolean("secure", false));
        data.put("shortcuts", Build.VERSION.SDK_INT >= 25);
        if (Build.VERSION.SDK_INT >= 31) {
            data.put("accent", String.format("#%06x", getContext().getColor(android.R.color.system_accent1_600) & 0xffffff));
        }
        call.resolve(data);
    }

    @PluginMethod public void privacy(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            boolean lock = call.getBoolean("lock", false);
            var prefs = activity.getSharedPreferences("device", Context.MODE_PRIVATE);
            Consumer<Boolean> apply = success -> {
                if (!success) { call.reject("Authentication failed"); return; }
                prefs.edit().putBoolean("lock",lock).putBoolean("secure",call.getBoolean("secure",false)).apply();
                activity.applyPrivacy();
                call.resolve();
            };
            if (prefs.getBoolean("lock",false) != lock) authenticate(activity, apply);
            else apply.accept(true);
        });
    }

    @PluginMethod public void shortcuts(PluginCall call) {
        if (Build.VERSION.SDK_INT < 25) { call.resolve(); return; }
        ShortcutManager manager = getContext().getSystemService(ShortcutManager.class);
        JSArray rows = call.getArray("rows",new JSArray());
        ArrayList<ShortcutInfo> shortcuts = new ArrayList<>();
        for (int i = 0; i < Math.min(rows.length(),manager.getMaxShortcutCountPerActivity()); i++) {
            var row = rows.optJSONObject(i);
            if (row == null) continue;
            String path = row.optString("path");
            if (!path.matches("/(library|browse/image|records|list|discover|calendar|translations|messages|offline|compare)")) continue;
            Intent intent = new Intent(getContext(), MainActivity.class).setAction("com.vndb.OPEN").putExtra("path",path);
            shortcuts.add(new ShortcutInfo.Builder(getContext(),"open"+path).setShortLabel(row.optString("name",path))
                .setIcon(Icon.createWithResource(getContext(),R.mipmap.ic_launcher)).setIntent(intent).build());
        }
        try {
            if (manager.setDynamicShortcuts(shortcuts)) call.resolve();
            else call.reject("Rate limited");
        } catch (RuntimeException error) { call.reject("Shortcuts unavailable"); }
    }

    @PluginMethod public void schedule(PluginCall call) {
        schedulePeriodic(call, "checks", "release-check", ReleaseWorker.class);
    }

    @PluginMethod public void scheduleMaintenance(PluginCall call) {
        schedulePeriodic(call, "maintenance", "offline-and-backup", MaintenanceWorker.class);
    }

    private void schedulePeriodic(PluginCall call, String settings, String key, Class<? extends ListenableWorker> worker) {
        var prefs = getContext().getSharedPreferences(settings, Context.MODE_PRIVATE);
        var manager = WorkManager.getInstance(getContext());
        String config = call.getString("config", "");
        if (config.isEmpty()) {
            prefs.edit().clear().apply();
            manager.cancelUniqueWork(key);
        } else {
            boolean changed = !config.equals(prefs.getString("config", ""));
            var constraints = new Constraints.Builder().setRequiredNetworkType(call.getBoolean("wifi",true) ? NetworkType.UNMETERED : NetworkType.CONNECTED)
                .setRequiresBatteryNotLow(call.getBoolean("battery",true))
                .setRequiresCharging(call.getBoolean("charging",false)).build();
            int hours = Math.min(24, Math.max(1,call.getInt("hours",6)));
            var request = new PeriodicWorkRequest.Builder(worker,hours,TimeUnit.HOURS)
                .setConstraints(constraints).setInitialDelay(hours,TimeUnit.HOURS).build();
            if (changed) prefs.edit().putString("config", config).putBoolean("notified",false).apply();
            manager.enqueueUniquePeriodicWork(key, changed ? ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE : ExistingPeriodicWorkPolicy.KEEP, request);
        }
        call.resolve();
    }
}
