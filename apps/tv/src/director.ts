import { BOARD, type CardEffect, type GameFx, type GameState, type Player } from "@siamsetthi/rules";
import { BEAT, fxDuration } from "@siamsetthi/shared";
import type { World } from "./world/world";

export interface Banner {
  id: number;
  title: string;
  sub?: string;
  color: string;
  size: "turn" | "big";
}

/** What the screen should show right now — which trails the real state while a performance is running. */
export interface View {
  state: GameState;
  busy: boolean;
  card: { card: CardEffect; deck: "chance" | "community"; playerId: string } | null;
  banner: Banner | null;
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
    this.emit({ state, busy: false, card: null, banner: null, rolling: false });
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
    this.emit({ busy: false, banner: state.phase === "finished" ? this.view!.banner : null });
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
    const banner = (title: string, color: string, sub?: string, size: Banner["size"] = "turn") =>
      this.emit({ banner: { id: (this.bannerId += 1), title, sub, color, size } });
    const total = fxDuration(fx);
    const show = this.world.perform(fx, next);

    switch (fx.kind) {
      case "start":
        this.patch({ ...next, currentPlayerId: null, turnEndsAt: null });
        banner("เริ่มเกม!", "#ffc04a", next.maxRounds ? `เล่น ${next.maxRounds} รอบ ใครรวยสุดชนะ` : "คนสุดท้ายที่ยังไม่ล้มละลายชนะ", "big");
        break;
      case "turn": {
        const p = player(fx.playerId);
        this.patch({ currentPlayerId: fx.playerId, dice: null, round: next.round, activeCard: null });
        if (p) banner(`ตาของ ${p.name}`, p.color, p.inJail ? "อยู่ในคุก" : undefined);
        break;
      }
      case "roll":
        this.emit({ rolling: true, banner: null });
        await this.world.tweens.wait(1650);
        this.patch({ dice: fx.dice, isDoubles: fx.doubles, rollCount: next.rollCount });
        this.emit({ rolling: false });
        if (fx.doubles) banner("แต้มคู่!", "#ffe14a", undefined, "big");
        break;
      case "card":
        this.emit({ card: { card: fx.card, deck: fx.deck, playerId: fx.playerId }, banner: null });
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
        banner("ประมูล!", "#ffc04a", BOARD.find((t) => t.id === fx.tileId)?.name, "big");
        break;
      case "bid":
      case "pass":
        if (next.auction) this.patch({ auction: next.auction });
        break;
      case "auctionEnd":
        this.emit({ banner: null });
        if (!fx.winnerId) banner("ไม่มีใครประมูล", "#cbb7c9", undefined, "big");
        break;
      case "offer":
        this.patch({ trade: next.trade });
        break;
      case "tradeEnd":
        this.patch({ trade: null });
        banner(fx.accepted ? "ตกลงแลกเปลี่ยน!" : "ไม่รับข้อเสนอ", fx.accepted ? "#7dff9a" : "#ff8a7a", undefined, "big");
        break;
      case "bankrupt":
        banner("ล้มละลาย!", "#ff6a5a", player(fx.playerId)?.name, "big");
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, status: "bankrupt", money: 0 } : p)) });
        break;
      case "jailOut":
        this.patch({ players: this.view!.state.players.map((p) => (p.id === fx.playerId ? { ...p, inJail: false } : p)) });
        break;
      case "move":
        if (fx.mode === "jail") {
          banner("เข้าคุก!", "#ff6a5a", player(fx.playerId)?.name, "big");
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
