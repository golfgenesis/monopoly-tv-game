import { BOARD, type CardEffect, type GameFx, type GameState, type Player } from "@siamsetthi/rules";
import { fxDuration, walkSteps } from "@siamsetthi/shared";
import type { World } from "./world/world";

export interface Banner {
  id: number;
  title: string;
  sub?: string;
  color: string;
  /** Whose moment this is: their face is shown. */
  playerId?: string;
  /** Below the plaza, so the dice stay in view. */
  low?: boolean;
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
  /** The dice are in the air: hide the total until they land. */
  rolling: boolean;
}

/**
 * Turns a stream of states into a show. States queue up; each one's effects are
 * performed in order by the 3D world while the HUD's numbers move in step.
 */
export class Director {
  private queue: GameState[] = [];
  private running = false;
  private view: View | null = null;
  private bannerId = 0;
  private generation = 0;

  constructor(private world: World, private show: (view: View) => void) {}

  receive(state: GameState): void {
    const before = this.queue[this.queue.length - 1] ?? this.view?.state;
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
    this.emit({ state, busy: false, card: null, banner: null, note: null, rolling: false });
    if (state.phase === "playing") this.world.rest(state);
    else this.world.lobby();
  }

  private emit(patch: Partial<View>): void {
    this.view = { ...this.view!, ...patch };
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
      this.emit({ state: next, card: null, rolling: false });
    }
    this.running = false;
    const state = this.view!.state;
    this.world.rest(state);
    this.emit({ busy: false, banner: null, note: null });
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
    const banner = (title: string, color: string, sub?: string, playerId?: string) =>
      this.emit({ banner: { id: (this.bannerId += 1), title, sub, color, playerId }, note: null });
    const total = fxDuration(fx);
    const note = noteFor(fx, next);
    if (note) this.emit({ note, banner: null });
    const show = this.world.perform(fx, next);

    switch (fx.kind) {
      case "start":
        this.patch({ ...next, currentPlayerId: null, turnEndsAt: null });
        banner("เริ่มเกม!", SUN, next.maxRounds ? `เล่น ${next.maxRounds} รอบ ใครรวยสุดชนะ` : "คนสุดท้ายที่ยังไม่ล้มละลายชนะ");
        break;
      case "turn": {
        const p = player(fx.playerId);
        this.patch({ currentPlayerId: fx.playerId, dice: null, round: next.round, activeCard: null });
        if (p) banner(`ตาของ ${p.name}`, p.color, p.inJail ? "ยังอยู่ในคุก" : undefined, p.id);
        break;
      }
      case "roll":
        this.emit({ rolling: true, banner: null, note: null });
        await this.world.tweens.wait(1650);
        this.patch({ dice: fx.dice, isDoubles: fx.doubles, rollCount: next.rollCount });
        this.emit({ rolling: false });
        if (fx.doubles) this.emit({ banner: { id: (this.bannerId += 1), title: "แต้มคู่!", color: SUN, low: true } });
        break;
      case "card":
        this.emit({ card: { card: fx.card, deck: fx.deck, playerId: fx.playerId }, banner: null, note: null });
        await show;
        this.emit({ card: null });
        break;
      case "pay":
        money(fx.from, -fx.amount);
        await this.world.tweens.wait(total * 0.5);
        money(fx.to, fx.amount);
        break;
      case "buy":
        money(fx.playerId, -fx.amount);
        await this.world.tweens.wait(520);
        this.patch({
          ownership: { ...this.view!.state.ownership, [fx.tileId]: fx.playerId },
          players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, properties: [...p.properties, fx.tileId] } : p)),
          pendingPurchaseTileId: null,
          auction: null
        });
        break;
      case "build":
      case "sell":
        money(fx.playerId, fx.kind === "build" ? -fx.amount : fx.amount);
        this.patch({ buildings: { ...state.buildings, [fx.tileId]: fx.level } });
        break;
      case "mortgage":
        money(fx.playerId, fx.on ? fx.amount : -fx.amount);
        break;
      case "auctionOpen":
        this.patch({ auction: next.auction, pendingPurchaseTileId: null });
        banner("ประมูล!", SUN, nameOf(fx.tileId));
        break;
      case "bid":
      case "pass":
        if (next.auction) this.patch({ auction: next.auction });
        break;
      case "auctionEnd":
        this.emit({ banner: null });
        if (!fx.winnerId) banner("ไม่มีใครประมูล", "#dde2ee");
        break;
      case "offer":
        this.patch({ trade: next.trade });
        break;
      case "tradeEnd":
        this.patch({ trade: null });
        banner(fx.accepted ? "ตกลงแลกเปลี่ยน!" : "ไม่รับข้อเสนอ", fx.accepted ? "#5fe0a0" : "#ff8d96");
        break;
      case "bankrupt":
        banner("ล้มละลาย!", "#ff8d96", player(fx.playerId)?.name, fx.playerId);
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, status: "bankrupt", money: 0 } : p)) });
        break;
      case "jailOut":
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, inJail: false } : p)) });
        break;
      case "move":
        if (fx.mode === "jail") {
          banner("เข้าคุก!", "#ff8d96", player(fx.playerId)?.name, fx.playerId);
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
