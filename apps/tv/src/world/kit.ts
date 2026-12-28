import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A tiny modelling kit. Everything in the world is built from primitives in code
 * — no model files to download — and merged per surface, so a whole model costs
 * a handful of draw calls on the TV's GPU.
 */
export type Surface = "matte" | "gold" | "glass" | "glow";

export interface PartOptions {
  s?: Surface;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Top radius for cylinders (defaults to the bottom radius). */
  r2?: number;
  seg?: number;
  /** Vertical squash for balls. */
  sy?: number;
  /** Brightness multiplier for glowing parts (values above 1 bloom). */
  glow?: number;
  /** Hard facets instead of smooth shading — gems, crystal. */
  facet?: boolean;
  /** How much a glowing part dims towards its top (0–1), like a lantern lit from below. */
  fade?: number;
}

const SURFACES: Surface[] = ["matte", "gold", "glass", "glow"];

export class Kit {
  private parts: Record<Surface, THREE.BufferGeometry[]> = { matte: [], gold: [], glass: [], glow: [] };
  private frame = new THREE.Matrix4();

  /** `soft` rounds the edges of boxes, like moulded toys. `shade` is how dark the foot of a solid gets (0 when real shadows are baked). */
  constructor(private o: { soft?: boolean; shade?: number } = {}) {}

