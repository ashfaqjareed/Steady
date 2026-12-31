package com.steady.habits;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.ServerPath;
import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(UpdatesPlugin.class);
        // Run the newest version that is known to start, or the one inside the app.
        File newer = new Updater(this).start();
        if (newer != null) bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, newer.getPath()));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Keep habits out of the recent-apps picture. Before Android 13 the only
        // way to do that also blocks screenshots, which is the safer side to err on.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        // Another app must not draw over the keypad to steal a tap.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getWindow().setHideOverlayWindows(true);
        } else {
            if (getBridge() != null) getBridge().getWebView().setFilterTouchesWhenObscured(true);
        }
    }

    /** Leaving the app is when somebody can next see the widget, so redraw it then. */
    @Override
    public void onStop() {
        super.onStop();
        Widgets.refresh(this);
    }
}
