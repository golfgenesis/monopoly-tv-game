/**
 * Read-only questions about a GameState. Every client (phone, TV remote player)
 * and the bots ask these instead of re-deriving the rules on their own.
 */
import { BOARD, isOwnable } from "./board";
import type { GameState, GroupId, OwnableTile, Player } from "./types";

export const JAIL_FINE = 500;
/** Redeeming a deed costs the mortgage plus 10% interest. */
export const UNMORTGAGE_RATE = 1.1;

export function ownable(tileId: string | null | undefined): OwnableTile | null {
  const tile = BOARD.find((t) => t.id === tileId);
  return tile && isOwnable(tile) ? tile : null;
}

export function groupMembers(group: GroupId): OwnableTile[] {
  return BOARD.filter((t): t is OwnableTile => isOwnable(t) && t.group === group);
}

export function ownsGroup(state: GameState, playerId: string, group: GroupId): boolean {
  return groupMembers(group).every((t) => state.ownership[t.id] === playerId);
}

export function unmortgageCost(tile: OwnableTile): number {
  return Math.round(tile.mortgage * UNMORTGAGE_RATE);
}

const level = (state: GameState, tileId: string) => state.buildings[tileId] ?? 0;

export function canBuildOn(state: GameState, player: Player, tile: OwnableTile): boolean {
  if (tile.kind !== "property" || !ownsGroup(state, player.id, tile.group)) return false;
  const group = groupMembers(tile.group);
  if (group.some((t) => state.mortgaged[t.id])) return false;
  const current = level(state, tile.id);
  if (current >= 5 || current !== Math.min(...group.map((t) => level(state, t.id)))) return false;
  return player.money >= tile.houseCost;
}

export function canSellOn(state: GameState, player: Player, tile: OwnableTile): boolean {
  if (tile.kind !== "property" || state.ownership[tile.id] !== player.id) return false;
  const current = level(state, tile.id);
  return current > 0 && current === Math.max(...groupMembers(tile.group).map((t) => level(state, t.id)));
}

/** A deed is free to mortgage or trade only while its whole colour group is bare land. */
function groupIsBare(state: GameState, tile: OwnableTile): boolean {
  return groupMembers(tile.group).every((t) => level(state, t.id) === 0);
}

export function canMortgage(state: GameState, player: Player, tile: OwnableTile): boolean {
  return state.ownership[tile.id] === player.id && !state.mortgaged[tile.id] && groupIsBare(state, tile);
}

export function canTradeTile(state: GameState, tileId: string): boolean {
  const tile = ownable(tileId);
  return Boolean(tile && groupIsBare(state, tile));
}

/**
 * Rent a visitor would pay right now. For utilities this is the multiplier on
 * the dice total, since the bill depends on the roll.
 */
export function currentRent(state: GameState, tile: OwnableTile): number {
  const ownerId = state.ownership[tile.id];
  if (state.mortgaged[tile.id]) return 0;
  if (tile.kind !== "property") {
    const held = ownerId ? groupMembers(tile.group).filter((t) => state.ownership[t.id] === ownerId).length : 1;
    return tile.rent[Math.max(0, held - 1)];
  }
  const houses = level(state, tile.id);
  if (houses > 0) return tile.rent[houses];
  return ownerId && ownsGroup(state, ownerId, tile.group) ? tile.rent[0] * 2 : tile.rent[0];
}

export function netWorth(state: GameState, player: Player): number {
  return player.properties.reduce((worth, id) => {
    const tile = ownable(id);
    if (!tile) return worth;
    return worth + (state.mortgaged[id] ? 0 : tile.price) + level(state, id) * tile.houseCost;
  }, player.money);
}
