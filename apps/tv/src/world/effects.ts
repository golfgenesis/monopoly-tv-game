import * as THREE from "three";
import { Copies } from "./board";
import { Kit, type Materials } from "./kit";
import { VIEW } from "./layout";
import { ease, lerp, type Tweens } from "./tween";

export interface Burst {
  count: number;
  colors: string[];
  speed: number;
  /** Extra upward push. */
  lift?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  /** Radius of the ring the bits start on. */
  spread?: number;
  /** Round dots instead of paper. */
  round?: boolean;
}

const MAX = 420;
const COINS = 40;

/** Paper confetti, flying coins, rings and money labels. All pooled; nothing allocates GPU memory mid-game. */
export class Effects {
  readonly group = new THREE.Group();
  /* one row per bit: x y z  vx vy vz  size life age gravity drag turn */
  private bits = new Float32Array(MAX * 12);
  private live = 0;
  private points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private coins: Copies;
  private coinSlot = 0;
  private rings: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  private ringSlot = 0;
  private labels: THREE.Sprite[] = [];
  private labelSlot = 0;

  constructor(materials: Materials, private tweens: Tweens) {
    const geometry = new THREE.BufferGeometry();
    const stream = (size: number) => new THREE.BufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", stream(3));
    geometry.setAttribute("color", stream(4));
    geometry.setAttribute("look", stream(2));
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { scale: { value: 100 } },
      vertexShader: /* glsl */ `
        attribute vec4 color; attribute vec2 look; uniform float scale;
        varying vec4 c; varying float turn;
        void main() {
          c = color; turn = look.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = look.x * scale;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 c; varying float turn;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float a;
          if (turn < 0.0) a = 1.0 - smoothstep(0.36, 0.48, length(p));
          else {
            float s = sin(turn), k = cos(turn);
            p = vec2(p.x * k - p.y * s, p.x * s + p.y * k);
            // a scrap of paper tumbling: it narrows as it turns edge-on
            float w = 0.09 + 0.24 * abs(cos(turn * 2.3));
            a = (1.0 - smoothstep(w - 0.03, w + 0.03, abs(p.x))) * (1.0 - smoothstep(0.17, 0.23, abs(p.y)));
          }
          if (a < 0.02) discard;
          gl_FragColor = vec4(c.rgb, c.a * a);
        }`
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;

    const coin = new Kit({ shade: 0.1 }).cyl("#f5a300", 0, -0.02, 0, 0.13, 0.04, { seg: 24 }).cyl("#ffd34d", 0, -0.024, 0, 0.1, 0.048, { seg: 20 });
    this.coins = new Copies(coin, materials, COINS);
    this.group.add(this.points, this.coins.group);

    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < 5; i += 1) {
      const ring = new THREE.Mesh(
        flat,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { color: { value: new THREE.Color() }, t: { value: 0 } },
          vertexShader: "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: "uniform vec3 color; uniform float t; varying vec2 p; void main() { float r = length(p); float w = 0.26 * (1.0 - t) + 0.004; float a = smoothstep(1.0 - w - 0.03, 1.0 - w, r) * (1.0 - smoothstep(0.97, 1.0, r)); gl_FragColor = vec4(color, a * (1.0 - t * t)); }"
        })
      );
      ring.visible = false;
      ring.renderOrder = 4;
      this.rings.push(ring);
      this.group.add(ring);
    }
    for (let i = 0; i < 6; i += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 144;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, toneMapped: false }));
      sprite.renderOrder = 20;
      sprite.visible = false;
      this.labels.push(sprite);
      this.group.add(sprite);
    }
  }

  burst(x: number, y: number, z: number, o: Burst): void {
    const { color, look } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < o.count && this.live < MAX; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const speed = o.speed * (0.35 + Math.random() * 0.65);
      const spread = (o.spread ?? 0) * (0.7 + Math.random() * 0.3);
      const flat = speed * (1 - up * 0.5);
      this.bits.set(
        [
          x + Math.cos(a) * spread, y, z + Math.sin(a) * spread * 0.8,
          Math.cos(a) * flat, up * speed + (o.lift ?? 0), Math.sin(a) * flat,
          (o.size ?? 0.2) * (0.6 + Math.random() * 0.7), (o.life ?? 1) * (0.6 + Math.random() * 0.6), 0,
          o.gravity ?? 6, o.drag ?? 1.4, o.round ? -1 : Math.random() * 6
        ],
        this.live * 12
      );
      const n = parseInt(o.colors[i % o.colors.length].slice(1), 16);
      color.setXYZW(this.live, (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1);
      look.setXY(this.live, 0, 0);
      this.live += 1;
    }
  }

  dust(x: number, z: number, strength = 1): void {
    this.burst(x, 0.05, z, { count: Math.round(9 * strength), colors: ["#ffffff", "#f1e6d2"], speed: 1.2 * strength, size: 0.2, life: 0.5, gravity: 0.4, drag: 4, spread: 0.2, round: true });
  }

  ring(x: number, z: number, color: string, to = 1.2, ms = 600): void {
    const ring = this.rings[this.ringSlot++ % this.rings.length];
    const n = parseInt(color.slice(1), 16);
    (ring.material.uniforms.color.value as THREE.Color).setRGB((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace);
    ring.visible = true;
    ring.position.set(x, 0.014, z);
    void this.tweens
      .run(ms, (t) => {
        const s = lerp(0.2, to, ease.out(t));
        ring.scale.set(s, 1, s * 0.84);
        ring.material.uniforms.t.value = t;
      })
      .then(() => void (ring.visible = false));
  }

  /** A stream of coins arcing from one spot to another. */
  async coinsFly(from: THREE.Vector3, to: THREE.Vector3, count: number, ms: number, onLand?: () => void): Promise<void> {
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
          this.coins.place(slot, lerp(from.x + jx, to.x, t), y, lerp(from.z + jz, to.z, t), { rx: 0.5 + t * spin, rz: t * spin * 0.4, s: 1.1 });
        }, ease.inOut);
        this.coins.hide(slot);
        this.burst(to.x, 0.2, to.z, { count: 2, colors: ["#ffd34d", "#ffffff"], speed: 1.3, size: 0.13, life: 0.4, round: true });
        onLand?.();
      })
    );
  }

  /** An amount or a word on a clean pill that pops up and drifts away. */
  label(text: string, x: number, z: number, ink: string, ms = 1500, scale = 1, paper = "#ffffff"): void {
    const sprite = this.labels[this.labelSlot++ % this.labels.length];
    const map = sprite.material.map as THREE.CanvasTexture;
    const g = (map.image as HTMLCanvasElement).getContext("2d")!;
    g.clearRect(0, 0, 512, 144);
    g.font = '900 72px "LINE Seed Sans TH"';
    const w = Math.min(500, g.measureText(text).width + 72);
    g.shadowColor = "rgba(16,24,58,.45)";
    g.shadowBlur = 12;
    g.shadowOffsetY = 5;
    g.fillStyle = paper;
    g.beginPath();
    g.roundRect(256 - w / 2, 14, w, 108, 54);
    g.fill();
    g.shadowColor = "transparent";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = ink;
    g.fillText(text, 256, 72, 440);
    map.needsUpdate = true;
    sprite.visible = true;
    // keep the pill on screen near the edges
    const cx = Math.max(-VIEW.w / 2 + 1.2, Math.min(VIEW.w / 2 - 1.2, x));
    const cz = Math.max(-VIEW.h / 2 + 1.35, z);
    void this.tweens
      .run(ms, (t) => {
        const pop = ease.back(Math.min(1, t * 5));
        sprite.position.set(cx, 1, cz - 0.1 - ease.out(t) * 0.42);
        sprite.scale.set(2.35 * pop * scale, 0.66 * pop * scale, 1);
        sprite.material.opacity = t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
      })
      .then(() => void (sprite.visible = false));
  }

  /** `scale` = pixels per board unit. */
  tick(dt: number, scale: number): void {
    const { position, color, look } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const b = this.bits;
    this.points.material.uniforms.scale.value = scale;
    for (let i = 0; i < this.live; i += 1) {
      const o = i * 12;
      b[o + 8] += dt;
      if (b[o + 8] >= b[o + 7]) {
        // swap the last one into this gap
        this.live -= 1;
        b.copyWithin(o, this.live * 12, this.live * 12 + 12);
        color.copyAt(i, color, this.live);
        i -= 1;
        continue;
      }
      const slow = Math.max(0, 1 - b[o + 10] * dt);
      b[o + 3] *= slow;
      b[o + 5] *= slow;
      b[o + 4] = b[o + 4] * slow - b[o + 9] * dt;
      b[o] += b[o + 3] * dt;
      b[o + 1] = Math.max(0.02, b[o + 1] + b[o + 4] * dt);
      b[o + 2] += b[o + 5] * dt;
      if (b[o + 11] >= 0) b[o + 11] += dt * 5;
      const left = 1 - b[o + 8] / b[o + 7];
      position.setXYZ(i, b[o], b[o + 1], b[o + 2]);
      color.setW(i, Math.min(1, left * 3));
      look.setXY(i, b[o + 6], b[o + 11]);
    }
    this.points.geometry.setDrawRange(0, this.live);
    this.points.visible = this.live > 0; // some drivers complain about empty draws every frame
    if (this.live) position.needsUpdate = color.needsUpdate = look.needsUpdate = true;
  }
}
