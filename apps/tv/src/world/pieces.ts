import * as THREE from "three";
import type { Player } from "@siamsetthi/rules";
import { Kit, type Materials } from "./kit";
import { TOKENS } from "./landmarks";
import { SPOTS, TOP, standSpot } from "./layout";
import { ease, lerp, type Tweens } from "./tween";

const SCALE = 1.02;

/** One player's token: the model, a disc in their colour, and a light column when it's their turn. */
export class Piece {
  readonly group = new THREE.Group();
  readonly color: string;
  tile: number;
  private body = new THREE.Group();
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private cage: THREE.Group;
  private lit = 0;
  active = false;
  private busy = false;
  /** Direction the model faces, in radians. */
  private heading: number;

  constructor(player: Player, materials: Materials, private tweens: Tweens) {
    this.color = player.color;
    this.tile = player.position;
    const kit = new Kit();
    (TOKENS[player.avatar] ?? TOKENS.tuktuk)(kit, player.color);
    const model = kit.build(materials);
    model.position.y = 0.055;
    this.body.add(model);
    this.body.scale.setScalar(SCALE);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.055, 28), materials.matte.clone());
    const discMaterial = disc.material as THREE.MeshStandardMaterial;
    discMaterial.vertexColors = false;
    discMaterial.color = new THREE.Color(player.color);
    disc.position.y = 0.0275;
    disc.castShadow = true;
    this.body.add(disc);
    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.4, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(player.color).multiplyScalar(1.25), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })
    );
    this.halo.position.y = 0.02;
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.36, 2.6, 28, 1, true).translate(0, 1.3, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide, // light behind the token, never in front of it
        blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color(player.color) }, power: { value: 0 } },
        vertexShader: `varying float h; void main() { h = position.y / 2.6; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 color; uniform float power; varying float h; void main() { gl_FragColor = vec4(color * pow(clamp(1.0 - h, 0.0, 1.0), 2.2) * power, 1.0); }`
      })
    );
    this.cage = createCage(materials);
    this.cage.visible = false;
    this.group.add(this.body, this.halo, this.beam, this.cage);
    this.heading = headingAt(this.tile);
    this.body.rotation.y = this.heading;
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  place(slot: number, count: number): void {
    const { x, z } = standSpot(this.tile, slot, count);
    this.group.position.set(x, TOP, z);
  }

  /** Slide over to make room when others share the tile. */
  async settle(slot: number, count: number): Promise<void> {
    if (this.busy) return;
    const { x, z } = standSpot(this.tile, slot, count);
    const from = this.group.position.clone();
    if (Math.hypot(from.x - x, from.z - z) < 0.01) return;
    await this.tweens.run(260, (t) => {
      if (!this.busy) this.group.position.set(lerp(from.x, x, t), TOP, lerp(from.z, z, t));
    }, ease.inOut);
  }

  /** One hop to the next tile. */
  async hop(to: number, ms: number): Promise<void> {
    this.busy = true;
    const from = this.group.position.clone();
    const { x, z } = standSpot(to, 0, 1);
    const turn = shortest(this.heading, Math.atan2(-(z - from.z), x - from.x));
    const start = this.heading;
    await this.tweens.run(ms, (t) => {
      const s = ease.inOut(t);
      this.group.position.set(lerp(from.x, x, s), TOP, lerp(from.z, z, s));
      this.body.position.y = Math.sin(t * Math.PI) * 0.42;
      const squash = t < 0.15 ? 1 - (0.15 - t) * 1.6 : t > 0.86 ? 1 - (t - 0.86) * 2.2 : 1 + Math.sin(t * Math.PI) * 0.12;
      this.body.scale.set(SCALE / Math.sqrt(squash), SCALE * squash, SCALE / Math.sqrt(squash));
      this.heading = start + turn * Math.min(1, t * 2);
      this.body.rotation.y = this.heading;
    });
    this.tile = to;
    this.busy = false;
  }

  /** A long arc across the board (cards) or a grab from above (jail). */
  async fly(to: number, ms: number, height: number, spin: number, trail: (p: THREE.Vector3) => void): Promise<void> {
    this.busy = true;
    const from = this.group.position.clone();
    const { x, z } = standSpot(to, 0, 1);
    await this.tweens.run(ms, (t) => {
      const s = ease.inOut(t);
      this.group.position.set(lerp(from.x, x, s), TOP, lerp(from.z, z, s));
      this.body.position.y = Math.sin(Math.min(1, t) * Math.PI) * height;
      this.body.rotation.y = this.heading + ease.inOut(t) * spin;
      trail(this.group.position.clone().setY(TOP + this.body.position.y + 0.25));
    });
    this.tile = to;
    this.heading = headingAt(to);
    this.body.rotation.y = this.heading;
    this.body.position.y = 0;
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
      this.body.rotation.z = t * 1.5;
      this.body.position.y = -t * 0.9;
      this.body.scale.setScalar(SCALE * (1 - t * 0.8));
    }, ease.in);
    this.group.visible = false;
  }

  tick(dt: number, time: number): void {
    this.lit += ((this.active ? 1 : 0) - this.lit) * Math.min(1, dt * 5);
    this.beam.visible = this.halo.visible = this.lit > 0.02;
    const pulse = 0.75 + Math.sin(time * 3.4) * 0.25;
    this.beam.material.uniforms.power.value = this.lit * (0.45 + pulse * 0.25);
    this.halo.material.opacity = this.lit * pulse;
    this.halo.scale.setScalar(1 + this.lit * (0.12 + 0.1 * pulse));
    if (!this.busy && this.active) this.body.position.y = Math.abs(Math.sin(time * 2.6)) * 0.055;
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

function createCage(materials: Materials): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 12; i += 1) k.cyl("#aab4c8", Math.cos((i / 12) * 6.283) * 0.36, 0, Math.sin((i / 12) * 6.283) * 0.36, 0.014, 0.8, { s: "gold", seg: 6 });
  k.ring("#aab4c8", 0, 0.03, 0, 0.36, 0.022, { s: "gold" }).ring("#aab4c8", 0, 0.8, 0, 0.36, 0.022, { s: "gold" }).lathe("#aab4c8", 0, 0.8, 0, [[0.36, 0], [0.28, 0.12], [0.1, 0.2], [0, 0.21]], { s: "gold", seg: 12 });
  return k.build(materials);
}
