import { BOARD, groupMembers, ownable, type CardEffect, type GameFx, type GameState, type Player } from "@siamsetthi/rules";
import { fxDuration, walkSteps } from "@siamsetthi/shared";
import type { World } from "./world/world";

export interface Banner {
  id: number;
  title: string;
  sub?: string;
  color: string;
  /** Whose moment this is: their character is shown. */
  playerId?: string;
  icon?: string;
  /** A ribbon across the board for a new turn, or a burst in the middle for everything else. */
  look: "ribbon" | "burst";
  /** How long it stays, in real ms. It animates itself in and out within this. */
  ms: number;
}

/** A wash of light over the board. */
export interface Flash {
  id: number;
  kind: "gold" | "white" | "red" | "police";
}

/** One line under the plaza saying what is happening. */
export interface Note {
  playerId: string | null;
  text: string;
}

const SUN = "#ffc53d";
const nameOf = (tileId: string) => BOARD.find((t) => t.id === tileId)?.name ?? "";
const baht = (n: number) => `฿${n.toLocaleString()}`;

/** Say what an effect means in one line, or nothing if the picture already says it. */
function noteFor(fx: GameFx, state: GameState): Note | null {
  const who = (id: string | null) => state.players.find((p) => p.id === id)?.name ?? "ธนาคาร";
  const line = (playerId: string | null, text: string): Note => ({ playerId, text });
  switch (fx.kind) {
    case "move":
      return fx.mode === "walk" ? line(fx.playerId, `${who(fx.playerId)} เดิน ${walkSteps(fx.from, fx.to)} ช่อง`) : fx.mode === "fly" ? line(fx.playerId, `${who(fx.playerId)} ย้ายไปช่อง${BOARD[fx.to].name}`) : null;
    case "pay":
      if (fx.reason === "salary") return line(fx.to, `${who(fx.to)} รับเงินเดือน ${baht(fx.amount)}`);
      if (fx.reason === "rent") return line(fx.from, `${who(fx.from)} จ่ายค่าเช่า ${baht(fx.amount)} ให้ ${who(fx.to)}`);
      if (fx.reason === "tax") return line(fx.from, `${who(fx.from)} จ่าย${fx.tileId === "tax-hospital" ? "ค่าโรงพยาบาล" : "ภาษีที่ดิน"} ${baht(fx.amount)}`);
      if (fx.reason === "bail") return line(fx.from, `${who(fx.from)} จ่ายค่าประกันตัว ${baht(fx.amount)}`);
      if (!fx.from) return line(fx.to, `${who(fx.to)} รับ ${baht(fx.amount)}`);
      return line(fx.from, `${who(fx.from)} จ่าย ${baht(fx.amount)}${fx.to ? ` ให้ ${who(fx.to)}` : ""}`);
    case "buy":
      return line(fx.playerId, fx.auction ? `${who(fx.playerId)} ชนะประมูล${nameOf(fx.tileId)} ${baht(fx.amount)}` : `${who(fx.playerId)} ซื้อ${nameOf(fx.tileId)}แล้ว`);
    case "build":
      return line(fx.playerId, fx.level === 5 ? `${who(fx.playerId)} สร้างโรงแรมที่${nameOf(fx.tileId)}` : `${who(fx.playerId)} สร้างบ้านหลังที่ ${fx.level} ที่${nameOf(fx.tileId)}`);
    case "sell":
      return line(fx.playerId, `${who(fx.playerId)} ขายตึกคืน ได้ ${baht(fx.amount)}`);
    case "mortgage":
      return line(fx.playerId, fx.on ? `${who(fx.playerId)} จำนอง${nameOf(fx.tileId)}` : `${who(fx.playerId)} ไถ่ถอน${nameOf(fx.tileId)}`);
    case "jailStay":
      return line(fx.playerId, `${who(fx.playerId)} ยังออกจากคุกไม่ได้`);
    case "jailOut":
      return line(fx.playerId, `${who(fx.playerId)} ออกจากคุกแล้ว`);
    default:
      return null;
  }
}

/** What the screen should show right now — which trails the real state while a performance is running. */
export interface View {
  state: GameState;
  busy: boolean;
  card: { card: CardEffect; deck: "chance" | "community"; playerId: string } | null;
  banner: Banner | null;
  note: Note | null;
  /** What the dice added up to, from the moment they stop until the piece moves. */
  total: { id: number; sum: number; doubles: boolean; ms: number } | null;
  flash: Flash | null;
}

/**
 * Turns a stream of states into a show. States queue up; each one's effects are
 * performed in order by the 3D world while the HUD's numbers move in step.
 */
