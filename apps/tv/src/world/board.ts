import * as THREE from "three";
import { BOARD, isOwnable, type GameState } from "@siamsetthi/rules";
import { Kit, type Materials } from "./kit";
import { SPOTS, SQUASH, faceOf, houseSpot } from "./layout";
import { shadowTexture } from "./shadow";
import { ease, lerp, type Tweens } from "./tween";

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export interface Placement {
  s?: number;
  sy?: number;
  ry?: number;
  rx?: number;
  rz?: number;
}

/** One model drawn many times (one instanced mesh per surface it uses). */
export class Copies {
  readonly group = new THREE.Group();
  readonly meshes: THREE.InstancedMesh[] = [];
  private dummy = new THREE.Object3D();
  private squash = new THREE.Matrix4();
  private matrix = new THREE.Matrix4();

  /** Copies on show are kept packed at the front of the buffers, so hidden ones cost nothing to draw. */
  private live = 0;
  private spot: number[];
  private owner: number[] = [];
  private colors: (THREE.Color | null)[];

  constructor(kit: Kit, materials: Materials, count: number, tinted = false) {
    this.spot = Array(count).fill(-1);
    this.colors = Array(count).fill(null);
    for (const surface of ["matte", "gold", "glass", "glow"] as const) {
      const geometry = kit.geometry(surface);
      if (!geometry) continue;
      const mesh = new THREE.InstancedMesh(geometry, materials[surface], count);
      mesh.frustumCulled = false;
      if (tinted) mesh.setColorAt(0, new THREE.Color("#fff"));
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    this.show();
  }
  place(i: number, x: number, y: number, z: number, o: Placement = {}): void {
    const s = o.s ?? 1;
    this.dummy.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    this.dummy.scale.set(s, s * (o.sy ?? 1), s);
    this.dummy.updateMatrix();
    // turn first, squash for the lens after
    this.squash.makeScale(1, SQUASH, SQUASH).setPosition(x, y, z);
    this.matrix.multiplyMatrices(this.squash, this.dummy.matrix);
    if (this.spot[i] < 0) {
      this.spot[i] = this.live;
      this.owner[this.live] = i;
      this.live += 1;
      this.show();
      this.dye(i);
    }
    this.set(this.spot[i], this.matrix);
  }
  hide(i: number): void {
    const hole = this.spot[i];
    if (hole < 0) return;
    this.spot[i] = -1;
    this.live -= 1;
    if (hole !== this.live) {
      // the last one moves into the gap
      const moved = this.owner[this.live];
      this.meshes[0].getMatrixAt(this.live, this.matrix);
      this.set(hole, this.matrix);
      this.owner[hole] = moved;
      this.spot[moved] = hole;
      this.dye(moved);
    }
    this.show();
  }
  tint(i: number, color: THREE.Color): void {
    this.colors[i] = color;
    this.dye(i);
  }
  private dye(i: number): void {
    const color = this.colors[i];
    if (!color || this.spot[i] < 0) return;
    for (const mesh of this.meshes) {
      mesh.setColorAt(this.spot[i], color);
      mesh.instanceColor!.needsUpdate = true;
    }
  }
  private show(): void {
    for (const mesh of this.meshes) {
      mesh.count = this.live;
      mesh.visible = this.live > 0;
    }
  }
  private set(at: number, matrix: THREE.Matrix4): void {
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(at, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Walls in one kit, roof in another, so the roof can take its owner's colour. */
function houseKits(): [Kit, Kit] {
  const o = { soft: true, shade: 0.22 };
  const walls = new Kit(o).box("#ffffff", 0, 0, 0, 0.21, 0.15, 0.2).box("#7fc8ff", 0, 0.045, 0.1, 0.075, 0.065, 0.006).box("#ffe9c2", 0, 0, 0.1, 0.05, 0.001, 0.02);
  const roof = new Kit({ shade: 0.12 }).roof("#ffffff", 0, 0.145, 0, 0.27, 0.14, 0.27);
  return [walls, roof];
}
function hotelKits(): [Kit, Kit] {
  const o = { soft: true, shade: 0.18 };
  const walls = new Kit(o).box("#ffffff", 0, 0, 0, 0.6, 0.44, 0.28).box("#ffffff", 0, 0.44, 0, 0.34, 0.16, 0.24);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 5; c += 1) walls.box("#7fc8ff", (c - 2) * 0.11, 0.07 + r * 0.12, 0.141, 0.07, 0.075, 0.004);
  walls.box("#ffc53d", 0, 0, 0.15, 0.16, 0.07, 0.05);
  const roof = new Kit({ shade: 0.1 }).box("#ffffff", 0, 0.43, 0, 0.66, 0.045, 0.33).roof("#ffffff", 0, 0.59, 0, 0.42, 0.17, 0.32);
  return [walls, roof];
}

const STREETS = BOARD.map((tile, index) => ({ tile, index })).filter(({ tile }) => tile.kind === "property");
const DEEDS = BOARD.map((tile, index) => ({ tile, index })).filter(({ tile }) => isOwnable(tile));
const SLOT = new Map(DEEDS.map(({ index }, slot) => [index, slot]));
const STREET = new Map(STREETS.map(({ index }, slot) => [index, slot]));

/** Everything on the tiles that shows who owns and built what. The tiles themselves are in the painted picture. */
export class Board {
  readonly group = new THREE.Group();
  private houses: [Copies, Copies];
  private hotels: [Copies, Copies];
  private shade: THREE.InstancedMesh;
  private claims: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private tint: THREE.InstancedBufferAttribute;
  private grown: THREE.InstancedBufferAttribute;
  private stamps: THREE.InstancedMesh;
  private levels: Record<number, number> = {};
  private owners: Record<number, string | null> = {};
  private dummy = new THREE.Object3D();

  constructor(materials: Materials, private tweens: Tweens) {
    // Owner's colour washed over the tile. Multiplying keeps the black text black.
    const n = DEEDS.length;
    const geometry = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    const box = new Float32Array(n * 4);
    const rim = new Float32Array(n * 2);
    DEEDS.forEach(({ index }, i) => {
      const spot = SPOTS[index];
      const f = faceOf(spot);
      box.set([f.x, f.z, f.w - 0.045, f.d - 0.045], i * 4);
      rim.set([-spot.inward.x, spot.inward.z], i * 2); // towards the outer edge, in uv space
    });
    geometry.setAttribute("box", new THREE.InstancedBufferAttribute(box, 4));
    geometry.setAttribute("rim", new THREE.InstancedBufferAttribute(rim, 2));
    geometry.setAttribute("tint", (this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3)));
    geometry.setAttribute("grown", (this.grown = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)));
    geometry.instanceCount = n;
    this.claims = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.MultiplyBlending,
        premultipliedAlpha: true,
        vertexShader: /* glsl */ `
          attribute vec4 box; attribute vec2 rim; attribute vec3 tint; attribute vec2 grown;
          varying vec2 p; varying vec2 half_; varying vec2 r; varying vec3 c; varying vec2 g;
          void main() {
            half_ = box.zw * 0.5; p = (uv - 0.5) * box.zw; r = rim; c = tint; g = grown;
            vec3 at = vec3(box.x + position.x * box.z, 0.004, box.y + position.z * box.w);
            gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 p; varying vec2 half_; varying vec2 r; varying vec3 c; varying vec2 g;
          void main() {
            // colour sweeps in from the outer edge as the tile is claimed
            float reach = dot(half_, abs(r));
            float edge = reach - dot(p, r);
            float full = reach * 2.0;
            float inside = 1.0 - smoothstep(-0.02, 0.02, edge - full * g.x * 1.05);
            float strip = 1.0 - smoothstep(0.085, 0.1, edge);
            vec3 wash = mix(vec3(1.0), c, 0.36);
            vec3 k = mix(wash, c, strip);
            // mortgaged: grey, with slanted lines
            float line = smoothstep(0.35, 0.4, abs(fract((p.x + p.y) * 7.0) - 0.5) * 2.0);
            k = mix(k, k * (0.62 + 0.14 * line), g.y);
            gl_FragColor = vec4(mix(vec3(1.0), k, inside), 1.0);
          }`
      })
    );
    this.claims.frustumCulled = false;
    this.claims.renderOrder = 1;

    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.42, toneMapped: false }), STREETS.length * 5);
    this.shade.renderOrder = 2;
    const [hw, hr] = houseKits();
    const [tw, tr] = hotelKits();
    this.houses = [new Copies(hw, materials, STREETS.length * 4), new Copies(hr, materials, STREETS.length * 4, true)];
    this.hotels = [new Copies(tw, materials, STREETS.length), new Copies(tr, materials, STREETS.length, true)];

    this.stamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.86, 0.27).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: stampTexture(), transparent: true, depthWrite: false, toneMapped: false }), n);
    this.stamps.renderOrder = 3;
    for (const mesh of [this.shade, this.stamps]) {
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i += 1) mesh.setMatrixAt(i, HIDDEN);
    }
    this.group.add(this.claims, this.shade, this.stamps, ...this.houses.map((c) => c.group), ...this.hotels.map((c) => c.group));
  }

  /** Match the state with no animation. */
  sync(state: GameState): void {
    for (const { tile, index } of DEEDS) {
      const color = state.players.find((p) => p.id === state.ownership[tile.id])?.color ?? null;
      if (this.owners[index] !== color) {
        this.owners[index] = color;
        this.paint(index, color, color ? 1 : 0);
        this.roofs(index);
      }
      this.setMortgaged(index, Boolean(state.mortgaged[tile.id]));
    }
    for (const { tile, index } of STREETS) this.setLevel(index, state.buildings[tile.id] ?? 0);
  }

  private paint(index: number, color: string | null, grown: number): void {
    const slot = SLOT.get(index)!;
    // straight sRGB numbers: this layer multiplies the finished picture
    if (color) {
      const n = parseInt(color.slice(1), 16);
      this.tint.setXYZ(slot, (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
      this.tint.needsUpdate = true;
    }
    this.grown.setX(slot, grown);
    this.grown.needsUpdate = true;
  }

  private roofs(index: number): void {
    const street = STREET.get(index);
    if (street === undefined) return;
    const color = new THREE.Color(this.owners[index] ?? "#ffffff");
    for (let n = 0; n < 4; n += 1) this.houses[1].tint(street * 4 + n, color);
    this.hotels[1].tint(street, color);
  }

  /** The new owner's colour floods the tile. */
  async claim(index: number, color: string): Promise<void> {
    this.owners[index] = color;
    this.roofs(index);
    await this.tweens.run(520, (t) => this.paint(index, color, t), ease.out);
  }

  setMortgaged(index: number, on: boolean): void {
    const slot = SLOT.get(index)!;
    if (this.grown.getY(slot) === (on ? 1 : 0)) return;
    this.grown.setY(slot, on ? 1 : 0);
    this.grown.needsUpdate = true;
    const { x, z } = faceOf(SPOTS[index]);
    this.dummy.position.set(x, 0.01, z);
    this.dummy.rotation.set(0, 0.16, 0);
    this.dummy.updateMatrix();
    this.stamps.setMatrixAt(slot, on ? this.dummy.matrix : HIDDEN);
    this.stamps.instanceMatrix.needsUpdate = true;
  }

  private stand(copies: [Copies, Copies], slot: number, x: number, y: number, z: number, o: Placement): void {
    for (const c of copies) c.place(slot, x, y, z, o);
  }

  private shadow(street: number, n: number, x: number, z: number, w: number, on: boolean): void {
    const i = street * 5 + n;
    if (on) {
      this.dummy.position.set(x + w * 0.2, 0.006, z - w * 0.05);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(w * 1.75, 1, w * 1.15);
      this.dummy.updateMatrix();
      this.dummy.scale.setScalar(1);
    }
    this.shade.setMatrixAt(i, on ? this.dummy.matrix : HIDDEN);
    this.shade.instanceMatrix.needsUpdate = true;
  }

  /** Houses 1–4 stand on the colour band; level 5 swaps them for a hotel. */
  setLevel(index: number, level: number): void {
    if ((this.levels[index] ?? 0) === level) return;
    this.levels[index] = level;
    const street = STREET.get(index)!;
    const spot = SPOTS[index];
    const s = spot.inward.x ? 0.86 : 1.12;
    for (let n = 0; n < 4; n += 1) {
      const { x, z } = houseSpot(spot, n);
      const on = level < 5 && n < level;
      if (on) this.stand(this.houses, street * 4 + n, x, 0, z, { s });
      else for (const c of this.houses) c.hide(street * 4 + n);
      this.shadow(street, n, x, z, 0.24 * s, on);
    }
    const { x, z } = houseSpot(spot, null);
    const hs = this.hotelSize(index);
    if (level === 5) this.stand(this.hotels, street, x, 0, z, { s: hs });
    else for (const c of this.hotels) c.hide(street);
    this.shadow(street, 4, x, z, 0.6 * hs, level === 5);
  }

  private hotelSize(index: number): number {
    return SPOTS[index].inward.x ? 0.82 : 1.05;
  }

  /** The newest building drops in, squashes on impact and settles. `onHit` fires at touchdown. */
  async build(index: number, level: number, onHit: (x: number, z: number) => void): Promise<void> {
    const street = STREET.get(index)!;
    this.setLevel(index, level);
    const hotel = level === 5;
    const { x, z } = houseSpot(SPOTS[index], hotel ? null : level - 1);
    const copies = hotel ? this.hotels : this.houses;
    const slot = hotel ? street : street * 4 + level - 1;
    const s = hotel ? this.hotelSize(index) : SPOTS[index].inward.x ? 0.86 : 1.12;
    await this.tweens.run(430, (t) => this.stand(copies, slot, x, (1 - t) * 2.6, z, { ry: (1 - t) * 1.6, s: s * 1.2 }), ease.in);
    onHit(x, z);
    await this.tweens.run(420, (t) => this.stand(copies, slot, x, 0, z, { sy: 1 - 0.5 * Math.sin(t * Math.PI * 2.5) * (1 - t), s: lerp(s * 1.2, s, t) }));
  }
}

function stampTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 344;
  canvas.height = 108;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#17203f";
  g.beginPath();
  g.roundRect(6, 10, 332, 88, 44);
  g.fill();
  g.font = '800 52px "LINE Seed Sans TH"';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.fillText("จำนอง", 172, 57);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
