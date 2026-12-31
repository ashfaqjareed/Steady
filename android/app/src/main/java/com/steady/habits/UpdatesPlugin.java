package com.steady.habits;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * What the screens may ask of the updater. They can say "check", "fetch" and "start",
 * but never where from or what: addresses and fingerprints stay on this side.
 */
@CapacitorPlugin(name = "Updates")
public class UpdatesPlugin extends Plugin {

    /** How long a new version has to put its first screen up, counted while it is in front. */
    private static final int PATIENCE = 25;

    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private Updater updater;
    private volatile JSONObject note;
    private int waited;
    private boolean front = true;

    @Override
    public void load() {
        updater = new Updater(getContext());
        if (updater.onTrial()) watch();
    }

    @Override protected void handleOnPause() { front = false; }
    @Override protected void handleOnResume() { front = true; }
    @Override protected void handleOnDestroy() { main.removeCallbacksAndMessages(null); work.shutdown(); }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!updater.onTrial()) return;
            if (front && ++waited >= PATIENCE) { show(updater.reject()); return; }
            main.postDelayed(this, 1000);
        }
    };

    private void watch() {
        waited = 0;
        // Only this timer. Clearing everything would also drop the order to open the new version.
        main.removeCallbacks(tick);
        main.postDelayed(tick, 1000);
    }

    private void show(File folder) {
        main.post(() -> {
            if (folder == null) getBridge().setServerAssetPath("public");
            else getBridge().setServerBasePath(folder.getPath());
        });
    }

    @PluginMethod
    public void ready(PluginCall call) {
        updater.accept();
        JSObject o = new JSObject();
        o.put("native", updater.nativeCode());
        o.put("web", updater.webCode());
        o.put("putBack", updater.takeNews());
        o.put("store", "com.android.vending".equals(installer()));
        call.resolve(o);
    }

    @PluginMethod
    public void check(PluginCall call) {
        run(call, () -> {
            note = updater.check();
            return new JSObject().put("payload", note.toString());
        });
    }

    @PluginMethod
    public void fetch(PluginCall call) {
        boolean app = "apk".equals(call.getString("kind"));
        run(call, () -> {
            if (note == null) note = updater.check();
            Updater.Progress p = (done) -> notifyListeners("progress", new JSObject().put("done", done));
            if (app) updater.downloadApk(note, p); else updater.downloadWeb(note, p);
            return new JSObject();
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        run(call, () -> {
            File f = updater.apply(note.getJSONObject("web").getInt("code"));
            main.post(this::watch);
            show(f);
            return new JSObject();
        });
    }

    /** Hands the checked app to Android, which asks the person and does the installing. */
    @PluginMethod
    public void install(PluginCall call) {
        run(call, () -> {
            File f = updater.apk();
            if (!f.isFile()) throw new IllegalStateException("nothing to install");
            boolean allowed = getContext().getPackageManager().canRequestPackageInstalls();
            if (allowed) {
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            }
            return new JSObject().put("allowed", allowed);
        });
    }

    @PluginMethod
    public void openInstallSetting(PluginCall call) {
        run(call, () -> {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())));
            return new JSObject();
        });
    }

    /** Offers to put one of the widgets on the home screen, where the launcher allows it. */
    @PluginMethod
    public void pin(PluginCall call) {
        run(call, () -> {
            Class<?> kind = Widgets.byName(call.getString("widget", ""));
            AppWidgetManager m = AppWidgetManager.getInstance(getContext());
            boolean ok = kind != null && m.isRequestPinAppWidgetSupported()
                    && m.requestPinAppWidget(new ComponentName(getContext(), kind), null, null);
            return new JSObject().put("ok", ok);
        });
    }

    private String installer() {
        try {
            String me = getContext().getPackageName();
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getContext().getPackageManager().getInstallSourceInfo(me).getInstallingPackageName()
                    : getContext().getPackageManager().getInstallerPackageName(me);
        } catch (Exception e) {
            return null;
        }
    }

    private interface Job { JSObject go() throws Exception; }

    private void run(PluginCall call, Job job) {
        work.execute(() -> {
            try { call.resolve(job.go()); } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }
}