  /** Everything added inside `build` is placed relative to this spot. `y` is always the base of a part. */
  at(x: number, y: number, z: number, build: () => void, o: { rx?: number; ry?: number; rz?: number; s?: number; sy?: number; sz?: number } = {}): this {
    const outer = this.frame.clone();
    const s = o.s ?? 1;
    this.frame.multiply(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, "YXZ")),
        new THREE.Vector3(s, s * (o.sy ?? 1), s * (o.sz ?? 1))
      )
    );
    build();
    this.frame = outer;
    return this;
  }

  box(color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, o: PartOptions = {}): this {
    const thin = Math.min(w, h, d);
    const geometry = this.o.soft && thin > 0.03 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(0.03, thin * 0.22)) : new THREE.BoxGeometry(w, h, d);
    return this.add(geometry.translate(0, h / 2, 0), color, x, y, z, o);
  }
  cyl(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, h: number, o: PartOptions = {}): this {
    return this.add(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg ?? 12).translate(0, h / 2, 0), color, x, y, z, o);
  }
  cone(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, h: number, o: PartOptions = {}): this {
    return this.cyl(color, x, y, z, r, h, { ...o, r2: 0 });
  }
  /** Four-sided pyramid/frustum aligned to the axes; `r` is half the base width. */
  pyramid(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, h: number, o: PartOptions = {}): this {
    const geometry = new THREE.CylinderGeometry((o.r2 ?? 0) * Math.SQRT2, r * Math.SQRT2, h, 4).rotateY(Math.PI / 4);
    return this.add(geometry.translate(0, h / 2, 0), color, x, y, z, o);
  }
  ball(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, o: PartOptions = {}): this {
    const seg = o.seg ?? 12;
    return this.add(new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)).scale(1, o.sy ?? 1, 1), color, x, y, z, o);
  }
  ring(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, tube: number, o: PartOptions = {}): this {
    return this.add(new THREE.TorusGeometry(r, tube, 8, o.seg ?? 24).rotateX(Math.PI / 2), color, x, y, z, o);
  }
  /** Gable roof: ridge runs along x. */
  roof(color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, o: PartOptions = {}): this {
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
    return this.add(geometry, color, x, y, z, o);
  }
  /** Half-cylinder vault, open end facing +z: radius r, depth d. */
  arch(color: THREE.ColorRepresentation, x: number, y: number, z: number, r: number, d: number, o: PartOptions = {}): this {
    const geometry = new THREE.CylinderGeometry(r, r, d, 24, 1, false, -Math.PI / 2, Math.PI);
    return this.add(geometry.rotateX(-Math.PI / 2).translate(0, 0, 0), color, x, y, z, o);
  }
  /** Solid of revolution from [radius, height] pairs — chedis, prangs, pots. */
  lathe(color: THREE.ColorRepresentation, x: number, y: number, z: number, profile: [number, number][], o: PartOptions = {}): this {
    const points = profile.map(([r, h]) => new THREE.Vector2(r, h));
    return this.add(new THREE.LatheGeometry(points, o.seg ?? 16), color, x, y, z, o);
  }
  /** Flat panel facing +z. */
  panel(color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, o: PartOptions = {}): this {
    return this.add(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), color, x, y, z, o);
  }

  /** Rows of lit windows on the front and sides of a w×h×d block standing at x,y,z. */
  windows(x: number, y: number, z: number, w: number, h: number, d: number, o: { gap?: number; lit?: number; warm?: boolean; seed?: number } = {}): this {
    const random = rng(o.seed ?? Math.round((x * 31 + z * 17 + h * 53 + 90) * 100));
    const gap = o.gap ?? 0.09;
    const palette = o.warm === false ? ["#bfe6ff", "#e9f6ff", "#8fd0ff"] : ["#ffd58a", "#ffe7b8", "#ffb95e", "#fff3d6"];
    const face = (span: number, place: (u: number, v: number) => [number, number, number, number]) => {
      const cols = Math.max(1, Math.floor(span / gap));
      const rows = Math.max(1, Math.floor((h - gap * 0.5) / gap));
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < rows; r += 1) {
          if (random() > (o.lit ?? 0.55)) continue;
          const [px, py, pz, ry] = place((c + 0.5) / cols - 0.5, (r + 0.35) * gap);
          const color = palette[Math.floor(random() * palette.length)];
          this.panel(color, px, py, pz, (span / cols) * 0.62, gap * 0.55, { s: "glow", ry, glow: 0.7 + random() * 0.7 });
        }
      }
    };
    const e = 0.004;
    face(w, (u, v) => [x + u * w, y + v, z + d / 2 + e, 0]);
    face(d, (u, v) => [x + w / 2 + e, y + v, z + u * d, Math.PI / 2]);
    face(d, (u, v) => [x - w / 2 - e, y + v, z + u * d, -Math.PI / 2]);
    return this;
  }

  private add(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number, o: PartOptions): this {
    const surface = o.s ?? "matte";
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute("uv");
    if (o.facet) flat.computeVertexNormals();
    if (o.rx || o.ry || o.rz) {
      flat.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, "YXZ")));
    }
    // Darken the lower part of every solid: a cheap stand-in for baked ambient occlusion.
    flat.computeBoundingBox();
    const { min, max } = flat.boundingBox!;
    const base = new THREE.Color(color);
    if (surface === "glow") base.multiplyScalar(o.glow ?? 1.6);
    const position = flat.getAttribute("position");
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1) {
      const up = max.y > min.y ? (position.getY(i) - min.y) / (max.y - min.y) : 1;
      const shade = surface === "glow" ? 1 - (o.fade ?? 0) * up : 1 - (this.o.shade ?? 0.26) * (1 - up);
      colors.set([base.r * shade, base.g * shade, base.b * shade], i * 3);
    }
    flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    flat.translate(x, y, z).applyMatrix4(this.frame);
    this.parts[surface].push(flat);
    return this;
  }

  geometry(surface: Surface): THREE.BufferGeometry | null {
    const list = this.parts[surface];
    return list.length ? mergeGeometries(list) : null;
  }

  /** One mesh per surface used. */
  build(materials: Materials, o: { castShadow?: boolean; receiveShadow?: boolean } = {}): THREE.Group {
    const group = new THREE.Group();
    for (const surface of SURFACES) {
      const geometry = this.geometry(surface);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, materials[surface]);
      mesh.castShadow = surface !== "glow" && (o.castShadow ?? true);
      mesh.receiveShadow = surface === "matte" && (o.receiveShadow ?? true);
      group.add(mesh);
    }
    return group;
  }
}

export type Materials = Record<Surface, THREE.Material>;

/** Live models cover few pixels, so they can afford proper reflections even on a TV. */
export function createMaterials(environment: THREE.Texture): Materials {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: environment, ...o });
  return {
    matte: std({ roughness: 0.5, envMapIntensity: 0.3 }),
    gold: std({ roughness: 0.28, metalness: 0.7, envMapIntensity: 1.2 }),
    glass: std({ roughness: 0.14, metalness: 0.3, envMapIntensity: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  };
}

/** Deterministic random stream, so the city looks the same every time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
