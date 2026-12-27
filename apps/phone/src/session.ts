import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import type { GameAction, GameState } from "@siamsetthi/rules";
import { createWsLink, fromSocket, type Character, type GameLink } from "@siamsetthi/shared";

declare global {
  interface Window {
    /** Set by the Android TV app when it serves this page itself: talk plain WebSocket to it. */
    __SIAM_LAN__?: boolean;
  }
}

/** Proof that a seat is ours, kept across refreshes and screen locks. */
interface Seat {
  roomCode: string;
  playerId: string;
  seatKey: string;
}
const SEAT_KEY = "siamsetthi.seat";

function loadSeat(): Seat | null {
  try {
    const seat = JSON.parse(localStorage.getItem(SEAT_KEY) ?? "null") as Seat | null;
    return seat?.seatKey ? seat : null;
  } catch {
    return null;
  }
}
function saveSeat(seat: Seat | null): void {
  try {
    if (seat) localStorage.setItem(SEAT_KEY, JSON.stringify(seat));
    else localStorage.removeItem(SEAT_KEY);
  } catch {
    /* private mode: the seat just won't survive a refresh */
  }
}

function connect(): GameLink {
  if (window.__SIAM_LAN__) return createWsLink(`ws://${location.host}/ws`);
  return fromSocket(io(import.meta.env.VITE_SERVER_URL ?? location.origin));
}

export function buzz(pattern: number | number[] = 18): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

export interface Session {
  connected: boolean;
  /** Finding our old seat again; don't show the join form yet. */
  returning: boolean;
  roomFromLink: string;
  error: string;
  playerId: string;
  state: GameState | null;
  /** The TV is still acting out what happened; the state shown here waits so it never spoils the show. */
  busy: boolean;
  skew: number;
  join(roomCode: string, name: string, character: Character): void;
  leave(): void;
  start(): void;
  send(action: GameAction): void;
}

export function useSession(): Session {
  const link = useRef<GameLink | null>(null);
  const roomFromLink = useMemo(() => (new URLSearchParams(location.search).get("room") ?? "").toUpperCase(), []);
  const seat = useRef<Seat | null>(null);
  const latest = useRef<GameState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [connected, setConnected] = useState(false);
  const [returning, setReturning] = useState(false);
  const [error, setError] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [skew, setSkew] = useState(0);
  const [view, setView] = useState<{ state: GameState; busy: boolean } | null>(null);

  useEffect(() => {
    const saved = loadSeat();
    // Scanning another room's code means "join that one", not "take me back".
    seat.current = saved && (!roomFromLink || roomFromLink === saved.roomCode) ? saved : null;
    setReturning(seat.current !== null);

    const forget = (message = "") => {
      seat.current = null;
      saveSeat(null);
      clearTimeout(timer.current);
      latest.current = null;
      setReturning(false);
      setPlayerId("");
      setView(null);
      setError(message);
    };

    const show = (state: GameState, now: number, fresh: boolean) => {
      setSkew(now - Date.now());
      if (seat.current && !state.players.some((p) => p.id === seat.current!.playerId)) return forget("คุณถูกนำออกจากห้องแล้ว เข้าใหม่ได้เลย");
      const before = latest.current;
      latest.current = state;
      clearTimeout(timer.current);
      const wait = state.phase === "lobby" ? 0 : state.fxUntil - now;
      if (wait < 80) return setView({ state, busy: false });
      const newPhase = before?.phase !== state.phase && state.phase === "playing";
      setView((old) => ({ state: fresh || newPhase || !old ? state : old.state, busy: true }));
      timer.current = setTimeout(() => setView({ state: latest.current!, busy: false }), wait);
    };

    const l = connect();
    link.current = l;
    l.on("joined", ({ playerId: id, seatKey, roomCode, state, now }) => {
      seat.current = { playerId: id, seatKey, roomCode };
      saveSeat(seat.current);
      setPlayerId(id);
      setReturning(false);
      setError("");
      show(state, now, true);
    });
    l.on("roomState", ({ state, now }) => show(state, now, false));
    l.on("errorMessage", (message) => (seat.current ? forget(message) : setError(message)));
    l.onStatus((up) => {
      setConnected(up);
      if (up && seat.current) l.emit("rejoinRoom", seat.current);
    });
    return () => {
      clearTimeout(timer.current);
      l.close();
    };
  }, [roomFromLink]);

  const roomCode = view?.state.roomCode ?? "";
  return {
    connected,
    returning,
    roomFromLink,
    error,
    playerId,
    state: view?.state ?? null,
    busy: view?.busy ?? false,
    skew,
    join: (code, name, c) => {
      buzz();
      setError("");
      link.current?.emit("joinRoom", { roomCode: code, name, token: c.emoji, color: c.color, avatar: c.key });
    },
    leave: () => {
      link.current?.emit("leaveRoom", { roomCode });
      seat.current = null;
      saveSeat(null);
      latest.current = null;
      clearTimeout(timer.current);
      setPlayerId("");
      setView(null);
    },
    start: () => {
      buzz(40);
      link.current?.emit("hostStartGame", { roomCode });
    },
    send: (action) => {
      buzz();
      link.current?.emit("playerAction", { roomCode, playerId, action });
    }
  };
}
