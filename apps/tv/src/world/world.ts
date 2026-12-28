import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BOARD, ownable, type GameFx, type GameState } from "@siamsetthi/rules";
import { BEAT, fxDuration, walkSteps } from "@siamsetthi/shared";
import type { Hit } from "@siamsetthi/shared/src/audio";
import picture from "./board.webp";
import { Board } from "./board";
import { Dice } from "./dice";
import { Effects } from "./effects";
import { createMaterials } from "./kit";
import { INDEX_OF, PICTURE, PLAZA, SPOTS, VIEW } from "./layout";
import { createEye, frame } from "./lens";
import { Piece } from "./pieces";
import { Traffic } from "./traffic";
import { Tweens } from "./tween";

export interface WorldOptions {
  onCue: (sound: string, hit?: Hit) => void;
}

const GOLD = "#ffc53d";
const RED = "#e2333f";
const PARTY = ["#ff4757", "#ffc53d", "#36b3f5", "#22c07a", "#8f5bff", "#ff8ac2", "#ffffff"];
/** Semitones of a major pentatonic scale, going up. */
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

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
  private camera = createEye();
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
  private sun = new THREE.DirectionalLight("#fff0d8", 2.5);
  private sky = new THREE.HemisphereLight("#e4edff", "#b9a88f", 1.55);
  /** House lights: 0 = day, 1 = down, so whatever is on stage stands out. */
  private night = 0;
  private dusk = 0;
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
    // The picture has exactly two pixels per screen pixel, so plain averaging is as sharp as it gets.
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    this.backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, crop: { value: new THREE.Vector4(0, 0, 1, 1) }, night: { value: 0 } },
        vertexShader: "uniform vec4 crop; varying vec2 u; void main() { u = crop.xy + uv * crop.zw; gl_Position = vec4(position.xy, 0.9999, 1.0); }",
        fragmentShader: "uniform sampler2D map; uniform float night; varying vec2 u; void main() { gl_FragColor = vec4(texture2D(map, u).rgb * mix(vec3(1.0), vec3(0.2, 0.25, 0.5), night), 1.0); }",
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
    this.sun.position.set(-0.62, 1.15, 0.42);
    this.scene.add(this.backdrop, this.logo, this.traffic.group, this.board.group, this.dice.group, this.effects.group, this.marker, this.sun, this.sky);

    this.resize();
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    // The whole board, always. The picture never pans, zooms or shakes: on a big TV that made people dizzy.
    frame(this.camera, 0, 0, VIEW.w, VIEW.h);
    const [w, h] = [VIEW.w / PICTURE.w, VIEW.h / PICTURE.h];
    this.backdrop.material.uniforms.crop.value.set((1 - w) / 2, (1 - h) / 2, w, h);
    // Compile everything now, so the first throw or the first house doesn't hitch.
    this.dice.prepare();
    this.renderer.compile(this.scene, this.camera);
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
    this.tickNight(dt);
    if (this.party > 0) this.tickParty(dt);
    this.effects.tick(dt, this.canvas.height / VIEW.h);
    this.renderer.render(this.scene, this.camera);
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

  /** Turn the lights on the board down (1) or back up (0). Sparks, coins and fireworks keep their full glow. */
  setNight(level: number): void {
    this.night = level;
  }

  private tickNight(dt: number): void {
    if (Math.abs(this.night - this.dusk) < 0.004) return;
    this.dusk += (this.night - this.dusk) * Math.min(1, dt * 7);
    (this.backdrop.material as THREE.ShaderMaterial).uniforms.night.value = this.dusk;
    this.sun.intensity = 2.5 * (1 - 0.6 * this.dusk);
    this.sky.intensity = 1.55 * (1 - 0.6 * this.dusk);
  }

  private tickMarker(dt: number): void {
    const on = this.marked >= 0 ? 1 : 0;
    this.markPower += (on - this.markPower) * Math.min(1, dt * 8);
    this.marker.visible = this.markPower > 0.02;
    this.marker.material.uniforms.power.value = this.markPower;
    this.marker.material.uniforms.beat.value = 0.5 + 0.5 * Math.sin(this.time * 5);
    // the name on the plaza makes way for the dice, and for the bigger one in the lobby
    const { material } = this.logo;
    material.opacity += ((this.dice.shown || this.night || this.state?.phase !== "playing" ? 0 : 1) - material.opacity) * Math.min(1, dt * 9);
    this.logo.visible = material.opacity > 0.02;
  }

  /** The winner's show: rockets climb from the bottom of the screen and burst. */
  private tickParty(dt: number): void {
    this.party -= dt;
    if (this.party > 0) return;
    this.party = 0.45 + Math.random() * 0.5;
    const { onCue } = this.options;
    const [x, z] = [(Math.random() - 0.5) * 13, -4 + Math.random() * 4.6];
    const from = { x: x * 0.7, z: 5.6 };
    const color = PARTY[Math.floor(Math.random() * 6)];
    const pan = x / 10;
    onCue("rocket", { pan, gain: 0.55, rate: 0.9 + Math.random() * 0.25 });
    void this.tweens
      .run(800, (t) => {
        const k = 1 - (1 - t) ** 2;
        this.effects.burst(from.x + (x - from.x) * k, 1.2, from.z + (z - from.z) * k, { count: 1, colors: ["#ffe9a8"], speed: 0.3, size: 0.42, life: 0.4, gravity: 1, drag: 2, shape: "glow", sky: true });
      })
      .then(() => {
        if (this.party <= 0) return; // a new game started meanwhile
        const colors = [color, "#ffffff"];
        this.effects.burst(x, 1.2, z, { count: 1, colors: ["#ffffff"], speed: 0, size: 3.4, life: 0.3, gravity: 0, shape: "glow", sky: true });
        this.effects.burst(x, 1.2, z, { count: 34, colors, speed: 5.2, even: true, size: 0.42, life: 1.4, gravity: 1.7, drag: 2.1, shape: "spark", sky: true });
        this.effects.burst(x, 1.2, z, { count: 18, colors: ["#ffe270", color], speed: 3, size: 0.4, life: 1.7, gravity: 1.3, drag: 1.8, shape: "star", sky: true });
        onCue("burst", { pan, gain: 0.5 + Math.random() * 0.35, rate: 0.85 + Math.random() * 0.35 });
      });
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
    if (state.phase !== "finished" && this.party) this.celebrate(false);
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

  /** Between performances: work out the next throw while nothing moves. */
  rest(state: GameState): void {
    if (state.phase === "playing") this.dice.prepare();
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
    const { effects, tweens } = this;
    const filled = (ms: number, ...work: Promise<unknown>[]) => Promise.all([tweens.wait(ms), ...work]).then(() => undefined);
    /** A sound that comes from where it happens. */
    const cue = (name: string, x = 0, hit: Hit = {}) => this.options.onCue(name, { pan: Math.max(-0.7, Math.min(0.7, x / 9)), ...hit });

    switch (fx.kind) {
      case "start": {
        cue("start");
        this.celebrate(false);
        // the drum roll takes 0.9 s, then everything goes off at once
        for (let i = 0; i < 3; i += 1) {
          effects.ring(PLAZA.x, PLAZA.z, GOLD, 1.6 + i * 0.5, 420);
          effects.twinkle(PLAZA.x, PLAZA.z, 6 + i * 5);
          await tweens.wait(300);
        }
        effects.shine(PLAZA.x, PLAZA.z, "#ffd34d", 5.6, 1800);
        effects.ring(PLAZA.x, PLAZA.z, "#ffffff", 5.5, 1100);
        effects.burst(PLAZA.x, 0.3, PLAZA.z, { count: 120, colors: PARTY, speed: 7, lift: 3.6, size: 0.3, life: 2, spread: 1.2, gravity: 4 });
        effects.burst(PLAZA.x, 0.3, PLAZA.z, { count: 40, colors: ["#ffe270", "#ffffff"], speed: 8, size: 0.5, life: 0.8, shape: "spark", gravity: 2 });
        for (const side of [-1, 1]) this.cannon(side);
        return tweens.wait(total - 900);
      }

      case "lastRound":
        cue("last");
        for (let i = 0; i < 3; i += 1) {
          effects.ring(PLAZA.x, PLAZA.z, RED, 3.4, 700);
          await tweens.wait(400);
        }
        effects.shine(PLAZA.x, PLAZA.z, "#ff5a68", 5, 800);
        return tweens.wait(total - 1200);

      case "turn": {
        for (const [id, piece] of this.pieces) piece.active = id === fx.playerId;
        this.mark(null);
        this.dice.hide();
        const { x, z } = this.at(fx.playerId);
        const color = this.colorOf(fx.playerId);
        effects.ring(x, z, color, 1.6, 700);
        effects.beam(x, z, color, 900, 0.5, 3);
        cue("turn", x);
        return filled(total);
      }

      case "roll": {
        this.mark(null);
        cue("roll");
        const step = this.dice.play(fx.dice, (at, force) => {
          const power = Math.min(1, force / 9);
          cue("dice", at.x, { gain: 0.35 + power * 0.9, rate: 0.92 + Math.random() * 0.16 });
          effects.dust(at.x, at.z, 0.5 + power * 0.6);
          if (power > 0.45) effects.sparks(at.x, 0.1, at.z, Math.round(power * 9));
        });
        await tweens.run(1650, step);
        const { x, z } = this.dice.center();
        effects.shine(x, z, fx.doubles ? "#ffb700" : "#5f8dff", fx.doubles ? 2.8 : 2.1, total - 1650);
        effects.ring(x, z, fx.doubles ? GOLD : "#ffffff", fx.doubles ? 2.3 : 1.6, 500);
        cue(fx.doubles ? "doubles" : "total");
        if (fx.doubles) {
          effects.burst(x, 0.4, z, { count: 70, colors: PARTY, speed: 5, lift: 2.4, size: 0.26, life: 1.3 });
          effects.sparks(x, 0.3, z, 26);
        }
        return tweens.wait(total - 1650);
      }

      case "move": {
        const piece = this.pieces.get(fx.playerId);
        if (!piece) return tweens.wait(total);
        const trail = (x: number, y: number, z: number, size = 0.34) => effects.burst(x, y, z, { count: 1, colors: [piece.color], speed: 0.15, size, life: 0.5, gravity: 0, drag: 2, shape: "glow" });
        if (fx.mode === "walk") {
          const steps = walkSteps(fx.from, fx.to);
          // light up where they are heading, so the room can start cheering or groaning
          this.mark(BOARD[fx.to].id);
          for (let i = 1; i <= steps; i += 1) {
            const hop = piece.hop((fx.from + i) % BOARD.length, BEAT.step);
            void tweens.run(BEAT.step, () => {
              trail(piece.position.x, 0.3, piece.position.z - 0.15);
            });
            await hop;
            const note = LADDER[Math.min(LADDER.length - 1, i - 1 + Math.max(0, LADDER.length - steps))];
            cue("hop", piece.position.x, { rate: 2 ** (note / 12), gain: 0.7 + (i / steps) * 0.3 });
            if (i < steps) effects.dust(piece.position.x, piece.position.z, 0.45);
          }
          this.mark(null);
        } else if (fx.mode === "fly") {
          cue("fly", piece.position.x);
          await piece.fly(fx.to, total - 300, 2.2, Math.PI * 4, (x, y, z) => {
            trail(x, y, z, 0.6);
            effects.burst(x, y, z, { count: 1, colors: ["#ffffff", "#ffe270"], speed: 0.7, size: 0.32, life: 0.7, gravity: 0.6, shape: "star" });
          });
        } else {
          cue("siren");
          await piece.fly(fx.to, 1250, 2.8, Math.PI * 2, (x, y, z) => effects.burst(x, y, z, { count: 2, colors: ["#ff3d50", "#3d7bff"], speed: 0.8, size: 0.5, life: 0.5, gravity: 0.2, shape: "glow" }));
          await piece.dropCage(380);
          cue("slam", piece.position.x);
          effects.sparks(piece.position.x, 0.2, piece.position.z, 26);
          effects.ring(piece.position.x, piece.position.z, RED, 2, 600);
          await tweens.wait(170);
        }
        const { x, z } = piece.position;
        effects.dust(x, z);
        effects.ring(x, z, piece.color, 1.3, 450);
        if (fx.mode !== "jail") cue("land", x);
        this.arrange();
        return tweens.wait(fx.mode === "walk" ? BEAT.land : 300);
      }

      case "pay": {
        const from = this.at(fx.from);
        const to = this.at(fx.to);
        const big = fx.amount >= 1500;
        const count = Math.min(18, 5 + Math.round(fx.amount / 160));
        const text = `฿${fx.amount.toLocaleString()}`;
        const scale = fx.amount >= 3000 ? 1.35 : big ? 1.18 : 1;
        if (fx.from) {
          effects.label(`−${text}`, from.x, from.z - 0.5, "down", 1500, scale);
          effects.ring(from.x, from.z, RED, big ? 1.9 : 1.2, 500);
          cue(big ? "rent" : "spend", from.x);
          if (big) {
            effects.sparks(from.x, 0.3, from.z, 20, ["#ff5a68", "#ffd34d"]);
          }
        } else {
          cue("cash", to.x);
          effects.beam(to.x, to.z, GOLD, 1000);
        }
        const land = tweens.wait(total * 0.5).then(() => {
          if (!fx.to) return;
          effects.label(`+${text}`, to.x, to.z - 0.5, "up", 1500, scale);
          effects.twinkle(to.x, to.z, big ? 14 : 7);
          if (fx.from) cue("cash", to.x, { gain: 0.6 });
        });
        return filled(total, land, effects.coinsFly(from, to, count, total * 0.92, (i) => cue("coin", to.x, { gain: 0.5, rate: 1 + i * 0.025 })));
      }

      case "buy": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        const color = this.colorOf(fx.playerId);
        this.mark(null);
        await tweens.wait(120);
        cue("buy", x);
        effects.shine(x, z, color, 2.3, 1050);
        effects.beam(x, z, color, 1050, 0.75, 3.6);
        effects.ring(x, z, color, 2, 700);
        effects.burst(x, 0.2, z, { count: 80, colors: [color, "#ffffff", GOLD], speed: 4.6, lift: 2.6, size: 0.25, life: 1.2, spread: 0.45 });
        effects.twinkle(x, z, 12, [color, "#ffffff"]);
        return filled(total - 120, this.board.claim(index, color));
      }

      case "street": {
        const color = this.colorOf(fx.playerId);
        const spots = SPOTS.filter(({ index }) => ownable(BOARD[index].id)?.group === fx.group);
        cue("monopoly");
        await tweens.wait(200);
        for (const [i, { x, z, index }] of spots.entries()) {
          effects.beam(x, z, i % 2 ? GOLD : color, 1700, 0.7, 4.4);
          effects.ring(x, z, GOLD, 1.7, 700);
          effects.burst(x, 0.2, z, { count: Math.round(110 / spots.length), colors: [color, "#ffffff", GOLD], speed: 4.6, lift: 3, size: 0.26, life: 1.5 });
          void this.board.claim(index, color);
          await tweens.wait(130);
        }
        for (const { x, z } of spots) effects.twinkle(x, z, 9, ["#ffe270", "#ffffff"], 0.5);
        return tweens.wait(total - 200 - spots.length * 130);
      }

      case "build": {
        const index = INDEX_OF[fx.tileId];
        const hotel = fx.level === 5;
        cue(hotel ? "hotel" : "build", SPOTS[index].x, { delay: hotel ? 0.04 : 0.14 });
        return filled(
          total,
          this.board.build(index, fx.level, (x, z) => {
            effects.dust(x, z, hotel ? 2.4 : 1.5);
            effects.sparks(x, 0.1, z, hotel ? 34 : 14);
            effects.ring(x, z, "#ffffff", hotel ? 2.2 : 1.1, 550);
            if (!hotel) return effects.twinkle(x, z, 6);
            effects.shine(x, z, "#ffc53d", 2.6, 1000);
            effects.beam(x, z, GOLD, 1000, 0.8, 4);
            effects.burst(x, 0.5, z, { count: 100, colors: PARTY, speed: 4.8, lift: 3.4, size: 0.26, life: 1.6 });
          })
        );
      }

      case "sell": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        this.board.setLevel(index, fx.level);
        effects.dust(x, z, 1.8);
        effects.label(`+฿${fx.amount.toLocaleString()}`, x, z - 0.3, "up", 900);
        cue("sell", x);
        return tweens.wait(total);
      }

      case "mortgage": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        this.board.setMortgaged(index, fx.on);
        effects.label(`${fx.on ? "+" : "−"}฿${fx.amount.toLocaleString()}`, x, z - 0.3, fx.on ? "up" : "down", 900);
        cue("stamp", x);
        return tweens.wait(total);
      }

      case "auctionOpen": {
        const { x, z } = SPOTS[INDEX_OF[fx.tileId]];
        this.mark(fx.tileId);
        cue("auction");
        effects.ring(x, z, GOLD, 2.2, 800);
        effects.beam(x, z, GOLD, 1200, 0.7, 4);
        return tweens.wait(total);
      }

      case "bid": {
        // every bid sounds a step higher than the last
        const steps = Math.min(LADDER.length - 1, Math.floor(Math.log2(1 + fx.amount / 90) * 1.6));
        cue("bid", 0, { rate: 2 ** (LADDER[steps] / 12) });
        const { x, z } = SPOTS[Math.max(0, this.marked)];
        const color = this.colorOf(fx.playerId);
        effects.ring(x, z, color, 1.6, 500);
        effects.twinkle(x, z, 6, [color, "#ffffff"]);
        return tweens.wait(total);
      }

      case "pass":
        cue("pass");
        return tweens.wait(total);

      case "auctionEnd":
        cue("sold");
        if (!fx.winnerId) this.mark(null);
        return tweens.wait(total);

      case "offer":
        cue("offer");
        return tweens.wait(total);

      case "tradeEnd": {
        if (!fx.accepted) {
          cue("nodeal");
          return tweens.wait(total * 0.4);
        }
        const from = this.at(fx.fromId);
        const to = this.at(fx.toId);
        cue("deal");
        const swapped = SPOTS.filter(({ index }) => {
          const id = BOARD[index].id;
          return this.state?.ownership[id] !== next.ownership[id];
        });
        return filled(
          total,
          effects.coinsFly(from, to, 8, total * 0.8),
          effects.coinsFly(to, from, 8, total * 0.8),
          ...swapped.map(({ index, x, z }) => {
            const color = next.players.find((p) => p.id === next.ownership[BOARD[index].id])?.color ?? GOLD;
            effects.beam(x, z, color, 1200);
            return this.board.claim(index, color);
          })
        );
      }

      case "jailStay":
        cue("locked", SPOTS[10].x);
        return filled(total, this.pieces.get(fx.playerId)?.rattle(700) ?? Promise.resolve());

      case "jailOut": {
        const { x, z } = this.at(fx.playerId);
        cue("free", x);
        effects.ring(x, z, "#22c07a", 1.8, 800);
        effects.beam(x, z, "#5fe0a0", 1100);
        effects.twinkle(x, z, 14, ["#5fe0a0", "#ffffff"]);
        effects.label("อิสระแล้ว!", x, z - 0.6, "up", 1100);
        return filled(total, this.pieces.get(fx.playerId)?.liftCage(700) ?? Promise.resolve());
      }

      case "bankrupt": {
        const piece = this.pieces.get(fx.playerId);
        cue("bust");
        if (!piece) return tweens.wait(total);
        const { x, z } = piece.position;
        for (let i = 0; i < 3; i += 1) {
          effects.ring(x, z, RED, 1.2 + i * 0.2, 300);
          await tweens.wait(230);
        }
        effects.dust(x, z, 3);
        effects.ring(x, z, "#ff8a3c", 3, 700);
        effects.burst(x, 0.3, z, { count: 34, colors: ["#ff8a3c", "#ffd34d", "#ff3d50"], speed: 4.4, size: 0.95, life: 0.6, gravity: 1, drag: 3, shape: "glow" });
        effects.sparks(x, 0.3, z, 44, ["#ffd34d", "#ff8a3c", "#ffffff"]);
        effects.burst(x, 0.3, z, { count: 60, colors: ["#5b6684", piece.color, "#ffffff"], speed: 5, lift: 1.8, size: 0.28, life: 1.4 });
        return filled(total - 690, piece.collapse(500), effects.coinsScatter(x, z, 18, 1500));
      }

      case "win":
        this.celebrate(true);
        cue("win");
        this.dice.hide();
        for (const side of [-1, 1]) this.cannon(side);
        return tweens.wait(total);

      case "card": {
        cue("card");
        const { x, z } = this.at(fx.playerId);
        const tint = fx.deck === "chance" ? "#8f5bff" : "#ff9417";
        effects.beam(x, z, tint, 1000);
        effects.twinkle(x, z, 14, [tint, "#ffe270", "#ffffff"]);
        // the face of the card turns up now: good news or bad
        await tweens.wait(650);
        cue(fx.card.tone === "info" ? "turn" : fx.card.tone);
        const good = fx.card.tone === "good";
        if (good) effects.burst(PLAZA.x, 0.5, PLAZA.z, { count: 70, colors: PARTY, speed: 6.4, lift: 2.4, size: 0.28, life: 1.6, spread: 1.6 });
        return tweens.wait(total - 650);
      }

      default:
        return tweens.wait(total);
    }
  }

  /** Confetti shot in from a bottom corner (−1 left, 1 right). */
  private cannon(side: number): void {
    this.effects.burst(side * 7.6, 1, 5, { count: 60, colors: PARTY, speed: 13, size: 0.32, life: 2.2, gravity: 5.5, drag: 1.5, sky: true, aim: -Math.PI / 2 - side * 0.55, cone: 0.7 });
  }

  private celebrate(on: boolean): void {
    this.party = on ? 0.5 : 0;
    this.effects.setRain(on);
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
  const [w, h, u] = [2.8, 2, 300];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w * u, h * u];
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `900 ${0.66 * u}px "LINE Seed Sans TH"`;
  g.lineJoin = "round";
  const word = (text: string, y: number, [top, bottom, side]: string[]) => {
    const [x, mid] = [(w / 2) * u, y * u];
    // a slab of letters: the side first, then the lit face
    g.strokeStyle = g.fillStyle = side;
    g.lineWidth = 0.07 * u;
    for (let d = 8; d >= 0; d -= 1) g.strokeText(text, x, mid + d * 0.0075 * u);
    const face = g.createLinearGradient(0, mid - 0.3 * u, 0, mid + 0.3 * u);
    face.addColorStop(0.2, top);
    face.addColorStop(0.8, bottom);
    g.fillStyle = face;
    g.fillText(text, x, mid);
  };
  word("เศรษฐี", h / 2 - 0.4, ["#ffffff", "#cfdcff", "#4167e8"]);
  word("สยาม", h / 2 + 0.36, ["#ffe88a", "#ffb000", "#c85f00"]);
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
