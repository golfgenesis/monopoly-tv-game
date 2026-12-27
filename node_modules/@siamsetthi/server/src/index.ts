import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";
import { GameHub } from "@siamsetthi/engine";
import type { ClientToServerEvents, ServerToClientEvents } from "@siamsetthi/shared";

// Transport only: every rule, timer, bot and permission check lives in
// packages/engine, which the Android TV app runs too.
const hub = new GameHub();

const app = express();
app.use(cors());

app.get("/health", (_request, response) => {
  response.json({ ok: true, rooms: hub.roomCount, uptime: process.uptime() });
});

/** This computer's own address, so a TV page opened on "localhost" can still show a QR that phones can reach. */
app.get("/lan", (_request, response) => {
  const address = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168.")))[0];
  response.json({ address: address ?? "" });
});

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: "*" },
  // Keep couch clients alive across brief Wi-Fi / tunnel hiccups.
  pingInterval: 20_000,
  pingTimeout: 25_000
});

// `npm run apk` leaves the Android TV app here. Typing <this computer>:4000/tv.apk into the
// "Downloader" app on the TV is the easiest way to install it. 404 when it was never built.
app.get("/tv.apk", (_request, response) => {
  response.download(join(fileURLToPath(new URL("../../../", import.meta.url)), "release/SiamSetthi-TV.apk"), (error) => {
    if (error && !response.headersSent) response.status(404).end();
  });
});

/* ----------------------- single-origin static hosting --------------------- */
// In production the game server also serves the built TV + phone SPAs, so the
// whole app lives behind ONE origin/port. That makes it trivial to expose via a
// Cloudflare Tunnel (one hostname, same-origin wss://) and removes any need to
// publish extra host ports. In dev the Vite servers handle the frontends, so
// this block is a no-op (the dist folders don't exist yet).
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const TV_DIST = join(ROOT, "apps/tv/dist");
const PHONE_DIST = join(ROOT, "apps/phone/dist");

if (existsSync(join(TV_DIST, "index.html"))) {
  const tvIndex = join(TV_DIST, "index.html");
  const phoneIndex = join(PHONE_DIST, "index.html");
  // Static assets (immutable hashed files first, so real files win over fallback).
  app.use("/phone", express.static(PHONE_DIST));
  app.use(express.static(TV_DIST));
  // SPA fallback: phone routes → phone shell, everything else → TV shell.
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const p = req.path;
    if (p.startsWith("/socket.io") || p === "/health" || p === "/lan") return next();
    res.sendFile(p === "/phone" || p.startsWith("/phone/") ? phoneIndex : tvIndex);
  });
  console.log(`[static] serving TV at "/" and phone at "/phone" from ${dirname(tvIndex)}`);
} else {
  console.log("[static] no built frontends found — dev mode (Vite serves them)");
}

/* ---------------------------------- game ---------------------------------- */

io.on("connection", (socket) => {
  hub.connect({ id: socket.id, send: (event, payload) => void (socket as { emit(e: string, p: unknown): unknown }).emit(event, payload) });
  socket.onAny((event: string, payload: unknown) => hub.receive(socket.id, event, payload));
  socket.on("disconnect", () => hub.disconnect(socket.id));
});

setInterval(() => hub.tick(), 250);

const port = Number(process.env.PORT ?? 4000);
httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Siam Setthi server listening on http://0.0.0.0:${port}`);
});
