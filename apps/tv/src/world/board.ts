import * as THREE from "three";
import { BOARD, GROUPS, isOwnable, type GameState, type Tile } from "@siamsetthi/rules";
import { Kit, type Materials } from "./kit";
import { landmarkFor } from "./landmarks";
import { BAND, SPOTS, TOP, houseSpot, landmarkSpot, type Spot } from "./layout";
import { ease, lerp, type Tweens } from "./tween";

const INK = "#3a1620";

/* ------------------------------- tile faces ------------------------------- */

/** Break a Thai name over at most two lines, only at word boundaries. */
function linesFor(g: CanvasRenderingContext2D, name: string, width: number, big: number, small: number): { size: number; lines: string[] } {
  const font = (size: number) => (g.font = `600 ${size}px Mitr, sans-serif`);
  const fits = (lines: string[], size: number) => (font(size), lines.every((l) => g.measureText(l).width <= width));
  if (fits([name], big)) return { size: big, lines: [name] };
  const Segmenter = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  const words = Segmenter ? [...new Segmenter("th", { granularity: "word" }).segment(name)].map((s) => s.segment) : [name];
  let best = [name];
  let bestGap = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const pair = [words.slice(0, i).join("").trim(), words.slice(i).join("").trim()];
    const gap = Math.abs(g.measureText(pair[0]).width - g.measureText(pair[1]).width);
    if (gap < bestGap) [best, bestGap] = [pair, gap];
  }
  for (let size = big; size >= small; size -= 1) if (fits(best, size)) return { size, lines: best };
  return { size: small, lines: best };
}

const FACE: Partial<Record<Tile["kind"], { paper: [string, string]; ink: string; trim: string }>> = {
  chance: { paper: ["#6a35b0", "#43207c"], ink: "#ffe08a", trim: "#ffd166" },
  community: { paper: ["#ffcf5c", "#f59f2a"], ink: "#5a1a12", trim: "#fff2c4" },
  tax: { paper: ["#ffe1d4", "#f4b9a6"], ink: "#8a1420", trim: "#c0392b" },
  start: { paper: ["#2fbf6b", "#13804a"], ink: "#ffffff", trim: "#ffe08a" },
  jail: { paper: ["#ff9d52", "#d9662a"], ink: "#4a1608", trim: "#ffe0b8" },
  parking: { paper: ["#4db6ff", "#1f74c9"], ink: "#ffffff", trim: "#d6efff" },
  gotojail: { paper: ["#e23b3f", "#96141f"], ink: "#ffffff", trim: "#ffc9b8" }
};

