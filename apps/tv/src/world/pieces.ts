import * as THREE from "three";
import type { Player } from "@siamsetthi/rules";
import { Kit, type Materials } from "./kit";
import { TOKENS } from "./landmarks";
import { SPOTS, SQUASH, standSpot } from "./layout";
import { shadowMesh } from "./shadow";
import { ease, lerp, type Tweens } from "./tween";

const SCALE = 1.22;
/** Smaller when several pieces share a tile. */
const CROWDED = [1.22, 1.22, 1.02, 0.94, 0.86, 0.82, 0.8];

/** One player's token: the model on a disc in their colour, with a bouncing arrow when it's their turn. */
export class Piece {
  readonly group = new THREE.Group();
  readonly color: string;
  tile: number;
  active = false;
  private lens = new THREE.Group();
  private body = new THREE.Group();
  private shadow = shadowMesh(0.55);
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private arrow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private cage: THREE.Group;
  private lit = 0;
  private size = SCALE;
  private busy = false;
  /** Direction the model faces, in radians. */
  private heading: number;

  constructor(player: Player, materials: Materials, private tweens: Tweens) {
    this.color = player.color;
    this.tile = player.position;
    const kit = new Kit({ soft: true, shade: 0.2 });
    kit.cyl("#ffffff", 0, 0, 0, 0.315, 0.035, { seg: 36, r2: 0.305 }).cyl(player.color, 0, 0.035, 0, 0.275, 0.028, { seg: 36, r2: 0.262 });
    kit.at(0, 0.062, 0, () => (TOKENS[player.avatar] ?? TOKENS.tuktuk)(kit, player.color));
    this.body.add(kit.build(materials));
    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.42, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: player.color, transparent: true, depthWrite: false, toneMapped: false })
    );
    this.halo.position.y = 0.012;
    this.halo.renderOrder = 3;
    this.arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: arrowTexture(player.color), transparent: true, depthTest: false, toneMapped: false }));
    this.arrow.renderOrder = 15;
    this.cage = createCage(materials);
    this.cage.visible = false;
    this.lens.scale.set(1, SQUASH, SQUASH);
    this.lens.add(this.body, this.cage);
    this.group.add(this.shadow, this.halo, this.lens, this.arrow);
    this.heading = headingAt(this.tile);
    this.pose(0, SCALE, 1);
  }

  /** Height above the tile, size, and vertical stretch. The shadow follows. */
  private pose(y: number, s: number, stretch: number): void {
    this.body.position.y = y;
    this.body.scale.set(s / Math.sqrt(stretch), s * stretch, s / Math.sqrt(stretch));
    this.body.rotation.y = this.heading;
    const far = 1 + y * 0.55;
    this.shadow.position.set(0.1 + y * 0.32, 0.008, -0.03 - y * 0.1);
    this.shadow.scale.set(0.86 * s * far, 1, 0.6 * s * far);
    this.shadow.material.opacity = 0.55 / (1 + y * 0.9);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  place(slot: number, count: number): void {
    const { x, z } = standSpot(this.tile, slot, count);
    this.size = CROWDED[count] ?? 0.8;
    this.group.position.set(x, 0, z);
    this.pose(0, this.size, 1);
  }

  /** Slide over to make room when others share the tile. */
  async settle(slot: number, count: number): Promise<void> {
    if (this.busy) return;
    const { x, z } = standSpot(this.tile, slot, count);
    const from = this.group.position.clone();
    const size = this.size;
    this.size = CROWDED[count] ?? 0.8;
    if (Math.hypot(from.x - x, from.z - z) < 0.01 && size === this.size) return;
    await this.tweens.run(260, (t) => {
      if (this.busy) return;
      this.group.position.set(lerp(from.x, x, t), 0, lerp(from.z, z, t));
      this.pose(0, lerp(size, this.size, t), 1);
    }, ease.inOut);
  }

  /** One hop to the next tile. */
  async hop(to: number, ms: number): Promise<void> {
    this.busy = true;
    const from = this.group.position.clone();
    const { x, z } = standSpot(to, 0, 1);
    const turn = shortest(this.heading, Math.atan2(-(z - from.z), x - from.x));
    const start = this.heading;
    const size = this.size;
    this.size = SCALE;
    await this.tweens.run(ms, (t) => {
      const s = ease.inOut(t);
      this.group.position.set(lerp(from.x, x, s), 0, lerp(from.z, z, s));
      this.heading = start + turn * Math.min(1, t * 2);
      const stretch = t < 0.15 ? 1 - (0.15 - t) * 1.6 : t > 0.86 ? 1 - (t - 0.86) * 2.2 : 1 + Math.sin(t * Math.PI) * 0.12;
      this.pose(Math.sin(t * Math.PI) * 0.62, lerp(size, SCALE, t), stretch);
    });
    this.tile = to;
    this.busy = false;
  }

  /** A long arc across the board (cards) or a grab from above (jail). */
  async fly(to: number, ms: number, height: number, spin: number, trail: (x: number, y: number, z: number) => void): Promise<void> {
    this.busy = true;
    const from = this.group.position.clone();
    const { x, z } = standSpot(to, 0, 1);
    const start = this.heading;
    const size = this.size;
    this.size = SCALE;
    await this.tweens.run(ms, (t) => {
      const s = ease.inOut(t);
      this.group.position.set(lerp(from.x, x, s), 0, lerp(from.z, z, s));
      this.heading = start + s * spin;
      const y = Math.sin(t * Math.PI) * height;
      this.pose(y, lerp(size, SCALE, t), 1);
      trail(this.group.position.x, y * SQUASH + 0.2, this.group.position.z);
    });
    this.tile = to;
    this.heading = headingAt(to);
    this.pose(0, SCALE, 1);
    this.busy = false;
  }

  async dropCage(ms: number): Promise<void> {
    this.cage.visible = true;
    await this.tweens.run(ms, (t) => void (this.cage.position.y = (1 - t) * 4), ease.bounce);
  }
  async liftCage(ms: number): Promise<void> {
    if (!this.cage.visible) return;
    await this.tweens.run(ms, (t) => void (this.cage.position.y = t * 4.5), ease.in);
    this.cage.visible = false;
  }
  setCaged(on: boolean): void {
    this.cage.visible = on;
    this.cage.position.y = 0;
  }
  async rattle(ms: number): Promise<void> {
    await this.tweens.run(ms, (t) => {
      const k = Math.sin(t * 50) * (1 - t) * 0.06;
      this.body.position.x = k;
      this.cage.position.x = k * 0.6;
    });
  }

  async collapse(ms: number): Promise<void> {
    await this.tweens.run(ms, (t) => {
      this.pose(0, this.size * (1 - t), 1);
      this.body.rotation.y = this.heading + t * 7;
    }, ease.in);
    this.group.visible = false;
  }

  tick(dt: number, time: number): void {
    this.lit += ((this.active ? 1 : 0) - this.lit) * Math.min(1, dt * 7);
    const on = this.lit > 0.02;
    this.halo.visible = this.arrow.visible = on;
    if (!on) return;
    const beat = (time * 0.85) % 1;
    this.halo.scale.setScalar(this.size * (0.95 + beat * 0.42));
    this.halo.material.opacity = this.lit * (1 - beat) * 0.9;
    this.arrow.position.set(0, 0.5, -0.86 * this.size - 0.12 - Math.abs(Math.sin(time * 3.2)) * 0.13 - this.body.position.y * 0.62);
    this.arrow.scale.setScalar(this.lit);
  }
}

