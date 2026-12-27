import * as THREE from "three";
import { BOARD } from "@siamsetthi/rules";
import { Kit, rng, type Materials } from "../world/kit";
import { landmarkFor, prang } from "../world/landmarks";
import { GROUND, INNER, PICTURE, PLAZA, RAIL, RING, RIVER, ROAD, SPOTS, SQUASH, loop } from "../world/layout";
import { crowded, paintPlan, plotOf, riverSides } from "./faces";

/** Everything on the board that never moves. Only the bake page builds this; the TV just shows the finished picture. */

const TILE_H = 0.11;

export function bakeMaterials(environment: THREE.Texture): Materials {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: environment, ...o });
  return {
    matte: std({ roughness: 0.62, envMapIntensity: 0.22 }),
    gold: std({ roughness: 0.26, metalness: 0.75, envMapIntensity: 1.25 }),
    glass: std({ roughness: 0.12, metalness: 0.35, envMapIntensity: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(0.8, 0.8, 0.8) })
  };
}

/** Give a flat-ish mesh the painted plan, straight down from above. */
function planar(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = geometry.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 1) uv.set([p.getX(i) / PICTURE.w + 0.5, 0.5 - p.getZ(i) / PICTURE.h], i * 2);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

function rounded(x: number, z: number, w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const [l, t, R, b] = [x - w / 2, -z - d / 2, x + w / 2, -z + d / 2];
  s.moveTo(l + r, t).lineTo(R - r, t).absarc(R - r, t + r, r, -Math.PI / 2, 0, false);
  s.lineTo(R, b - r).absarc(R - r, b - r, r, 0, Math.PI / 2, false);
  s.lineTo(l + r, b).absarc(l + r, b - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(l, t + r).absarc(l + r, t + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** A slab whose top face lies at `top`. */
function slab(shape: THREE.Shape, top: number, height: number, bevel: number): THREE.BufferGeometry {
  const depth = Math.max(0.001, height - bevel);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 10 })
    .rotateX(-Math.PI / 2)
    .translate(0, top - depth - bevel, 0);
}

export function createDiorama(environment: THREE.Texture, anisotropy: number): THREE.Scene {
  const scene = new THREE.Scene();
  const materials = bakeMaterials(environment);
  const plan = new THREE.CanvasTexture(paintPlan());
  plan.colorSpace = THREE.SRGBColorSpace;
  plan.anisotropy = anisotropy;
  const painted = new THREE.MeshStandardMaterial({ map: plan, roughness: 0.7, envMap: environment, envMapIntensity: 0.18 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const paint = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, envMap: environment, envMapIntensity: 0.25, ...o });

  // the table, and the frame the board sits in
  add(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2).translate(0, -0.62, 0), paint("#1689a6", { roughness: 0.25, envMapIntensity: 0.5 }), false);
  const frame = rounded(0, 0, RING.w + 0.26, RING.h + 0.26, 0.3);
  frame.holes.push(new THREE.Path(rounded(0, 0, INNER.x * 2 - 0.02, INNER.z * 2 - 0.02, 0.03).getPoints(8)));
  add(slab(frame, -0.05, 0.5, 0.05), paint("#1d2a5c"));

  // forty tiles
  const tiles = SPOTS.map(({ x, z, w, d }) => planar(slab(rounded(x, z, w - 0.045, d - 0.045, 0.085), 0, TILE_H, 0.022)));
  for (const tile of tiles) add(tile, painted);

  // the city floor in two pieces, with the river running between them
  const { left, right } = riverSides();
  const [ex, ez] = [INNER.x - 0.005, INNER.z - 0.005];
  const bank = (side: [number, number][], edge: number) => {
    const s = new THREE.Shape();
    s.moveTo(edge, ez);
    for (const [x, z] of side) s.lineTo(x, -z);
    s.lineTo(edge, -ez);
    return planar(slab(s, GROUND, 0.34, 0));
  };
  add(bank(left, -ex), painted);
  add(bank(right, ex), painted);
  add(new THREE.PlaneGeometry(4, 9).rotateX(-Math.PI / 2).translate(-3.2, GROUND - 0.16, 0), water(environment), false);

  const k = new Kit({ soft: true, shade: 0 });
  const on = (x: number, z: number, s: number, build: () => void, ry = 0, y = GROUND) => k.at(x, y, z, () => k.at(0, 0, 0, build, { ry }), { s, sy: SQUASH, sz: SQUASH });

  // landmarks
  for (const spot of SPOTS) {
    const { id } = BOARD[spot.index];
    if (id === "chance-1" || id === "chance-2" || crowded(spot)) continue; // the river passes here
    const { x, z } = plotOf(spot);
    const corner = spot.side === "corner";
    // Nothing may hide the words on the tile behind it.
    const s = corner ? 0.92 : spot.inward.x ? 0.84 : 1;
    const room = corner ? 0.6 : spot.side === "top" ? 0.7 : spot.inward.x ? 0.74 : 1.1;
    const probe = new Kit();
    landmarkFor(id)(probe);
    const tall = heightOf(probe) * s;
    k.at(x, corner ? 0 : GROUND + 0.005, z, () => landmarkFor(id)(k), { s, sy: SQUASH * Math.min(1, room / tall), sz: SQUASH });
  }

  buildPark(k, on);
  scene.add(k.build(materials));
  return scene;
}

