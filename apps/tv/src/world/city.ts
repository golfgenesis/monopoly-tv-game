import * as THREE from "three";
import { Copies } from "./board";
import { Kit, rng, type Materials } from "./kit";
import { TOKENS, prang } from "./landmarks";
import { HALF } from "./layout";

/** Where the dice land. */
export const PLAZA = { x: 0.35, z: 0.15, r: 2.05, y: 0.1 };

const RIVER = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1.7, 0, -4.5),
  new THREE.Vector3(-2.35, 0, -3.1),
  new THREE.Vector3(-2.75, 0, -1.5),
  new THREE.Vector3(-2.75, 0, 0.4),
  new THREE.Vector3(-3.3, 0, 1.8),
  new THREE.Vector3(-4.5, 0, 2.7)
]);
const RAIL_R = 2.62;
const RAIL_Y = 0.46;

function ribbon(curve: THREE.Curve<THREE.Vector3>, width: number, y: number): THREE.BufferGeometry {
  const n = 40;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i += 1) {
    const p = curve.getPoint(i / n);
    const t = curve.getTangent(i / n);
    position.push(p.x + (t.z * width) / 2, y, p.z - (t.x * width) / 2, p.x - (t.z * width) / 2, y, p.z + (t.x * width) / 2);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function roundedRect(hw: number, back: number, front: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -front);
  s.lineTo(hw - r, -front);
  s.absarc(hw - r, -front + r, r, -Math.PI / 2, 0, false);
  s.lineTo(hw, back - r);
  s.absarc(hw - r, back - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hw + r, back);
  s.absarc(-hw + r, back - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -front + r);
  s.absarc(-hw + r, -front + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** The lacquered slab everything stands on, with a gold rim. */
function createIsland(materials: Materials, rich: boolean): THREE.Group {
  const group = new THREE.Group();
  const outer = HALF + 1.32;
  const slab = (hw: number, back: number, front: number, depth: number, y: number, material: THREE.Material) => {
    const geometry = new THREE.ExtrudeGeometry(roundedRect(hw, back, front, 0.8), {
      depth,
      bevelEnabled: true,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      bevelSegments: 2,
      curveSegments: 8
    }).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const paint = (color: string, roughness: number) =>
    rich ? new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05, envMapIntensity: 0.9 }) : new THREE.MeshLambertMaterial({ color });
  const gold = (materials.gold as THREE.MeshStandardMaterial).clone();
  gold.vertexColors = false;
  gold.color.set("#e9ab3f");
  slab(outer, outer, HALF + 0.42, 0.86, -0.94, paint("#4a0f1c", 0.32));
  slab(outer + 0.09, outer + 0.09, HALF + 0.51, 0.09, -0.36, gold);
  slab(outer + 0.14, outer + 0.14, HALF + 0.56, 0.12, -1.12, gold);
  // a row of gold petals along the front, the face the sofa sees
  const trim = new Kit();
  for (let i = 0; i < 44; i += 1) trim.pyramid("#ffc04a", (i - 21.5) * 0.315, -0.72, HALF + 0.49, 0.09, 0.26, { s: "gold" });
  group.add(trim.build(materials, { castShadow: false }));
  return group;
}

/** The plaza floor: the game's name inlaid in gold on lacquer. */
function createPlaza(rich: boolean): THREE.Mesh {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.translate(size / 2, size / 2);
  const disc = (r: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  const lacquer = g.createRadialGradient(0, 0, 60, 0, 0, 500);
  lacquer.addColorStop(0, "#a3202f");
  lacquer.addColorStop(1, "#560d1d");
  disc(512, "#f3bd55");
  disc(492, lacquer);
  g.strokeStyle = "#f3bd55";
  g.fillStyle = "#f3bd55";
  // lotus petals round the edge
  for (let i = 0; i < 24; i += 1) {
    g.save();
    g.rotate((i / 24) * Math.PI * 2);
    g.beginPath();
    g.moveTo(-42, -424);
    g.quadraticCurveTo(-34, -462, 0, -484);
    g.quadraticCurveTo(34, -462, 42, -424);
    g.quadraticCurveTo(0, -446, -42, -424);
    g.globalAlpha = 0.85;
    g.fill();
    g.restore();
  }
  g.lineWidth = 6;
  for (const r of [408, 392]) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  const foil = g.createLinearGradient(0, -190, 0, 190);
  foil.addColorStop(0, "#fff0b8");
  foil.addColorStop(0.5, "#ffc64d");
  foil.addColorStop(1, "#e08e1e");
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "176px Chonburi, serif";
  g.shadowColor = "rgba(40,0,8,.75)";
  g.shadowBlur = 22;
  g.shadowOffsetY = 8;
  g.fillStyle = foil;
  g.fillText("เศรษฐี", 0, -92);
  g.fillText("สยาม", 0, 118);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const geometry = new THREE.CircleGeometry(PLAZA.r, 56).rotateX(-Math.PI / 2);
  const material = rich
    ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.3, metalness: 0.12, envMapIntensity: 0.8 })
    : new THREE.MeshLambertMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(PLAZA.x, PLAZA.y, PLAZA.z);
  mesh.receiveShadow = true;
  return mesh;
}

