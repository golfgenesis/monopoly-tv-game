import { BOARD } from "@siamsetthi/rules";

/**
 * Board geometry. The board is seen from straight above through a shifted lens
 * (see camera.ts), so the ground is a flat, undistorted plan: 1 unit is exactly
 * 100 px of the 1080p picture and every label is as sharp as print, while
 * anything with height still leans up the screen and shows its front.
 *
 * x runs right, z runs down the screen, y points at the viewer. (0, 0) is the
 * middle of the board and y = 0 is the face of a tile.
 */
export const VIEW = { w: 16, h: 10.8 };
/** The painted picture reaches a little past the view, so a camera shake never finds its edge. */
export const PICTURE = { w: 16.64, h: 11.232 };
export const RING = { w: 15.6, h: 10.4 };
export const CORNER = { w: 1.74, d: 1.5 };
export const STEP = { x: (RING.w - CORNER.w * 2) / 9, z: (RING.h - CORNER.d * 2) / 9 };
/** Colour band along the inner edge, where houses stand. */
export const BAND = { flat: 0.34, side: 0.42 };
/** The area inside the ring of tiles. */
export const INNER = { x: RING.w / 2 - CORNER.w, z: RING.h / 2 - CORNER.d };
/** The city floor lies a little lower than the tiles. */
export const GROUND = -0.07;
/** Where the dice land. */
export const PLAZA = { x: 0.85, z: -0.16, rx: 1.88, rz: 1.4 };

/**
 * The shifted lens stretches things up the screen by this much, so models are
 * squashed by the inverse to look natural.
 */
export const SQUASH = 0.766;

export type Side = "bottom" | "left" | "top" | "right" | "corner";

export interface Spot {
  index: number;
  side: Side;
  x: number;
  z: number;
  /** Footprint. */
  w: number;
  d: number;
  /** Unit vector from the tile towards the middle of the board (zero for corners). */
  inward: { x: number; z: number };
}

function spotOf(index: number): Spot {
  const ex = (RING.w - CORNER.w) / 2;
  const ez = (RING.h - CORNER.d) / 2;
  const alongX = (n: number) => INNER.x - (n - 0.5) * STEP.x;
  const alongZ = (n: number) => INNER.z - (n - 0.5) * STEP.z;
  const flat = { w: STEP.x, d: CORNER.d };
  const tall = { w: CORNER.w, d: STEP.z };
  const corner = { ...CORNER, side: "corner" as const, inward: { x: 0, z: 0 } };
  if (index === 0) return { index, x: ex, z: ez, ...corner };
  if (index < 10) return { index, side: "bottom", x: alongX(index), z: ez, ...flat, inward: { x: 0, z: -1 } };
  if (index === 10) return { index, x: -ex, z: ez, ...corner };
  if (index < 20) return { index, side: "left", x: -ex, z: alongZ(index - 10), ...tall, inward: { x: 1, z: 0 } };
  if (index === 20) return { index, x: -ex, z: -ez, ...corner };
  if (index < 30) return { index, side: "top", x: -alongX(index - 20), z: -ez, ...flat, inward: { x: 0, z: 1 } };
  if (index === 30) return { index, x: ex, z: -ez, ...corner };
  return { index, side: "right", x: ex, z: -alongZ(index - 30), ...tall, inward: { x: -1, z: 0 } };
}

export const SPOTS: Spot[] = BOARD.map((_, index) => spotOf(index));
export const INDEX_OF: Record<string, number> = Object.fromEntries(BOARD.map((t, i) => [t.id, i]));

export const bandOf = (spot: Spot) => (spot.side === "corner" ? 0 : spot.inward.x ? BAND.side : BAND.flat);

/** The part of a tile that carries the text: everything but the colour band. */
export function faceOf(spot: Spot): { x: number; z: number; w: number; d: number } {
  const band = bandOf(spot);
  return {
    x: spot.x - (spot.inward.x * band) / 2,
    z: spot.z - (spot.inward.z * band) / 2,
    w: spot.w - Math.abs(spot.inward.x) * band,
    d: spot.d - Math.abs(spot.inward.z) * band
  };
}

