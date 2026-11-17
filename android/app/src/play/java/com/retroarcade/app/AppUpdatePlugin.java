package com.retroarcade.app;

import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * Google Play in-app updates (Play build only; src/systems/AppUpdate.ts is
 * the JS side). check() reports whether Play has a newer version; start()
 * opens Play's own full-screen update. Every method resolves: no update,
 * no Play Store, or a sideloaded build all just report "not available".
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String TAG = "RetroArcadeUpdate";
    private static final int REQUEST_UPDATE = 9101;
    private AppUpdateManager manager;
    private AppUpdateInfo lastInfo;

    @Override
    public void load() {
        manager = AppUpdateManagerFactory.create(getContext());
    }

    @PluginMethod
    public void check(PluginCall call) {
        manager.getAppUpdateInfo().addOnCompleteListener(task -> {
            JSObject ret = new JSObject();
            ret.put("available", false);
            ret.put("inProgress", false);
            if (task.isSuccessful()) {
                AppUpdateInfo info = task.getResult();
                lastInfo = info;
                int availability = info.updateAvailability();
                ret.put("available", availability == UpdateAvailability.UPDATE_AVAILABLE
                        && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
                ret.put("inProgress", availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS);
                ret.put("versionCode", info.availableVersionCode());
            } else {
                Log.i(TAG, "check: " + task.getException());
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        JSObject ret = new JSObject();
        if (lastInfo == null) {
            ret.put("started", false);
            call.resolve(ret);
            return;
        }
        boolean started = false;
        try {
            started = manager.startUpdateFlowForResult(
                    lastInfo,
                    getActivity(),
                    AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE),
                    REQUEST_UPDATE);
        } catch (Exception e) {
            Log.w(TAG, "start: " + e);
        }
        ret.put("started", started);
        call.resolve(ret);
    }
}