function heightOf(kit: Kit): number {
  let top = 0;
  for (const surface of ["matte", "gold", "glass", "glow"] as const) {
    const g = kit.geometry(surface);
    g?.computeBoundingBox();
    top = Math.max(top, g?.boundingBox?.max.y ?? 0);
  }
  return top;
}

function water(environment: THREE.Texture): THREE.Material {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  const deep = g.createLinearGradient(0, 0, 0, size);
  deep.addColorStop(0, "#2ab4d4");
  deep.addColorStop(1, "#1f9fcb");
  g.fillStyle = deep;
  g.fillRect(0, 0, size, size);
  const random = rng(5);
  g.lineCap = "round";
  for (let i = 0; i < 240; i += 1) {
    g.strokeStyle = `rgba(255,255,255,${0.08 + random() * 0.16})`;
    g.lineWidth = 2 + random() * 2.5;
    const [x, y, w] = [random() * size, random() * size, 14 + random() * 46];
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y - 7, x + w, y);
    g.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.2, envMap: environment, envMapIntensity: 0.35 });
}

type On = (x: number, z: number, s: number, build: () => void, ry?: number, y?: number) => void;

function buildPark(k: Kit, on: On): void {
  const random = rng(33);
  const y = GROUND;

  // วัดอรุณ on the far bank
  on(-1.72, -1.12, 0.86, () => {
    k.box("#f6ead6", 0, 0, 0, 1.5, 0.07, 1.4).box("#fff7ea", 0, 0.07, 0, 1.24, 0.06, 1.16);
    prang(k, 0, 0.13, 0, 1.62);
    for (const [x, z] of [[-0.46, -0.44], [0.46, -0.44], [-0.46, 0.44], [0.46, 0.44]]) prang(k, x, 0.13, z, 0.68);
  });
  // วัดพระแก้ว roofs and a golden chedi
  on(-1.62, 1.12, 0.82, () => {
    k.box("#f6ead6", 0, 0, 0, 1.5, 0.07, 0.95).box("#ffffff", -0.12, 0.07, 0, 0.88, 0.32, 0.5);
    for (let i = 0; i < 6; i += 1) k.cyl("#ffc53d", -0.57 + i * 0.18, 0.07, 0.32, 0.024, 0.33, { s: "gold" });
    for (let i = 0; i < 3; i += 1) {
      const f = 1 - i * 0.2;
      k.roof("#1f9d63", -0.12, 0.4 + i * 0.13, 0, 1.06 * f, 0.4 * f, 0.76 * f).roof("#ff6a3d", -0.12, 0.413 + i * 0.13, 0, 1.075 * f, 0.37 * f, 0.58 * f);
    }
    k.lathe("#ffc53d", 0.56, 0.07, 0.02, [[0.2, 0], [0.2, 0.05], [0.16, 0.08], [0.16, 0.13], [0.13, 0.16], [0.11, 0.28], [0.055, 0.36], [0.04, 0.44], [0.02, 0.58], [0, 0.78]], { s: "gold", seg: 24 });
  });

  // downtown on the right, low in front and tall behind
  const towers: [number, number, number, number, number, string][] = [
    [3.0, -1.2, 0.36, 0.95, 0.36, "#4b7bec"], [3.42, -1.28, 0.34, 1.28, 0.34, "#7b6cf0"], [3.76, -1.1, 0.3, 0.8, 0.34, "#2bb7c4"],
    [3.3, -0.78, 0.32, 0.72, 0.32, "#ff8a5c"], [3.7, -0.62, 0.32, 1.02, 0.32, "#5c6fd6"]
  ];
  towers.forEach(([x, z, w, h, d, color], i) => {
    on(x, z, 1, () => {
      k.box("#e9e2d6", 0, 0, 0, w + 0.08, 0.03, d + 0.08).box(color, 0, 0.03, 0, w, h, d, { s: "glass" });
      k.windows(0, 0.06, 0, w * 0.92, h - 0.04, d * 0.92, { gap: 0.09, lit: 0.72, warm: i % 2 === 0, seed: i + 7 });
      k.box("#ffffff", 0, h + 0.03, 0, w * 0.7, 0.05, d * 0.7);
      if (i % 2) k.cyl("#ffffff", 0, h + 0.08, 0, 0.012, 0.2).ball("#ff4d5e", 0, h + 0.29, 0, 0.024);
    });
  });
  // อนุสาวรีย์ประชาธิปไตย
  on(3.45, 0.95, 0.9, () => {
    k.cyl("#f7f1e4", 0, 0, 0, 0.52, 0.05, { seg: 40 }).cyl("#e9dfcd", 0, 0.05, 0, 0.36, 0.04, { seg: 40 }).cyl("#ff6a3d", 0, 0.09, 0, 0.1, 0.18, { seg: 20 }).box("#ffc53d", 0, 0.27, 0, 0.14, 0.08, 0.1, { s: "gold" });
    for (let i = 0; i < 4; i += 1) {
      const a = i * (Math.PI / 2) + Math.PI / 4;
      k.box("#ffffff", Math.cos(a) * 0.32, 0.05, Math.sin(a) * 0.32, 0.075, 0.74, 0.2, { ry: -a });
    }
  });
  // เสาชิงช้า between road and river
  on(-3.92, 1.0, 0.8, () => {
    k.cyl("#f7f1e4", 0, 0, 0, 0.36, 0.05, { seg: 32 });
    for (const x of [-0.2, 0.2]) k.cyl("#e2333f", x, 0.05, 0, 0.042, 0.95, { r2: 0.03, rz: x > 0 ? 0.08 : -0.08 });
    k.box("#e2333f", 0, 0.92, 0, 0.44, 0.05, 0.05).box("#e2333f", 0, 1.02, 0, 0.36, 0.06, 0.05).pyramid("#e2333f", 0, 1.08, 0, 0.06, 0.16);
  });
  // a floating restaurant's red roof up the west bank
  on(-3.95, -0.55, 0.62, () => {
    k.box("#f7f1e4", 0, 0, 0, 0.7, 0.06, 0.6).box("#ffffff", 0, 0.06, 0, 0.5, 0.22, 0.4).roof("#1f9d63", 0, 0.28, 0, 0.7, 0.26, 0.6).roof("#ff6a3d", 0, 0.29, 0, 0.71, 0.24, 0.46);
  });

  // railway: pillars and a slim deck
  const deck = rail(RAIL.hw, 0.1);
  k.at(0, 0, 0, () => undefined);
  for (let i = 0; i < 22; i += 1) {
    const { x, z } = loop(i / 22, RAIL.hw, RAIL.top, RAIL.bottom, RAIL.r);
    if (nearRiver(x, z, 0.1)) continue;
    k.cyl("#d9deea", x, y, z, 0.045, RAIL.y - y - 0.05, { seg: 14 });
  }
  for (const [x, z, len, turn] of deck) k.box("#eef1f8", x, RAIL.y - 0.055, z, len, 0.05, 0.13, { ry: turn });
  for (const [x, z, len, turn] of deck) k.box("#4b7bec", x, RAIL.y - 0.055 + 0.004, z, len, 0.022, 0.142, { ry: turn });

  // two bridges carry the ring road over the river
  for (const z of [ROAD.top, ROAD.bottom]) {
    const [x, half] = riverAt(z);
    k.box("#58617c", x, y - 0.045, z, half * 2 + 0.3, 0.05, ROAD.width);
    for (const side of [-1, 1]) {
      k.box("#ffffff", x, y, z + side * (ROAD.width / 2 + 0.02), half * 2 + 0.34, 0.07, 0.045);
      for (const end of [-1, 1]) k.cyl("#ffc53d", x + end * (half + 0.16), y, z + side * (ROAD.width / 2 + 0.02), 0.045, 0.15, { s: "gold" });
    }
    for (let i = -2; i <= 2; i += 1) k.box("#ffffff", x + i * 0.24, y + 0.006, z, 0.13, 0.003, 0.02);
  }

  // trees fill whatever is left
  const blocked: [number, number, number][] = [[-1.72, -1.12, 0.78], [-1.62, 1.12, 0.74], [3.4, -0.95, 0.85], [3.45, 0.95, 0.56], [-3.92, 1.0, 0.4], [-3.95, -0.55, 0.42]];
  const greens = ["#4fb35b", "#63c566", "#3f9f55", "#7fd36b"];
  const free = (x: number, z: number) => {
    if (((x - PLAZA.x) / (PLAZA.rx + 0.33)) ** 2 + ((z - PLAZA.z) / (PLAZA.rz + 0.3)) ** 2 < 1) return false;
    if (Math.abs(x) > RAIL.hw - 0.2 || z < RAIL.top + 0.2 || z > RAIL.bottom - 0.12) return false;
    if (nearRiver(x, z, 0.24)) return false;
    if (Math.abs(x - PLAZA.x) < 0.24 && z > 0) return false;
    if (x > 2 && Math.abs(z - PLAZA.z - 0.2) < 0.17) return false;
    return blocked.every(([bx, bz, r]) => Math.hypot(x - bx, (z - bz) / 0.8) > r);
  };
  for (let i = 0; i < 520; i += 1) {
    const x = (random() - 0.5) * 8.6;
    const z = (random() - 0.5) * 4.2;
    const s = 0.75 + random() * 0.6;
    if (!free(x, z)) continue;
    blocked.push([x, z, 0.17]);
    tree(k, x, z, s, random() < 0.12 ? "#ff9ec4" : greens[Math.floor(random() * 4)]);
  }
  // small trees at the corners of the ring, outside the road
  for (const [x, z] of [[-5.2, -2.92], [5.2, -2.92], [-5.2, 2.75], [5.2, 2.75], [-5.62, -3.25], [5.62, -3.25], [-5.62, 3.12], [5.62, 3.12]]) tree(k, x, z, 1.05, greens[Math.floor(random() * 4)]);
  // lamps along the plaza
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    const [x, z] = [PLAZA.x + Math.cos(a) * (PLAZA.rx + 0.15), PLAZA.z + Math.sin(a) * (PLAZA.rz + 0.12)];
    k.cyl("#33406e", x, y, z, 0.013, 0.2).ball("#fff3c4", x, y + 0.215, z, 0.035, { s: "glow", glow: 1.25 });
  }
}

