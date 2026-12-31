package com.steady.habits;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.util.Base64;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

/**
 * Fetches new versions of Steady, and trusts none of them until it has proof.
 *
 * Whoever controls the website could otherwise put code in front of an open vault.
 * So the website is treated as a stranger: it hands over a small signed note, the
 * signature is checked against the key built into this app, and everything that is
 * then downloaded has to match the size and fingerprint written in that note.
 *
 * A new version is on trial until its first screen says it is up. If it never does,
 * the version before it comes back and the bad one is not offered again.
 */
final class Updater {

    private static final String STORE = "SteadyUpdates";
    private static final int MAX_NOTE = 64 * 1024;
    private static final long MAX_WEB = 30L << 20, MAX_WEB_OPEN = 60L << 20, MAX_APK = 80L << 20;
    private static final int MAX_FILES = 2000;

    interface Progress { void at(double done); }

    private final Context context;
    private final SharedPreferences store;

    Updater(Context context) {
        this.context = context.getApplicationContext();
        this.store = this.context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    /* ---------- which version runs ---------- */

    /** The version of the installed app itself. */
    int nativeCode() {
        try {
            PackageInfo p = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return (int) PackageInfoCompat.getLongVersionCode(p);
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    /** The version on screen: the last good download, or what came inside the app. */
    int webCode() {
        int trial = store.getInt("trial", 0);
        return Math.max(trial > 0 ? trial : store.getInt("good", 0), nativeCode());
    }

    private File root() { return new File(context.getFilesDir(), "ota"); }
    private File folder(int code) { return new File(root(), String.valueOf(code)); }
    File apk() { return new File(new File(context.getCacheDir(), "update"), "steady.apk"); }

    /**
     * Called before the first page loads. Returns the folder to run from, or null for
     * the copy inside the app.
     */
    File start() {
        int installed = nativeCode();
        if (store.getInt("native", 0) != installed) {
            // A new app was installed. It carries the newest screens, so downloads start afresh.
            wipe(root());
            store.edit().putInt("native", installed).remove("good").remove("trial").remove("tries").remove("bad").apply();
        }
        wipe(apk().getParentFile());
        int trial = store.getInt("trial", 0);
        if (trial > 0) {
            int tries = store.getInt("tries", 0);
            if (tries >= 2) reject(); // it was opened twice and never came up
            else store.edit().putInt("tries", tries + 1).commit();
        }
        return current();
    }

    private File current() {
        int trial = store.getInt("trial", 0);
        int code = trial > 0 ? trial : store.getInt("good", 0);
        File f = folder(code);
        return code > nativeCode() && new File(f, "index.html").isFile() ? f : null;
    }

    boolean onTrial() { return store.getInt("trial", 0) > 0; }

    /** The new version put its first screen up, so it is kept and the one before it is removed. */
    void accept() {
        int trial = store.getInt("trial", 0);
        if (trial == 0) return;
        store.edit().putInt("good", trial).remove("trial").remove("tries").commit();
        File[] all = root().listFiles();
        if (all != null) for (File f : all) if (!f.getName().equals(String.valueOf(trial))) wipe(f);
    }

    /** Puts the last good version back. Returns its folder, or null for the copy inside the app. */
    File reject() {
        int trial = store.getInt("trial", 0);
        if (trial > 0) {
            store.edit().putInt("bad", trial).putBoolean("tell", true).remove("trial").remove("tries").commit();
            wipe(folder(trial));
        }
        return current();
    }

    /** True once after a version was put back, so the person can be told. */
    boolean takeNews() {
        boolean tell = store.getBoolean("tell", false);
        if (tell) store.edit().remove("tell").apply();
        return tell;
    }

    /* ---------- the signed note ---------- */

    JSONObject check() throws Exception {
        String first = context.getString(R.string.update_home), moved = store.getString("home", null);
        Exception why = null;
        for (String home : moved == null ? new String[] { first } : new String[] { moved, first }) {
            try { return read(home); } catch (Exception e) { why = e; }
        }
        throw why;
    }

    private JSONObject read(String home) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        fetch(home + "/ota/manifest.json", MAX_NOTE, -1, out, null);
        JSONObject note = verify(out.toString("UTF-8"), context.getString(R.string.update_key));
        if (!context.getPackageName().equals(note.getString("app"))) throw new SecurityException("not for this app");
        // An old note, still properly signed, must not be able to hide a newer one.
        long seq = note.getLong("seq");
        if (seq < store.getLong("seq", 0)) throw new SecurityException("older than one already seen");
        String next = note.optString("home", "");
        SharedPreferences.Editor e = store.edit().putLong("seq", seq);
        if (next.matches("https://[a-z0-9.-]{4,80}")) e.putString("home", next); else e.remove("home");
        e.apply();
        note.put("from", home);
        return note;
    }

    static JSONObject verify(String text, String key) throws Exception {
        JSONObject wrap = new JSONObject(text);
        byte[] body = Base64.decode(wrap.getString("payload"), Base64.DEFAULT);
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.decode(key, Base64.DEFAULT))));
        s.update(body);
        if (!s.verify(Base64.decode(wrap.getString("sig"), Base64.DEFAULT))) throw new SecurityException("bad signature");
        return new JSONObject(new String(body, StandardCharsets.UTF_8));
    }

    /* ---------- new screens, over the air ---------- */

    void downloadWeb(JSONObject note, Progress progress) throws Exception {
        JSONObject web = note.getJSONObject("web");
        int code = web.getInt("code");
        if (code <= webCode()) throw new SecurityException("not newer");
        if (code == store.getInt("bad", 0)) throw new SecurityException("this one did not start before");
        if (web.getInt("minNative") > nativeCode()) throw new SecurityException("needs a newer app");
        File zip = new File(context.getCacheDir(), "web.zip"), to = folder(code), tmp = new File(root(), "new");
        try {
            save(note.getString("from") + "/ota/web.zip", zip, MAX_WEB, web.getLong("size"), web.getString("sha256"), progress);
            wipe(tmp);
            unzip(zip, tmp);
            if (!new File(tmp, "index.html").isFile()) throw new IOException("incomplete");
            wipe(to);
            if (!tmp.renameTo(to)) throw new IOException("could not be put in place");
        } finally {
            zip.delete();
            wipe(tmp);
        }
    }

    /** Puts a downloaded version on trial and returns its folder. */
    File apply(int code) throws IOException {
        File f = folder(code);
        if (code <= webCode() || !new File(f, "index.html").isFile()) throw new IOException("nothing to start");
        // It is being opened right now, which is the first of its two tries.
        store.edit().putInt("trial", code).putInt("tries", 1).commit();
        return f;
    }

    static void unzip(File zip, File into) throws IOException {
        String base = into.getCanonicalPath() + File.separator;
        long total = 0;
        int files = 0;
        byte[] buf = new byte[16384];
        try (ZipInputStream in = new ZipInputStream(new FileInputStream(zip))) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                File out = new File(into, e.getName());
                if (!out.getCanonicalPath().startsWith(base)) throw new SecurityException("a file tried to leave its folder");
                if (++files > MAX_FILES) throw new IOException("too many files");
                if (e.isDirectory()) continue;
                File dir = out.getParentFile();
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no room");
                try (FileOutputStream o = new FileOutputStream(out)) {
                    for (int n; (n = in.read(buf)) > 0; ) {
                        if ((total += n) > MAX_WEB_OPEN) throw new IOException("too large");
                        o.write(buf, 0, n);
                    }
                }
            }
        }
    }

    /* ---------- a whole new app ---------- */

    void downloadApk(JSONObject note, Progress progress) throws Exception {
        JSONObject a = note.getJSONObject("apk");
        if (a.getInt("code") <= nativeCode()) throw new SecurityException("not newer");
        File f = apk();
        f.getParentFile().mkdirs();
        try {
            save(note.getString("from") + "/download/steady.apk", f, MAX_APK, a.getLong("size"), a.getString("sha256"), progress);
            PackageInfo p = context.getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            if (p == null || !context.getPackageName().equals(p.packageName) || PackageInfoCompat.getLongVersionCode(p) <= nativeCode()) {
                throw new SecurityException("not Steady");
            }
        } catch (Exception e) {
            f.delete();
            throw e;
        }
    }

    /* ---------- plumbing ---------- */

    private void save(String url, File to, long max, long size, String sha, Progress progress) throws Exception {
        if (size <= 0 || size > max) throw new IOException("wrong size");
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (FileOutputStream file = new FileOutputStream(to)) {
            fetch(url, max, size, new java.security.DigestOutputStream(file, md), progress);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format("%02x", b));
        if (!hex.toString().equals(sha)) throw new SecurityException("not what was signed");
    }

    private void fetch(String url, long max, long size, java.io.OutputStream out, Progress progress) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12_000);
            c.setReadTimeout(20_000);
            c.setUseCaches(false);
            // The usual value names the phone's model. Nobody needs that to hand over a file.
            c.setRequestProperty("User-Agent", "Steady");
            if (c.getResponseCode() != 200) throw new IOException("the site answered " + c.getResponseCode());
            byte[] buf = new byte[16384];
            long got = 0, told = 0;
            try (InputStream in = c.getInputStream()) {
                for (int n; (n = in.read(buf)) > 0; ) {
                    if ((got += n) > (size > 0 ? size : max)) throw new IOException("larger than it said");
                    out.write(buf, 0, n);
                    if (progress != null && got - told > size / 60) { told = got; progress.at((double) got / size); }
                }
            }
            if (size > 0 && got != size) throw new IOException("cut short");
        } finally {
            c.disconnect();
        }
    }

    private static void wipe(File f) {
        if (f == null || !f.exists()) return;
        File[] in = f.listFiles();
        if (in != null) for (File x : in) wipe(x);
        f.delete();
    }
}
