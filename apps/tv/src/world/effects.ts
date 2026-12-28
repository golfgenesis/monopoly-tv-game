import * as THREE from "three";
import raysImage from "../../../../packages/shared/art/rays.webp";
import { Copies } from "./board";
import { Kit, type Materials } from "./kit";
import { VIEW } from "./layout";
import { ease, lerp, type Tweens } from "./tween";

/** What one bit looks like. Paper and dots cover what is behind them; the others add light. */
const SHAPE = { paper: 0, dot: 1, glow: 2, star: 3, spark: 4 } as const;
export type Shape = keyof typeof SHAPE;

export interface Burst {
  count: number;
  colors: string[];
  speed: number;
  shape?: Shape;
  /** Extra upward push. */
  lift?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  /** Radius of the ring the bits start on. */
  spread?: number;
  /** Fly out across the screen, over everything, instead of up from the ground. */
  sky?: boolean;
  /** Direction in radians (0 = right, −π/2 = up the screen) and how wide the cone is. Default: all round. */
  aim?: number;
  cone?: number;
  /** All at the same speed: an even ring instead of a cloud. */
  even?: boolean;
}

const MAX = 640;
const ROW = 14;
const COINS = 48;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** Colours are given as they appear on screen: these layers skip lighting and tone mapping. */
const paint = (target: THREE.Color, hex: string) => target.setRGB(...rgb(hex), THREE.LinearSRGBColorSpace);

const FLAT = "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

interface Light {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Goes up with every use, so an old animation can't touch a light that was taken over. */
  use: number;
}

