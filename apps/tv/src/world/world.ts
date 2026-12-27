import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BOARD, type GameFx, type GameState } from "@siamsetthi/rules";
import { BEAT, fxDuration, walkSteps } from "@siamsetthi/shared";
import picture from "./board.webp";
import { Board } from "./board";
import { CameraRig } from "./camera";
import { Dice } from "./dice";
import { Effects } from "./effects";
import { createMaterials } from "./kit";
import { INDEX_OF, PLAZA, SPOTS, VIEW } from "./layout";
import { Piece } from "./pieces";
import { Traffic } from "./traffic";
import { Tweens } from "./tween";

export type Cue =
  | "dice" | "hop" | "land" | "coin" | "coinOut" | "buy" | "build" | "card" | "jail" | "free"
  | "gavel" | "bid" | "whoosh" | "turn" | "bust" | "win" | "firework" | "start" | "stamp";

export interface WorldOptions {
  onCue: (cue: Cue, strength?: number) => void;
}

const GOLD = "#ffc53d";
const GREEN = "#0f9d62";
const RED = "#e2333f";
const PARTY = ["#ff4757", "#ffc53d", "#36b3f5", "#22c07a", "#8f5bff", "#ff8ac2", "#ffffff"];

/** Most screens hold 60 frames a second easily. If one can't, draw fewer pixels rather than stutter. */
const STEPS = [1, 0.85, 0.7, 0.55];
const STEP_KEY = "siamsetthi.tv.sharpness";

/**
 * The live part of the picture. The board and the city are one painted image
 * (see src/bake); on top of it this draws only what moves. React never touches
 * three.js; it calls `sync`, `perform` and a few setters.
 */
export class World {
  readonly tweens = new Tweens();
  readonly rig = new CameraRig();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private backdrop: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private board: Board;
  private dice: Dice;
  private effects: Effects;
  private traffic: Traffic;
  private pieces = new Map<string, Piece>();
  private materials;
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private logo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private marked = -1;
  private markPower = 0;
  private time = 0;
  private last = 0;
  private raf = 0;
  private party = 0;
  private state: GameState | null = null;
  private step = Math.min(STEPS.length - 1, Number(localStorage.getItem(STEP_KEY) ?? 0) || 0);
  private watch = { frames: 0, time: 0, slow: 0, grace: 4 };
  /** Smoothed frames per second, for the settings screen. */
  fps = 60;

  /** The picture and the fonts (for labels drawn into textures) must be ready first. */
  static async create(canvas: HTMLCanvasElement, options: WorldOptions): Promise<World> {
    const load = new THREE.ImageBitmapLoader();
    load.setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const [image] = await Promise.all([load.loadAsync(picture), ...[800, 900].map((w) => document.fonts.load(`${w} 40px "LINE Seed Sans TH"`, "กฐี฿0"))]);
    return new World(canvas, options, image);
  }

  private constructor(private canvas: HTMLCanvasElement, private options: WorldOptions, image: ImageBitmap) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance", stencil: false });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.setClearColor("#1689a6");

