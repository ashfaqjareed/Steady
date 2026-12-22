package com.steady.habits;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * The home-screen widget.
 *
 * It is drawn by the launcher, in a different process, while the app is closed
 * and the passcode is nowhere to be found. So it cannot decrypt the vault — and
 * deliberately does not try. It reads the small, plain summary the web app
 * publishes through Capacitor Preferences (see src/lib/widget.ts): how many of
 * today's habits are ticked, out of how many, and the streak. No habit names
 * ever reach this class.
 *
 * Everything here has to survive the summary being absent, stale, or malformed,
 * because a widget that throws is a widget the launcher silently replaces with
 * "Problem loading widget" and never retries.
 */
public class SteadyWidget extends AppWidgetProvider {

    /** The SharedPreferences file Capacitor's Preferences plugin writes to. */
    private static final String STORE = "CapacitorStorage";
    private static final String KEY = "steady.widget.v1";

    /** Below this many cells wide, only the ring and the fraction fit. */
    private static final int WIDE_ENOUGH_DP = 180;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
                                          int id, Bundle newOptions) {
        // Fired when the user resizes. Re-render so the layout matches the new size.
        render(context, manager, id);
    }

    /** Called by the app after a tick, so the widget does not wait for the 30-minute cycle. */
    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
                new android.content.ComponentName(context, SteadyWidget.class));
        for (int id : ids) render(context, manager, id);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        Summary s = readSummary(context);

        Bundle opts = manager.getAppWidgetOptions(id);
        int minWidth = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        boolean wide = minWidth >= WIDE_ENOUGH_DP;

        RemoteViews v = new RemoteViews(context.getPackageName(),
                wide ? R.layout.widget_wide : R.layout.widget_small);

        if (s == null) {
            v.setTextViewText(R.id.w_count, "-");
            v.setTextViewText(R.id.w_label, "Open Steady");
            v.setProgressBar(R.id.w_ring, 100, 0, false);
            if (wide) v.setTextViewText(R.id.w_streak, "");
        } else {
            v.setTextViewText(R.id.w_count, s.done + "/" + s.total);
            v.setTextViewText(R.id.w_label, s.total == 0 ? "Nothing due today" : "today");
            v.setProgressBar(R.id.w_ring, 100, s.pct, false);
            if (wide) {
                v.setTextViewText(R.id.w_streak,
                        s.streak > 0
                                ? s.streak + (s.streak == 1 ? " day in a row" : " days in a row")
                                : "Start a streak");
            }
        }

        // Tapping anywhere opens the app. The widget itself has no controls:
        // ticking a habit has to go through the passcode, which means the app.
        Intent open = context.getPackageManager()
                .getLaunchIntentForPackage(context.getPackageName());
        if (open != null) {
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(
                    context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            v.setOnClickPendingIntent(R.id.w_root, pi);
        }

        manager.updateAppWidget(id, v);
    }

    private static final class Summary {
        int done, total, streak, pct;
    }

    /**
     * Reads the published summary. Returns null for anything it does not fully
     * understand — a missing key, bad JSON, or numbers from another day — so the
     * widget shows a dash instead of yesterday's figures dressed up as today's.
     */
    private static Summary readSummary(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY, null);
            if (raw == null) return null;

            JSONObject o = new JSONObject(raw);
            String day = o.optString("day", "");
            if (!day.equals(today())) return null;

            Summary s = new Summary();
            s.done = clamp(o.optInt("done", 0), 0, 9999);
            s.total = clamp(o.optInt("total", 0), 0, 9999);
            s.streak = clamp(o.optInt("streak", 0), 0, 99999);
            s.pct = clamp(o.optInt("pct", 0), 0, 100);
            if (s.done > s.total) s.done = s.total;
            return s;
        } catch (Exception e) {
            return null;
        }
    }

    private static int clamp(int v, int lo, int hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    /** Local date as YYYY-MM-DD, matching keyOf() in the web app. */
    private static String today() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        return String.format(java.util.Locale.US, "%04d-%02d-%02d",
                c.get(java.util.Calendar.YEAR),
                c.get(java.util.Calendar.MONTH) + 1,
                c.get(java.util.Calendar.DAY_OF_MONTH));
    }
}
