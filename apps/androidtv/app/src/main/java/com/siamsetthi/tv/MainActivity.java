package com.siamsetthi.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;

/**
 * The whole game on the TV. The page draws the board AND runs the rules; this
 * class gives it a screen, the remote control, and a way for phones to reach it.
 */
public final class MainActivity extends Activity implements LanServer.Listener {
    private static final String TAG = "SiamSetthi";
    /** A fixed made-up origin (reserved by Android for this), so saved games survive a change of port or network. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";

    private WebView web;
    private LanServer server;
    private ConnectivityManager connectivity;
    private volatile String address = "";
    private volatile String networkKind = "";
    /** Calls made before the page said it was ready. Null once it has. Guarded by `this`. */
    private List<String> waiting = new ArrayList<>();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            server = LanServer.open(getAssets(), this);
        } catch (IOException e) {
            Log.e(TAG, "phones can't join: no free port", e); // the remote still works
        }
        web = createWebView();
        setContentView(web);
        watchNetwork();
        web.loadUrl(home());
    }

    /** Test builds can show a page served by a computer instead: `am start … --es url http://localhost:5173/`. */
    private String home() {
        String url = BuildConfig.DEBUG ? getIntent().getStringExtra("url") : null;
        return url == null ? HOME : url;
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView createWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(0xFF121A38);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        view.addJavascriptInterface(new Bridge(), "SiamNative");
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, TAG, m.message() + " @" + m.lineNumber());
                return true;
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                if (BuildConfig.DEBUG && !HOST.equals(request.getUrl().getHost())) return null;
                return fromAssets(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return !BuildConfig.DEBUG && !HOST.equals(request.getUrl().getHost()); // the bridge must never meet another site
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                // A fresh page knows none of the phones. Let them come back in by themselves.
                synchronized (MainActivity.this) {
                    waiting = new ArrayList<>();
                }
                if (server != null) server.dropAll();
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                v.requestFocus();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                Log.e(TAG, "page crashed, starting it again");
                recreate();
                return true;
            }
        });
        return view;
    }

    private WebResourceResponse fromAssets(Uri url) {
        String path = url.getPath();
        if (HOST.equals(url.getHost()) && path != null && !path.contains("..")) {
            try {
                String type = Assets.type(path);
                return new WebResourceResponse(type, Assets.isText(type) ? "utf-8" : null, getAssets().open("tv" + path));
            } catch (IOException missing) {
                Log.w(TAG, "no such file: " + path);
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    /* ------------------------- page <-> app <-> phones ----------------------- */

    /** Methods the page calls. They arrive on a background thread. */
    private final class Bridge {
        @JavascriptInterface
        public String info() {
            return networkInfo();
        }

        @JavascriptInterface
        public void ready() {
            List<String> early;
            synchronized (MainActivity.this) {
                early = waiting;
                waiting = null;
            }
            if (early != null) for (String script : early) run(script);
        }

        @JavascriptInterface
        public void send(String client, String frame) {
            if (server != null) server.send(client, frame);
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(MainActivity.this::finish);
        }
    }

    private void callPage(String method, String... args) {
        StringBuilder script = new StringBuilder("SiamHost.").append(method).append('(');
        for (int i = 0; i < args.length; i++) script.append(i == 0 ? "" : ",").append(JSONObject.quote(args[i]));
        script.append(')');
        synchronized (this) {
            if (waiting != null) {
                waiting.add(script.toString());
                return;
            }
        }
        run(script.toString());
    }

    private void run(String script) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(script, null);
        });
    }

    @Override
    public void onOpen(String client) {
        callPage("open", client);
    }

    @Override
    public void onFrame(String client, String frame) {
        callPage("message", client, frame);
    }

    @Override
    public void onClose(String client) {
        callPage("close", client);
    }

    /* --------------------------------- network ------------------------------- */

    private String networkInfo() {
        try {
            boolean reachable = server != null && !address.isEmpty();
            return new JSONObject()
                    .put("url", reachable ? "http://" + address + ":" + server.getListeningPort() : "")
                    .put("network", networkKind)
                    .put("version", BuildConfig.VERSION_NAME)
                    .toString();
        } catch (JSONException impossible) {
            return "{\"url\":\"\",\"network\":\"\",\"version\":\"\"}";
        }
    }

    private final ConnectivityManager.NetworkCallback networkWatcher = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onLinkPropertiesChanged(Network network, LinkProperties link) {
            findAddress();
        }

        @Override
        public void onAvailable(Network network) {
            findAddress();
        }

        @Override
        public void onLost(Network network) {
            findAddress();
        }
    };

    private void watchNetwork() {
        connectivity = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        findAddress();
        // Wi-Fi or cable, with or without internet: the game only needs the local network.
        connectivity.registerNetworkCallback(
                new NetworkRequest.Builder()
                        .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                        .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
                        .build(),
                networkWatcher);
    }

    private void findAddress() {
        String found = "";
        String kind = "";
        for (Network network : connectivity.getAllNetworks()) {
            NetworkCapabilities can = connectivity.getNetworkCapabilities(network);
            LinkProperties link = connectivity.getLinkProperties(network);
            if (can == null || link == null || can.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            boolean cable = can.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
            if (!cable && !can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
            for (LinkAddress entry : link.getLinkAddresses()) {
                InetAddress ip = entry.getAddress();
                if (!(ip instanceof Inet4Address) || ip.isLoopbackAddress() || ip.isLinkLocalAddress()) continue;
                if (found.isEmpty() || !cable) { // phones live on the Wi-Fi, so prefer that side
                    found = ip.getHostAddress();
                    kind = cable ? "ethernet" : "wifi";
                }
            }
        }
        if (found.equals(address)) return;
        address = found;
        networkKind = kind;
        callPage("network", networkInfo());
    }

    /* ----------------------------- remote & lifecycle ------------------------ */

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) {
                web.evaluateJavascript("!!(window.SiamHost&&SiamHost.back())", used -> {
                    if (!"true".equals(used)) finish();
                });
            }
            return true;
        }
        if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_BUTTON_A || code == KeyEvent.KEYCODE_NUMPAD_ENTER) {
            event = new KeyEvent(event.getDownTime(), event.getEventTime(), event.getAction(), KeyEvent.KEYCODE_ENTER, event.getRepeatCount(), event.getMetaState());
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused) return;
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
        web.evaluateJavascript("window.SiamHost&&SiamHost.resume()", null);
    }

    @Override
    protected void onPause() {
        // Save first, then freeze the page: the game waits for the family to come back.
        web.evaluateJavascript("window.SiamHost&&SiamHost.pause()", done -> {
            if (web != null && !hasWindowFocus()) {
                web.onPause();
                web.pauseTimers();
            }
        });
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        connectivity.unregisterNetworkCallback(networkWatcher);
        if (server != null) server.shutdown();
        web.resumeTimers(); // shared by every WebView in the process
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