function tree(k: Kit, x: number, z: number, s: number, color: string): void {
  k.at(x, GROUND, z, () => {
    k.cyl("#9a6a43", 0, 0, 0, 0.022, 0.12).ball(color, 0, 0.2, 0, 0.115, { seg: 18 }).ball(color, 0.055, 0.15, 0.035, 0.075, { seg: 14 }).ball(color, -0.06, 0.16, 0.02, 0.07, { seg: 14 });
  }, { s, sy: 0.86, sz: 0.8 });
}

/** [x, half width] of the river at a given z. */
export function riverAt(z: number): [number, number] {
  let i = 0;
  while (i < RIVER.length - 2 && RIVER[i + 1][1] < z) i += 1;
  const t = (z - RIVER[i][1]) / (RIVER[i + 1][1] - RIVER[i][1]);
  return [RIVER[i][0] + (RIVER[i + 1][0] - RIVER[i][0]) * t, RIVER[i][2] + (RIVER[i + 1][2] - RIVER[i][2]) * t];
}
function nearRiver(x: number, z: number, gap: number): boolean {
  const [cx, half] = riverAt(z);
  return Math.abs(x - cx) < half + gap;
}

/** The railway deck cut into short straight pieces: [x, z, length, turn]. */
function rail(hw: number, _w: number): [number, number, number, number][] {
  const n = 180;
  return Array.from({ length: n }, (_, i) => {
    const a = loop(i / n, hw, RAIL.top, RAIL.bottom, RAIL.r);
    const b = loop((i + 1) / n, hw, RAIL.top, RAIL.bottom, RAIL.r);
    return [(a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(b.x - a.x, b.z - a.z) + 0.012, Math.atan2(-(b.z - a.z), b.x - a.x)];
  });
}
