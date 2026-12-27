package com.siamsetthi.tv;

import android.content.res.AssetManager;
import android.util.Log;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import fi.iki.elonen.NanoHTTPD;
import fi.iki.elonen.NanoWSD;

/**
 * What phones on the Wi-Fi talk to: the phone web app under /phone/ and one
 * WebSocket at /ws. It only carries frames; the game runs in the TV page.
 */
final class LanServer extends NanoWSD {
    interface Listener {
        void onOpen(String client);

        void onFrame(String client, String frame);

        void onClose(String client);
    }

    private static final String TAG = "SiamSetthi";
    private static final int MAX_CLIENTS = 24;
    private static final int MAX_FRAME = 16 * 1024;
    private static final long PING_MS = 7_000;
    /** A phone that left the Wi-Fi never says goodbye; give up on it after this long. */
    private static final long DEAD_MS = 20_000;

    private final AssetManager assets;
    private final Listener listener;
    private final Map<String, Phone> phones = new ConcurrentHashMap<>();
    private final AtomicInteger ids = new AtomicInteger();
    private volatile boolean running = true;

    LanServer(int port, AssetManager assets, Listener listener) {
        super(port);
        this.assets = assets;
        this.listener = listener;
    }

    /** Binds the first free port from the usual ones, so the address stays the same between evenings. */
    static LanServer open(AssetManager assets, Listener listener) throws IOException {
        IOException last = null;
        for (int port : new int[] {8080, 8081, 8082, 8090, 0}) {
            LanServer server = new LanServer(port, assets, listener);
            try {
                server.start(0, true); // no read timeout: phones may stay quiet for a whole round
                Thread pinger = new Thread(server::ping, "phone-ping");
                pinger.setDaemon(true);
                pinger.start();
                return server;
            } catch (IOException busy) {
                last = busy;
            }
        }
        throw last;
    }

    void shutdown() {
        running = false;
        dropAll();
        stop();
    }

    void send(String client, String frame) {
        Phone phone = phones.get(client);
        if (phone != null) phone.enqueue(frame);
    }

    /** Hang up on everyone; they reconnect by themselves and claim their seats again. */
    void dropAll() {
        for (Phone phone : phones.values()) phone.hangUp();
    }

    private void ping() {
        while (running) {
            try {
                Thread.sleep(PING_MS);
            } catch (InterruptedException stop) {
                return;
            }
            long now = System.currentTimeMillis();
            for (Phone phone : phones.values()) {
                if (now - phone.lastHeard > DEAD_MS) phone.hangUp();
                else phone.enqueue(null);
            }
        }
    }

    /* --------------------------------- http --------------------------------- */

    @Override
    protected Response serveHttp(IHTTPSession session) {
        if (session.getMethod() != Method.GET && session.getMethod() != Method.HEAD) {
            return newFixedLengthResponse(Response.Status.METHOD_NOT_ALLOWED, "text/plain", "");
        }
        String uri = session.getUri();
        if (!uri.startsWith("/phone/")) {
            // "192.168.1.50:8080" typed by hand, or the QR's "/?room=ABCDE"
            String query = session.getQueryParameterString();
            Response redirect = newFixedLengthResponse(Response.Status.FOUND, "text/plain", "");
            redirect.addHeader("Location", "/phone/" + (query == null || query.isEmpty() ? "" : "?" + query));
            return redirect;
        }
        String path = uri.substring(1);
        if (path.endsWith("/")) path += "index.html";
        if (path.contains("..")) return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "");
        try {
            byte[] body = read(path);
            String type = Assets.type(path);
            boolean page = type.equals("text/html");
            if (page) {
                String html = new String(body, StandardCharsets.UTF_8);
                body = html.replaceFirst("<head>", "<head><script>window.__SIAM_LAN__=true</script>").getBytes(StandardCharsets.UTF_8);
            }
            Response response = newFixedLengthResponse(Response.Status.OK, Assets.isText(type) ? type + "; charset=utf-8" : type, new ByteArrayInputStream(body), body.length);
            // File names carry a content hash, so only the page itself must be fetched afresh.
            response.addHeader("Cache-Control", page ? "no-cache" : "public, max-age=31536000, immutable");
            return response;
        } catch (IOException missing) {
            return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "");
        }
    }

    private byte[] read(String path) throws IOException {
        try (InputStream in = assets.open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(1024, in.available()));
            byte[] chunk = new byte[16 * 1024];
            for (int n = in.read(chunk); n > 0; n = in.read(chunk)) out.write(chunk, 0, n);
            return out.toByteArray();
        }
    }

    /* ------------------------------- websocket ------------------------------ */

    @Override
    protected WebSocket openWebSocket(IHTTPSession handshake) {
        return new Phone(handshake);
    }

    private final class Phone extends WebSocket {
        private final String id = "phone-" + ids.incrementAndGet();
        private final boolean welcome;
        // One writer per phone: a sleepy phone must not hold up the others, or the game.
        private final ExecutorService writer = Executors.newSingleThreadExecutor();
        private volatile long lastHeard = System.currentTimeMillis();

        Phone(IHTTPSession handshake) {
            super(handshake);
            welcome = handshake.getUri().equals("/ws") && sameOrigin(handshake.getHeaders()) && phones.size() < MAX_CLIENTS;
        }

        /** Only our own page may open the socket, not some website that guessed the TV's address. */
        private boolean sameOrigin(Map<String, String> headers) {
            String origin = headers.get("origin");
            String host = headers.get("host");
            try {
                return origin == null || (host != null && host.equals(URI.create(origin).getAuthority()));
            } catch (IllegalArgumentException odd) {
                return false;
            }
        }

        @Override
        protected void onOpen() {
            if (!welcome) {
                hangUp();
                return;
            }
            phones.put(id, this);
            listener.onOpen(id);
        }

        @Override
        protected void onMessage(WebSocketFrame message) {
            lastHeard = System.currentTimeMillis();
            String frame = message.getTextPayload();
            if (phones.containsKey(id) && frame != null && frame.length() <= MAX_FRAME) listener.onFrame(id, frame);
        }

        @Override
        protected void onPong(WebSocketFrame pong) {
            lastHeard = System.currentTimeMillis();
        }

        @Override
        protected void onClose(WebSocketFrame.CloseCode code, String reason, boolean byRemote) {
            forget();
        }

        @Override
        protected void onException(IOException broken) {
            forget();
        }

        private void forget() {
            writer.shutdownNow();
            if (phones.remove(id) != null) listener.onClose(id);
        }

        /** Null means "ping". */
        void enqueue(String frame) {
            try {
                writer.execute(() -> {
                    try {
                        if (frame == null) ping(new byte[] {1});
                        else send(frame);
                    } catch (IOException broken) {
                        hangUp();
                    }
                });
            } catch (java.util.concurrent.RejectedExecutionException closed) {
                // it left while we were talking to it
            }
        }

        /**
         * The first close() only says goodbye and waits for an answer; the second cuts the line.
         * Separate threads, because writing to a vanished phone can block.
         */
        void hangUp() {
            forget();
            closeAfter(0);
            closeAfter(1_000);
        }

        private void closeAfter(long delay) {
            Thread thread = new Thread(() -> {
                try {
                    Thread.sleep(delay);
                    close(WebSocketFrame.CloseCode.GoingAway, "", false);
                } catch (IOException | InterruptedException gone) {
                    Log.d(TAG, "already gone: " + id);
                }
            }, "hang-up");
            thread.setDaemon(true);
            thread.start();
        }
    }
}
