package com.vndb;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import javax.net.ssl.HttpsURLConnection;

// The worker only reads public metadata. Opening the inbox runs the full, account-scoped refresh.
public class ReleaseWorker extends Worker {
    public ReleaseWorker(@NonNull Context context, @NonNull WorkerParameters parameters) { super(context, parameters); }

    private JSONObject query(boolean sandbox, String entity, JSONObject body) throws Exception {
        String base = sandbox ? "https://beta.vndb.org/api/kana/" : "https://api.vndb.org/kana/";
        HttpsURLConnection connection = (HttpsURLConnection) new URL(base + entity).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(20000);
        connection.setDoOutput(true);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Content-Type", "application/json");
        try {
            try (var stream = connection.getOutputStream()) { stream.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            try (var stream = connection.getInputStream(); var result = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) result.write(buffer,0,count);
                return new JSONObject(result.toString("UTF-8"));
            }
        } finally { connection.disconnect(); }
    }

    @NonNull @Override public Result doWork() {
        Context context = getApplicationContext();
        var prefs = context.getSharedPreferences("checks", Context.MODE_PRIVATE);
        String raw = prefs.getString("config", "");
        if (raw.isEmpty()) return Result.success();
        try {
            JSONObject config = new JSONObject(raw);
            JSONArray queries = config.getJSONArray("requests");
            boolean updated = false;
            for (int i = 0; i < queries.length() && !updated; i++) {
                JSONObject request = queries.getJSONObject(i);
                String entity = request.getString("entity");
                if (!entity.equals("vn") && !entity.equals("release")) continue;
                JSONObject body = request.getJSONObject("body");
                JSONObject known = config.getJSONObject("known");
                for (int page = 1; ; page++) {
                    if (isStopped() || !raw.equals(prefs.getString("config", ""))) return Result.success();
                    JSONObject data = query(config.getBoolean("sandbox"),entity,body.put("page",page));
                    JSONArray rows = data.getJSONArray("results");
                    for (int j = 0; j < rows.length(); j++) {
                        JSONObject row = rows.getJSONObject(j);
                        String id = row.getString("id");
                        if ("*".equals(known.optString(id))) continue;
                        if (!known.has(id) || !known.optString(id).equals(row.optString("released"))) { updated = true; break; }
                    }
                    if (updated || !data.getBoolean("more")) break;
                    if (rows.length() == 0 || page >= 100) return Result.retry();
                }
            }
            if (isStopped() || !raw.equals(prefs.getString("config", ""))) return Result.success();
            if (updated && !prefs.getBoolean("notified",false)) {
                if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return Result.success();
                var manager = context.getSystemService(NotificationManager.class);
                String channel = "vndbest-following";
                if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(new NotificationChannel(channel,"VNDBest", NotificationManager.IMPORTANCE_DEFAULT));
                Intent intent = new Intent(context,MainActivity.class).setAction("com.vndb.OPEN").putExtra("path","/messages");
                PendingIntent action = PendingIntent.getActivity(context,801,intent,PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                Notification notice = new NotificationCompat.Builder(context,channel).setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle("VNDBest").setContentText(config.getString("label")).setContentIntent(action).setAutoCancel(true).build();
                manager.notify(801,notice);
                prefs.edit().putBoolean("notified",true).apply();
            }
            return Result.success();
        } catch (Exception error) { return getRunAttemptCount() < 3 ? Result.retry() : Result.failure(); }
    }
}
