import * as THREE from "three";
import { Copies } from "./board";
import { Kit, type Materials } from "./kit";
import { ease, lerp, type Tweens } from "./tween";

interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  color: THREE.Color;
  size: number;
  life: number;
  age: number;
  gravity: number;
  drag: number;
}

export interface Burst {
  count: number;
  colors: THREE.ColorRepresentation[];
  speed: number;
  /** Extra upward push. */
  lift?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  /** Radius of the ring the particles start on. */
  spread?: number;
  glow?: number;
}

/** Particles, flying coins, shock-rings and floating amounts. All pooled; nothing allocates GPU memory mid-game. */
export class Effects {
  readonly group = new THREE.Group();
  private sparks: Spark[] = [];
  private points: THREE.Points;
  private coins: Copies;
  private coinSlot = 0;
  private rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private ringSlot = 0;
  private labels: THREE.Sprite[] = [];
  private labelSlot = 0;
  private static COINS = 48;

  constructor(
    materials: Materials,
    private tweens: Tweens,
    private max: number,
    pixelScale: () => number
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("size", new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 color;
        attribute float size;
        uniform float scale;
        varying vec4 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = size * scale / -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.0, 1.0, d);
          gl_FragColor = vec4(vColor.rgb * (a * a + 1.0 - smoothstep(0.0, 0.35, d)), 1.0) * vColor.a;
        }`
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.onBeforeRender = () => void (material.uniforms.scale.value = pixelScale());
    const coin = new Kit().cyl("#ffc04a", 0, -0.0125, 0, 0.085, 0.025, { s: "gold", seg: 16 }).cyl("#fff0b8", 0, -0.014, 0, 0.055, 0.028, { s: "gold", seg: 12 });
    this.coins = new Copies(coin, materials, Effects.COINS, false);
    this.group.add(this.points, this.coins.group);
    const ringShape = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i += 1) {
      const ring = new THREE.Mesh(
        ringShape,
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
      );
      ring.visible = false;
      this.rings.push(ring);
      this.group.add(ring);
    }
    for (let i = 0; i < 7; i += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, toneMapped: false }));
      sprite.renderOrder = 20;
      sprite.visible = false;
      this.labels.push(sprite);
      this.group.add(sprite);
    }
  }

  burst(at: THREE.Vector3, o: Burst): void {
    for (let i = 0; i < o.count && this.sparks.length < this.max; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const speed = o.speed * (0.35 + Math.random() * 0.65);
      const spread = (o.spread ?? 0) * (0.7 + Math.random() * 0.3);
      this.sparks.push({
        p: new THREE.Vector3(at.x + Math.cos(a) * spread, at.y, at.z + Math.sin(a) * spread),
        v: new THREE.Vector3(Math.cos(a) * speed * (1 - up * 0.5), up * speed + (o.lift ?? 0), Math.sin(a) * speed * (1 - up * 0.5)),
        color: new THREE.Color(o.colors[i % o.colors.length]).multiplyScalar(o.glow ?? 1),
        size: (o.size ?? 0.16) * (0.5 + Math.random() * 0.8),
        life: (o.life ?? 0.9) * (0.55 + Math.random() * 0.6),
        age: 0,
        gravity: o.gravity ?? 6,
        drag: o.drag ?? 1.2
      });
    }
  }

  dust(x: number, z: number, y = 0.14, strength = 1): void {
    this.burst(new THREE.Vector3(x, y, z), { count: Math.round(16 * strength), colors: ["#c9a884", "#8f7a78"], speed: 1.3 * strength, size: 0.34, life: 0.7, gravity: 0.6, drag: 3.4, spread: 0.12, glow: 0.35 });
  }

  /** A sphere of sparks high over the river. */
  firework(at: THREE.Vector3, color: THREE.ColorRepresentation): void {
    const tint = new THREE.Color(color);
    for (let i = 0; i < 70 && this.sparks.length < this.max; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / 70;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const speed = 3.9 + Math.random() * 0.7;
      this.sparks.push({
        p: at.clone(),
        v: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(speed),
        color: (i % 4 ? tint.clone() : new THREE.Color("#fff3c4")).multiplyScalar(2),
        size: 0.34,
        life: 1.5 + Math.random() * 0.6,
        age: 0,
        gravity: 1.7,
        drag: 1.35
      });
    }
  }

  ring(x: number, z: number, color: THREE.ColorRepresentation, to = 1.4, ms = 650, y = 0.17): void {
    const ring = this.rings[this.ringSlot++ % this.rings.length];
    ring.visible = true;
    ring.position.set(x, y, z);
    ring.material.color.set(color).multiplyScalar(1.6);
    void this.tweens
      .run(ms, (t) => {
        ring.scale.setScalar(lerp(0.15, to, t));
        ring.material.opacity = (1 - t) ** 1.4;
      }, ease.out)
      .then(() => void (ring.visible = false));
  }

  /** A stream of coins arcing from one spot to another. */
  async coinsFly(from: THREE.Vector3, to: THREE.Vector3, count: number, ms: number, onLand?: () => void): Promise<void> {
    const flight = ms * 0.62;
    const rise = 1.5 + from.distanceTo(to) * 0.12;
    await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        await this.tweens.wait((i / count) * (ms - flight));
        const slot = this.coinSlot++ % Effects.COINS;
        const jitter = () => (Math.random() - 0.5) * 0.36;
        const [jx, jz, spin] = [jitter(), jitter(), 6 + Math.random() * 10];
        await this.tweens.run(flight, (t) => {
          const y = lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * rise;
          this.coins.place(slot, lerp(from.x + jx, to.x, t), y, lerp(from.z + jz, to.z, t), { rx: t * spin, rz: t * spin * 0.7, s: 1.15 });
        }, ease.inOut);
        this.coins.hide(slot);
        this.burst(to, { count: 3, colors: ["#ffd86b"], speed: 1.4, size: 0.12, life: 0.4, glow: 1.6 });
        onLand?.();
      })
    );
  }

  /** An amount or word that pops up over the board and drifts away. */
  label(text: string, at: THREE.Vector3, color: string, ms = 1500, scale = 1): void {
    const sprite = this.labels[this.labelSlot++ % this.labels.length];
    const map = sprite.material.map as THREE.CanvasTexture;
    const canvas = map.image as HTMLCanvasElement;
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, 512, 128);
    g.font = "700 84px Mitr, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 18;
    g.strokeStyle = "rgba(38,8,22,.92)";
    g.strokeText(text, 256, 68, 490);
    g.fillStyle = color;
    g.fillText(text, 256, 68, 490);
    map.needsUpdate = true;
    sprite.visible = true;
    void this.tweens
      .run(ms, (t) => {
        const pop = ease.back(Math.min(1, t * 5));
        sprite.position.set(at.x, at.y + 0.55 + ease.out(t) * 0.95, at.z);
        sprite.scale.set(2.9 * pop * scale, 0.725 * pop * scale, 1);
        sprite.material.opacity = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      })
      .then(() => void (sprite.visible = false));
  }

  tick(dt: number): void {
    const { position, color, size } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    let n = 0;
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      if (s.age >= s.life) return false;
      s.v.multiplyScalar(Math.max(0, 1 - s.drag * dt));
      s.v.y -= s.gravity * dt;
      s.p.addScaledVector(s.v, dt);
      const left = 1 - s.age / s.life;
      position.setXYZ(n, s.p.x, s.p.y, s.p.z);
      color.setXYZW(n, s.color.r, s.color.g, s.color.b, left);
      size.setX(n, s.size * (0.4 + 0.6 * left));
      n += 1;
      return true;
    });
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0; // some drivers complain about empty draws every frame
    if (n) position.needsUpdate = color.needsUpdate = size.needsUpdate = true;
  }
}
