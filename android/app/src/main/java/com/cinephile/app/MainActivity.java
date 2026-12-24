package com.cinephile.app;

import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.Logger;
import com.getcapacitor.PluginHandle;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public class MainActivity extends BridgeActivity {

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean isTv = false;

    // ---- Player fullscreen (the embedded player's own fullscreen button) ----
    private View customView;
    private android.webkit.WebChromeClient.CustomViewCallback customViewCallback;
    private OnBackPressedCallback fullscreenBack;

    // ---- TV remote -> embedded player ----
    // The player is a cross-origin iframe with its own keyboard shortcuts (space = play/pause,
    // arrows = seek). Keys only reach it once it has focus, which needs a tap inside it.
    private boolean remoteMode = false;
    private boolean engaged = false;
    // The highlight is on the player's own buttons: the page gets every key
    private boolean playerControls = false;
    private float tapX = 0f;
    private float tapY = 0f;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CinephileNativePlugin.class);
        registerPlugin(OtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        isTv = CinephileNativePlugin.isTvDevice(this);

        Bridge bridge = getBridge();
        WebView webView = bridge.getWebView();
        bridge.setWebViewClient(new GuardedWebViewClient(bridge));
        webView.setWebChromeClient(new FullscreenChromeClient(bridge));

        WebSettings settings = webView.getSettings();
        // Ad popups: no new windows, and window.open can't fire on its own
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);

        addPlayerScript(webView);

        // Registered after Capacitor's App plugin, so it wins while fullscreen is showing
        fullscreenBack = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                exitFullscreen();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, fullscreenBack);
    }

    // ------------------------------------------------------------------------------------
    // Fullscreen: Capacitor's chrome client discards the WebView's fullscreen view, so the
    // player's fullscreen button would do nothing. Show it over the activity instead.
    // ------------------------------------------------------------------------------------
    private class FullscreenChromeClient extends BridgeWebChromeClient {
        FullscreenChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (customView != null) {
                callback.onCustomViewHidden();
                return;
            }
            customView = view;
            customViewCallback = callback;
            view.setBackgroundColor(Color.BLACK);
            ((ViewGroup) getWindow().getDecorView()).addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            setPlayerImmersive(true);
            if (!isTv) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            fullscreenBack.setEnabled(true);
            view.requestFocus();
        }

        @Override
        public void onHideCustomView() {
            if (customView == null) return;
            ((ViewGroup) getWindow().getDecorView()).removeView(customView);
            customView = null;
            setPlayerImmersive(false);
            if (!isTv) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            fullscreenBack.setEnabled(false);
            android.webkit.WebChromeClient.CustomViewCallback cb = customViewCallback;
            customViewCallback = null;
            if (cb != null) cb.onCustomViewHidden();
            getBridge().getWebView().requestFocus();
        }
    }

    private void exitFullscreen() {
        android.webkit.WebChromeClient chrome = getBridge().getWebView().getWebChromeClient();
        if (chrome != null) chrome.onHideCustomView();
    }

    private void setPlayerImmersive(boolean enabled) {
        Window window = getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (enabled) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    // ------------------------------------------------------------------------------------
    // TV remote
    // ------------------------------------------------------------------------------------

    /**
     * Adds player-frame.js to embedded frames: it hides text laid over the video and lets the TV
     * remote reach the player's own buttons.
     * The player moves between domains, hence "*"; the script stays idle in every other frame.
     * Without support (very old WebView) the text stays and Down opens the app's menu instead.
     */
    private void addPlayerScript(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        try (InputStream in = getAssets().open("public/player-frame.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            String script = new String(out.toByteArray(), StandardCharsets.UTF_8);
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton("*"));
        } catch (IOException e) {
            Logger.error("Player script missing", e);
        }
    }

    void setPlayerControls(boolean enabled) {
        playerControls = enabled;
    }

    void setRemoteMode(boolean enabled, float x, float y) {
        remoteMode = enabled;
        playerControls = false;
        engaged = false;
        tapX = x;
        tapY = y;
        if (!enabled) getBridge().getWebView().requestFocus();
    }

    /** Taps the player so it takes keyboard focus. A tap also shows its controls. */
    void engagePlayer() {
        if (!remoteMode) return;
        View target = customView != null ? customView : getBridge().getWebView();
        final float x = customView != null ? target.getWidth() / 2f : tapX;
        final float y = customView != null ? target.getHeight() / 2f : tapY;
        final long downTime = SystemClock.uptimeMillis();
        dispatchTouch(target, downTime, downTime, MotionEvent.ACTION_DOWN, x, y);
        handler.postDelayed(
            () -> dispatchTouch(target, downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y), 60);
        engaged = true;
    }

    private static void dispatchTouch(View target, long downTime, long eventTime, int action, float x, float y) {
        MotionEvent event = MotionEvent.obtain(downTime, eventTime, action, x, y, 0);
        event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        target.dispatchTouchEvent(event);
        event.recycle();
    }

    private void sendKey(int keyCode) {
        long now = SystemClock.uptimeMillis();
        super.dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0));
        super.dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0));
    }

    private void emitRemoteKey(String key) {
        PluginHandle handle = getBridge().getPlugin("CinephileNative");
        if (handle != null && handle.getInstance() instanceof CinephileNativePlugin) {
            ((CinephileNativePlugin) handle.getInstance()).emitRemoteKey(key);
        }
    }

    private static String controlKey(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return "ok";
            default: return null;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (!remoteMode) return super.dispatchKeyEvent(event);

        final int code = event.getKeyCode();
        final boolean firstDown = event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0;

        if (playerControls) {
            String key = controlKey(code);
            if (key != null) {
                // Holding a direction keeps moving; holding OK presses once
                if (event.getAction() == KeyEvent.ACTION_DOWN && (firstDown || !"ok".equals(key))) emitRemoteKey(key);
                return true;
            }
        }

        switch (code) {
            // OK / play-pause: focus the player first, then toggle playback with its space shortcut
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                if (firstDown) {
                    if (!engaged) engagePlayer();
                    else sendKey(KeyEvent.KEYCODE_SPACE);
                }
                return true;

            // Left / right (and rewind / fast-forward) seek 10s through the player's arrow shortcuts
            case KeyEvent.KEYCODE_DPAD_LEFT:
            case KeyEvent.KEYCODE_DPAD_RIGHT:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: {
                if (firstDown && !engaged) engagePlayer();
                int mapped = code == KeyEvent.KEYCODE_MEDIA_REWIND ? KeyEvent.KEYCODE_DPAD_LEFT
                    : code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ? KeyEvent.KEYCODE_DPAD_RIGHT
                    : code;
                return super.dispatchKeyEvent(new KeyEvent(event.getDownTime(), event.getEventTime(),
                    event.getAction(), mapped, event.getRepeatCount()));
            }

            // Up opens the app's menu (episodes, details), down the player's own buttons
            case KeyEvent.KEYCODE_DPAD_UP:
                if (firstDown) emitRemoteKey("up");
                return true;
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (firstDown) emitRemoteKey("down");
                return true;
            case KeyEvent.KEYCODE_MENU:
                if (firstDown) emitRemoteKey("menu");
                return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                if (firstDown) emitRemoteKey("next");
                return true;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                if (firstDown) emitRemoteKey("previous");
                return true;
            default:
                return super.dispatchKeyEvent(event);
        }
    }
}
