package com.cinephile.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.Logger;
import java.io.ByteArrayInputStream;

/**
 * Keeps embedded players from hijacking the app:
 * - The app never navigates its top-level page away from itself, so any such navigation
 *   (ad redirects, popunders opened in place) is dropped instead of opening a browser.
 * - Requests to well-known ad / tracking networks get an empty response.
 * Navigation inside iframes is left alone; players hop between several domains.
 */
public class GuardedWebViewClient extends BridgeWebViewClient {

    private static final String TAG = "Guard";
    private static final String APP_HOST = "localhost";

    private static final String[] BLOCKED_DOMAINS = {
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adnxs.com",
        "histats.com", "yadro.ru", "popads.net", "popcash.net", "propellerads.com",
        "exoclick.com", "juicyads.com", "trafficjunky.net", "hilltopads.net", "clickadu.com",
    };

    private static final String[] BLOCKED_HOST_TOKENS = {
        "adsterra", "monetag", "highrevenuegate", "popunder", "1xbet", "bet365",
    };

    public GuardedWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() && url != null && !APP_HOST.equalsIgnoreCase(url.getHost())) {
            Logger.info(TAG, "Blocked top-level navigation: " + url);
            return true;
        }
        if (!request.isForMainFrame()) return false;
        return super.shouldOverrideUrlLoading(view, request);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String host = url != null && url.getHost() != null ? url.getHost().toLowerCase() : "";
        if (!host.isEmpty() && isBlocked(host)) {
            return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
        }
        return super.shouldInterceptRequest(view, request);
    }

    private static boolean isBlocked(String host) {
        for (String d : BLOCKED_DOMAINS) {
            if (host.equals(d) || host.endsWith("." + d)) return true;
        }
        for (String token : BLOCKED_HOST_TOKENS) {
            if (host.contains(token)) return true;
        }
        return false;
    }
}
