import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// TV board SPA. In dev, proxy the Socket.IO endpoint to the game server so the
// client can talk to the server same-origin (matching the single-origin prod
// gateway). In prod the server serves this build directly.
export default defineConfig({
  plugins: [react()],
  // packages/shared has React components too. One copy of React only, even when the drive letter's case differs.
  resolve: { dedupe: ["react", "react-dom"] },
  // Google TV boxes update their WebView late; stay well behind the newest syntax.
  build: { target: "chrome87" },
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/lan": process.env.VITE_DEV_SERVER ?? "http://localhost:4000",
      "/socket.io": {
        target: process.env.VITE_DEV_SERVER ?? "http://localhost:4000",
        ws: true,
        changeOrigin: true
      }
    }
  }
});
