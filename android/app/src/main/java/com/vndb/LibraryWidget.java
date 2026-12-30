package com.vndb;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

public class LibraryWidget extends AppWidgetProvider {
    private static PendingIntent launch(Context context, int id, String path) {
        Intent intent = new Intent(context, MainActivity.class)
                .setAction("com.vndb.OPEN")
                .putExtra("path", path);
        return PendingIntent.getActivity(context, id, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static boolean installed(Context context) {
        return AppWidgetManager.getInstance(context)
                .getAppWidgetIds(new ComponentName(context, LibraryWidget.class)).length > 0;
    }

    static void refresh(Context context) {
        SharedPreferences data = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.library_widget);
        views.setTextViewText(R.id.widget_title, data.getString("title", "VNDBest"));
        views.setTextViewText(R.id.widget_summary, data.getString("summary", ""));
        long start = data.getLong("start", 0L);
        views.setViewVisibility(R.id.widget_clock, start > 0 ? View.VISIBLE : View.GONE);
        views.setChronometer(R.id.widget_clock,
                SystemClock.elapsedRealtime() - (System.currentTimeMillis() - start), null, start > 0);
        views.setOnClickPendingIntent(R.id.widget_title, launch(context, 1, data.getString("path", "/")));
        views.setOnClickPendingIntent(R.id.widget_clock, launch(context, 2, "/records"));
        views.setOnClickPendingIntent(R.id.widget_summary, launch(context, 3, "/calendar"));
        views.setOnClickPendingIntent(R.id.widget_search, launch(context, 4, "/library"));
        views.setOnClickPendingIntent(R.id.widget_image, launch(context, 5, "/browse/image"));
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, LibraryWidget.class))) {
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
            views.setViewVisibility(R.id.widget_actions, height >= 108 ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_summary, height >= 84 ? View.VISIBLE : View.GONE);
            manager.updateAppWidget(id, views);
        }
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, android.os.Bundle options) {
        refresh(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    @Override public void onDisabled(Context context) {
        context.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().clear().apply();
    }
}
