import { io } from "socket.io-client";
import { GameHub, type RoomSnapshot } from "@siamsetthi/engine";
import { LinkEvents, fromSocket, type GameLink } from "@siamsetthi/shared";

/** What the Android TV app injects as `window.SiamNative` (see apps/androidtv). */
interface NativeBridge {
  /** JSON {@link NativeInfo}. */
  info(): string;
  /** Tell the app the page is listening; it then replays anything that arrived early. */
  ready(): void;
  send(client: string, frame: string): void;
  exit(): void;
}
export interface NativeInfo {
  /** Address phones should open, or "" when the TV has no network. */
  url: string;
  network: string;
  version: string;
}
/** What the page exposes back to the app. */
interface NativeHost {
  open(client: string): void;
  message(client: string, frame: string): void;
  close(client: string): void;
  network(info: string): void;
  /** Returns true when the page used the Back key itself. */
  back(): boolean;
  pause(): void;
  resume(): void;
}
declare global {
  interface Window {
    SiamNative?: NativeBridge;
    SiamHost?: NativeHost;
  }
}

export interface HostLink {
  link: GameLink;
  /** "tv" = this device runs the game itself. */
  mode: "server" | "tv";
  /** Where phones join, given a room code. Empty when phones can't reach us. */
  joinUrl: (roomCode: string) => string;
  onNetwork: (handler: () => void) => void;
  onBack: (handler: () => boolean) => void;
  onPause: (handler: (paused: boolean) => void) => void;
  exit: (() => void) | null;
}

const SAVE_KEY = "siamsetthi.tv.saved-room";
const SAVE_MAX_AGE = 24 * 3600_000;

export function connectHost(): HostLink {
  const local = window.SiamNative || new URLSearchParams(location.search).has("local");
  return local ? hostHere() : joinServer();
}

/* ------------------------------- Node server ------------------------------ */

function joinServer(): HostLink {
  // Single-origin by default; override with VITE_SERVER_URL for a split deploy.
  const socket = io(import.meta.env.VITE_SERVER_URL ?? location.origin);
  let hostname = location.hostname;
  let networkHandler: () => void = () => undefined;
  // A laptop plugged into the TV shows "localhost", which means nothing to a phone: ask for the real address.
  if (/^(localhost|127\.|\[::1\])/.test(hostname)) {
    fetch("/lan")
      .then((r) => r.json() as Promise<{ address: string }>)
      .then(({ address }) => {
        if (!address) return;
        hostname = address;
        networkHandler();
      })
      .catch(() => undefined);
  }
  const phoneBase = (): string => {
    if (import.meta.env.VITE_PHONE_URL) return import.meta.env.VITE_PHONE_URL as string;
    if (import.meta.env.DEV) return `${location.protocol}//${hostname}:5174`;
    return `${location.protocol}//${hostname}${location.port ? `:${location.port}` : ""}/phone`;
  };
  return {
    mode: "server",
    link: fromSocket(socket),
    joinUrl: (roomCode) => `${phoneBase().replace(/\/+$/, "")}/?room=${roomCode}`,
    onNetwork: (handler) => void (networkHandler = handler),
    onBack: () => undefined,
    onPause: () => undefined,
    exit: null
  };
}

/* ------------------------- the TV hosts the game itself -------------------- */

function hostHere(): HostLink {
  const native = window.SiamNative;
  const hub = new GameHub();
  const events = new LinkEvents();
  let room = "";
  let saveTimer = 0;
  let backHandler: () => boolean = () => false;
  let networkHandler: () => void = () => undefined;
  let pauseHandler: (paused: boolean) => void = () => undefined;
  let info: NativeInfo = native ? (JSON.parse(native.info()) as NativeInfo) : { url: "", network: "", version: "dev" };

  const saved = readSave();
  if (saved) hub.importRoom(saved);

  const save = () => {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    const snapshot = room && hub.exportRoom(room);
    if (snapshot) localStorage.setItem(SAVE_KEY, JSON.stringify({ at: Date.now(), room: snapshot }));
  };

  hub.connect({
    id: "tv",
    send: (event, payload) => {
      if (event === "roomCreated") room = (payload as { roomCode: string }).roomCode;
      // Deliver on a fresh task, like a network would, so callers never re-enter themselves.
      setTimeout(() => events.dispatch(event, payload), 0);
      saveTimer ||= window.setTimeout(save, 700);
    }
  });
  setInterval(() => hub.tick(), 250);
  setTimeout(() => events.status(true), 0);

  // A reload (e.g. after changing graphics level) must not lose the last move.
  window.addEventListener("pagehide", save);

  window.SiamHost = {
    open: (client) => hub.connect({ id: client, send: (event, payload) => native?.send(client, JSON.stringify([event, payload])) }),
    message: (client, frame) => {
      try {
        const [event, payload] = JSON.parse(frame) as [string, unknown];
        hub.receive(client, String(event), payload);
      } catch {
        /* not one of ours */
      }
    },
    close: (client) => hub.disconnect(client),
    network: (json) => {
      info = JSON.parse(json) as NativeInfo;
      networkHandler();
    },
    back: () => backHandler(),
    pause: () => {
      save();
      pauseHandler(true);
    },
    resume: () => pauseHandler(false)
  };
  native?.ready();

  return {
    mode: "tv",
    link: {
      emit: (event, ...payload) => hub.receive("tv", event, payload[0]),
      on: (event, handler) => events.on(event, handler),
      onStatus: (handler) => events.onStatus(handler),
      close: () => hub.disconnect("tv")
    },
    joinUrl: (roomCode) => (info.url ? `${info.url}/?room=${roomCode}` : ""),
    onNetwork: (handler) => void (networkHandler = handler),
    onBack: (handler) => void (backHandler = handler),
    onPause: (handler) => void (pauseHandler = handler),
    exit: native ? () => native.exit() : null
  };
}

function readSave(): RoomSnapshot | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as { at: number; room: RoomSnapshot } | null;
    if (saved && Date.now() - saved.at < SAVE_MAX_AGE && Array.isArray(saved.room.state.fx)) return saved.room;
  } catch {
    /* corrupt or from an older version */
  }
  localStorage.removeItem(SAVE_KEY);
  return null;
}