/** Confetti, sparks, beams of light, flying coins and money figures. All pooled; nothing allocates GPU memory mid-game. */
export class Effects {
  readonly group = new THREE.Group();
  /* one row per bit: x y z  vx vy vz  size life age  gravity(y) gravity(z) drag  turn shape */
  private bits = new Float32Array(MAX * ROW);
  private live = 0;
  private points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private coins: Copies;
  private coinSlot = 0;
  private rain = 0;
  private drops = Array.from({ length: 26 }, (_, i) => ({ x: Math.random(), at: i / 26, speed: 0.24 + Math.random() * 0.2, spin: 3 + Math.random() * 6 }));
  private rings: Light[] = [];
  private beams: Light[] = [];
  private rays: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; use: number }[] = [];
  private labels: { sprite: THREE.Sprite; use: number }[] = [];
  private turn = { ring: 0, beam: 0, rays: 0, label: 0 };

  constructor(materials: Materials, private tweens: Tweens) {
    const geometry = new THREE.BufferGeometry();
    const stream = (size: number) => new THREE.BufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", stream(3));
    geometry.setAttribute("color", stream(4));
    geometry.setAttribute("look", stream(3));
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // colour is already multiplied by coverage, so one draw call can both cover (alpha 1) and add light (alpha 0)
      premultipliedAlpha: true,
      uniforms: { scale: { value: 100 } },
      vertexShader: /* glsl */ `
        attribute vec4 color; attribute vec3 look; uniform float scale;
        varying vec4 c; varying float turn, shape;
        void main() {
          c = color; turn = look.y; shape = look.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = look.x * scale;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 c; varying float turn, shape;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          if (shape > 0.5 && shape < 1.5) {
            float a = (1.0 - smoothstep(0.36, 0.48, length(p))) * c.a;
            gl_FragColor = vec4(c.rgb * a, a);
            return;
          }
          if (shape > 1.5 && shape < 2.5) {
            float d = max(0.0, 1.0 - length(p) * 2.0);
            float a = d * d * c.a;
            gl_FragColor = vec4(mix(c.rgb, vec3(1.0), d * d * 0.55) * a, a * 0.25);
            return;
          }
          float s = sin(turn), k = cos(turn);
          p = vec2(p.x * k - p.y * s, p.x * s + p.y * k);
          if (shape < 0.5) {
            // a scrap of paper tumbling: it narrows as it turns edge-on
            float w = 0.09 + 0.24 * abs(cos(turn * 2.3));
            float a = (1.0 - smoothstep(w - 0.03, w + 0.03, abs(p.x))) * (1.0 - smoothstep(0.17, 0.23, abs(p.y))) * c.a;
            if (a < 0.02) discard;
            gl_FragColor = vec4(c.rgb * a, a);
          } else if (shape < 3.5) {
            // four-pointed twinkle
            vec2 q = abs(p) * 2.0;
            float d = max(0.0, 1.0 - (sqrt(q.x) + sqrt(q.y)));
            float a = min(1.0, d * 3.2) * c.a;
            gl_FragColor = vec4(mix(c.rgb, vec3(1.0), min(1.0, d * 2.0)) * a, a * 0.3);
          } else {
            // a streak along the way it flies
            float a = (1.0 - smoothstep(0.02, 0.09, abs(p.y))) * (1.0 - smoothstep(0.1, 0.5, abs(p.x))) * c.a;
            gl_FragColor = vec4(mix(c.rgb, vec3(1.0), 0.45) * a, a * 0.2);
          }
        }`
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;

    const coin = new Kit({ shade: 0.1 }).cyl("#f5a300", 0, -0.02, 0, 0.13, 0.04, { seg: 24 }).cyl("#ffd34d", 0, -0.024, 0, 0.1, 0.048, { seg: 20 });
    this.coins = new Copies(coin, materials, COINS + this.drops.length);
    this.group.add(this.points, this.coins.group);

    const light = (list: Light[], count: number, order: number, fragment: string, plane: THREE.BufferGeometry) => {
      for (let i = 0; i < count; i += 1) {
        const mesh = new THREE.Mesh(
          plane,
          new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: order < 10, premultipliedAlpha: true, uniforms: { color: { value: new THREE.Color() }, t: { value: 0 } }, vertexShader: FLAT, fragmentShader: fragment })
        );
        mesh.visible = false;
        mesh.renderOrder = order;
        list.push({ mesh, use: 0 });
        this.group.add(mesh);
      }
    };
    // a shock wave: a bright rim with a soft glow trailing behind it
    light(this.rings, 7, 4, /* glsl */ `
      uniform vec3 color; uniform float t; varying vec2 p;
      void main() {
        float r = length(p);
        float w = 0.2 * (1.0 - t) + 0.012;
        float rim = smoothstep(1.0 - w - 0.05, 1.0 - w, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float wake = r < 1.0 ? pow(r, 5.0) * 0.45 : 0.0;
        float a = max(rim, wake) * (1.0 - t * t);
        gl_FragColor = vec4(mix(color, vec3(1.0), rim * 0.35) * a, a * 0.55);
      }`, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
    // a shaft of light standing on the ground: foot at z = 0, reaching up the screen
    light(this.beams, 6, 11, /* glsl */ `
      uniform vec3 color; uniform float t; varying vec2 p;
      void main() {
        float up = -p.y;
        float x = abs(p.x) / (0.62 + 0.38 * up);
        float core = 1.0 - smoothstep(0.0, 0.32, x);
        float side = 1.0 - smoothstep(0.25, 1.0, x);
        float a = (side * 0.6 + core * 0.55) * pow(1.0 - up, 1.4) * smoothstep(0.0, 0.05, up);
        a *= sin(min(1.0, t * 1.15) * 3.14159);
        gl_FragColor = vec4(mix(color, vec3(1.0), core * 0.6) * a, a * 0.2);
      }`, new THREE.PlaneGeometry(2, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5));

    const sheet = new THREE.TextureLoader().load(raysImage);
    sheet.generateMipmaps = false;
    sheet.minFilter = THREE.LinearFilter;
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < 2; i += 1) {
      const mesh = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: sheet, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.rays.push({ mesh, use: 0 });
      this.group.add(mesh);
    }

    for (let i = 0; i < 7; i += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 176;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, toneMapped: false }));
      sprite.renderOrder = 20;
      sprite.visible = false;
      this.labels.push({ sprite, use: 0 });
      this.group.add(sprite);
    }
  }

  burst(x: number, y: number, z: number, o: Burst): void {
    const { color, look } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const shape = SHAPE[o.shape ?? "paper"];
    for (let i = 0; i < o.count && this.live < MAX; i += 1) {
      const a = o.aim === undefined ? (o.even ? (i / o.count) * Math.PI * 2 : Math.random() * Math.PI * 2) : o.aim + (Math.random() - 0.5) * (o.cone ?? 0.6);
      const up = o.sky ? 0 : Math.random();
      const speed = o.speed * (o.even ? 0.94 + Math.random() * 0.12 : 0.35 + Math.random() * 0.65);
      const spread = (o.spread ?? 0) * (0.7 + Math.random() * 0.3);
      const flat = speed * (1 - up * 0.5);
      const gravity = o.gravity ?? 6;
      this.bits.set(
        [
          x + Math.cos(a) * spread, y, z + Math.sin(a) * spread * 0.8,
          Math.cos(a) * flat, o.sky ? 0 : up * speed + (o.lift ?? 0), Math.sin(a) * flat - (o.sky ? o.lift ?? 0 : 0),
          (o.size ?? 0.2) * (0.6 + Math.random() * 0.7), (o.life ?? 1) * (0.6 + Math.random() * 0.6), 0,
          o.sky ? 0 : gravity, o.sky ? gravity : 0, o.drag ?? 1.4,
          Math.random() * 6, shape
        ],
        this.live * ROW
      );
      color.setXYZW(this.live, ...rgb(o.colors[i % o.colors.length]), 1);
      look.setXYZ(this.live, 0, 0, shape);
      this.live += 1;
    }
  }

  dust(x: number, z: number, strength = 1): void {
    this.burst(x, 0.05, z, { count: Math.round(9 * strength), colors: ["#ffffff", "#f1e6d2"], speed: 1.2 * strength, size: 0.2, life: 0.5, gravity: 0.4, drag: 4, spread: 0.2, shape: "dot" });
  }

  /** Bright bits thrown off by something hard hitting something hard. */
  sparks(x: number, y: number, z: number, count: number, colors = ["#ffd34d", "#ffffff"]): void {
    this.burst(x, y, z, { count, colors, speed: 5, lift: 1.5, size: 0.34, life: 0.45, gravity: 9, drag: 1.8, shape: "spark" });
  }

  /** Twinkles drifting up around a spot. */
  twinkle(x: number, z: number, count: number, colors = ["#ffe270", "#ffffff"], spread = 0.6): void {
    this.burst(x, 0.3, z, { count, colors, speed: 0.7, lift: 1.3, size: 0.36, life: 1.3, gravity: 0.6, drag: 1, spread, shape: "star" });
  }

  ring(x: number, z: number, color: string, to = 1.2, ms = 600): void {
    const ring = this.rings[this.turn.ring++ % this.rings.length];
    const mine = (ring.use += 1);
    const { mesh } = ring;
    paint(mesh.material.uniforms.color.value as THREE.Color, color);
    mesh.visible = true;
    mesh.position.set(x, 0.014, z);
    void this.tweens
      .run(ms, (t) => {
        if (ring.use !== mine) return;
        const s = lerp(0.2, to, ease.out(t));
        mesh.scale.set(s, 1, s * 0.84);
        mesh.material.uniforms.t.value = t;
      })
      .then(() => void (ring.use === mine && (mesh.visible = false)));
  }

  /** A shaft of coloured light standing on the ground. */
  beam(x: number, z: number, color: string, ms = 1100, wide = 0.55, high = 3.4): void {
    const beam = this.beams[this.turn.beam++ % this.beams.length];
    const mine = (beam.use += 1);
    const { mesh } = beam;
    paint(mesh.material.uniforms.color.value as THREE.Color, color);
    mesh.visible = true;
    mesh.position.set(x, 0.02, z + 0.12);
    void this.tweens
      .run(ms, (t) => {
        if (beam.use !== mine) return;
        mesh.scale.set(wide * (0.5 + 0.5 * ease.out(Math.min(1, t * 3))), 1, high * ease.out(Math.min(1, t * 2.4)));
        mesh.material.uniforms.t.value = t;
      })
      .then(() => void (beam.use === mine && (mesh.visible = false)));
  }

  /** Rays of light turning slowly behind something important. */
  shine(x: number, z: number, color: string, size = 2.4, ms = 1400): void {
    const ray = this.rays[this.turn.rays++ % this.rays.length];
    const mine = (ray.use += 1);
    const { mesh } = ray;
    paint(mesh.material.color, color);
    mesh.visible = true;
    mesh.position.set(x, 0.012, z);
    void this.tweens
      .run(ms, (t) => {
        if (ray.use !== mine) return;
        mesh.scale.setScalar(size * (0.4 + 0.6 * ease.back(Math.min(1, t * 3.5))));
        mesh.rotation.y = t * 1.1;
        mesh.material.opacity = Math.min(1, t * 7, (1 - t) * 3.2) * 0.85;
      })
      .then(() => void (ray.use === mine && (mesh.visible = false)));
  }

  /** A stream of coins arcing from one spot to another. */
  async coinsFly(from: THREE.Vector3, to: THREE.Vector3, count: number, ms: number, onLand?: (i: number) => void): Promise<void> {
    const flight = ms * 0.62;
    const rise = 0.9 + from.distanceTo(to) * 0.1;
    await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        await this.tweens.wait((i / count) * (ms - flight));
        const slot = this.coinSlot++ % COINS;
        const jitter = () => (Math.random() - 0.5) * 0.5;
        const [jx, jz, spin] = [jitter(), jitter(), 5 + Math.random() * 7];
        await this.tweens.run(flight, (t) => {
          const y = 0.15 + Math.sin(t * Math.PI) * rise;
          this.coins.place(slot, lerp(from.x + jx, to.x, t), y, lerp(from.z + jz, to.z, t), { rx: 0.5 + t * spin, rz: t * spin * 0.4, s: 1.15 });
        }, ease.inOut);
        this.coins.hide(slot);
        this.burst(to.x, 0.25, to.z, { count: 3, colors: ["#ffd34d", "#ffffff"], speed: 1.6, size: 0.28, life: 0.4, shape: "star", gravity: 1 });
        onLand?.(i);
      })
    );
  }

  /** Coins thrown out in all directions, for someone who lost everything. */
  async coinsScatter(x: number, z: number, count: number, ms: number): Promise<void> {
    await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const slot = this.coinSlot++ % COINS;
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const [far, spin, high] = [1.2 + Math.random() * 1.8, 8 + Math.random() * 10, 1 + Math.random() * 1.4];
        await this.tweens.run(ms * (0.7 + Math.random() * 0.3), (t) => {
          const y = 0.1 + Math.sin(Math.min(1, t * 1.25) * Math.PI) * high;
          this.coins.place(slot, x + Math.cos(a) * far * t, y, z + Math.sin(a) * far * 0.8 * t, { rx: t * spin, rz: t * spin * 0.6, s: t > 0.85 ? 1.15 * (1 - (t - 0.85) / 0.15) : 1.15 });
        }, ease.out);
        this.coins.hide(slot);
      })
    );
  }

  /** Money falling past the whole screen. Call with false to stop. */
  setRain(on: boolean): void {
    this.rain = on ? 0.0001 : 0;
    if (!on) this.drops.forEach((_, i) => this.coins.hide(COINS + i));
  }

  /** An amount or a word in fat outlined letters that pops up and drifts away. */
  label(text: string, x: number, z: number, tone: "up" | "down" | "gold" | string, ms = 1500, scale = 1): void {
    const label = this.labels[this.turn.label++ % this.labels.length];
    const mine = (label.use += 1);
    const { sprite } = label;
    const map = sprite.material.map as THREE.CanvasTexture;
    const g = (map.image as HTMLCanvasElement).getContext("2d")!;
    const [top, bottom] = { up: ["#c9ffdf", "#1ed47c"], down: ["#ffd0d4", "#ff3d50"], gold: ["#fff6c4", "#ffb700"] }[tone as "up"] ?? ["#ffffff", tone];
    g.clearRect(0, 0, 640, 176);
    g.font = '900 104px "LINE Seed Sans TH"';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 34;
    g.strokeStyle = "#101a3f";
    g.strokeText(text, 320, 96, 590);
    g.lineWidth = 34;
    g.strokeText(text, 320, 88, 590);
    const fill = g.createLinearGradient(0, 48, 0, 132);
    fill.addColorStop(0.15, top);
    fill.addColorStop(0.85, bottom);
    g.fillStyle = fill;
    g.fillText(text, 320, 88, 590);
    map.needsUpdate = true;
    sprite.visible = true;
    // keep the words on screen near the edges
    const half = (Math.min(590, g.measureText(text).width) / 640) * 1.9 * scale;
    const cx = Math.max(-VIEW.w / 2 + half, Math.min(VIEW.w / 2 - half, x));
    const cz = Math.max(-VIEW.h / 2 + 1.35, z);
    const shaky = tone === "down" ? 0.07 : 0;
    void this.tweens
      .run(ms, (t) => {
        if (label.use !== mine) return;
        const pop = ease.back(Math.min(1, t * 6)) * (1 + 0.25 * Math.max(0, 1 - t * 6));
        sprite.position.set(cx + Math.sin(t * 90) * shaky * Math.max(0, 1 - t * 4), 1, cz - 0.1 - ease.out(t) * 0.55);
        sprite.scale.set(3 * pop * scale, 0.825 * pop * scale, 1);
        sprite.material.opacity = t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
      })
      .then(() => void (label.use === mine && (sprite.visible = false)));
  }

  /** `scale` = pixels per board unit. */
  tick(dt: number, scale: number): void {
    const { position, color, look } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const b = this.bits;
    this.points.material.uniforms.scale.value = scale;
    for (let i = 0; i < this.live; i += 1) {
      const o = i * ROW;
      b[o + 8] += dt;
      if (b[o + 8] >= b[o + 7]) {
        // swap the last one into this gap
        this.live -= 1;
        b.copyWithin(o, this.live * ROW, this.live * ROW + ROW);
        color.copyAt(i, color, this.live);
        i -= 1;
        continue;
      }
      const slow = Math.max(0, 1 - b[o + 11] * dt);
      b[o + 3] *= slow;
      b[o + 4] = b[o + 4] * slow - b[o + 9] * dt;
      b[o + 5] = b[o + 5] * slow + b[o + 10] * dt;
      b[o] += b[o + 3] * dt;
      b[o + 1] = Math.max(0.02, b[o + 1] + b[o + 4] * dt);
      b[o + 2] += b[o + 5] * dt;
      const shape = b[o + 13];
      const left = 1 - b[o + 8] / b[o + 7];
      let size = b[o + 6];
      let alpha = Math.min(1, left * 3);
      if (shape === SHAPE.paper) b[o + 12] += dt * 5;
      else if (shape === SHAPE.spark) b[o + 12] = -Math.atan2(b[o + 5] - b[o + 4], b[o + 3]);
      else if (shape === SHAPE.star) {
        size *= 0.55 + 0.45 * Math.sin(b[o + 8] * 13 + b[o + 12]);
      } else if (shape === SHAPE.glow) {
        size *= 0.35 + 0.65 * left;
        alpha = left;
      }
      position.setXYZ(i, b[o], b[o + 1], b[o + 2]);
      color.setW(i, alpha);
      look.setXYZ(i, size, shape === SHAPE.star ? 0 : b[o + 12], shape);
    }
    this.points.geometry.setDrawRange(0, this.live);
    this.points.visible = this.live > 0; // some drivers complain about empty draws every frame
    if (this.live) position.needsUpdate = color.needsUpdate = look.needsUpdate = true;

    if (!this.rain) return;
    this.rain += dt;
    this.drops.forEach((d, i) => {
      const t = this.rain * d.speed - d.at;
      if (t < 0) return;
      const fall = t % 1;
      if (fall < dt * d.speed) d.x = Math.random();
      this.coins.place(COINS + i, (d.x - 0.5) * VIEW.w, 1.4, (fall - 0.5) * (VIEW.h + 3), { rx: this.rain * d.spin, rz: this.rain * d.spin * 0.7, s: 1.9 });
    });
  }
}