/** Paint one tile upright: up in the image is away from the viewer. */
function paintTile(g: CanvasRenderingContext2D, tile: Tile, spot: Spot, w: number, h: number, ppu: number): void {
  const look = FACE[tile.kind] ?? { paper: ["#fffaf0", "#f4e3c3"] as [string, string], ink: INK, trim: "#c8973c" };
  const paper = g.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, look.paper[0]);
  paper.addColorStop(1, look.paper[1]);
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);

  // The area left for text once the colour band is taken out.
  const area = { x: 0, y: 0, w, h };
  if (spot.side !== "corner") {
    const band = BAND * ppu;
    const strip = { x: 0, y: 0, w, h: band };
    if (spot.side === "left") Object.assign(strip, { w: band, h });
    if (spot.side === "right") Object.assign(strip, { x: w - band, w: band, h });
    if (spot.away.z) Object.assign(area, { y: band, h: h - band });
    else Object.assign(area, { x: spot.side === "left" ? band : 0, w: w - band });
    const color = "group" in tile ? GROUPS[tile.group].color : look.trim;
    g.fillStyle = color;
    g.fillRect(strip.x, strip.y, strip.w, strip.h);
    // a row of small diamonds, like the edge of a woven mat
    g.fillStyle = "rgba(255,255,255,.28)";
    const long = Math.max(strip.w, strip.h);
    for (let i = 0; i < 7; i += 1) {
      const along = ((i + 0.5) / 7) * long;
      const cx = strip.w > strip.h ? along : strip.x + strip.w / 2;
      const cy = strip.w > strip.h ? strip.h / 2 : along;
      const r = ppu * 0.05;
      g.beginPath();
      g.moveTo(cx, cy - r);
      g.lineTo(cx + r, cy);
      g.lineTo(cx, cy + r);
      g.lineTo(cx - r, cy);
      g.fill();
    }
  } else {
    Object.assign(area, { y: h * 0.5, h: h * 0.5 });
  }

  g.strokeStyle = look.trim;
  g.lineWidth = Math.max(2, ppu * 0.014);
  const inset = ppu * 0.05;
  g.strokeRect(area.x + inset, (spot.side === "corner" ? 0 : area.y) + inset, area.w - inset * 2, (spot.side === "corner" ? h : area.h) - inset * 2);

  const price =
    "price" in tile ? `฿${tile.price.toLocaleString()}` : tile.kind === "tax" ? `จ่าย ฿${tile.amount.toLocaleString()}` : tile.kind === "start" ? `+฿${tile.salary.toLocaleString()}` : "";
  const { size, lines } = linesFor(g, tile.name, area.w - ppu * 0.15, ppu * (spot.side === "corner" ? 0.24 : 0.215), ppu * 0.13);
  const gap = size * 1.2;
  const priceSize = ppu * 0.185;
  const block = lines.length * gap + (price ? priceSize * 1.35 : 0);
  let y = area.y + (area.h - block) / 2 + gap * 0.56;
  const cx = area.x + area.w / 2;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = look.ink;
  g.font = `600 ${size}px Mitr, sans-serif`;
  for (const line of lines) {
    g.fillText(line, cx, y);
    y += gap;
  }
  if (!price) return;
  g.font = `500 ${priceSize}px Mitr, sans-serif`;
  const squeeze = Math.min(1, (area.w - ppu * 0.17) / g.measureText(price).width);
  g.font = `500 ${priceSize * squeeze}px Mitr, sans-serif`;
  g.fillStyle = tile.kind === "start" ? "#ffe99a" : "price" in tile ? "#9a5a16" : look.ink;
  g.fillText(price, cx, y + priceSize * 0.14);
}