    const map = new THREE.Texture(image);
    map.flipY = false; // already turned while decoding
    map.anisotropy = 1;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.needsUpdate = true;
    this.backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, crop: { value: new THREE.Vector4(0, 0, 1, 1) } },
        vertexShader: "uniform vec4 crop; varying vec2 u; void main() { u = crop.xy + uv * crop.zw; gl_Position = vec4(position.xy, 0.9999, 1.0); }",
        fragmentShader: "uniform sampler2D map; varying vec2 u; void main() { gl_FragColor = vec4(texture2D(map, u, -0.35).rgb, 1.0); }",
        depthTest: false,
        depthWrite: false
      })
    );
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -10;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: 128 }).texture;
    pmrem.dispose();
    this.materials = createMaterials(environment);
    this.board = new Board(this.materials, this.tweens);
    this.dice = new Dice(environment);
    this.effects = new Effects(this.materials, this.tweens);
    this.traffic = new Traffic(this.materials);
    this.marker = createMarker();
    this.logo = createLogo();
    // the same sun as in the painted picture
    const sun = new THREE.DirectionalLight("#fff0d8", 2.5);
    sun.position.set(-0.62, 1.15, 0.42);
    this.scene.add(this.backdrop, this.logo, this.traffic.group, this.board.group, this.dice.group, this.effects.group, this.marker, sun, new THREE.HemisphereLight("#e4edff", "#b9a88f", 1.55));

    this.resize();
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    this.lobby();
    this.rig.tick(0, 0);
    this.rig.cut();
    // Compile everything now, so the first throw or the first house doesn't hitch.
    this.dice.prepare();
    this.renderer.compile(this.scene, this.rig.camera);
    this.start();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibility);
    this.renderer.dispose();
  }

  /* ------------------------------- rendering ------------------------------ */

  /** Match the canvas to real screen pixels, so nothing is resampled on its way to the panel. */
  resize = (): void => {
    const box = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 3200 / Math.max(1, box.width)) * STEPS[this.step];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.max(16, Math.round(box.width * ratio)), Math.max(16, Math.round(box.height * ratio)), false);
  };

  private visibility = (): void => {
    if (document.hidden) cancelAnimationFrame(this.raf);
    else this.start();
  };

  private start(): void {
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(Math.max(0, now - this.last) / 1000);
      this.last = now;
    };
    this.raf = requestAnimationFrame(loop);
  }

  private frame(real: number): void {
    // A hitch must not teleport things, but the show has to stay on the engine's clock.
    const dt = Math.min(real, 0.1);
    this.time += dt;
    if (real > 0) this.fps += (1 / Math.max(real, 0.004) - this.fps) * 0.05;
    this.tweens.tick(Math.min(real, 0.5));
    this.traffic.tick(this.time);
    for (const piece of this.pieces.values()) piece.tick(dt, this.time);
    this.tickMarker(dt);
    if (this.party > 0) this.tickParty(dt);
    this.rig.tick(dt, this.time);
    const { x, y, w, h } = this.rig.crop;
    this.backdrop.material.uniforms.crop.value.set(x, y, w, h);
    this.effects.tick(dt, this.canvas.height / (h * 11.232));
    this.renderer.render(this.scene, this.rig.camera);
    this.pace(real);
  }

  /** Give up sharpness only when the screen really can't keep up for several seconds. */
  private pace(real: number): void {
    const { watch } = this;
    if (real > 0.25) return; // the page was asleep, not slow
    if (watch.grace > 0) return void (watch.grace -= real);
    watch.frames += 1;
    watch.time += real;
    if (watch.time < 2) return;
    watch.slow = watch.frames / watch.time < 38 ? watch.slow + 1 : 0;
    watch.frames = watch.time = 0;
    if (watch.slow < 3 || this.step >= STEPS.length - 1) return;
    watch.slow = 0;
    watch.grace = 2;
    this.step += 1;
    localStorage.setItem(STEP_KEY, String(this.step));
    this.resize();
  }

  private tickMarker(dt: number): void {
    const on = this.marked >= 0 ? 1 : 0;
    this.markPower += (on - this.markPower) * Math.min(1, dt * 8);
    this.marker.visible = this.markPower > 0.02;
    this.marker.material.uniforms.power.value = this.markPower;
    this.marker.material.uniforms.beat.value = 0.5 + 0.5 * Math.sin(this.time * 5);
    // the name on the plaza makes way for the dice
    const { material } = this.logo;
    material.opacity += ((this.dice.shown ? 0 : 1) - material.opacity) * Math.min(1, dt * 9);
    this.logo.visible = material.opacity > 0.02;
  }

  private tickParty(dt: number): void {
    this.party -= dt;
    if (this.party > 0) return;
    this.party = 0.3 + Math.random() * 0.4;
    const [x, z] = [(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 7];
    this.effects.burst(x, 1, z, { count: 34, colors: PARTY, speed: 4.4, lift: 2.6, size: 0.3, life: 2, gravity: 3.4, drag: 1.7 });
    this.options.onCue("firework", 0.4 + Math.random() * 0.4);
  }

  /* --------------------------------- state -------------------------------- */

  /** Show `state` exactly, with no animation. Called after every performance and on (re)connect. */
  sync(state: GameState): void {
    this.state = state;
    this.board.sync(state);
    for (const [id, piece] of this.pieces) {
      const player = state.players.find((p) => p.id === id);
      if (player && player.color === piece.color && player.status === "active") continue;
      this.scene.remove(piece.group);
      this.pieces.delete(id);
    }
    for (const player of state.players) {
      if (player.status !== "active") continue;
      let piece = this.pieces.get(player.id);
      if (!piece) {
        piece = new Piece(player, this.materials, this.tweens);
        this.pieces.set(player.id, piece);
        this.scene.add(piece.group);
      }
      const moved = piece.tile !== player.position;
      piece.tile = player.position;
      if (moved) piece.place(0, 1);
      piece.active = state.phase === "playing" && state.currentPlayerId === player.id;
      piece.setCaged(player.inJail);
    }
    this.arrange(false);
    this.mark(state.auction?.tileId ?? state.pendingPurchaseTileId);
    if (state.phase !== "finished") this.party = 0;
  }

  /** Spread out pieces that share a tile. */
  private arrange(animated = true): void {
    const byTile = new Map<number, Piece[]>();
    for (const piece of this.pieces.values()) byTile.set(piece.tile, [...(byTile.get(piece.tile) ?? []), piece]);
    for (const list of byTile.values()) {
      list.forEach((piece, slot) => (animated ? void piece.settle(slot, list.length) : piece.place(slot, list.length)));
    }
  }

  private mark(tileId: string | null | undefined): void {
    this.marked = tileId ? INDEX_OF[tileId] : -1;
    if (this.marked < 0) return;
    const { x, z, w, d } = SPOTS[this.marked];
    this.marker.position.set(x, 0.016, z);
    this.marker.material.uniforms.half_.value.set(w / 2 - 0.02, d / 2 - 0.02);
  }

  setPace(pace: number): void {
    this.tweens.speed = pace;
  }

  setCinematic(on: boolean): void {
    this.rig.cinematic = on;
    if (!on && this.state?.phase === "playing") this.rig.overview();
  }

  lobby(): void {
    this.rig.drift();
  }

  /** Between performances: the whole board, with whatever is for sale glowing. */
  rest(state: GameState): void {
    if (state.phase !== "playing") return;
    this.rig.overview();
    this.dice.prepare();
  }

  /** Ground position of a player's piece, or the middle of the board for the bank. */
  private at(playerId: string | null): THREE.Vector3 {
    const piece = playerId ? this.pieces.get(playerId) : null;
    return piece ? piece.position.clone().setY(0) : new THREE.Vector3(PLAZA.x, 0, PLAZA.z);
  }

  private colorOf(playerId: string): string {
    return this.state?.players.find((p) => p.id === playerId)?.color ?? GOLD;
  }

  /* ------------------------------ performance ----------------------------- */

  /** Act out one effect. Takes `fxDuration(fx)` ms at pace 1. `next` is the state being moved to. */
  async perform(fx: GameFx, next: GameState): Promise<void> {
    const total = fxDuration(fx);
    const { onCue } = this.options;
    const { effects, tweens, rig } = this;
    const filled = (ms: number, ...work: Promise<unknown>[]) => Promise.all([tweens.wait(ms), ...work]).then(() => undefined);

    switch (fx.kind) {
      case "start":
        onCue("start");
        this.party = 0;
        rig.overview();
        effects.ring(PLAZA.x, PLAZA.z, "#ffffff", 5, 1500);
        effects.burst(PLAZA.x, 0.3, PLAZA.z, { count: 130, colors: PARTY, speed: 6.5, lift: 3.6, size: 0.3, life: 2, spread: 1.2, gravity: 4 });
        return filled(total);

      case "turn": {
        for (const [id, piece] of this.pieces) piece.active = id === fx.playerId;
        this.mark(null);
        this.dice.hide();
        rig.overview();
        const { x, z } = this.at(fx.playerId);
        effects.ring(x, z, this.colorOf(fx.playerId), 1.5, 700);
        onCue("turn");
        return filled(total);
      }

      case "roll": {
        rig.look(PLAZA.x, PLAZA.z, 1.55, 3.8);
        this.mark(null);
        const step = this.dice.play(fx.dice, (at, force) => {
          const power = Math.min(1, force / 9);
          onCue("dice", power);
          rig.shake(power * 0.4);
          effects.dust(at.x, at.z, 0.5 + power * 0.6);
        });
        await tweens.run(1650, step);
        const { x, z } = this.dice.center();
        effects.label(`${fx.dice[0] + fx.dice[1]}`, x, z - 0.52, fx.doubles ? "#17203f" : "#17203f", 1300, 0.92, fx.doubles ? "#ffc53d" : "#ffffff");
        effects.ring(x, z, fx.doubles ? GOLD : "#ffffff", fx.doubles ? 2 : 1.5, 500);
        if (fx.doubles) {
          onCue("coin");
          effects.burst(x, 0.4, z, { count: 60, colors: PARTY, speed: 4.4, lift: 2, size: 0.24, life: 1.2 });
        }
        return tweens.wait(total - 1650);
      }

      case "move": {
        const piece = this.pieces.get(fx.playerId);
        if (!piece) return tweens.wait(total);
        if (fx.mode === "walk") {
          const steps = walkSteps(fx.from, fx.to);
          for (let i = 1; i <= steps; i += 1) {
            const hop = piece.hop((fx.from + i) % BOARD.length, BEAT.step);
            void tweens.run(BEAT.step, () => rig.follow(piece.position.x, piece.position.z));
            await hop;
            onCue("hop", i / steps);
          }
        } else if (fx.mode === "fly") {
          onCue("whoosh");
          rig.overview();
          await piece.fly(fx.to, total - 300, 2.2, Math.PI * 4, (x, y, z) => effects.burst(x, y, z, { count: 1, colors: [piece.color, "#ffffff"], speed: 0.5, size: 0.22, life: 0.6, gravity: 0.5, round: true }));
        } else {
          onCue("jail");
          rig.shake(0.4);
          rig.overview();
          await piece.fly(fx.to, 1250, 2.8, Math.PI * 2, (x, y, z) => effects.burst(x, y, z, { count: 1, colors: [RED, "#4b7bec"], speed: 0.6, size: 0.24, life: 0.5, gravity: 0.4, round: true }));
          await piece.dropCage(550);
          onCue("stamp");
          rig.shake(0.8);
        }
        const { x, z } = piece.position;
        effects.dust(x, z);
        effects.ring(x, z, piece.color, 1.1, 450);
        onCue("land");
        this.arrange();
        return tweens.wait(fx.mode === "walk" ? BEAT.land : 300);
      }

      case "pay": {
        const from = this.at(fx.from);
        const to = this.at(fx.to);
        const count = Math.min(12, 4 + Math.round(fx.amount / 200));
        rig.overview();
        rig.shake(fx.from && fx.amount >= 1500 ? 0.5 : 0);
        const text = `฿${fx.amount.toLocaleString()}`;
        if (fx.from) effects.label(`−${text}`, from.x, from.z - 0.5, RED);
        const land = tweens.wait(total * 0.5).then(() => {
          if (fx.to) effects.label(`+${text}`, to.x, to.z - 0.5, GREEN);
        });
        onCue(fx.to && !fx.from ? "coin" : "coinOut");
        return filled(total, land, effects.coinsFly(from, to, count, total * 0.92, () => onCue("coin", 0.35)));
      }

      case "buy": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        const color = this.colorOf(fx.playerId);
        rig.tile(index, 1.35);
        this.mark(null);
        await tweens.wait(420);
        onCue("buy");
        rig.shake(0.35);
        effects.ring(x, z, color, 1.7, 700);
        effects.burst(x, 0.2, z, { count: 80, colors: [color, "#ffffff", GOLD], speed: 4, lift: 2.4, size: 0.24, life: 1.2, spread: 0.45 });
        return filled(total - 420, this.board.claim(index, color));
      }

      case "build": {
        const index = INDEX_OF[fx.tileId];
        rig.tile(index, 1.6);
        onCue("whoosh", 0.4);
        return filled(
          total,
          this.board.build(index, fx.level, (x, z) => {
            onCue("build", fx.level === 5 ? 1 : 0.7);
            rig.shake(fx.level === 5 ? 0.9 : 0.5);
            effects.dust(x, z, fx.level === 5 ? 2 : 1.3);
            effects.ring(x, z, "#ffffff", fx.level === 5 ? 1.7 : 0.9, 550);
            if (fx.level === 5) effects.burst(x, 0.5, z, { count: 90, colors: PARTY, speed: 4.2, lift: 3, size: 0.24, life: 1.5 });
          })
        );
      }

      case "sell": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        rig.tile(index, 1.35);
        this.board.setLevel(index, fx.level);
        effects.dust(x, z, 1.6);
        effects.label(`+฿${fx.amount.toLocaleString()}`, x, z - 0.3, GREEN, 900);
        onCue("coin");
        return tweens.wait(total);
      }

      case "mortgage": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        rig.tile(index, 1.35);
        this.board.setMortgaged(index, fx.on);
        effects.label(`${fx.on ? "+" : "−"}฿${fx.amount.toLocaleString()}`, x, z - 0.3, fx.on ? GREEN : RED, 900);
        onCue("stamp");
        rig.shake(0.3);
        return tweens.wait(total);
      }

      case "auctionOpen": {
        const { x, z } = SPOTS[INDEX_OF[fx.tileId]];
        this.mark(fx.tileId);
        rig.overview();
        onCue("gavel");
        effects.ring(x, z, GOLD, 1.8, 800);
        return tweens.wait(total);
      }

      case "bid": {
        onCue("bid");
        const { x, z } = SPOTS[Math.max(0, this.marked)];
        effects.ring(x, z, this.colorOf(fx.playerId), 1.4, 500);
        return tweens.wait(total);
      }

      case "auctionEnd":
        onCue("gavel");
        if (!fx.winnerId) this.mark(null);
        return tweens.wait(total);

      case "tradeEnd": {
        if (!fx.accepted) return tweens.wait(total * 0.4);
        const from = this.at(fx.fromId);
        const to = this.at(fx.toId);
        onCue("buy");
        rig.overview();
        const swapped = SPOTS.filter(({ index }) => {
          const id = BOARD[index].id;
          return this.state?.ownership[id] !== next.ownership[id];
        });
        return filled(
          total,
          effects.coinsFly(from, to, 6, total * 0.8),
          effects.coinsFly(to, from, 6, total * 0.8),
          ...swapped.map(({ index }) => this.board.claim(index, next.players.find((p) => p.id === next.ownership[BOARD[index].id])?.color ?? GOLD))
        );
      }

      case "jailStay":
        onCue("jail", 0.4);
        rig.tile(10, 1.35);
        return filled(total, this.pieces.get(fx.playerId)?.rattle(700) ?? Promise.resolve());

      case "jailOut": {
        onCue("free");
        rig.tile(10, 1.35);
        const { x, z } = this.at(fx.playerId);
        effects.ring(x, z, "#22c07a", 1.6, 800);
        effects.label("อิสระแล้ว!", x, z - 0.6, GREEN, 1100);
        return filled(total, this.pieces.get(fx.playerId)?.liftCage(700) ?? Promise.resolve());
      }

      case "bankrupt": {
        const piece = this.pieces.get(fx.playerId);
        if (!piece) return tweens.wait(total);
        onCue("bust");
        const { x, z } = piece.position;
        rig.look(x * 0.9, z * 0.9, 1.4);
        await tweens.wait(500);
        rig.shake(1);
        effects.dust(x, z, 3);
        effects.burst(x, 0.3, z, { count: 70, colors: ["#5b6684", piece.color, "#ffffff"], speed: 4.4, lift: 1.5, size: 0.26, life: 1.3 });
        return filled(total - 500, piece.collapse(900));
      }

      case "win":
        this.party = 0.01;
        onCue("win");
        this.dice.hide();
        rig.drift();
        return tweens.wait(total);

      case "card": {
        onCue("card");
        rig.overview();
        const { x, z } = this.at(fx.playerId);
        effects.burst(x, 0.3, z, { count: 30, colors: fx.deck === "chance" ? ["#8f5bff", "#ffe270", "#ffffff"] : ["#ff9417", "#ffe270", "#ffffff"], speed: 2.6, lift: 2, size: 0.22, life: 1.1 });
        return tweens.wait(total);
      }

      default:
        return tweens.wait(total);
    }
  }

  /** Drop whatever is mid-air (a new game was started). */
  interrupt(): void {
    this.tweens.finishAll();
    this.dice.hide();
  }

  /** Values currently facing up — lets tests confirm the dice show what the engine rolled. */
  diceShown(): number[] {
    return this.dice.read();
  }

  stats(): { fps: number; calls: number; triangles: number; width: number; sharp: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { fps: Math.round(this.fps), calls, triangles, width: this.canvas.width, sharp: STEPS[this.step] };
  }
}