export class Director {
  private queue: GameState[] = [];
  private running = false;
  private view: View | null = null;
  /** The newest state that came in, performed or not. */
  private latest: GameState | null = null;
  private lastId = 0;
  private generation = 0;

  constructor(private world: World, private show: (view: View) => void) {}

  receive(state: GameState): void {
    const before = this.latest;
    this.latest = state;
    const fresh = !before || before.roomCode !== state.roomCode;
    const restarted = before && before.phase !== "lobby" && state.phase === "lobby";
    // Joined mid-game, reconnected or reset: nothing to act out, just be there.
    if (fresh || restarted || state.fxSeq > before.fxSeq + 1 || state.fxSeq < before.fxSeq) return this.snap(state);
    this.queue.push(state.fxSeq === before.fxSeq ? { ...state, fx: [] } : state);
    if (this.running) return;
    this.run().catch((error) => {
      // A broken animation must never freeze the game: skip to where things stand.
      console.error("performance failed", error);
      this.snap(this.queue[this.queue.length - 1] ?? state);
    });
  }

  private snap(state: GameState): void {
    this.generation += 1;
    this.queue = [];
    this.running = false;
    this.world.interrupt();
    this.world.setPace(state.pace);
    this.world.sync(state);
    this.emit({ state, busy: false, card: null, banner: null, note: null, total: null, flash: null });
    this.world.rest(state);
  }

  private emit(patch: Partial<View>): void {
    this.view = { ...this.view!, ...patch };
    const { banner, card, state } = this.view;
    this.world.setNight(state.phase === "finished" ? 1 : card ? 0.9 : banner?.look === "burst" ? 0.8 : 0);
    this.show(this.view);
  }

  private async run(): Promise<void> {
    this.running = true;
    const mine = this.generation;
    while (this.queue.length) {
      const next = this.queue.shift()!;
      if (next.fx.length) {
        this.emit({ busy: true });
        for (const fx of next.fx) {
          // Falling behind (a slow TV, a burst of actions): catch up instead of piling up.
          this.world.setPace(next.pace * (this.queue.length > 2 ? 3 : 1));
          await this.act(fx, next);
          if (mine !== this.generation) return;
        }
      }
      this.world.setPace(next.pace);
      this.world.sync(next);
      this.emit({ state: next, card: null, total: null });
    }
    this.running = false;
    const state = this.view!.state;
    this.world.rest(state);
    this.emit({ busy: false, banner: null, note: null, flash: null });
  }

