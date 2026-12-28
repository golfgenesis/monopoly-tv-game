package com.siamsetthi.tv;

import java.util.HashMap;
import java.util.Map;

/** Content types for the files a Vite build produces. */
final class Assets {
    private static final Map<String, String> TYPES = new HashMap<>();

    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("json", "application/json");
        TYPES.put("webp", "image/webp");
        TYPES.put("png", "image/png");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("ico", "image/x-icon");
        TYPES.put("woff", "font/woff");
        TYPES.put("woff2", "font/woff2");
        TYPES.put("mp3", "audio/mpeg");
    }

    private Assets() {}

    static String type(String path) {
        String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
        return type == null ? "application/octet-stream" : type;
    }

    static boolean isText(String type) {
        return type.startsWith("text/") || type.equals("application/json");
    }
}
