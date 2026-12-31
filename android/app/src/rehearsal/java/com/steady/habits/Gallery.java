package com.steady.habits;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Calendar;

/** Draws every widget at many sizes into files, so they can be looked at and used as previews. */
public class Gallery extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String[] kinds = { "today", "week", "month", "run", "shappo" };
        int[][] sizes = { { 60, 60 }, { 110, 50 }, { 160, 160 }, { 250, 110 }, { 340, 75 }, { 340, 160 }, { 340, 340 }, { 160, 330 }, { 700, 300 } };
        File dir = new File(c.getFilesDir(), "gallery");
        dir.mkdirs();
        String raw = i.getStringExtra("note"), tag = i.getStringExtra("tag");
        try {
            for (int k = 0; k < kinds.length; k++) {
                for (int[] s : sizes) {
                    Bitmap b = Widgets.picture(c, k, Widgets.Note.parse(raw, Calendar.getInstance()), s[0], s[1]);
                    try (FileOutputStream o = new FileOutputStream(new File(dir, tag + "-" + kinds[k] + "-" + s[0] + "x" + s[1] + ".png"))) {
                        b.compress(Bitmap.CompressFormat.PNG, 100, o);
                    }
                }
            }
            new File(dir, tag + ".done").createNewFile();
        } catch (Exception e) {
            android.util.Log.e("Gallery", "failed", e);
        }
    }
}
