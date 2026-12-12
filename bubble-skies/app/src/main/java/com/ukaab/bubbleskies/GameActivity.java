package com.ukaab.bubbleskies;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.res.AssetManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.IOException;

/**
 * Full-screen, offline host for the game. Every asset is served out of the APK
 * under a synthetic HTTPS origin so that ES modules and DOM storage behave as
 * they do on the web. The app declares no internet permission.
 */
public final class GameActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private WebView game;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        FrameLayout root = new FrameLayout(this);
        game = new WebView(this);
        game.setBackgroundColor(getColor(R.color.sky));
        game.setOverScrollMode(View.OVER_SCROLL_NEVER);
        game.setOnLongClickListener(v -> true);
        game.setHapticFeedbackEnabled(false);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportMultipleWindows(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        game.setWebViewClient(new GameAssets(getAssets()));
        hideSystemBars(getWindow());

        // Keep tap targets out of camera cutouts on edge-to-edge displays.
        if (Build.VERSION.SDK_INT >= 28) InsetsGuard.apply(root);

        root.addView(game);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) BackGuard.register(this);
        game.loadUrl(ORIGIN + "index.html");
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars(getWindow());
    }

    @SuppressWarnings("deprecation")
    private static void hideSystemBars(Window window) {
        if (Build.VERSION.SDK_INT >= 30) BarsGuard.hide(window);
        else window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    /** Pauses, closes a submenu, or leaves the app when the page says it is done. */
    void handleBack() {
        game.evaluateJavascript("window.bubbleSkiesBack ? String(window.bubbleSkiesBack()) : ''",
                handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    @Override
    protected void onPause() {
        game.evaluateJavascript("window.dispatchEvent(new Event('gamepause'))", null);
        game.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        game.onResume();
    }

    @Override
    protected void onDestroy() {
        ((FrameLayout) game.getParent()).removeView(game);
        game.destroy();
        super.onDestroy();
    }

    // A synthetic same-origin HTTPS site allows modules and persistent storage
    // without granting filesystem access; everything else becomes a 404.
    private static final class GameAssets extends WebViewClient {
        private final AssetManager assets;

        GameAssets(AssetManager assets) {
            this.assets = assets;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true; // There is nowhere to navigate: the game is one page.
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (url.startsWith(ORIGIN) && !url.contains("..")) {
                String path = url.substring(ORIGIN.length()).replaceAll("[?#].*$", "");
                try {
                    return new WebResourceResponse(typeOf(path), null, assets.open(path));
                } catch (IOException ignored) {
                    // Missing assets must never fall through to the network.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, null);
        }

        private static String typeOf(String path) {
            if (path.endsWith(".html")) return "text/html";
            if (path.endsWith(".js")) return "text/javascript";
            if (path.endsWith(".css")) return "text/css";
            if (path.endsWith(".webp")) return "image/webp";
            if (path.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }

    // New platform APIs sit in their own classes so older verifiers never load
    // them; each is only touched behind a build-version check.
    @TargetApi(28)
    private static final class InsetsGuard {
        static void apply(View root) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout == null) v.setPadding(0, 0, 0, 0);
                else v.setPadding(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(),
                        cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
                return insets.consumeDisplayCutout();
            });
        }
    }

    @TargetApi(30)
    private static final class BarsGuard {
        static void hide(Window window) {
            WindowInsetsController bars = window.getInsetsController();
            if (bars != null) {
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsets.Type.systemBars());
            }
        }
    }

    @TargetApi(33)
    private static final class BackGuard {
        static void register(Activity activity) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    ((GameActivity) activity)::handleBack);
        }
    }
}