function buildCity(k: Kit): void {
  const inner = HALF - 1.6;
  k.box("#4d8a4a", 0, -0.06, 0, inner * 2, 0.08, inner * 2);
  k.cyl("#8b7f93", PLAZA.x, 0, PLAZA.z, 3.02, 0.032, { seg: 48 }).cyl("#5d9a52", PLAZA.x, 0.001, PLAZA.z, 2.36, 0.033, { seg: 48 });
  k.cyl("#efe0c4", PLAZA.x, 0, PLAZA.z, PLAZA.r + 0.14, 0.07, { seg: 48 }).ring("#ffc04a", PLAZA.x, 0.085, PLAZA.z, PLAZA.r + 0.05, 0.035, { s: "gold", seg: 56 });

  // Wat Arun on the west bank
  k.at(-3.7, 0.02, -2.75, () => {
    k.box("#efe0c4", 0, 0, 0, 1.2, 0.07, 1.2);
    prang(k, 0, 0.07, 0, 1.75);
    for (const [x, z] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) prang(k, x, 0.07, z, 0.72);
    for (let i = 0; i < 6; i += 1) k.ball("#ffcf7a", -0.55 + i * 0.22, 0.1, 0.62, 0.022, { s: "glow", glow: 1.9, seg: 6 });
  });
  // the palace temple by the river
  k.at(-1.0, 0.02, -3.45, () => {
    k.box("#fff2dc", 0, 0, 0, 1.15, 0.09, 0.8).box("#fff7ea", 0, 0.09, 0, 0.88, 0.32, 0.5);
    for (let i = 0; i < 6; i += 1) k.cyl("#ffc04a", -0.45 + i * 0.18, 0.09, 0.32, 0.022, 0.32, { s: "gold" });
    for (let i = 0; i < 3; i += 1) {
      const f = 1 - i * 0.2;
      k.roof("#2f8a55", 0, 0.41 + i * 0.13, 0, 1.08 * f, 0.4 * f, 0.76 * f).roof("#e2502b", 0, 0.423 + i * 0.13, 0, 1.09 * f, 0.37 * f, 0.58 * f);
    }
    for (const sx of [-1, 1]) k.cone("#ffc04a", sx * 0.33, 0.88, 0, 0.022, 0.24, { s: "gold", rz: -sx * 0.4 });
    k.box("#ffd98a", 0, 0.11, 0.255, 0.16, 0.24, 0.006, { s: "glow", glow: 1.3 });
    k.lathe("#ffc04a", 0.86, 0.02, 0.05, [[0.26, 0], [0.26, 0.05], [0.2, 0.08], [0.2, 0.14], [0.16, 0.18], [0.14, 0.32], [0.07, 0.42], [0.05, 0.5], [0.03, 0.66], [0, 0.92]], { s: "gold", seg: 20 });
  });

  // downtown, kept low enough not to hide the far row of tiles
  const random = rng(21);
  const plots: [number, number, number, number, number][] = [
    [0.75, -3.35, 0.4, 1.05, 0.4], [1.3, -3.6, 0.42, 0.8, 0.42], [1.28, -3.05, 0.36, 1.3, 0.36], [1.85, -3.3, 0.46, 1.2, 0.4],
    [2.42, -3.55, 0.4, 0.86, 0.44], [2.4, -2.95, 0.4, 1.62, 0.4], [2.98, -3.2, 0.44, 1.15, 0.44], [3.55, -3.5, 0.44, 0.88, 0.4],
    [3.5, -2.85, 0.42, 1.42, 0.42], [4.08, -3.1, 0.4, 0.98, 0.4], [3.95, -2.4, 0.42, 1.15, 0.42], [3.3, -2.2, 0.32, 0.72, 0.32]
  ];
  plots.forEach(([x, z, w, h, d], i) => {
    const color = ["#5f8fc4", "#33527f", "#7a68ad", "#48699c", "#8f6a9c"][i % 5];
    k.box(color, x, 0.02, z, w, h, d, { s: "glass" }).windows(x, 0.02, z, w, h, d, { gap: 0.085, lit: 0.42 + random() * 0.25, seed: i + 40 });
    if (i % 3 === 0) k.box(color, x, h + 0.02, z, w * 0.6, 0.16, d * 0.6, { s: "glass" });
    if (i % 4 === 1) k.pyramid("#ffc04a", x, h + 0.02, z, w * 0.34, 0.22, { s: "gold" });
    k.cyl("#8f9bb0", x, h + 0.02, z, 0.01, 0.3).ball("#ff4a4a", x, h + 0.33, z, 0.02, { s: "glow", glow: 2.4, seg: 6 });
  });

  // เสาชิงช้า — the Giant Swing
  k.at(3.75, 0.02, -0.7, () => {
    k.cyl("#efe0c4", 0, 0, 0, 0.5, 0.07, { seg: 24 });
    for (const x of [-0.24, 0.24]) k.cyl("#d8262f", x, 0.07, 0, 0.045, 1.15, { r2: 0.032, rz: x > 0 ? 0.09 : -0.09 });
    k.box("#d8262f", 0, 1.1, 0, 0.5, 0.05, 0.05).box("#d8262f", 0, 1.22, 0, 0.42, 0.06, 0.05).pyramid("#d8262f", 0, 1.28, 0, 0.07, 0.18).cone("#ffc04a", 0, 1.42, 0, 0.018, 0.13, { s: "gold" });
  });
  // อนุสาวรีย์ประชาธิปไตย — Democracy Monument
  k.at(3.75, 0.02, 1.35, () => {
    k.cyl("#efe0c4", 0, 0, 0, 0.5, 0.06, { seg: 24 }).cyl("#e2502b", 0, 0.06, 0, 0.1, 0.2).box("#ffc04a", 0, 0.26, 0, 0.12, 0.08, 0.08, { s: "gold" });
    for (let i = 0; i < 4; i += 1) {
      const a = i * (Math.PI / 2) + Math.PI / 4;
      k.box("#fff7ea", Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3, 0.07, 0.78, 0.2, { ry: -a });
    }
  });

  // elevated railway
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    k.cyl("#b9b0c4", PLAZA.x + Math.cos(a) * RAIL_R, 0, PLAZA.z + Math.sin(a) * RAIL_R, 0.045, RAIL_Y - 0.04);
  }
  k.ring("#c9c0d2", PLAZA.x, RAIL_Y - 0.03, PLAZA.z, RAIL_R, 0.055, { seg: 64 }).ring("#4fe3ff", PLAZA.x, RAIL_Y - 0.03, PLAZA.z, RAIL_R + 0.06, 0.008, { s: "glow", seg: 64, glow: 1.3 });

  // trees wherever there is room
  const free = (x: number, z: number) => {
    const fromPlaza = Math.hypot(x - PLAZA.x, z - PLAZA.z);
    if (fromPlaza < 3.15 || Math.abs(x) > inner - 0.12 || z > 3.1 || z < -inner + 0.12) return false;
    if (z < -1.9 && x > 0.4) return false;
    if (Math.hypot(x + 3.7, z + 2.75) < 0.95 || Math.hypot(x + 0.75, z + 3.45) < 1.1) return false;
    if (Math.hypot(x - 3.75, z + 0.7) < 0.62 || Math.hypot(x - 3.75, z - 1.35) < 0.62) return false;
    return RIVER.getPoints(30).every((p) => Math.hypot(p.x - x, p.z - z) > 0.56);
  };
  for (let i = 0; i < 260; i += 1) {
    const x = (random() - 0.5) * 9;
    const z = (random() - 0.5) * 9;
    if (!free(x, z)) continue;
    const s = 0.7 + random() * 0.9;
    k.cyl("#5f3520", x, 0.02, z, 0.02 * s, 0.13 * s, { seg: 6 }).ball(["#3f9b4c", "#5cb85a", "#2f7d46", "#e07fa8"][Math.floor(random() * 3.25)], x, 0.21 * s, z, 0.12 * s, { seg: 7 });
  }
}