/** The game's name, lying on the plaza. */
function createLogo(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const [w, h, u] = [2.6, 1.8, 300];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w * u, h * u];
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `900 ${0.62 * u}px "LINE Seed Sans TH"`;
  g.fillStyle = "#ffffff";
  g.fillText("เศรษฐี", (w / 2) * u, (h / 2 - 0.37) * u);
  g.fillStyle = "#ffc53d";
  g.fillText("สยาม", (w / 2) * u, (h / 2 + 0.38) * u);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), material);
  mesh.position.set(PLAZA.x, 0, PLAZA.z + 0.04);
  mesh.renderOrder = -5;
  return mesh;
}

/** A bright frame that breathes around the tile that is up for sale. */
function createMarker(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { power: { value: 0 }, beat: { value: 0 }, half_: { value: new THREE.Vector2(0.5, 0.5) } },
    vertexShader: `uniform vec2 half_; varying vec2 p; void main() { p = position.xz * (half_ + 0.3); gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0.0, p.y, 1.0); }`,
    fragmentShader: `
      uniform vec2 half_; uniform float power, beat; varying vec2 p;
      void main() {
        vec2 q = abs(p) - half_ + 0.09;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.09;
        float line = 1.0 - smoothstep(0.03, 0.045, abs(d - 0.01));
        float glow = d > 0.0 ? exp(-d * 13.0) * (0.55 + 0.35 * beat) : exp(d * 16.0) * 0.4;
        float a = max(line, glow);
        gl_FragColor = vec4(mix(vec3(1.0, 0.77, 0.24), vec3(1.0), line * (0.35 + 0.65 * beat)), a * power);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}