/** Where house `n` of a street stands (n = 0..3), or the hotel (n = null). */
export function houseSpot(spot: Spot, n: number | null): { x: number; z: number } {
  const band = bandOf(spot);
  const x = spot.x + spot.inward.x * (spot.w / 2 - band / 2);
  const z = spot.z + spot.inward.z * (spot.d / 2 - band / 2);
  if (n === null) return { x, z: z + 0.04 };
  if (spot.inward.x) return { x: x + (n % 2 ? 0.1 : -0.1), z: z + (n < 2 ? -0.14 : 0.2) };
  return { x: x + (n - 1.5) * 0.31, z: z + 0.06 };
}

/** Where piece number `slot` of `count` stands on a tile. */
export function standSpot(index: number, slot: number, count: number): { x: number; z: number } {
  const spot = SPOTS[index];
  const { x, z, w, d } = faceOf(spot);
  const cz = z + (spot.side === "corner" ? 0.3 : spot.inward.x ? 0.16 : 0.26);
  if (count <= 1) return { x, z: cz };
  const wide = spot.inward.x !== 0 || spot.side === "corner";
  const cols = Math.min(count, wide ? 3 : 2);
  const rows = Math.ceil(count / cols);
  const gapX = Math.min(0.5, (w - 0.3) / cols);
  const gapZ = Math.min(0.36, (d - 0.2) / rows);
  return { x: x + ((slot % cols) - (cols - 1) / 2) * gapX, z: cz + (Math.floor(slot / cols) - (rows - 1) / 2) * gapZ - (rows - 1) * 0.06 };
}

/* ---------------------------------- traffic --------------------------------- */

/** A closed rounded rectangle, by distance along it (0–1). `turn` is the heading for a model that faces +x. */
export function loop(t: number, hw: number, top: number, bottom: number, r: number): { x: number; z: number; turn: number } {
  const w = hw * 2 - r * 2;
  const h = bottom - top - r * 2;
  const arc = (Math.PI / 2) * r;
  const parts = [w, arc, h, arc, w, arc, h, arc];
  let s = (((t % 1) + 1) % 1) * parts.reduce((a, b) => a + b, 0);
  let i = 0;
  while (s > parts[i] && i < 7) s -= parts[i++];
  const corner = (cx: number, cz: number, from: number) => {
    const a = from + s / r;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, turn: -(a + Math.PI / 2) };
  };
  switch (i) {
    case 0: return { x: -hw + r + s, z: top, turn: 0 };
    case 1: return corner(hw - r, top + r, -Math.PI / 2);
    case 2: return { x: hw, z: top + r + s, turn: -Math.PI / 2 };
    case 3: return corner(hw - r, bottom - r, 0);
    case 4: return { x: hw - r - s, z: bottom, turn: -Math.PI };
    case 5: return corner(-hw + r, bottom - r, Math.PI / 2);
    case 6: return { x: -hw, z: bottom - r - s, turn: -Math.PI * 1.5 };
    default: return corner(-hw + r, top + r, Math.PI);
  }
}

/** The ring road and the elevated railway inside it. */
export const ROAD = { hw: 4.62, top: -2.42, bottom: 2.16, r: 0.55, width: 0.46 };
export const RAIL = { hw: 4.12, top: -1.78, bottom: 1.72, r: 0.75, y: 0.36 };

/** Middle of the river, top to bottom: [x, z, half width]. */
export const RIVER: [number, number, number][] = [
  [-4.04, -3.9, 0.46], [-3.95, -3.1, 0.46], [-3.55, -2.2, 0.48], [-3.05, -1.2, 0.54], [-2.85, -0.2, 0.58],
  [-3.0, 0.8, 0.55], [-3.05, 1.7, 0.5], [-2.8, 2.6, 0.47], [-2.69, 3.9, 0.46]
];
