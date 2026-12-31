package com.steady.habits;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/**
 * One class per widget, because that is how Android lists them. The drawing is in
 * Widgets. This one, "Today", keeps its old name so widgets already on somebody's
 * home screen stay where they are.
 */
public class SteadyWidget extends AppWidgetProvider {

    int kind() { return Widgets.TODAY; }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        Widgets.Note note = Widgets.Note.read(c);
        for (int id : ids) Widgets.draw(c, m, id, kind(), note);
    }

    /** It was resized, so it is drawn again for its new shape. */
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) {
        Widgets.draw(c, m, id, kind(), Widgets.Note.read(c));
    }

    public static class Week extends SteadyWidget { @Override int kind() { return Widgets.WEEK; } }
    public static class Month extends SteadyWidget { @Override int kind() { return Widgets.MONTH; } }
    public static class Run extends SteadyWidget { @Override int kind() { return Widgets.RUN; } }
    public static class Shappo extends SteadyWidget { @Override int kind() { return Widgets.SHAPPO; } }
}
