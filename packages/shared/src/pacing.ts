import type { GameFx } from "@siamsetthi/rules";

/**
 * How long the TV spends performing each effect, in ms at pace 1. The TV's
 * director animates to these numbers and the engine waits for their sum before
 * a bot moves or a think-timer starts, so nobody is asked to act on something
 * the table hasn't seen yet.
 */
export const BEAT = {
  start: 2800,
  lastRound: 2000,
  turn: 1100,
  roll: 2300,
  step: 235,
  land: 420,
  fly: 1500,
  jail: 2100,
  card: 3000,
  pay: 1150,
  buy: 1300,
  street: 2100,
  build: 1350,
  sell: 800,
  mortgage: 800,
  auctionOpen: 1300,
  bid: 550,
  pass: 350,
  auctionEnd: 700,
  offer: 600,
  tradeEnd: 1500,
  jailStay: 900,
  jailOut: 1200,
  bankrupt: 2800,
  win: 1500
} as const;

const TILES = 40;

export function walkSteps(from: number, to: number): number {
  return (to - from + TILES) % TILES;
}

export function fxDuration(fx: GameFx): number {
  if (fx.kind !== "move") return BEAT[fx.kind];
  if (fx.mode === "walk") return walkSteps(fx.from, fx.to) * BEAT.step + BEAT.land;
  return BEAT[fx.mode];
}

export function showDuration(list: GameFx[], pace: number): number {
  return list.reduce((sum, fx) => sum + fxDuration(fx), 0) / Math.max(0.25, pace);
}
