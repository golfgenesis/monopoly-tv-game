import { createInitialState, reduceGameState, type GameAction, type GameState } from "@siamsetthi/rules";
import {
  CHARACTERS,
  COLORS,
  MAX_PLAYERS,
  ROOM_GONE,
  showDuration,
  type NewPlayer,
  type ServerEvent,
  type ServerPayload
} from "@siamsetthi/shared";
import { decideBotAction } from "./bots";

/** One connected client, whatever carries its messages. */
export interface Peer {
  id: string;
  send<E extends ServerEvent>(event: E, payload: ServerPayload<E>): void;
}

interface Attached {
  peer: Peer;
  roomCode: string | null;
  role: "tv" | "phone" | null;
  playerId: string | null;
}

interface Room {
  state: GameState;
  /** Proves a reconnecting TV is the one that opened the room. */
  hostKey: string;
  /** Per-player secret for rejoining; player ids themselves are public. */
  seatKeys: Record<string, string>;
  /** When the computer may act for whoever is on the clock. */
  botActAt: number;
  /** Who was on the clock last tick — a change restarts the thinking pause. */
  lastActorId: string | null;
  /** rollCount when each bot last opened a trade, so offers stay occasional. */
  lastOffer: Record<string, number>;
  lastActivity: number;
}

export type RoomSnapshot = Pick<Room, "state" | "hostKey" | "seatKeys">;

export interface HubOptions {
  now?: () => number;
  random?: () => number;
}

const TURN_MS = 30_000; // think time per turn
const AUTO_STEP_MS = 1_500; // fast-forward players who ran out of time
const BOT_DELAY_MS = 700; // a bot's "thinking" pause once the show is over
const OFFLINE_GRACE_MS = 10_000; // how long the table waits for a dropped phone
const ROOM_TTL_MS = 30 * 60_000; // reclaim rooms idle + empty this long
const OFFER_EVERY_LAPS = 3; // a bot opens a trade at most once in this many laps
const STALL_MS = 5_000; // a gap between ticks this long means we were suspended

const BOT_NAMES = ["เฮียเฮง", "เจ๊รวย", "ลุงเก่ง", "ป้ามั่งมี", "น้องโชค", "อาเสี่ย"];
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * The authoritative game host. Owns rooms, dice, turn timers and bots, and knows
 * nothing about transport: the Node server feeds it Socket.IO sockets, the
 * Android TV app feeds it LAN WebSockets, and the TV page can attach itself.
 */
export class GameHub {
  private rooms = new Map<string, Room>();
  private peers = new Map<string, Attached>();
  private now: () => number;
  private random: () => number;
  private lastTick: number;

  constructor(options: HubOptions = {}) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.lastTick = this.now();
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  getState(roomCode: string): GameState | null {
    return this.rooms.get(roomCode)?.state ?? null;
  }

  /* ------------------------------ connections ----------------------------- */

  connect(peer: Peer): void {
    this.peers.set(peer.id, { peer, roomCode: null, role: null, playerId: null });
  }

  disconnect(peerId: string): void {
    const gone = this.peers.get(peerId);
    this.peers.delete(peerId);
    if (gone?.roomCode && gone.playerId) this.refreshPresence(gone.roomCode, gone.playerId);
  }