/** Face along the direction of travel on each side of the board. */
function headingAt(index: number): number {
  const a = SPOTS[index];
  const b = SPOTS[(index + 1) % SPOTS.length];
  return Math.atan2(-(b.z - a.z), b.x - a.x);
}

function shortest(from: number, to: number): number {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}

function arrowTexture(color: string): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 88;
  canvas.height = 80;
  const g = canvas.getContext("2d")!;
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(16, 18);
  g.lineTo(72, 18);
  g.lineTo(44, 62);
  g.closePath();
  g.lineWidth = 24;
  g.strokeStyle = "#fff";
  g.stroke();
  g.lineWidth = 8;
  g.strokeStyle = g.fillStyle = color;
  g.stroke();
  g.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCage(materials: Materials): THREE.Group {
  const k = new Kit({ shade: 0 });
  for (let i = 0; i < 12; i += 1) k.cyl("#dfe6f5", Math.cos((i / 12) * 6.283) * 0.42, 0, Math.sin((i / 12) * 6.283) * 0.42, 0.018, 0.95, { s: "gold", seg: 6 });
  k.ring("#dfe6f5", 0, 0.03, 0, 0.42, 0.026, { s: "gold" }).ring("#dfe6f5", 0, 0.95, 0, 0.42, 0.026, { s: "gold" }).lathe("#dfe6f5", 0, 0.95, 0, [[0.42, 0], [0.33, 0.12], [0.12, 0.2], [0, 0.21]], { s: "gold", seg: 12 });
  return k.build(materials);
}