/** All forty faces share one texture and one mesh: a single draw call for the whole track. */
function createTiles(ppu: number, anisotropy: number, rich: boolean): THREE.Mesh {
  const width = ppu >= 300 ? 4096 : 2048;
  // shelf-pack by height
  const cells = SPOTS.map((spot) => ({ spot, w: Math.round(spot.w * ppu), h: Math.round(spot.d * ppu), x: 0, y: 0 })).sort((a, b) => b.h - a.h);
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const cell of cells) {
    if (x + cell.w + 4 > width) [x, y, shelf] = [0, y + shelf + 4, 0];
    Object.assign(cell, { x, y });
    x += cell.w + 4;
    shelf = Math.max(shelf, cell.h);
  }
  const height = y + shelf + 8;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#e2c48c";
  g.fillRect(0, 0, width, height);
  const position: number[] = [];
  const uv: number[] = [];
  const quad = (p: number[][], t: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      position.push(...p[i]);
      uv.push(...t[i]);
    }
  };
  const edge = [1 - 2 / width, 2 / height]; // a texel of bare edge colour
  for (const cell of cells) {
    g.save();
    g.beginPath();
    g.rect(cell.x, cell.y, cell.w, cell.h);
    g.clip();
    g.translate(cell.x, cell.y);
    paintTile(g, BOARD[cell.spot.index], cell.spot, cell.w, cell.h, ppu);
    g.restore();
    const { x: cx, z: cz, w, d } = cell.spot;
    const [a, b] = [w / 2 - 0.02, d / 2 - 0.02];
    const [c, e] = [w / 2 - 0.045, d / 2 - 0.045];
    const [u0, u1] = [(cell.x + 1) / width, (cell.x + cell.w - 1) / width];
    const [v0, v1] = [1 - (cell.y + cell.h - 1) / height, 1 - (cell.y + 1) / height];
    const top = [[cx - c, TOP, cz + e], [cx + c, TOP, cz + e], [cx + c, TOP, cz - e], [cx - c, TOP, cz - e]];
    const foot = [[cx - a, 0, cz + b], [cx + a, 0, cz + b], [cx + a, 0, cz - b], [cx - a, 0, cz - b]];
    quad(top, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    for (let i = 0; i < 4; i += 1) {
      const n = (i + 1) % 4;
      quad([foot[i], foot[n], top[n], top[i]], [edge, edge, edge, edge]);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const material = rich
    ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.42, metalness: 0, envMapIntensity: 0.45 })
    : new THREE.MeshLambertMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/* -------------------------------- instances ------------------------------- */

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** One model drawn many times (one instanced mesh per surface it uses). */
class Copies {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private dummy = new THREE.Object3D();

  constructor(kit: Kit, materials: Materials, count: number, castShadow = true) {
    for (const surface of ["matte", "gold", "glass", "glow"] as const) {
      const geometry = kit.geometry(surface);
      if (!geometry) continue;
      const mesh = new THREE.InstancedMesh(geometry, materials[surface], count);
      mesh.castShadow = castShadow && surface !== "glow";
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    for (let i = 0; i < count; i += 1) this.hide(i);
  }
  place(i: number, x: number, y: number, z: number, o: { s?: number; sy?: number; ry?: number; rx?: number; rz?: number } = {}): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    const s = o.s ?? 1;
    this.dummy.scale.set(s, s * (o.sy ?? 1), s);
    this.dummy.updateMatrix();
    this.set(i, this.dummy.matrix);
  }
  hide(i: number): void {
    this.set(i, HIDDEN);
  }
  private set(i: number, matrix: THREE.Matrix4): void {
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
export { Copies };

function houseKit(): Kit {
  const k = new Kit();
  k.box("#fff3df", 0, 0, 0, 0.15, 0.13, 0.17).roof("#e2502b", 0, 0.13, 0, 0.2, 0.13, 0.24).roof("#ffb627", 0, 0.128, 0, 0.215, 0.02, 0.255);
  k.box("#ffd27a", 0, 0.02, 0.086, 0.05, 0.08, 0.004, { s: "glow", glow: 1.3 }).box("#ffd27a", 0.076, 0.05, 0, 0.004, 0.05, 0.06, { s: "glow", glow: 1.3 }).box("#ffd27a", -0.076, 0.05, 0, 0.004, 0.05, 0.06, { s: "glow", glow: 1.3 });
  return k;
}
function hotelKit(): Kit {
  const k = new Kit();
  k.box("#c7354a", 0, 0, 0, 0.36, 0.4, 0.24).box("#ffe3b0", 0, 0.4, 0, 0.4, 0.03, 0.28).box("#c7354a", 0, 0.43, 0, 0.24, 0.16, 0.18);
  k.windows(0, 0.05, 0, 0.36, 0.34, 0.24, { gap: 0.075, lit: 0.85, seed: 3 }).windows(0, 0.45, 0, 0.24, 0.13, 0.18, { gap: 0.06, lit: 0.9, seed: 5 });
  k.roof("#ffb627", 0, 0.59, 0, 0.3, 0.16, 0.24, { s: "gold" }).cone("#ffc04a", 0, 0.74, 0, 0.015, 0.12, { s: "gold" });
  return k;
}

/* ---------------------------------- board --------------------------------- */

const STREETS = BOARD.map((tile, index) => ({ tile, index })).filter(({ tile }) => tile.kind === "property");
const DEEDS = BOARD.map((tile, index) => ({ tile, index })).filter(({ tile }) => isOwnable(tile));

/** Tiles, their landmarks, and everything that shows who owns and built what. */
export class Board {
  readonly group = new THREE.Group();
  private houses: Copies;
  private hotels: Copies;
  private flags: Copies;
  private rims: THREE.InstancedMesh;
  private pennants: THREE.InstancedMesh;
  private stamps: THREE.InstancedMesh;
  private levels: Record<string, number> = {};
  private owners: Record<string, string | null> = {};
  private dummy = new THREE.Object3D();
  private flagHeight = new Map<string, number>();

  constructor(
    materials: Materials,
    private tweens: Tweens,
    o: { ppu: number; anisotropy: number; rich: boolean }
  ) {
    this.group.add(createTiles(o.ppu, o.anisotropy, o.rich));
    const scenery = new Kit();
    SPOTS.forEach((spot) => {
      const { x, z } = landmarkSpot(spot);
      const corner = spot.side === "corner";
      if (!corner) scenery.box("#efe0c4", x, -0.01, z, 1, 0.05, 1).box("#c8973c", x, -0.01, z, 1.03, 0.035, 1.03, { s: "gold" });
      scenery.at(x, corner ? TOP : 0.04, z, () => landmarkFor(BOARD[spot.index].id)(scenery), { s: corner ? 0.92 : 0.98 });
    });
    this.group.add(scenery.build(materials));

    this.houses = new Copies(houseKit(), materials, STREETS.length * 4);
    this.hotels = new Copies(hotelKit(), materials, STREETS.length);
    this.flags = new Copies(new Kit().cyl("#fff2dc", 0, 0, 0, 0.012, 0.5, { seg: 6 }).ball("#ffc04a", 0, 0.51, 0, 0.022, { s: "gold", seg: 6 }), materials, DEEDS.length, false);
    this.group.add(this.houses.group, this.hotels.group, this.flags.group);

    const lit = () => new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
    this.rims = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lit(), DEEDS.length * 4);
    const cloth = new THREE.PlaneGeometry(0.26, 0.15, 4, 1).translate(0.13, 0, 0);
    this.pennants = new THREE.InstancedMesh(cloth, lit(), DEEDS.length);
    this.stamps = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: stampTexture(), transparent: true, depthWrite: false }),
      DEEDS.length
    );
    for (const mesh of [this.rims, this.pennants, this.stamps]) {
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.setMatrixAt(i, HIDDEN);
        mesh.setColorAt(i, new THREE.Color("#fff"));
      }
      this.group.add(mesh);
    }
  }

  /** Match the state with no animation. */
  sync(state: GameState): void {
    for (const { tile, index } of DEEDS) {
      const owner = state.players.find((p) => p.id === state.ownership[tile.id]);
      this.setOwner(index, owner?.color ?? null);
      this.setMortgaged(index, Boolean(state.mortgaged[tile.id]));
    }
    for (const { tile, index } of STREETS) this.setLevel(index, state.buildings[tile.id] ?? 0);
  }

  setOwner(index: number, color: string | null): void {
    const id = BOARD[index].id;
    if (this.owners[id] === color) return;
    this.owners[id] = color;
    this.flagHeight.set(id, color ? 1 : 0);
    this.drawRim(index, color, 1);
  }

  /** The claim: the rim snaps on tall and bright, settles, and the flag goes up. */
  async claim(index: number, color: string): Promise<void> {
    const id = BOARD[index].id;
    this.owners[id] = color;
    await this.tweens.run(900, (t) => {
      this.drawRim(index, color, lerp(9, 1, ease.out(t)));
      this.flagHeight.set(id, ease.back(Math.min(1, t * 1.4)));
    });
  }

  private drawRim(index: number, color: string | null, boost: number): void {
    const slot = DEEDS.findIndex((d) => d.index === index);
    const { x, z, w, d } = SPOTS[index];
    const thick = 0.05;
    const height = 0.05 * boost;
    const bars: [number, number, number, number][] = [
      [x, z - d / 2 + thick / 2, w, thick],
      [x, z + d / 2 - thick / 2, w, thick],
      [x - w / 2 + thick / 2, z, thick, d],
      [x + w / 2 - thick / 2, z, thick, d]
    ];
    const tint = new THREE.Color(color ?? "#000").multiplyScalar(1.15 + (boost - 1) * 0.25);
    bars.forEach(([bx, bz, bw, bd], i) => {
      if (color) {
        this.dummy.position.set(bx, TOP - 0.01 + height / 2, bz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(bw, height, bd);
        this.dummy.updateMatrix();
      }
      this.rims.setMatrixAt(slot * 4 + i, color ? this.dummy.matrix : HIDDEN);
      this.rims.setColorAt(slot * 4 + i, tint);
    });
    this.rims.instanceMatrix.needsUpdate = true;
    this.rims.instanceColor!.needsUpdate = true;
    this.pennants.setColorAt(slot, tint);
    this.pennants.instanceColor!.needsUpdate = true;
  }

  setMortgaged(index: number, on: boolean): void {
    const slot = DEEDS.findIndex((d) => d.index === index);
    const { x, z, away } = SPOTS[index];
    this.dummy.position.set(x - (away.x * BAND) / 2, TOP + 0.012, z - (away.z * BAND) / 2);
    this.dummy.rotation.set(0, 0.32, 0);
    this.dummy.scale.set(0.98, 1, 0.98);
    this.dummy.updateMatrix();
    this.stamps.setMatrixAt(slot, on ? this.dummy.matrix : HIDDEN);
    this.stamps.instanceMatrix.needsUpdate = true;
  }

  /** Houses 1–4 stand in a row on the colour band; level 5 swaps them for a hotel. */
  setLevel(index: number, level: number): void {
    const id = BOARD[index].id;
    if ((this.levels[id] ?? 0) === level) return;
    this.levels[id] = level;
    const street = STREETS.findIndex((s) => s.index === index);
    for (let n = 0; n < 4; n += 1) {
      const { x, z } = houseSpot(SPOTS[index], n);
      if (level < 5 && n < level) this.houses.place(street * 4 + n, x, TOP, z);
      else this.houses.hide(street * 4 + n);
    }
    const { x, z } = houseSpot(SPOTS[index], null);
    if (level === 5) this.hotels.place(street, x, TOP, z);
    else this.hotels.hide(street);
  }

  /** The newest building drops in, squashes on impact and settles. `onHit` fires at touchdown. */
  async build(index: number, level: number, onHit: (x: number, z: number) => void): Promise<void> {
    const street = STREETS.findIndex((s) => s.index === index);
    this.setLevel(index, level);
    const hotel = level === 5;
    const { x, z } = houseSpot(SPOTS[index], hotel ? null : level - 1);
    const copies = hotel ? this.hotels : this.houses;
    const slot = hotel ? street : street * 4 + level - 1;
    await this.tweens.run(420, (t) => copies.place(slot, x, TOP + (1 - t) * 3.2, z, { ry: (1 - t) * 2.4, s: 1.15 }), ease.in);
    onHit(x, z);
    await this.tweens.run(380, (t) => copies.place(slot, x, TOP, z, { sy: 1 - 0.45 * Math.sin(t * Math.PI * 2.5) * (1 - t), s: lerp(1.15, 1, t) }));
  }

  /** Flags flutter. */
  tick(time: number): void {
    DEEDS.forEach(({ tile, index }, slot) => {
      const raised = this.owners[tile.id] ? (this.flagHeight.get(tile.id) ?? 0) : 0;
      if (!raised) {
        this.flags.hide(slot);
        this.pennants.setMatrixAt(slot, HIDDEN);
        return;
      }
      const spot = SPOTS[index];
      const x = spot.x + (spot.away.x || -1) * (spot.w / 2 - 0.05);
      const z = spot.z + (spot.away.z || -1) * (spot.d / 2 - 0.05);
      this.flags.place(slot, x, TOP, z, { sy: raised });
      this.dummy.position.set(x, TOP + 0.42 * raised, z);
      this.dummy.rotation.set(0, Math.sin(time * 2.4 + index) * 0.4 + (spot.side === "right" ? Math.PI : 0), Math.sin(time * 3.1 + index) * 0.07);
      this.dummy.scale.setScalar(raised);
      this.dummy.updateMatrix();
      this.pennants.setMatrixAt(slot, this.dummy.matrix);
    });
    this.pennants.instanceMatrix.needsUpdate = true;
  }
}

function stampTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "rgba(30,16,40,.42)";
  g.beginPath();
  g.roundRect(28, 52, 200, 152, 20);
  g.fill();
  g.strokeStyle = g.fillStyle = "#ff4a4a";
  g.lineWidth = 9;
  g.beginPath();
  g.roundRect(34, 78, 188, 100, 14);
  g.stroke();
  g.font = "600 62px Mitr, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("จำนอง", 128, 132);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