  /** Entry point for anything a client sends. Never throws on malformed input. */
  receive(peerId: string, event: string, payload: unknown): void {
    const from = this.peers.get(peerId);
    if (!from) return;
    const p: Fields = isRecord(payload) ? payload : {};
    const code = text(p.roomCode, 8).toUpperCase();

    switch (event) {
      case "createRoom":
        return this.createRoom(from);
      case "resumeRoom":
        return this.resumeRoom(from, code, text(p.hostKey, 40));
      case "joinRoom":
        return this.joinRoom(from, code, readNewPlayer(p));
      case "rejoinRoom":
        return this.rejoinRoom(from, code, text(p.playerId, 40), text(p.seatKey, 40));
    }

    // Everything below needs an established seat in that very room.
    const room = this.rooms.get(code);
    if (!room || from.roomCode !== code) return;

    switch (event) {
      case "leaveRoom":
        return this.leaveRoom(from, code, room);
      case "hostStartGame": // the phones in the room may press start too
        return this.apply(code, room, { type: "startGame" });
      case "playerAction": {
        const playerId = text(p.playerId, 40);
        const action = readAction(playerId, p.action, this.random);
        if (action && this.mayActAs(from, room, playerId)) this.apply(code, room, action);
        return;
      }
    }

    if (from.role !== "tv") return;
    switch (event) {
      case "hostResetGame":
        return this.apply(code, room, { type: "resetGame" });
      case "hostAddBot":
        return this.addBot(code, room);
      case "hostRemoveBot":
        return this.apply(code, room, { type: "removeBot" });
      case "hostAddLocal":
        this.seat(room, readNewPlayer(p), { isLocal: true });
        return this.broadcast(code);
      case "hostRemovePlayer":
        return this.apply(code, room, { type: "removePlayer", playerId: text(p.playerId, 40) });
      case "hostSetRounds":
        return this.apply(code, room, { type: "setMaxRounds", maxRounds: Number(p.maxRounds) });
      case "hostSetPace":
        if (typeof p.pace === "number" && Number.isFinite(p.pace)) {
          room.state = { ...room.state, pace: Math.min(6, Math.max(0.5, p.pace)) };
          this.broadcast(code);
        }
        return;
    }
  }

  /* --------------------------------- rooms -------------------------------- */

  private createRoom(from: Attached): void {
    const roomCode = this.freeRoomCode();
    const room: Room = {
      state: createInitialState(roomCode),
      hostKey: this.id(16),
      seatKeys: {},
      botActAt: 0,
      lastActorId: null,
      lastOffer: {},
      lastActivity: this.now()
    };
    this.rooms.set(roomCode, room);
    this.attachHost(from, roomCode, room);
  }

  private resumeRoom(from: Attached, code: string, hostKey: string): void {
    const room = this.rooms.get(code);
    if (!room || room.hostKey !== hostKey) return from.peer.send("errorMessage", ROOM_GONE);
    // The game stood still while the TV was away; give the turn its time back.
    if (!this.hasHost(code)) this.restamp(room, TURN_MS);
    this.attachHost(from, code, room);
    this.broadcast(code);
  }

  private attachHost(from: Attached, roomCode: string, room: Room): void {
    Object.assign(from, { roomCode, role: "tv", playerId: null });
    room.lastActivity = this.now();
    from.peer.send("roomCreated", { roomCode, hostKey: room.hostKey, ...this.snapshot(room) });
  }

  private joinRoom(from: Attached, code: string, player: NewPlayer): void {
    const room = this.rooms.get(code);
    const refuse = (message: string) => from.peer.send("errorMessage", message);
    if (!room) return refuse("ไม่พบห้องนี้ ลองเช็ครหัสบนทีวีอีกครั้ง");
    if (room.state.phase !== "lobby") return refuse("เกมเริ่มไปแล้ว รอเล่นรอบหน้านะ");
    if (room.state.players.length >= MAX_PLAYERS) return refuse(`ห้องเต็มแล้ว (สูงสุด ${MAX_PLAYERS} คน)`);
    // A double tap on "join" must not take two seats.
    if (from.roomCode === code && from.playerId) return this.attachPhone(from, code, room, from.playerId);
    const playerId = this.seat(room, player, {});
    if (!playerId) return;
    this.attachPhone(from, code, room, playerId);
    this.broadcast(code);
  }