/** The living diorama in the middle of the board. */
export class City {
  readonly group = new THREE.Group();
  private train: Copies;
  private cars: Copies;
  private boats: Copies;
  private lanterns: Copies;
  private drift: { x: number; z: number; phase: number; speed: number }[];

  constructor(materials: Materials, water: THREE.Material, o: { rich: boolean; lanterns: number }) {
    const kit = new Kit();
    buildCity(kit);
    this.group.add(createIsland(materials, o.rich), kit.build(materials), createPlaza(o.rich));

    const bank = new THREE.Mesh(ribbon(RIVER, 0.92, 0.035), new THREE.MeshLambertMaterial({ color: "#d9c7a6" }));
    const river = new THREE.Mesh(ribbon(RIVER, 0.76, 0.045), water);
    this.group.add(bank, river);

    const car = new Kit().box("#fff7ea", 0, 0, 0, 0.36, 0.13, 0.12).box("#2f6fe0", 0, 0.02, 0, 0.362, 0.025, 0.122).box("#ffe6ac", 0, 0.065, 0, 0.3, 0.036, 0.124, { s: "glow", glow: 1.4 });
    this.train = new Copies(car, materials, 4);
    const auto = new Kit().box("#ff8a3c", 0, 0.012, 0, 0.13, 0.036, 0.065).box("#3b3440", -0.008, 0.048, 0, 0.07, 0.028, 0.056);
    auto.box("#fff0c0", 0.068, 0.022, 0, 0.004, 0.016, 0.05, { s: "glow", glow: 2.4 }).box("#ff2a2a", -0.068, 0.022, 0, 0.004, 0.014, 0.05, { s: "glow", glow: 2.2 });
    this.cars = new Copies(auto, materials, 16, false);
    const boat = new Kit();
    boat.at(0, 0, 0, () => TOKENS.boat(boat, "#a8683c"), { s: 0.6 });
    this.boats = new Copies(boat, materials, 5, false);
    const lantern = new Kit().cyl("#ff9a3c", 0, 0, 0, 0.09, 0.2, { r2: 0.12, s: "glow", glow: 1.9, seg: 8, fade: 0.55 });
    this.lanterns = new Copies(lantern, materials, o.lanterns, false);
    this.group.add(this.train.group, this.cars.group, this.boats.group, this.lanterns.group);

    const random = rng(99);
    this.drift = Array.from({ length: o.lanterns }, () => {
      // Over the river behind the board, so none drifts right past the lens during play.
      const a = Math.PI * (1.06 + random() * 0.88);
      const r = 13 + random() * 24;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r - 2, phase: random(), speed: 0.012 + random() * 0.014 };
    });
  }

  tick(time: number): void {
    for (let i = 0; i < 4; i += 1) {
      const a = -time * 0.32 - i * 0.148;
      this.train.place(i, PLAZA.x + Math.cos(a) * RAIL_R, RAIL_Y + 0.025, PLAZA.z + Math.sin(a) * RAIL_R, { ry: -a - Math.PI / 2 });
    }
    for (let i = 0; i < 16; i += 1) {
      const out = i % 2 === 0;
      const a = (out ? 1 : -1) * time * (0.16 + (i % 5) * 0.012) + i * 0.41;
      const r = out ? 2.86 : 2.48;
      this.cars.place(i, PLAZA.x + Math.cos(a) * r, 0.034, PLAZA.z + Math.sin(a) * r, { ry: -a - (out ? 1 : -1) * (Math.PI / 2) });
    }
    for (let i = 0; i < 3; i += 1) {
      const t = (time * 0.018 + i / 3) % 1;
      const p = RIVER.getPoint(t);
      const d = RIVER.getTangent(t);
      this.boats.place(i, p.x, 0.035 + Math.sin(time * 2 + i) * 0.006, p.z, { ry: Math.atan2(-d.z, d.x), s: 0.62 });
    }
    for (let i = 3; i < 5; i += 1) {
      const a = time * 0.03 * (i === 3 ? 1 : -0.8) + i * 2;
      const r = i === 3 ? 10.6 : 12.4;
      this.boats.place(i, Math.cos(a) * r, -1.17 + Math.sin(time * 1.6 + i) * 0.03, Math.sin(a) * r, { ry: -a - (i === 3 ? 1 : -1) * (Math.PI / 2), s: 2.2, rz: Math.sin(time * 1.3 + i) * 0.03 });
    }
    this.drift.forEach(({ x, z, phase, speed }, i) => {
      const t = (phase + time * speed) % 1;
      const size = Math.min(1, t * 9) * Math.min(1, (1 - t) * 5) * 1.7;
      this.lanterns.place(i, x + Math.sin(time * 0.22 + i) * 1.1, -1 + t * 19, z, { s: size, rz: Math.sin(time * 0.7 + i) * 0.1 });
    });
  }
}
