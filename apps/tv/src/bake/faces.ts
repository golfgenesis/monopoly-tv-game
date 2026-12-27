import { BOARD, GROUPS, type Tile } from "@siamsetthi/rules";
import { GROUND, INNER, PICTURE, PLAZA, RIVER, ROAD, SPOTS, STEP, bandOf, faceOf, type Spot } from "../world/layout";

/** Everything flat, painted as one plan of the board: streets, lawns, plaza and all forty tile faces. */
export const PPU = 400;
const FONT = '"LINE Seed Sans TH"';
const INK = "#17203f";

type G = CanvasRenderingContext2D;

/* Line icons on a 24×24 grid (Lucide, ISC licence). */
const ICON: Record<string, string[]> = {
  gift: ["M3 8h18v4H3z", "M12 8v13", "M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7", "M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"],
  receipt: ["M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z", "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8", "M12 17.5v-11"],
  cross: ["M11 2a2 2 0 0 0-2 2v5H4a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2h5v5c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2v-5h5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-5V4a2 2 0 0 0-2-2h-2z"],
  zap: ["M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"],
  drop: ["M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"],
  train: ["M8 3.1V7a4 4 0 0 0 8 0V3.1", "m9 15-1-1", "m15 15 1-1", "M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z", "m8 19-2 3", "m16 19 2 3"],
  anchor: ["M12 22V8", "M5 12H2a10 10 0 0 0 20 0h-3", "M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"]
};
const ICON_OF: Record<string, string> = { hualamphong: "train", btsstation: "train", bangkokport: "anchor", laemchabang: "anchor", power: "zap", water: "drop" };

function icon(g: G, name: string, cx: number, cy: number, size: number, color: string, weight = 2.3): void {
  g.save();
  g.translate(cx - size / 2, cy - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color;
  g.lineWidth = weight;
  g.lineCap = g.lineJoin = "round";
  for (const d of ICON[name]) g.stroke(new Path2D(d));
  g.restore();
}

/** Names the word splitter gets wrong. */
const WORDS: Record<string, string[]> = { สยามพารากอน: ["สยาม", "พารากอน"] };

/** Break a Thai name over at most two lines, only between words. */
function linesFor(g: G, name: string, width: number, big: number, pair: number, small: number): { size: number; lines: string[] } {
  const widest = (lines: string[], size: number) => ((g.font = `800 ${size}px ${FONT}`), Math.max(...lines.map((l) => g.measureText(l).width)));
  if (widest([name], big) <= width) return { size: big, lines: [name] };
  const words = WORDS[name] ?? [...new Intl.Segmenter("th", { granularity: "word" }).segment(name)].map((s) => s.segment);
  let best = [name];
  let least = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const halves = [words.slice(0, i).join("").trim(), words.slice(i).join("").trim()];
    const w = widest(halves, big);
    if (w < least) [best, least] = [halves, w];
  }
  // One slightly smaller line beats two.
  const single = (big * width) / widest([name], big);
  if (single >= big * 0.8) return { size: single, lines: [name] };
  return { size: Math.max(small, Math.min(pair, (big * width) / least)), lines: best };
}

const LOOK: Partial<Record<Tile["kind"], [string, string]>> = {
  chance: ["#8f5bff", "#6a35e8"],
  community: ["#ffb52e", "#ff9417"],
  tax: ["#5b6684", "#434d69"],
  start: ["#22c07a", "#12a064"],
  jail: ["#ff9142", "#f07023"],
  parking: ["#36b3f5", "#1b93e0"],
  gotojail: ["#fb5560", "#e2333f"]
};