  private rejoinRoom(from: Attached, code: string, playerId: string, seatKey: string): void {
    const room = this.rooms.get(code);
    const known = room?.state.players.some((p) => p.id === playerId) && room.seatKeys[playerId] === seatKey;
    if (!room || !known) return from.peer.send("errorMessage", "ห้องเดิมปิดไปแล้ว เข้าห้องใหม่ได้เลย");
    this.attachPhone(from, code, room, playerId);
    this.refreshPresence(code, playerId);
  }

  private attachPhone(from: Attached, roomCode: string, room: Room, playerId: string): void {
    Object.assign(from, { roomCode, role: "phone", playerId });
    room.lastActivity = this.now();
    from.peer.send("joined", { playerId, seatKey: room.seatKeys[playerId], roomCode, ...this.snapshot(room) });
  }

  private leaveRoom(from: Attached, code: string, room: Room): void {
    const playerId = from.playerId;
    if (from.role !== "phone" || !playerId) return;
    Object.assign(from, { roomCode: null, role: null, playerId: null });
    delete room.seatKeys[playerId]; // the seat can't be reclaimed after a deliberate exit
    if (room.state.phase === "lobby") this.apply(code, room, { type: "removePlayer", playerId });
    else this.refreshPresence(code, playerId);
  }

  /** Seat a new player with a piece and colour nobody else has. Returns the id, or null when full. */
  private seat(room: Room, wanted: NewPlayer, flags: { isBot?: boolean; isLocal?: boolean }): string | null {
    const { players, phase } = room.state;
    if (phase !== "lobby" || players.length >= MAX_PLAYERS) return null;
    const character =
      CHARACTERS.find((c) => c.key === wanted.avatar && !players.some((p) => p.avatar === c.key)) ??
      CHARACTERS.find((c) => !players.some((p) => p.avatar === c.key)) ??
      CHARACTERS[0];
    const free = (color: string) => !players.some((p) => p.color === color);
    const color =
      [wanted.color, character.color, ...COLORS].find((c) => COLORS.includes(c) && free(c)) ?? character.color;
    const id = `${flags.isBot ? "bot-" : ""}${this.id(10)}`;
    room.state = reduceGameState(room.state, {
      type: "addPlayer",
      player: {
        id,
        name: wanted.name || character.name,
        token: character.emoji,
        avatar: character.key,
        color,
        ...flags
      }
    });
    room.seatKeys[id] = this.id(16);
    room.lastActivity = this.now();
    return id;
  }

  private addBot(code: string, room: Room): void {
    const taken = new Set(room.state.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !taken.has(n)) ?? "บอท";
    // Bots take pieces from the end of the list so people's first picks stay free.
    const piece = [...CHARACTERS].reverse().find((c) => !room.state.players.some((p) => p.avatar === c.key));
    this.seat(room, { name, token: "", color: "", avatar: piece?.key ?? "" }, { isBot: true });
    this.broadcast(code);
  }

  /** Mark a player on/offline from the connections we actually hold. */
  private refreshPresence(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    const player = room?.state.players.find((p) => p.id === playerId);
    if (!room || !player) return;
    const online = [...this.peers.values()].some((a) => a.roomCode === code && a.playerId === playerId);
    if (player.online !== online) {
      room.state = {
        ...room.state,
        players: room.state.players.map((p) => (p.id === playerId ? { ...p, online } : p))
      };
      room.lastActorId = null; // re-evaluate who drives this seat
      if (online) this.restamp(room, TURN_MS); // welcome back: don't time them out on arrival
    }
    this.broadcast(code);
  }

  private hasHost(code: string): boolean {
    return [...this.peers.values()].some((a) => a.roomCode === code && a.role === "tv");
  }

  /* -------------------------------- playing ------------------------------- */

  private mayActAs(from: Attached, room: Room, playerId: string): boolean {
    if (from.role === "phone") return from.playerId === playerId;
    return Boolean(room.state.players.find((p) => p.id === playerId)?.isLocal);
  }

