package com.steady.habits;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Bundle;
import android.widget.RemoteViews;
import androidx.core.content.res.ResourcesCompat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The home-screen widgets.
 *
 * They are drawn while the app is closed and the passcode is nowhere to be found, so
 * they cannot open the vault and do not try. The app leaves them a short note of plain
 * numbers (src/lib/widget.ts): how much of each day was kept, and the run of days. No
 * habit, task or name is ever in it.
 *
 * Each is drawn as one picture at the size the launcher gives, so it can be stretched
 * to anything and stays sharp. Nothing here may throw: a launcher replaces a widget
 * that fails with an error and does not try again.
 */
final class Widgets {

    private Widgets() {}

    static final int TODAY = 0, WEEK = 1, MONTH = 2, RUN = 3, SHAPPO = 4;
    private static final Class<?>[] KINDS = { SteadyWidget.class, SteadyWidget.Week.class, SteadyWidget.Month.class, SteadyWidget.Run.class, SteadyWidget.Shappo.class };
    private static final String[] NAMES = { "today", "week", "month", "run", "shappo" };

    static Class<?> byName(String name) {
        for (int i = 0; i < NAMES.length; i++) if (NAMES[i].equals(name)) return KINDS[i];
        return null;
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        Note note = Note.read(c);
        for (int kind = 0; kind < KINDS.length; kind++) {
            for (int id : m.getAppWidgetIds(new ComponentName(c, KINDS[kind]))) draw(c, m, id, kind, note);
        }
    }

    static void draw(Context c, AppWidgetManager m, int id, int kind, Note note) {
        try {
            Bundle o = m.getAppWidgetOptions(id);
            int wMin = size(o, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 150), wMax = Math.max(wMin, size(o, AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, wMin));
            int hMin = size(o, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 150), hMax = Math.max(hMin, size(o, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, hMin));
            // A launcher gives the narrow-and-tall size for upright and the wide-and-low one for sideways.
            RemoteViews up = view(c, kind, note, wMin, hMax);
            m.updateAppWidget(id, wMin == wMax && hMin == hMax ? up : new RemoteViews(view(c, kind, note, wMax, hMin), up));
        } catch (RuntimeException e) {
            // Yesterday's picture is better than an error in its place.
        }
    }

    private static int size(Bundle o, String key, int or) {
        int v = o == null ? 0 : o.getInt(key, 0);
        return v <= 0 ? or : Math.min(v, 900);
    }

    private static RemoteViews view(Context c, int kind, Note note, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setImageViewBitmap(R.id.w_art, picture(c, kind, note, w, h));
        v.setContentDescription(R.id.w_art, spoken(kind, note));
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) {
            // It only opens the app. Ticking needs the passcode, and that lives in there.
            v.setOnClickPendingIntent(R.id.w_art, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        return v;
    }

    private static String spoken(int kind, Note n) {
        if (!n.known) return "Open Steady";
        String run = n.run + (n.run == 1 ? " day in a row" : " days in a row");
        if (kind == RUN) return "Steady. " + run;
        return "Steady. " + (n.fresh ? n.done + " of " + n.total + " done today" : "A new day") + ". " + run;
    }

    /* ---------- the note the app left ---------- */

    static final class Note {
        boolean known, fresh;
        int done, total, run, best, accent = 0xFFD4F64D, outfit;
        /** How much of each day was kept, 0 to 100, or -1 where nothing was due. Today is last. */
        int[] days = new int[0];

        int left() { return Math.max(0, total - done); }
        float part() { return !fresh || total == 0 ? 0 : (float) done / total; }
        boolean allDone() { return fresh && total > 0 && done >= total; }
        int day(int back) { int i = days.length - 1 - back; return i < 0 ? -1 : days[i]; }

        static Note read(Context c) {
            SharedPreferences p = c.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            return parse(p.getString("steady.widget.v1", null), Calendar.getInstance());
        }

        /** Anything it does not fully understand becomes "open the app", never a wrong number. */
        static Note parse(String raw, Calendar now) {
            Note n = new Note();
            if (raw == null) return n;
            try {
                JSONObject o = new JSONObject(raw);
                String[] d = o.getString("day").split("-");
                long then = noon(Integer.parseInt(d[0]), Integer.parseInt(d[1]) - 1, Integer.parseInt(d[2]));
                long today = noon(now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH));
                int old = (int) Math.min(400, (today - then) / 86_400_000L);
                if (old < 0) return n;
                n.fresh = old == 0;
                n.total = clamp(o.optInt("total"), 0, 9999);
                n.done = clamp(o.optInt("done"), 0, n.total);
                n.run = old > 1 ? 0 : clamp(o.optInt("streak"), 0, 99999);
                n.best = Math.max(n.run, clamp(o.optInt("best"), 0, 99999));
                n.outfit = clamp(o.optInt("outfit"), 0, OUTFITS - 1);
                String accent = o.optString("accent");
                if (accent.matches("#[0-9a-fA-F]{6}")) n.accent = Color.parseColor(accent);
                JSONArray a = o.optJSONArray("days");
                int len = a == null ? 0 : Math.min(400, a.length());
                n.days = new int[len + old];
                for (int i = 0; i < n.days.length; i++) n.days[i] = i < len ? clamp(a.optInt(i, -1), -1, 100) : -1;
                n.known = true;
                return n;
            } catch (Exception e) {
                return new Note();
            }
        }

        private static long noon(int y, int m, int d) {
            Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
            c.clear();
            c.set(y, m, d, 12, 0);
            return c.getTimeInMillis();
        }
    }

