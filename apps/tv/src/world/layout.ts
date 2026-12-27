import { BOARD } from "@siamsetthi/rules";

/**
 * Board geometry in world units. The TV is looked at from one side, so unlike a
 * tabletop board every label faces the camera and every tile keeps its landmark
 * on the edge *away* from the viewer, where it can't cover the text.
 */
export const TILE = 1; // tile width along the edge
export const DEEP = 1.6; // tile depth, and corner size
export const HALF = (9 * TILE + 2 * DEEP) / 2;
export const BAND = 0.36; // colour band where houses stand
export const TOP = 0.12; // height of a tile's face above the island

export type Side = "bottom" | "left" | "top" | "right" | "corner";

export interface Spot {
  index: number;
  side: Side;
  x: number;
  z: number;
  /** Footprint. */
  w: number;
  d: number;
  /** Unit vector from the tile centre towards its landmark. */
  away: { x: number; z: number };
}

function spotOf(index: number): Spot {
  const near = HALF - DEEP / 2;
  const along = (n: number) => HALF - DEEP - (n - 0.5) * TILE;
  const flat = { w: TILE, d: DEEP };
  const tall = { w: DEEP, d: TILE };
  const corner = { w: DEEP, d: DEEP, side: "corner" as const, away: { x: 0, z: -1 } };
  if (index === 0) return { index, x: near, z: near, ...corner };
  if (index < 10) return { index, side: "bottom", x: along(index), z: near, ...flat, away: { x: 0, z: -1 } };
  if (index === 10) return { index, x: -near, z: near, ...corner };
  if (index < 20) return { index, side: "left", x: -near, z: along(index - 10), ...tall, away: { x: -1, z: 0 } };
  if (index === 20) return { index, x: -near, z: -near, ...corner };
  if (index < 30) return { index, side: "top", x: -along(index - 20), z: -near, ...flat, away: { x: 0, z: -1 } };
  if (index === 30) return { index, x: near, z: -near, ...corner };
  return { index, side: "right", x: near, z: -along(index - 30), ...tall, away: { x: 1, z: 0 } };
}

export const SPOTS: Spot[] = BOARD.map((_, index) => spotOf(index));
export const INDEX_OF: Record<string, number> = Object.fromEntries(BOARD.map((t, i) => [t.id, i]));

/** Where the landmark for a tile stands. */
export function landmarkSpot({ x, z, w, d, side, away }: Spot): { x: number; z: number } {
  if (side === "corner") return { x, z: z - 0.32 };
  const reach = (away.x ? w : d) / 2 + 0.56;
  return { x: x + away.x * reach, z: z + away.z * reach };
}

/** Where house `n` of a street stands (n = 0..3), or the hotel (n = null). */
export function houseSpot(spot: Spot, n: number | null): { x: number; z: number } {
  const edge = (spot.away.x ? spot.w : spot.d) / 2 - BAND / 2;
  const slide = n === null ? 0 : (n - 1.5) * 0.225;
  return spot.away.x
    ? { x: spot.x + spot.away.x * edge, z: spot.z + slide }
    : { x: spot.x + slide, z: spot.z + spot.away.z * edge };
}

/** Where piece number `slot` of `count` stands on a tile, clear of the houses. */
export function standSpot(index: number, slot: number, count: number): { x: number; z: number } {
  const { x, z, away, side } = SPOTS[index];
  const cx = x - away.x * (BAND / 2);
  const cz = side === "corner" ? z + 0.35 : z - away.z * (BAND / 2);
  if (count <= 1) return { x: cx, z: cz };
  const wide = side === "left" || side === "right" || side === "corner";
  const cols = Math.min(count, wide ? 3 : 2);
  const rows = Math.ceil(count / cols);
  const col = slot % cols;
  const row = Math.floor(slot / cols);
  return { x: cx + (col - (cols - 1) / 2) * 0.42, z: cz + (row - (rows - 1) / 2) * 0.4 };
}