  private apply(code: string, room: Room, action: GameAction, thinkMs = TURN_MS): void {
    const next = reduceGameState(room.state, action);
    if (next === room.state) return; // rejected: no broadcast, and no free extra time
    const now = this.now();
    // Effects queue up behind whatever the TV is still performing; a reset drops the queue.
    const showUntil =
      next.phase === "lobby" ? now : Math.max(now, room.state.fxUntil) + showDuration(next.fx, next.pace);
    room.state = { ...next, fxUntil: showUntil };
    room.lastActivity = now;
    room.botActAt = showUntil + BOT_DELAY_MS / next.pace;
    this.restamp(room, thinkMs);
    this.broadcast(code);
  }

  private restamp(room: Room, thinkMs: number): void {
    const live = room.state.phase === "playing" && room.state.currentPlayerId;
    const from = Math.max(this.now(), room.state.fxUntil);
    room.state = { ...room.state, turnEndsAt: live ? from + thinkMs : null };
  }

  /** Heartbeat: drives bots, covers for dropped phones and moves on when time runs out. Call every ~250ms. */
  tick(): void {
    const now = this.now();
    const gap = now - this.lastTick;
    this.lastTick = now;
    for (const [code, room] of this.rooms) {
      if (now - room.lastActivity > ROOM_TTL_MS && ![...this.peers.values()].some((a) => a.roomCode === code)) {
        this.rooms.delete(code);
        continue;
      }
      if (room.state.phase !== "playing") continue;
      // No board to look at, or the TV app was in the background: hold every deadline.
      if (gap > STALL_MS || !this.hasHost(code)) {
        this.postpone(room, gap);
        continue;
      }
      this.tickRoom(code, room, now);
    }
  }

  private postpone(room: Room, ms: number): void {
    room.botActAt += ms;
    if (room.state.turnEndsAt) room.state = { ...room.state, turnEndsAt: room.state.turnEndsAt + ms };
  }

  private tickRoom(code: string, room: Room, now: number): void {
    const { state } = room;
    const actorId = state.auction?.currentBidderId ?? state.trade?.toId ?? state.currentPlayerId;
    const actor = state.players.find((p) => p.id === actorId);
    const automatic = !actor || actor.isBot || !actor.online || actor.status === "bankrupt";

    if (actorId !== room.lastActorId) {
      room.lastActorId = actorId;
      const wait = actor && !actor.isBot && !actor.online ? OFFLINE_GRACE_MS : BOT_DELAY_MS / state.pace;
      room.botActAt = Math.max(now, state.fxUntil) + wait;
    }

    if (automatic) {
      if (now < room.botActAt) return;
      const rested = state.rollCount - (room.lastOffer[actor?.id ?? ""] ?? 0);
      const mayOffer = Boolean(actor?.isBot) && rested >= OFFER_EVERY_LAPS * state.players.length;
      const decided = decideBotAction(state, mayOffer);
      if (decided?.type === "proposeTrade") room.lastOffer[decided.playerId] = state.rollCount;
      const action = decided && readAction("playerId" in decided ? decided.playerId : "", decided, this.random);
      if (action) this.apply(code, room, action);
      return;
    }
    if (state.turnEndsAt && now >= state.turnEndsAt) {
      const action = timeoutAction(state, this.random);
      // Same person still on the clock → they're away, so don't make the table wait again.
      if (action) this.apply(code, room, action, AUTO_STEP_MS);
      const after = room.state;
      const nextActor = after.auction?.currentBidderId ?? after.trade?.toId ?? after.currentPlayerId;
      if (nextActor !== actorId) {
        this.restamp(room, TURN_MS);
        this.broadcast(code);
      }
    }
  }

  private broadcast(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const payload = this.snapshot(room);
    for (const { peer, roomCode } of this.peers.values()) {
      if (roomCode === code) peer.send("roomState", payload);
    }
  }

  private snapshot(room: Room): { state: GameState; now: number } {
    return { state: room.state, now: this.now() };
  }