  /** Perform one effect and move the on-screen numbers at the moment it lands. */
  private async act(fx: GameFx, next: GameState): Promise<void> {
    const state = this.view!.state;
    const player = (id: string) => next.players.find((p) => p.id === id);
    const money = (id: string | null, delta: number) => {
      if (!id) return;
      const players = this.view!.state.players.map((p): Player => (p.id === id ? { ...p, money: p.money + delta } : p));
      this.patch({ players });
    };
    const total = fxDuration(fx);
    const { tweens } = this.world;
    const banner = (title: string, color: string, o: Partial<Omit<Banner, "id" | "title" | "color">> = {}) =>
      this.emit({ banner: { look: "burst", ...o, id: (this.lastId += 1), title, color, ms: (o.ms ?? total) / tweens.speed }, note: null });
    const flash = (kind: Flash["kind"]) => this.emit({ flash: { id: (this.lastId += 1), kind } });
    if (this.view!.total) this.emit({ total: null });
    const note = noteFor(fx, next);
    if (note) this.emit({ note, banner: null });
    const show = this.world.perform(fx, next);

    switch (fx.kind) {
      case "start":
        this.patch({ ...next, currentPlayerId: null, turnEndsAt: null });
        await tweens.wait(900);
        flash("gold");
        banner("เริ่มเกม!", SUN, { icon: "dice", ms: total - 900, sub: next.maxRounds ? `เล่น ${next.maxRounds} รอบ ใครรวยสุดชนะ` : "คนสุดท้ายที่ยังไม่ล้มละลายชนะ" });
        break;
      case "lastRound":
        this.patch({ round: next.round, activeCard: null, dice: null });
        flash("red");
        banner("รอบสุดท้าย!", "#ff5a68", { icon: "flag", sub: "จบรอบนี้ ใครรวยสุดชนะ" });
        break;
      case "turn": {
        const p = player(fx.playerId);
        this.patch({ currentPlayerId: fx.playerId, dice: null, round: next.round, activeCard: null });
        if (p) banner(p.name, p.color, { look: "ribbon", playerId: p.id, sub: p.inJail ? "ถึงตาแล้ว แต่ยังอยู่ในคุก" : "ถึงตาแล้ว!" });
        break;
      }
      case "roll":
        this.emit({ banner: null, note: null });
        await tweens.wait(1650);
        this.patch({ dice: fx.dice, isDoubles: fx.doubles, rollCount: next.rollCount });
        if (fx.doubles) flash("gold");
        this.emit({ total: { id: (this.lastId += 1), sum: fx.dice[0] + fx.dice[1], doubles: fx.doubles, ms: (total - 1650) / tweens.speed } });
        break;
      case "card":
        this.emit({ card: { card: fx.card, deck: fx.deck, playerId: fx.playerId }, banner: null, note: null });
        await show;
        this.emit({ card: null });
        break;
      case "pay":
        money(fx.from, -fx.amount);
        if (fx.from && fx.amount >= 1500) {
          flash("red");
          if (fx.reason === "rent") banner(`ค่าเช่า ${baht(fx.amount)}!`, "#ff5a68", { playerId: fx.from, sub: `จ่ายให้ ${player(fx.to!)?.name ?? ""}` });
        }
        await tweens.wait(total * 0.5);
        money(fx.to, fx.amount);
        break;
      case "buy":
        money(fx.playerId, -fx.amount);
        await tweens.wait(220);
        this.patch({
          ownership: { ...this.view!.state.ownership, [fx.tileId]: fx.playerId },
          players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, properties: [...p.properties, fx.tileId] } : p)),
          pendingPurchaseTileId: null,
          auction: null
        });
        break;
      case "street": {
        const p = player(fx.playerId);
        await tweens.wait(200);
        flash("gold");
        const land = ownable(groupMembers(fx.group)[0].id)!.kind === "property";
        if (p) banner(land ? "ครบสี!" : "ครบชุด!", p.color, { playerId: p.id, ms: total - 200, sub: land ? "ค่าเช่าคูณสอง สร้างบ้านได้แล้ว" : "ค่าเช่าขึ้นเต็มขั้น" });
        break;
      }
      case "build":
      case "sell":
        money(fx.playerId, fx.kind === "build" ? -fx.amount : fx.amount);
        this.patch({ buildings: { ...state.buildings, [fx.tileId]: fx.level } });
        if (fx.kind === "build" && fx.level === 5) {
          await tweens.wait(430);
          flash("gold");
        }
        break;
      case "mortgage":
        money(fx.playerId, fx.on ? fx.amount : -fx.amount);
        break;
      case "auctionOpen":
        this.patch({ auction: next.auction, pendingPurchaseTileId: null });
        banner("ประมูล!", SUN, { icon: "gavel", sub: nameOf(fx.tileId) });
        break;
      case "bid":
      case "pass":
        if (next.auction) this.patch({ auction: next.auction });
        break;
      case "auctionEnd":
        this.emit({ banner: null });
        if (!fx.winnerId) banner("ไม่มีใครเอา", "#b9c4e6", { icon: "gavel" });
        break;
      case "offer":
        this.patch({ trade: next.trade });
        break;
      case "tradeEnd":
        if (fx.accepted && state.trade) {
          const { fromId, toId, offerCash, requestCash } = state.trade;
          money(fromId, requestCash - offerCash);
          money(toId, offerCash - requestCash);
        }
        this.patch({ trade: null });
        if (fx.accepted) banner("ตกลง!", "#3fdc8c", { icon: "swap", sub: `${player(fx.fromId)?.name} แลกกับ ${player(fx.toId)?.name}` });
        else banner("ไม่แลก!", "#ff7a86", { icon: "swap", ms: total * 0.4 });
        break;
      case "bankrupt":
        banner("ล้มละลาย!", "#ff5a68", { playerId: fx.playerId, sub: player(fx.playerId)?.name });
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, status: "bankrupt", money: 0 } : p)) });
        await tweens.wait(690);
        flash("red");
        break;
      case "win":
        flash("gold");
        banner("จบเกม!", SUN, { icon: "trophy", sub: fx.byRounds ? "ครบรอบแล้ว มาดูกันว่าใครรวยสุด" : "เหลือเศรษฐีคนสุดท้าย" });
        break;
      case "jailOut":
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, inJail: false } : p)) });
        break;
      case "move":
        if (fx.mode === "jail") {
          flash("police");
          banner("เข้าคุก!", "#ff5a68", { playerId: fx.playerId, sub: player(fx.playerId)?.name });
          await show;
          this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, inJail: true } : p)) });
        }
        break;
      default:
        break;
    }
    await show;
  }

  private patch(change: Partial<GameState>): void {
    this.emit({ state: { ...this.view!.state, ...change } });
  }
}
