import type { ClientEvent, ClientPayload, ServerEvent, ServerPayload } from "./protocol";

/**
 * What a client needs from a connection. The TV and phone apps talk to this and
 * don't care whether the other end is Socket.IO (Node server), a plain
 * WebSocket (the Android TV app hosting on the LAN), or the engine running in
 * the same page.
 */
export interface GameLink {
  emit<E extends ClientEvent>(event: E, ...payload: ClientPayload<E> extends undefined ? [] : [ClientPayload<E>]): void;
  on<E extends ServerEvent>(event: E, handler: (payload: ServerPayload<E>) => void): void;
  onStatus(handler: (connected: boolean) => void): void;
  close(): void;
}

type AnyHandler = (payload: never) => void;

/** Handler registry shared by the link implementations. */
export class LinkEvents {
  private handlers = new Map<ServerEvent, AnyHandler[]>();
  private statusHandlers: ((connected: boolean) => void)[] = [];
  private connected = false;

  on<E extends ServerEvent>(event: E, handler: (payload: ServerPayload<E>) => void): void {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler as AnyHandler]);
  }
  onStatus(handler: (connected: boolean) => void): void {
    this.statusHandlers.push(handler);
    // The TV may still be building its city when the connection comes up.
    if (this.connected) handler(true);
  }
  dispatch(event: ServerEvent, payload: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) handler(payload as never);
  }
  status(connected: boolean): void {
    this.connected = connected;
    for (const handler of this.statusHandlers) handler(connected);
  }
}

/** Plain-WebSocket link with auto-reconnect. Frames are JSON `[event, payload]`. */
export function createWsLink(url: string): GameLink {
  const events = new LinkEvents();
  let socket: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    clearTimeout(timer);
    if (closed || (socket && socket.readyState <= WebSocket.OPEN)) return;
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => {
      retry = 0;
      events.status(true);
    };
    ws.onmessage = (message) => {
      try {
        const [event, payload] = JSON.parse(String(message.data)) as [ServerEvent, unknown];
        events.dispatch(event, payload);
      } catch (error) {
        console.warn("bad frame", error);
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      events.status(false);
      if (closed) return;
      retry += 1;
      timer = setTimeout(connect, Math.min(4000, 400 * retry));
    };
  };

  // A phone that just woke up should reconnect now, not when the backoff ends.
  const wake = () => {
    if (document.visibilityState === "visible") connect();
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", connect);
  // Let the caller attach its handlers before anything can fire.
  timer = setTimeout(connect, 0);

  return {
    emit: (event, ...payload) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify([event, payload[0]]));
    },
    on: (event, handler) => events.on(event, handler),
    onStatus: (handler) => events.onStatus(handler),
    close: () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", connect);
      socket?.close();
    }
  };
}

/** The parts of a socket.io client we use; typed loosely so this package needs no dependency on it. */
interface SocketLike {
  on(event: string, handler: () => void): unknown;
  onAny(handler: (event: ServerEvent, payload: unknown) => void): unknown;
  emit(event: string, ...payload: unknown[]): unknown;
  disconnect(): unknown;
}

export function fromSocket(socket: SocketLike): GameLink {
  const events = new LinkEvents();
  socket.on("connect", () => events.status(true));
  socket.on("disconnect", () => events.status(false));
  socket.onAny((event, payload) => events.dispatch(event, payload));
  return {
    emit: (event, ...payload) => void socket.emit(event, ...payload),
    on: (event, handler) => events.on(event, handler),
    onStatus: (handler) => events.onStatus(handler),
    close: () => void socket.disconnect()
  };
}