  /* ------------------------------ persistence ----------------------------- */

  /** Everything needed to bring a room back after the TV app was closed. */
  exportRoom(code: string): RoomSnapshot | null {
    const room = this.rooms.get(code);
    return room ? { state: room.state, hostKey: room.hostKey, seatKeys: room.seatKeys } : null;
  }

  importRoom(saved: RoomSnapshot): void {
    const now = this.now();
    const players = saved.state.players.map((p) => ({ ...p, online: p.isBot || p.isLocal }));
    const room: Room = {
      hostKey: saved.hostKey,
      seatKeys: saved.seatKeys,
      state: { ...saved.state, players, fx: [], fxUntil: 0 },
      botActAt: now + OFFLINE_GRACE_MS,
      lastActorId: null,
      lastOffer: {},
      lastActivity: now
    };
    this.restamp(room, TURN_MS);
    this.rooms.set(saved.state.roomCode, room);
  }

  /* --------------------------------- ids ---------------------------------- */

  private freeRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = this.pick(CODE_ALPHABET, 5);
      if (!this.rooms.has(code)) return code;
    }
    throw new Error("Could not allocate room code");
  }

  private id(length: number): string {
    return this.pick("abcdefghijklmnopqrstuvwxyz0123456789", length);
  }

  private pick(alphabet: string, length: number): string {
    return Array.from({ length }, () => alphabet[Math.floor(this.random() * alphabet.length)]).join("");
  }
}

/** What the table does for someone who let the clock run out. */
function timeoutAction(state: GameState, random: () => number): GameAction | null {
  const playerId = state.currentPlayerId;
  if (state.auction) return { type: "passAuction", playerId: state.auction.currentBidderId };
  if (state.trade) return { type: "respondTrade", playerId: state.trade.toId, accept: false };
  if (!playerId) return null;
  if (state.pendingPurchaseTileId) return { type: "skipBuy", playerId };
  return state.canRoll ? fairRoll(playerId, random) : { type: "endTurn", playerId };
}

/* ------------------------------ input reading ----------------------------- */

type Fields = Record<string, unknown>;

const isRecord = (v: unknown): v is Fields => typeof v === "object" && v !== null;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ids = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, 40) : [];

function readNewPlayer(p: Fields): NewPlayer {
  return { name: text(p.name, 18), token: text(p.token, 8), color: text(p.color, 16), avatar: text(p.avatar, 16) };
}

function fairRoll(playerId: string, random: () => number): GameAction {
  const die = () => Math.floor(random() * 6) + 1;
  return { type: "rollDice", playerId, dice: [die(), die()], draw: random() };
}

/**
 * Turn untrusted input into an action a player is allowed to send. Dice and card
 * draws are always ours, and host-only actions simply aren't in the list.
 */
function readAction(playerId: string, input: unknown, random: () => number): GameAction | null {
  if (!isRecord(input) || !playerId) return null;
  const tileId = text(input.tileId, 40);
  switch (input.type) {
    case "rollDice":
      return fairRoll(playerId, random);
    case "buyTile":
    case "skipBuy":
    case "payJail":
    case "useJailCard":
    case "passAuction":
    case "endTurn":
      return { type: input.type, playerId };
    case "buildHouse":
    case "sellHouse":
    case "mortgage":
    case "unmortgage":
      return { type: input.type, playerId, tileId };
    case "bidAuction":
      return { type: "bidAuction", playerId, amount: Number(input.amount) };
    case "respondTrade":
      return { type: "respondTrade", playerId, accept: input.accept === true };
    case "proposeTrade":
      return {
        type: "proposeTrade",
        playerId,
        toId: text(input.toId, 40),
        offerProps: ids(input.offerProps),
        offerCash: Number(input.offerCash),
        requestProps: ids(input.requestProps),
        requestCash: Number(input.requestCash)
      };
    default:
      return null;
  }
}
