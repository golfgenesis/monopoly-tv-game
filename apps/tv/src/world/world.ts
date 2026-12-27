import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { BOARD, type GameFx, type GameState } from "@siamsetthi/rules";
import { BEAT, fxDuration, walkSteps } from "@siamsetthi/shared";
import { Board } from "./board";
import { CameraRig } from "./camera";
import { City, PLAZA } from "./city";
import { Dice } from "./dice";
import { Effects } from "./effects";
import { createMaterials } from "./kit";
import { INDEX_OF, SPOTS, TOP } from "./layout";
import { Piece } from "./pieces";
import { Governor, QUALITY, type Quality, type QualityName } from "./quality";
import { DUSK, createEnvironment, createSky, createSkyline, createWater } from "./sky";
import { Tweens } from "./tween";

export type Cue =
  | "dice" | "hop" | "land" | "coin" | "coinOut" | "buy" | "build" | "card" | "jail" | "free"
  | "gavel" | "bid" | "whoosh" | "turn" | "bust" | "win" | "firework" | "start" | "stamp";

export interface WorldOptions {
  quality: QualityName;
  onCue: (cue: Cue, strength?: number) => void;
}

const GOLD = "#ffc04a";
const PARTY = ["#ff5fa8", "#ffd23f", "#4fe3ff", "#7dff9a", "#c9a0ff", "#ff8a3c"];

/** Vignette, a breath of lens fringing and film grain, applied after tone mapping. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r = dot(c, c);
      vec2 fringe = c * r * 0.006;
      vec3 color = vec3(texture2D(tDiffuse, vUv + fringe).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - fringe).b);
      color *= 1.0 - smoothstep(0.16, 0.62, r) * 0.55;
      color += (fract(sin(dot(vUv + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
      gl_FragColor = vec4(color, 1.0);
    }`
};

/** The whole 3D table. React never touches three.js; it calls `sync`, `perform` and a few setters. */
export class World {
  readonly tweens = new Tweens();
  readonly rig = new CameraRig();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private quality: Quality;
  private governor: Governor;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private board: Board;
  private city: City;
  private dice: Dice;
  private effects: Effects;
  private pieces = new Map<string, Piece>();
  private water: ReturnType<typeof createWater>;
  private materials;
  private key: THREE.DirectionalLight;
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private marked = -1;
  private markPower = 0;
  private time = 0;
  private last = 0;
  private raf = 0;
  private frameCount = 0;
  private party = 0;
  private cssHeight = 1080;
  private state: GameState | null = null;
  /** Smoothed frames per second, for the settings screen. */
  fps = 60;

  /** Fonts must be ready first: tile faces are painted into a texture once. */
  static async create(canvas: HTMLCanvasElement, options: WorldOptions): Promise<World> {
    await Promise.all(["600 40px Mitr", "500 40px Mitr", "700 40px Mitr", "40px Chonburi"].map((f) => document.fonts.load(f, "กฐี฿0")));
    return new World(canvas, options);
  }

