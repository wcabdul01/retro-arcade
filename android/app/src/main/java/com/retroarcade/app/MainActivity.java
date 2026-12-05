package com.retroarcade.app;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Must run before super.onCreate() -- Capacitor builds its plugin
        // registry during Bridge init, which happens inside onCreate().
        registerOptionalPlugins();
        // One BillingPlugin per store (src/play or src/huawei), always compiled in.
        registerPlugin(BillingPlugin.class);
        super.onCreate(savedInstanceState);
        // Tell the web side the real Android API level (platform/deviceTier.ts
        // uses it on the next launch to pick the lighter drawing mode on
        // Android 13 and older). Written after each page load.
        bridge.addWebViewListener(new com.getcapacitor.WebViewListener() {
            @Override
            public void onPageLoaded(android.webkit.WebView webView) {
                webView.evaluateJavascript(
                    "(function(){try{localStorage.setItem('ra-android-sdk','" + android.os.Build.VERSION.SDK_INT
                        + "');return localStorage.getItem('ra-android-sdk')}catch(e){return 'failed'}})()",
                    value -> android.util.Log.i("RetroArcade", "android sdk stored for the web side: " + value));
            }
        });
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
    }

    /**
     * LevelPlayPlugin is only compiled in when android/levelplay.properties has
     * an app key, and PlayGamesPlugin only when a Play Games project ID is set
     * (see app/build.gradle), so they're looked up by name. When one is
     * missing the JS side gets "not implemented" and treats that as ads /
     * cloud save unavailable.
     */
    @SuppressWarnings("unchecked")
    private void registerOptionalPlugins() {
        try {
            registerPlugin((Class<? extends Plugin>) Class.forName("com.retroarcade.app.LevelPlayPlugin"));
        } catch (ClassNotFoundException ignored) {
            // Ad-free build.
        }
        // In-app update prompt: Play build only (src/play).
        try {
            registerPlugin((Class<? extends Plugin>) Class.forName("com.retroarcade.app.AppUpdatePlugin"));
        } catch (ClassNotFoundException ignored) {
            // Huawei build: AppGallery handles updates itself.
        }
        // Cloud save: only in the Play build once a Play Games project ID is set.
        try {
            registerPlugin((Class<? extends Plugin>) Class.forName("com.retroarcade.app.PlayGamesPlugin"));
        } catch (ClassNotFoundException ignored) {
            // Device-only saves.
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
        }
    }

    private void hideSystemBars() {
        Window window = getWindow();

        // Draw into the camera cut-out too (see values-v28/styles.xml).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attrs = window.getAttributes();
            attrs.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attrs);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            );
        }
    }
}