function paintTile(g: G, tile: Tile, spot: Spot): void {
  const u = PPU;
  const at = (x: number, z: number) => [(x + PICTURE.w / 2) * u, (z + PICTURE.h / 2) * u];
  const [x0, y0] = at(spot.x - spot.w / 2, spot.z - spot.d / 2);
  const [w, h] = [spot.w * u, spot.d * u];
  const look = LOOK[tile.kind];
  const face = g.createLinearGradient(0, y0, 0, y0 + h);
  face.addColorStop(0, look?.[0] ?? "#ffffff");
  face.addColorStop(1, look?.[1] ?? "#f3f1ec");
  g.fillStyle = face;
  g.fillRect(x0, y0, w, h);

  const price = "price" in tile ? `฿${tile.price.toLocaleString()}` : tile.kind === "tax" ? `จ่าย ฿${tile.amount.toLocaleString()}` : tile.kind === "start" ? `+฿${tile.salary.toLocaleString()}` : "";
  const text = (s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = "center", max = Infinity) => {
    g.font = `${weight} ${size}px ${FONT}`;
    const k = Math.min(1, max / g.measureText(s).width);
    if (k < 1) g.font = `${weight} ${size * k}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = "alphabetic";
    g.fillStyle = color;
    g.fillText(s, x, y);
  };

  if (spot.side === "corner") {
    const cx = x0 + w / 2;
    text(tile.name, cx, y0 + h - (price ? 0.36 : 0.18) * u, 0.27 * u, 900, "#fff", "center", w - 0.2 * u);
    if (price) text(price, cx, y0 + h - 0.12 * u, 0.2 * u, 800, "#d6ffe9");
    return;
  }

  const band = bandOf(spot) * u;
  if ("group" in tile) {
    const strip = spot.inward.x ? [spot.inward.x > 0 ? x0 + w - band : x0, y0, band, h] : [x0, spot.inward.z > 0 ? y0 + h - band : y0, w, band];
    g.fillStyle = GROUPS[tile.group].color;
    g.fillRect(strip[0], strip[1], strip[2], strip[3]);
    const mark = ICON_OF[tile.id];
    if (mark) icon(g, mark, strip[0] + strip[2] / 2, strip[1] + strip[3] / 2, 0.27 * u, "#fff");
  }

  const f = faceOf(spot);
  const [fx, fy] = at(f.x - f.w / 2, f.z - f.d / 2);
  const [fw, fh] = [f.w * u, f.d * u];
  const mid = fx + fw / 2;

  if (look) {
    const symbol = tile.kind === "chance" ? "?" : tile.kind === "community" ? "gift" : tile.id === "tax-hospital" ? "cross" : "receipt";
    const mark = (x: number, y: number, size: number) =>
      symbol === "?" ? text("?", x, y + size * 0.37, size * 1.12, 900, "#ffe270") : icon(g, symbol, x, y, size, tile.kind === "community" ? "#fff" : "#ffd9d2", 2.4);
    if (spot.inward.x) {
      // a landscape tile: symbol beside the words
      mark(x0 + 0.38 * u, y0 + h / 2, 0.46 * u);
      const left = x0 + 0.72 * u;
      const room = w - 0.8 * u;
      text(tile.name, left, y0 + h / 2 + (price ? 0 : 0.09 * u), 0.255 * u, 900, "#fff", "left", room);
      if (price) text(price, left, y0 + h / 2 + 0.24 * u, 0.19 * u, 700, "#ffffffd9", "left", room);
    } else {
      mark(mid, y0 + 0.53 * u, 0.62 * u);
      text(tile.name, mid, y0 + h - (price ? 0.37 : 0.24) * u, 0.265 * u, 900, "#fff", "center", w - 0.14 * u);
      if (price) text(price, mid, y0 + h - 0.13 * u, 0.19 * u, 700, "#ffffffd9", "center", w - 0.14 * u);
    }
    return;
  }

  const { size, lines } = linesFor(g, tile.name, fw - (spot.inward.x ? 0.27 : 0.2) * u, (spot.inward.x ? 0.25 : 0.262) * u, (spot.inward.x ? 0.205 : 0.24) * u, 0.17 * u);
  const line = size * (spot.inward.x ? 1.16 : 1.22);
  const cost = (spot.inward.x && lines.length > 1 ? 0.17 : 0.21) * u;
  const block = lines.length * line + cost * 1.12;
  let y = fy + (fh - block) / 2 + size * 0.93;
  const middle = mid + spot.inward.x * 0.03 * u; // the owner's strip takes a little off the outer edge
  for (const l of lines) {
    text(l, middle, y, size, 800, INK);
    y += line;
  }
  text(price, middle, y + cost * 0.02, cost, 700, "#5d6787");
}

/** River outline as a closed polygon, `grow` units wider on each side. */
export function riverSides(grow = 0): { left: [number, number][]; right: [number, number][] } {
  const n = 80;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const point = (t: number): [number, number, number] => {
    // Catmull-Rom through RIVER
    const f = t * (RIVER.length - 1);
    const i = Math.min(RIVER.length - 2, Math.floor(f));
    const k = f - i;
    const p = [RIVER[Math.max(0, i - 1)], RIVER[i], RIVER[i + 1], RIVER[Math.min(RIVER.length - 1, i + 2)]];
    return [0, 1, 2].map((a) => 0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * k + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * k * k + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * k ** 3)) as [number, number, number];
  };
  for (let i = 0; i <= n; i += 1) {
    const [x, z, half] = point(i / n);
    left.push([x - half - grow, z]);
    right.push([x + half + grow, z]);
  }
  return { left, right };
}

function paintCity(g: G): void {
  const u = PPU;
  const box = (x: number, z: number, w: number, d: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect((x - w / 2) * u, (z - d / 2) * u, w * u, d * u, r * u);
    g.fill();
  };
  const oval = (x: number, z: number, rx: number, rz: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x * u, z * u, rx * u, rz * u, 0, 0, Math.PI * 2);
    g.fill();
  };
  g.save();
  g.translate((PICTURE.w / 2) * u, (PICTURE.h / 2) * u);

  // paving all the way to the tiles, with a fine slab pattern
  box(0, 0, INNER.x * 2 + 0.4, INNER.z * 2 + 0.4, 0, "#e9e2d6");
  g.strokeStyle = "#dcd3c4";
  g.lineWidth = 3;
  g.beginPath();
  for (let x = -6.2; x < 6.2; x += 0.31) g.moveTo(x * u, -3.9 * u), g.lineTo(x * u, 3.9 * u);
  for (let z = -3.9; z < 3.9; z += 0.24) g.moveTo(-6.2 * u, z * u), g.lineTo(6.2 * u, z * u);
  g.stroke();
  // a plot of lawn under each landmark
  for (const spot of SPOTS) {
    if (spot.side === "corner" || crowded(spot)) continue;
    const { x, z } = plotOf(spot);
    const side = spot.inward.x !== 0;
    box(x, z, side ? 0.92 : STEP.x - 0.12, side ? STEP.z - 0.09 : 0.84, 0.1, "#a9d77c");
  }

  // ring road
  const mid = (ROAD.top + ROAD.bottom) / 2;
  const tall = ROAD.bottom - ROAD.top;
  const w = ROAD.width;
  box(0, mid, ROAD.hw * 2 + w + 0.16, tall + w + 0.16, ROAD.r + 0.3, "#f7f3ea");
  box(0, mid, ROAD.hw * 2 + w, tall + w, ROAD.r + 0.22, "#58617c");
  box(0, mid, ROAD.hw * 2 - w, tall - w, ROAD.r - 0.2, "#f7f3ea");
  box(0, mid, ROAD.hw * 2 - w - 0.14, tall - w - 0.14, ROAD.r - 0.24, "#8fcb68");
  g.strokeStyle = "#ffffffcc";
  g.lineWidth = 0.022 * u;
  g.setLineDash([0.16 * u, 0.13 * u]);
  g.beginPath();
  g.roundRect(-ROAD.hw * u, ROAD.top * u, ROAD.hw * 2 * u, tall * u, ROAD.r * u);
  g.stroke();
  g.setLineDash([]);

  // mown stripes on the inner lawn
  g.save();
  g.beginPath();
  g.roundRect((-ROAD.hw + w / 2 + 0.07) * u, (ROAD.top + w / 2 + 0.07) * u, (ROAD.hw * 2 - w - 0.14) * u, (tall - w - 0.14) * u, (ROAD.r - 0.24) * u);
  g.clip();
  g.fillStyle = "#9bd673";
  for (let i = -14; i < 14; i += 2) {
    g.beginPath();
    g.moveTo(i * 0.4 * u, -3 * u);
    g.lineTo((i + 1) * 0.4 * u, -3 * u);
    g.lineTo((i + 3.4) * 0.4 * u, 3 * u);
    g.lineTo((i + 2.4) * 0.4 * u, 3 * u);
    g.fill();
  }
  // footpaths to the plaza
  g.strokeStyle = "#f1eadc";
  g.lineCap = "round";
  g.lineWidth = 0.24 * u;
  g.beginPath();
  g.moveTo(PLAZA.x * u, PLAZA.z * u), g.lineTo(PLAZA.x * u, 2.2 * u);
  g.moveTo(PLAZA.x * u, PLAZA.z * u), g.lineTo(4.6 * u, (PLAZA.z + 0.25) * u);
  g.moveTo(PLAZA.x * u, PLAZA.z * u), g.lineTo(-2.2 * u, (PLAZA.z + 0.35) * u);
  g.stroke();
  g.restore();

  // river bank walk
  const bank = riverSides(0.15);
  g.fillStyle = "#f1eadc";
  g.beginPath();
  [...bank.left, ...bank.right.reverse()].forEach(([x, z], i) => (i ? g.lineTo(x * u, z * u) : g.moveTo(x * u, z * u)));
  g.fill();

  // the plaza: a clean deck the dice can be read on
  const { x, z, rx, rz } = PLAZA;
  oval(x, z, rx + 0.2, rz + 0.155, "#f7f1e4");
  oval(x, z, rx + 0.1, rz + 0.078, "#ffc53d");
  const deck = g.createRadialGradient(x * u, (z - 0.4) * u, 0, x * u, z * u, rx * u);
  deck.addColorStop(0, "#31407f");
  deck.addColorStop(1, "#1c2757");
  oval(x, z, rx, rz, deck);
  g.save();
  g.translate(x * u, z * u);
  g.scale(1, rz / rx);
  g.strokeStyle = "#ffffff1f";
  g.lineWidth = 0.03 * u;
  g.beginPath();
  g.arc(0, 0, (rx - 0.16) * u, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#ffffff30";
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    g.beginPath();
    g.arc(Math.cos(a) * (rx - 0.29) * u, Math.sin(a) * (rx - 0.29) * u, (i % 3 ? 0.018 : 0.034) * u, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.restore();
}

/** Beside each corner two streets would share one plot; only the one along the top or bottom edge gets a landmark. */
export const crowded = (spot: Spot) => spot.inward.x !== 0 && [1, 9].includes(spot.index % 10);

/** Middle of the plot a landmark stands on, just inside its tile. */
export function plotOf(spot: Spot): { x: number; z: number } {
  if (spot.side === "corner") return { x: spot.x, z: spot.z - 0.06 };
  return spot.inward.x
    ? { x: spot.x + spot.inward.x * (spot.w / 2 + 0.52), z: spot.z + 0.05 }
    : { x: spot.x, z: spot.z + spot.inward.z * (spot.d / 2 + (spot.side === "top" ? 0.53 : 0.47)) };
}

export function paintPlan(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(PICTURE.w * PPU);
  canvas.height = Math.round(PICTURE.h * PPU);
  const g = canvas.getContext("2d")!;
  paintCity(g);
  for (const spot of SPOTS) {
    g.save();
    paintTile(g, BOARD[spot.index], spot);
    g.restore();
  }
  return canvas;
}

export { GROUND };