  private constructor(private canvas: HTMLCanvasElement, private options: WorldOptions) {
    this.quality = QUALITY[options.quality];
    this.governor = new Governor(this.quality);
    const { rich, ppu, particles, lanterns, shadow } = this.quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.governor.bloom, powerPreference: "high-performance", stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = this.governor.shadow;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.info.autoReset = false; // bloom renders several passes; count them as one frame
    this.scene.environment = createEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.42;
    this.scene.fog = new THREE.Fog(DUSK.low.clone().lerp(DUSK.high, 0.4), 60, 190);
    this.materials = createMaterials(rich);
    this.water = createWater();
    this.scene.add(createSky(), createSkyline(), this.water.mesh);

    this.city = new City(this.materials, this.water.mesh.material as THREE.Material, { rich, lanterns });
    this.board = new Board(this.materials, this.tweens, { ppu, anisotropy: this.renderer.capabilities.getMaxAnisotropy(), rich });
    this.dice = new Dice(rich);
    this.effects = new Effects(this.materials, this.tweens, particles, () => (this.cssHeight * this.renderer.getPixelRatio()) / (2 * Math.tan((this.rig.camera.fov * Math.PI) / 360)));
    this.marker = createMarker();
    this.scene.add(this.city.group, this.board.group, this.dice.group, this.effects.group, this.marker);

    // Key light from over the viewer's shoulder keeps the text readable; the sun rims everything from behind.
    this.key = new THREE.DirectionalLight("#ffdcb4", 1.75);
    this.key.position.set(-8, 17, 11);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(shadow || 512, shadow || 512);
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.radius = 2.5;
    Object.assign(this.key.shadow.camera, { left: -9.5, right: 9.5, top: 9.5, bottom: -9.5, near: 4, far: 42 });
    const sun = new THREE.DirectionalLight("#ff8a4c", 1.35);
    sun.position.copy(DUSK.sun).multiplyScalar(30).setY(7);
    this.scene.add(this.key, sun, new THREE.HemisphereLight("#b9b4ff", "#7a4458", rich ? 0.6 : 1.3));

    if (this.governor.bloom) this.buildComposer();
    this.resize();
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    this.lobby();
    this.rig.cut();
    this.start();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibility);
    this.composer?.dispose();
    this.renderer.dispose();
  }

  /* ------------------------------- rendering ------------------------------ */

  private buildComposer(): void {
    const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 1.2));
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  private resize = (): void => {
    const { innerWidth: w, innerHeight: h } = window;
    this.cssHeight = h;
    const budget = this.quality.pixels * this.governor.scale ** 2;
    const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(budget / (w * h)));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(w, h);
    this.rig.resize(w / h);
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
    this.frameCount += 1;
    if (real > 0) this.fps += (1 / Math.max(real, 0.004) - this.fps) * 0.05;
    this.tweens.tick(Math.min(real, 0.5));
    this.water.tick(this.time);
    this.city.tick(this.time);
    this.board.tick(this.time);
    for (const piece of this.pieces.values()) piece.tick(dt, this.time);
    this.effects.tick(dt);
    this.tickMarker(dt);
    if (this.party > 0) this.tickParty(dt);
    this.rig.tick(dt, this.time);
    if (this.grade) this.grade.uniforms.time.value = this.time % 10;

    // Shadows are the priciest part on a TV chip: refresh them every other frame there.
    const every = this.quality.name === "balanced" ? 2 : 1;
    this.renderer.shadowMap.autoUpdate = every === 1;
    if (every > 1 && this.frameCount % every === 0) this.renderer.shadowMap.needsUpdate = true;

    this.renderer.info.reset();
    if (this.composer && this.governor.bloom) this.composer.render(dt);
    else this.renderer.render(this.scene, this.rig.camera);

    if (this.governor.frame(real)) {
      if (!this.governor.shadow && this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.enabled = false;
        this.key.castShadow = false;
      }
      this.resize();
    }
  }

  private tickMarker(dt: number): void {
    const on = this.marked >= 0 ? 1 : 0;
    this.markPower += (on - this.markPower) * Math.min(1, dt * 6);
    this.marker.visible = this.markPower > 0.02;
    this.marker.material.uniforms.power.value = this.markPower * (0.75 + 0.25 * Math.sin(this.time * 4));
  }

  private tickParty(dt: number): void {
    this.party -= dt;
    if (this.party > 0) return;
    this.party = 0.35 + Math.random() * 0.55;
    const at = new THREE.Vector3((Math.random() - 0.5) * 17, 5.5 + Math.random() * 4, -4 - Math.random() * 8);
    this.effects.firework(at, PARTY[Math.floor(Math.random() * PARTY.length)]);
    this.options.onCue("firework", 0.5 + Math.random() * 0.5);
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
        if (state.phase === "lobby") this.welcome(piece);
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

  /** A new player drops onto the start tile. */
  private welcome(piece: Piece): void {
    void this.tweens
      .run(650, (t) => void (piece.group.position.y = TOP + (1 - t * t) * 5))
      .then(() => {
        piece.group.position.y = TOP;
        this.effects.dust(piece.position.x, piece.position.z);
        this.effects.ring(piece.position.x, piece.position.z, piece.color);
        this.options.onCue("land");
      });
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
    this.marker.position.set(x, TOP, z);
    this.marker.scale.set(w, 1, d);
  }

  setPace(pace: number): void {
    this.tweens.speed = pace;
  }

  setCinematic(on: boolean): void {
    this.rig.cinematic = on;
    if (!on && this.state?.phase === "playing") this.rig.overview();
  }

  lobby(): void {
    this.rig.orbit(25, 14, { x: 0.07, y: 0.11 });
  }

  /** Between performances: look at whatever is waiting for a decision. */
  rest(state: GameState): void {
    if (state.phase !== "playing") return;
    const tileId = state.auction?.tileId ?? state.pendingPurchaseTileId;
    if (tileId) this.rig.tile(INDEX_OF[tileId], 10.5);
    else this.rig.overview();
    this.dice.prepare();
  }

  private at(playerId: string | null): THREE.Vector3 {
    const piece = playerId ? this.pieces.get(playerId) : null;
    return piece ? piece.position.clone().setY(TOP + 0.35) : new THREE.Vector3(PLAZA.x, 0.5, PLAZA.z);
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
        effects.ring(PLAZA.x, PLAZA.z, GOLD, 7, 1800);
        effects.burst(new THREE.Vector3(PLAZA.x, 0.4, PLAZA.z), { count: 110, colors: PARTY, speed: 5.5, lift: 4.5, size: 0.24, life: 2, spread: 1.6, glow: 1.6 });
        return filled(total);

      case "turn": {
        for (const [id, piece] of this.pieces) piece.active = id === fx.playerId;
        this.mark(null);
        this.dice.hide();
        rig.overview();
        const { x, z } = this.at(fx.playerId);
        effects.ring(x, z, this.colorOf(fx.playerId), 1.7, 800);
        onCue("turn");
        return filled(total);
      }

      case "roll": {
        rig.dice();
        this.mark(null);
        const step = this.dice.play(fx.dice, (at, force) => {
          const power = Math.min(1, force / 9);
          onCue("dice", power);
          rig.shake(power * 0.3);
          effects.burst(at, { count: Math.round(5 + power * 12), colors: [GOLD, "#fff2c4"], speed: 1.2 + power * 2.2, size: 0.13, life: 0.5, glow: 1.8 });
        });
        await tweens.run(1650, step);
        const { x, y, z } = this.dice.center();
        effects.label(`${fx.dice[0] + fx.dice[1]}`, new THREE.Vector3(x, y + 0.75, z - 0.6), fx.doubles ? "#ffe14a" : "#ffffff", 1300, 1.25);
        effects.ring(x, z, fx.doubles ? GOLD : "#ffffff", fx.doubles ? 2.2 : 1.3, 600);
        if (fx.doubles) {
          onCue("coin");
          effects.burst(new THREE.Vector3(x, 0.5, z), { count: 40, colors: [GOLD, "#ffffff"], speed: 3.4, lift: 2, size: 0.2, life: 1, glow: 2 });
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
            const track = () => rig.follow(piece.position);
            void tweens.run(BEAT.step, track);
            await hop;
            onCue("hop", i / steps);
          }
        } else if (fx.mode === "fly") {
          onCue("whoosh");
          void tweens.run(total - 300, () => rig.follow(piece.position));
          await piece.fly(fx.to, total - 300, 3, Math.PI * 4, (p) => effects.burst(p, { count: 2, colors: [piece.color, "#ffffff"], speed: 0.5, size: 0.22, life: 0.7, gravity: 0.5, glow: 1.8 }));
        } else {
          onCue("jail");
          rig.shake(0.35);
          rig.tile(fx.to, 10);
          await piece.fly(fx.to, 1250, 4.2, 0, (p) => effects.burst(p, { count: 2, colors: ["#ff3b3b", "#3a6bff"], speed: 0.8, size: 0.26, life: 0.6, gravity: 0.4, glow: 2 }));
          await piece.dropCage(550);
          onCue("stamp");
          rig.shake(0.6);
        }
        const { x, z } = piece.position;
        effects.dust(x, z);
        effects.ring(x, z, piece.color, 1.25, 500);
        onCue("land");
        rig.shake(0.16);
        this.arrange();
        return tweens.wait(fx.mode === "walk" ? BEAT.land : 300);
      }

      case "pay": {
        const from = this.at(fx.from);
        const to = this.at(fx.to);
        const count = Math.min(14, 4 + Math.round(fx.amount / 180));
        rig.shake(fx.from && fx.amount >= 1500 ? 0.4 : 0);
        const text = `฿${fx.amount.toLocaleString()}`;
        if (fx.from) effects.label(`−${text}`, from, "#ff8a7a");
        const land = tweens.wait(total * 0.5).then(() => {
          if (fx.to) effects.label(`+${text}`, to, "#8dffa8");
        });
        onCue(fx.to && !fx.from ? "coin" : "coinOut");
        return filled(total, land, effects.coinsFly(from, to, count, total * 0.92, () => onCue("coin", 0.35)));
      }

      case "buy": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        const color = this.colorOf(fx.playerId);
        rig.tile(index);
        this.mark(null);
        void effects.coinsFly(this.at(fx.playerId), new THREE.Vector3(x, TOP + 0.1, z), 7, 600);
        await tweens.wait(520);
        onCue("buy");
        rig.shake(0.3);
        effects.ring(x, z, color, 1.9, 700);
        effects.burst(new THREE.Vector3(x, 0.3, z), { count: 60, colors: [color, "#ffffff", GOLD], speed: 3.2, lift: 2.6, size: 0.2, life: 1.2, spread: 0.45, glow: 1.8 });
        effects.label("ได้เป็นเจ้าของ!", new THREE.Vector3(x, 0.5, z), "#ffe9b0", 1100, 1.1);
        return filled(total - 520, this.board.claim(index, color));
      }

      case "build": {
        const index = INDEX_OF[fx.tileId];
        rig.tile(index, 7.6);
        onCue("whoosh", 0.4);
        return filled(
          total,
          this.board.build(index, fx.level, (x, z) => {
            onCue("build", fx.level === 5 ? 1 : 0.7);
            rig.shake(fx.level === 5 ? 0.75 : 0.45);
            effects.dust(x, z, 0.16, fx.level === 5 ? 2 : 1.3);
            effects.ring(x, z, GOLD, fx.level === 5 ? 1.9 : 1.1, 600);
            if (fx.level === 5) effects.burst(new THREE.Vector3(x, 0.6, z), { count: 70, colors: PARTY, speed: 3.4, lift: 3, size: 0.2, life: 1.4, glow: 1.8 });
          })
        );
      }

      case "sell": {
        const index = INDEX_OF[fx.tileId];
        rig.tile(index, 8.5);
        this.board.setLevel(index, fx.level);
        effects.dust(SPOTS[index].x, SPOTS[index].z, 0.2, 1.6);
        effects.label(`+฿${fx.amount.toLocaleString()}`, new THREE.Vector3(SPOTS[index].x, 0.3, SPOTS[index].z), "#8dffa8", 900);
        onCue("coin");
        return tweens.wait(total);
      }

      case "mortgage": {
        const index = INDEX_OF[fx.tileId];
        const { x, z } = SPOTS[index];
        rig.tile(index, 8.5);
        this.board.setMortgaged(index, fx.on);
        effects.ring(x, z, fx.on ? "#ff4a4a" : "#7dff9a", 1.2, 500);
        effects.label(`${fx.on ? "+" : "−"}฿${fx.amount.toLocaleString()}`, new THREE.Vector3(x, 0.3, z), fx.on ? "#8dffa8" : "#ff8a7a", 900);
        onCue("stamp");
        rig.shake(0.25);
        return tweens.wait(total);
      }

      case "auctionOpen":
        this.mark(fx.tileId);
        rig.tile(INDEX_OF[fx.tileId], 10.5);
        onCue("gavel");
        effects.ring(SPOTS[INDEX_OF[fx.tileId]].x, SPOTS[INDEX_OF[fx.tileId]].z, GOLD, 2, 800);
        return tweens.wait(total);

      case "bid": {
        onCue("bid");
        const { x, z } = SPOTS[Math.max(0, this.marked)];
        effects.label(`฿${fx.amount.toLocaleString()}`, new THREE.Vector3(x, 0.3, z), "#ffffff", 800);
        effects.ring(x, z, this.colorOf(fx.playerId), 1.5, 500);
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
          effects.coinsFly(from, to, 7, total * 0.8),
          effects.coinsFly(to, from, 7, total * 0.8),
          ...swapped.map(({ index }) => this.board.claim(index, next.players.find((p) => p.id === next.ownership[BOARD[index].id])?.color ?? GOLD))
        );
      }

      case "jailStay":
        onCue("jail", 0.4);
        rig.tile(10, 9);
        return filled(total, this.pieces.get(fx.playerId)?.rattle(700) ?? Promise.resolve());

      case "jailOut": {
        onCue("free");
        rig.tile(10, 9);
        const { x, z } = this.at(fx.playerId);
        effects.ring(x, z, "#7dff9a", 1.7, 800);
        effects.label("อิสระแล้ว!", this.at(fx.playerId), "#a8ffbf", 1100);
        return filled(total, this.pieces.get(fx.playerId)?.liftCage(700) ?? Promise.resolve());
      }

      case "bankrupt": {
        const piece = this.pieces.get(fx.playerId);
        if (!piece) return tweens.wait(total);
        onCue("bust");
        const spot = piece.position.clone();
        rig.follow(spot);
        effects.label("ล้มละลาย!", this.at(fx.playerId), "#ff6a5a", 2300, 1.3);
        await tweens.wait(500);
        rig.shake(1);
        effects.dust(spot.x, spot.z, 0.2, 3);
        effects.burst(spot.clone().setY(0.4), { count: 90, colors: ["#ff5a3c", "#ffb347", "#6b5a66"], speed: 4.4, lift: 1.5, size: 0.3, life: 1.3, glow: 1.4 });
        return filled(total - 500, piece.collapse(900));
      }

      case "win":
        this.party = 0.01;
        onCue("win");
        this.dice.hide();
        rig.orbit(20, 15, { x: -0.13, y: 0.04 });
        return tweens.wait(total);

      case "card":
        onCue("card");
        effects.burst(this.at(fx.playerId), { count: 34, colors: fx.deck === "chance" ? ["#c9a0ff", GOLD] : [GOLD, "#fff2c4"], speed: 1.8, lift: 1.6, size: 0.2, life: 1.3, gravity: 1.2, glow: 1.9 });
        return tweens.wait(total);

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

  stats(): { fps: number; calls: number; triangles: number; quality: string; scale: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { fps: Math.round(this.fps), calls, triangles, quality: this.quality.name, scale: this.governor.scale };
  }
}

/** A glowing column of light around the tile that is up for sale. */
function createMarker(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const h = 1.5;
  const geometry = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, h, 4, 1, true).rotateY(Math.PI / 4).translate(0, h / 2, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: { power: { value: 0 }, color: { value: new THREE.Color(GOLD) } },
    vertexShader: `varying float h; void main() { h = position.y / ${h.toFixed(1)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 color; uniform float power; varying float h; void main() { float up = clamp(h, 0.0, 1.0); gl_FragColor = vec4(color * (pow(1.0 - up, 2.6) * 0.5 + (1.0 - smoothstep(0.0, 0.05, up)) * 0.7) * power, 1.0); }`
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return mesh;
}
