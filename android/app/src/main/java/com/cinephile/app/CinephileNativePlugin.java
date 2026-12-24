package com.cinephile.app;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and Android:
 * - getDeviceInfo: is this an Android TV / Google TV device
 * - setKeepAwake: keep the screen on while the player is open
 * - setRemoteMode / engagePlayer: route the TV remote into the embedded player (see MainActivity)
 * - setPlayerControls: send every remote key to the page, which moves through the player's buttons
 * Emits "remoteKey" events for remote buttons the page handles.
 */
@CapacitorPlugin(name = "CinephileNative")
public class CinephileNativePlugin extends Plugin {

    static boolean isTvDevice(Context context) {
        UiModeManager uiMode = (UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        return (uiMode != null && uiMode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
            || context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
    }

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        boolean isTv = isTvDevice(getContext());
        if (isTv) {
            // Remote key presses only reach the page while the WebView holds focus
            getActivity().runOnUiThread(() -> getBridge().getWebView().requestFocus());
        }
        JSObject ret = new JSObject();
        ret.put("isTv", isTv);
        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (enabled) {
                getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            call.resolve();
        });
    }

    /** x / y: the player's centre in WebView pixels. */
    @PluginMethod
    public void setRemoteMode(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        final float x = call.getFloat("x", 0f);
        final float y = call.getFloat("y", 0f);
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).setRemoteMode(enabled, x, y);
            }
            call.resolve();
        });
    }

    /** Gives the player keyboard focus (a tap on it) so remote keys reach its shortcuts. */
    @PluginMethod
    public void engagePlayer(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).engagePlayer();
            }
            call.resolve();
        });
    }

    /** While on, directions and OK are reported to the page instead of playing or seeking. */
    @PluginMethod
    public void setPlayerControls(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).setPlayerControls(enabled);
            }
            call.resolve();
        });
    }

    void emitRemoteKey(String key) {
        JSObject data = new JSObject();
        data.put("key", key);
        notifyListeners("remoteKey", data);
    }
}