    private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }

    /* ---------- drawing ---------- */

    private static final int INK = 0xFF1B2614, DECK = 0xFF25341B, CREAM = 0xFFF4F8E8, SAGE = 0xFFCBD8B9;
    private static final int CELL_W = 40, CELL_H = 36, OUTFITS = 6;
    private static final int IDLE = 0, WAVE = 1, CHEER = 2, SLEEP = 3, WATER = 4;

    private static Bitmap sheet;
    private static Typeface display;

    static Bitmap picture(Context c, int kind, Note n, int w, int h) {
        float k = c.getResources().getDisplayMetrics().density;
        // The system limits how much picture a widget may hold, and refuses it whole if it is over.
        k = (float) Math.min(k, Math.sqrt(900_000.0 / (w * h)));
        Bitmap b = Bitmap.createBitmap(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(b);
        g.scale(k, k);
        if (display == null) {
            try { display = ResourcesCompat.getFont(c, R.font.anton); } catch (RuntimeException e) { display = Typeface.DEFAULT_BOLD; }
        }
        if (sheet == null) {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inScaled = false;
            sheet = BitmapFactory.decodeResource(c.getResources(), R.drawable.shappo_sheet, o);
        }
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        new Pen(g, n, w, h, hour).go(kind);
        return b;
    }

    private static final class Pen {
        final Canvas g;
        final Note n;
        final float w, h, r;
        final int hour;
        final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        Pen(Canvas g, Note n, float w, float h, int hour) {
            this.g = g; this.n = n; this.w = w; this.h = h; this.hour = hour;
            this.r = Math.min(28, Math.min(w, h) / 3);
        }

        void go(int kind) {
            Path clip = new Path();
            clip.addRoundRect(new RectF(0, 0, w, h), r, r, Path.Direction.CW);
            if (!n.known && kind != SHAPPO) { ground(clip, DECK); waiting(); return; }
            switch (kind) {
                case WEEK: ground(clip, CREAM); week(16, 16, w - 32, h - 32, INK, true); break;
                case MONTH: ground(clip, DECK); month(); break;
                case RUN: ground(clip, n.accent); run(); break;
                case SHAPPO: shappo(clip); break;
                default: ground(clip, DECK); today();
            }
        }

        void ground(Path shape, int colour) {
            p.setColor(colour);
            g.drawPath(shape, p);
            // Painting stays inside the corners from here on. The edge itself was drawn smooth above.
            p.setXfermode(null);
        }

        /* ----- pieces ----- */

        /** Headline type at the largest size that fits the box. Returns the height it took. */
        float mega(String s, float x, float top, float maxW, float maxH, int colour, Paint.Align align) {
            s = s.toUpperCase(Locale.ROOT);
            p.setTypeface(display);
            p.setTextAlign(align);
            p.setColor(colour);
            p.setTextSize(100);
            Rect b = new Rect();
            p.getTextBounds(s, 0, s.length(), b);
            float size = Math.min(100 * maxW / Math.max(1, p.measureText(s)), 100 * maxH / Math.max(1, b.height()));
            p.setTextSize(size);
            p.getTextBounds(s, 0, s.length(), b);
            g.drawText(s, x, top - b.top, p);
            return b.height();
        }

        void small(String s, float x, float base, float size, float maxW, int colour, Paint.Align align) {
            p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
            p.setTextAlign(align);
            p.setColor(colour);
            p.setTextSize(size);
            float wide = p.measureText(s);
            if (wide > maxW) p.setTextSize(size * maxW / wide);
            g.drawText(s, x, base, p);
        }

        void ring(float cx, float cy, float size) {
            float t = Math.max(5, size * 0.115f), q = size / 2 - t / 2;
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(t);
            p.setStrokeCap(Paint.Cap.ROUND);
            p.setColor(fade(CREAM, 0.16f));
            g.drawCircle(cx, cy, q, p);
            if (n.part() > 0) {
                p.setColor(n.accent);
                g.drawArc(new RectF(cx - q, cy - q, cx + q, cy + q), -90, 360 * n.part(), false, p);
            }
            p.setStyle(Paint.Style.FILL);
            float in = size * 0.36f;
            if (n.allDone()) {
                tick(cx, cy, size * 0.2f, n.accent);
            } else {
                String s = n.fresh ? n.done + "/" + n.total : "+";
                mega(s, cx, cy - in * 0.42f, size * 0.56f, in * 0.84f, CREAM, Paint.Align.CENTER);
            }
        }

        void tick(float cx, float cy, float s, int colour) {
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(s * 0.36f);
            p.setStrokeJoin(Paint.Join.ROUND);
            p.setStrokeCap(Paint.Cap.ROUND);
            p.setColor(colour);
            Path t = new Path();
            t.moveTo(cx - s, cy + s * 0.05f);
            t.lineTo(cx - s * 0.25f, cy + s * 0.75f);
            t.lineTo(cx + s, cy - s * 0.7f);
            g.drawPath(t, p);
            p.setStyle(Paint.Style.FILL);
        }

        /** Him, his boots on `floor`. Whole multiples of his own pixels where there is room, so he stays crisp. */
        void him(int act, float cx, float floor, float height) {
            float s = height / 34f;
            float wide = CELL_W * s, tall = CELL_H * s;
            Paint q = new Paint();
            q.setFilterBitmap(false);
            Rect from = new Rect(act * CELL_W, n.outfit * CELL_H, (act + 1) * CELL_W, (n.outfit + 1) * CELL_H);
            // Two of his 36 rows are below the ground.
            g.drawBitmap(sheet, from, new RectF(cx - wide / 2, floor - tall + 2 * s, cx + wide / 2, floor + 2 * s), q);
        }

        int mood() {
            if (n.allDone()) return CHEER;
            if (hour < 5 || hour >= 22) return SLEEP;
            return n.done == 0 ? WAVE : hour < 12 ? WATER : IDLE;
        }

        String left() {
            if (!n.fresh) return "New day";
            if (n.total == 0) return "Day off";
            return n.allDone() ? "All done" : n.left() + " left";
        }

        String inARow() { return n.run > 0 ? n.run + (n.run == 1 ? " day in a row" : " days in a row") : "Tick one to begin a run"; }

        /* ----- the widgets ----- */

        void waiting() {
            if (h < 90) { // too low for him above the words
                boolean beside = w >= 170;
                him(WAVE, beside ? 16 + h * 0.4f : w / 2, h * 0.88f, Math.min(h * 0.76f, w * 0.76f));
                if (beside) small("Open Steady", 32 + h * 0.8f, h / 2 + 5, 15, w - h * 0.8f - 48, CREAM, Paint.Align.LEFT);
                return;
            }
            float t = Math.min(h * 0.62f, w * 0.7f);
            him(WAVE, w / 2, h * 0.5f + t * 0.4f, t);
            small("Open Steady", w / 2, h - Math.max(12, h * 0.1f), Math.min(15, h * 0.13f), w - 20, CREAM, Paint.Align.CENTER);
        }

        void today() {
            float pad = 16;
            if (w < 175 || h < 90) {
                if (w >= 175) { // one row high: a ring and a line
                    float q = h - 2 * Math.min(pad, h * 0.16f);
                    ring(pad + q / 2, h / 2, q);
                    mega(left(), pad * 2 + q, h * 0.27f, w - pad * 3 - q, h * 0.3f, n.accent, Paint.Align.LEFT);
                    small(inARow(), pad * 2 + q, h * 0.79f, Math.min(13, h * 0.2f), w - pad * 3 - q, fade(CREAM, 0.76f), Paint.Align.LEFT);
                    return;
                }
                boolean label = h >= w * 0.92f && h > 96;
                float q = Math.min(w, h - (label ? 22 : 0)) - 24;
                float cy = label ? (h - 20) / 2 : h / 2;
                ring(w / 2, cy, q);
                if (label) small(n.allDone() ? "All done" : n.fresh ? "today" : "New day", w / 2, h - 13, 13, w - 20, fade(CREAM, 0.76f), Paint.Align.CENTER);
                return;
            }
            if (h < 175) { // wide: ring, words, and him if there is room
                float q = h - pad * 2;
                boolean room = w >= 290;
                q = Math.min(q, w * (room ? 0.31f : 0.42f));
                ring(pad + q / 2, h / 2, q);
                float x = pad * 2 + q, hisW = room ? Math.min(h * 0.86f, w * 0.25f) : 0;
                float tw = w - x - pad - hisW;
                float took = mega(left(), x, h * 0.26f, tw, h * 0.28f, n.accent, Paint.Align.LEFT);
                small(inARow(), x, h * 0.26f + took + 24, 14, tw, fade(CREAM, 0.8f), Paint.Align.LEFT);
                if (room) him(mood(), w - pad - hisW / 2, h, hisW);
                return;
            }
            // large: the headline, him, and the week underneath
            float foot = Math.min(h * 0.42f, 130), top = h - foot;
            float his = Math.min(top * 0.9f, w * 0.44f);
            boolean both = w >= 220;
            float tw = both ? w - pad * 2 - his * 0.96f : w - pad * 2;
            float took = mega(left(), pad, pad + 4, tw, top * (both ? 0.4f : 0.36f), n.accent, Paint.Align.LEFT);
            small(inARow(), pad, pad + 4 + took + 24, 15, tw, fade(CREAM, 0.84f), Paint.Align.LEFT);
            if (n.fresh && n.total > 0) small(n.done + " of " + n.total + " today", pad, pad + 4 + took + 45, 15, tw, fade(CREAM, 0.84f), Paint.Align.LEFT);
            if (both) him(mood(), w - pad - his * 0.5f, top, his);
            p.setColor(CREAM);
            Path deck = new Path();
            deck.addRoundRect(new RectF(0, top, w, h), new float[] { 22, 22, 22, 22, r, r, r, r }, Path.Direction.CW);
            g.drawPath(deck, p);
            week(pad, top + 14, w - pad * 2, foot - 26, INK, false);
        }

        /** Seven pills, filled as far as each day was kept. */
        void week(float x, float y, float ww, float hh, int ink, boolean title) {
            String[] names = { "S", "M", "T", "W", "T", "F", "S" };
            int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK) - 1;
            int kept = 0, due = 0;
            for (int i = 0; i < 7; i++) if (n.day(i) >= 0) { due++; kept += n.day(i); }
            if (title && hh > 84) {
                float th = Math.min(hh * 0.26f, 46);
                float took = mega(due == 0 ? "0%" : Math.round((float) kept / due) + "%", x, y, ww * 0.55f, th, ink, Paint.Align.LEFT);
                small(ww > 190 ? "of the last seven days" : "7 days", x + ww, y + took, Math.max(11, Math.min(13, ww * 0.075f)), ww * 0.52f, fade(ink, 0.7f), Paint.Align.RIGHT);
                y += took + 12; hh -= took + 12;
            }
            boolean letters = hh > 44;
            float lh = letters ? 17 : 0, gap = Math.min(10, ww * 0.03f), bw = (ww - gap * 6) / 7, bh = hh - lh;
            float q = Math.min(bw / 2, 12);
            for (int i = 0; i < 7; i++) {
                int v = n.day(6 - i);
                float bx = x + i * (bw + gap);
                RectF box = new RectF(bx, y, bx + bw, y + bh);
                p.setColor(fade(ink, v < 0 ? 0.06f : 0.13f));
                g.drawRoundRect(box, q, q, p);
                if (v > 0) {
                    g.save();
                    Path c = new Path();
                    c.addRoundRect(box, q, q, Path.Direction.CW);
                    g.clipPath(c);
                    p.setColor(i == 6 ? readable(n.accent) : ink);
                    float ft = Math.max(q, bh * v / 100f);
                    g.drawRoundRect(new RectF(bx, y + bh - ft, bx + bw, y + bh), q, q, p);
                    g.restore();
                }
                if (letters) small(names[(dow + i + 1) % 7], bx + bw / 2, y + hh, 12.5f, bw + gap, i == 6 ? ink : fade(ink, 0.66f), Paint.Align.CENTER);
            }
        }

        /** Weeks as columns, a square for each day, brighter the more of it was kept. */
        void month() {
            float pad = 16, top = pad;
            if (h > 150) {
                float took = mega(n.best > 1 ? "Best run " + n.best : "Your days", pad, pad, w < 220 ? w - pad * 2 : w * 0.62f, Math.min(28, h * 0.13f), n.accent, Paint.Align.LEFT);
                if (w >= 220) small(left(), w - pad, pad + took, 13, w * 0.3f, fade(CREAM, 0.8f), Paint.Align.RIGHT);
                top += took + 13;
            }
            float gh = h - top - pad, gap = Math.max(2, gh * 0.022f), cell = (gh - gap * 6) / 7;
            int cols = Math.max(1, (int) ((w - pad * 2 + gap) / (cell + gap)));
            cols = Math.min(cols, 26); // the note holds half a year
            // Squares grow a little sideways so the last column ends on the margin.
            float cw = (w - pad * 2 - gap * (cols - 1)) / cols, q = Math.min(cell, cw) * 0.3f;
            int dow = (Calendar.getInstance().get(Calendar.DAY_OF_WEEK) + 5) % 7; // Monday first
            for (int col = 0; col < cols; col++) {
                for (int row = 0; row < 7; row++) {
                    int back = (cols - 1 - col) * 7 + dow - row;
                    if (back < 0) continue;
                    int v = n.day(back);
                    float cx = pad + col * (cw + gap), cy = top + row * (cell + gap);
                    RectF box = new RectF(cx, cy, cx + cw, cy + cell);
                    p.setColor(v <= 0 ? fade(CREAM, v < 0 ? 0.05f : 0.13f) : mix(DECK, n.accent, 0.28f + 0.72f * v / 100f));
                    g.drawRoundRect(box, q, q, p);
                    if (back == 0) {
                        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.6f); p.setColor(CREAM);
                        g.drawRoundRect(box, q, q, p);
                        p.setStyle(Paint.Style.FILL);
                    }
                }
            }
        }

        void run() {
            float pad = Math.min(16, Math.min(w, h) * 0.13f);
            String s = String.valueOf(n.run);
            if (h < 90 && w > h * 1.7f) { // one row high
                p.setTypeface(display);
                if (w < 170) {
                    float nh = h - pad * 2;
                    mega(s, w / 2, pad, w - pad * 2, nh, INK, Paint.Align.CENTER);
                    return;
                }
                float nw = Math.min(w * 0.36f, (h - pad * 2) * 0.62f * s.length());
                mega(s, pad, pad, nw, h - pad * 2, INK, Paint.Align.LEFT);
                small(n.run == 1 ? "day in a row" : "days in a row", pad + nw + 14, h / 2 + 5, 15, w - nw - pad * 2 - 14, INK, Paint.Align.LEFT);
                return;
            }
            boolean him = w >= 200;
            float his = him ? Math.min(h * 0.82f, w * 0.46f) : 0, tw = w - pad * 2 - his;
            boolean words = h >= 90;
            float took = mega(s, him ? pad : w / 2, pad + 2, tw, h - pad * 2 - (words ? 26 : 0) - (h > 170 ? 20 : 0), INK, him ? Paint.Align.LEFT : Paint.Align.CENTER);
            if (words) {
                float base = Math.min(h - pad - (h > 170 ? 20 : 0), pad + took + 24);
                small(n.run == 1 ? "day in a row" : "days in a row", him ? pad : w / 2, base, 15, tw, INK, him ? Paint.Align.LEFT : Paint.Align.CENTER);
                if (h > 170) small("Best so far: " + n.best, him ? pad : w / 2, base + 20, 13, tw, fade(INK, 0.76f), him ? Paint.Align.LEFT : Paint.Align.CENTER);
            }
            if (him) him(n.run > 0 ? CHEER : WAVE, w - pad - his * 0.5f, h, his);
        }

        /** Him, outside, in whatever light there is. */
        void shappo(Path clip) {
            boolean night = hour < 5 || hour >= 20;
            int sky = night ? 0xFF22304F : hour < 9 ? 0xFFFFE0A6 : hour < 17 ? 0xFFBFE0F7 : 0xFFFFC7AE;
            int grass = night ? 0xFF1F3A2A : 0xFF8FB36A, ink = night ? CREAM : INK;
            ground(clip, sky);
            float land = Math.max(10, h * 0.17f);
            g.save();
            g.clipPath(clip);
            boolean wide = w > h * 1.45f && w > 170;
            boolean words = wide || h > 130;
            float sun = Math.min(w, h) * (wide ? 0.13f : 0.11f);
            if (night) {
                p.setColor(0xFFF6F1CF);
                g.drawCircle(w - sun * 2, sun * 2, sun, p);
                p.setColor(sky);
                g.drawCircle(w - sun * 1.55f, sun * 1.7f, sun * 0.85f, p);
                p.setColor(fade(CREAM, 0.8f));
                for (int i = 0; i < 12; i++) {
                    float sx = (i * 61 + 17) % w, sy = (i * 37 + 11) % (h * 0.5f);
                    if (words && sx < w * 0.6f && sy > h * 0.03f && sy < h * (wide ? 0.72f : 0.24f)) continue; // not through the words
                    g.drawRect(sx, sy, sx + 2, sy + 2, p);
                }
            } else {
                p.setColor(0xFFFFD24A);
                g.drawCircle(w - sun * 2, sun * 2, sun, p);
            }
            p.setColor(grass);
            Path hill = new Path();
            hill.moveTo(0, h - land * 0.8f);
            hill.quadTo(w * 0.5f, h - land * 1.35f, w, h - land * 0.8f);
            hill.lineTo(w, h);
            hill.lineTo(0, h);
            hill.close();
            g.drawPath(hill, p);
            g.restore();
            float his = Math.min(wide ? h * 0.84f : (words ? h * 0.6f : h * 0.82f), wide ? w * 0.42f : w * 0.82f);
            him(n.known ? mood() : WAVE, wide ? w - his * 0.62f - 6 : w / 2, h - land * 0.72f, his);
            if (!words) return;
            String s = n.known ? left() : "Open me";
            if (wide) {
                float tw = w - his * 1.16f - 28;
                float took = mega(s, 16, h * 0.2f, tw, h * 0.3f, ink, Paint.Align.LEFT);
                small(n.known ? inARow() : "I keep your days", 16, h * 0.2f + took + 22, 14, tw, fade(ink, 0.86f), Paint.Align.LEFT);
            } else {
                mega(s, 14, 15, w - sun * 3 - 24, h * 0.15f, ink, Paint.Align.LEFT);
            }
        }
    }

    private static int fade(int c, float a) { return (c & 0xFFFFFF) | (Math.round(255 * a) << 24); }

    private static int mix(int a, int b, float t) {
        return Color.rgb(
            Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * t),
            Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * t),
            Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t));
    }

    /** The accent, darkened until it can be told from cream. */
    private static int readable(int accent) { return mix(accent, INK, 0.34f); }
}
