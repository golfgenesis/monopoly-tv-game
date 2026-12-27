import {
  JAIL_FINE,
  canBuildOn,
  canTradeTile,
  groupMembers,
  ownable,
  ownsGroup,
  type GameAction,
  type GameState,
  type GroupId,
  type OwnableTile,
  type Player
} from "@siamsetthi/rules";

const CASH_RESERVE = 1_500; // cash a bot tries to keep on hand

/** The dice/draw in a roll are placeholders: the hub always re-rolls them. */
const roll = (playerId: string): GameAction => ({ type: "rollDice", playerId, dice: [1, 1], draw: 0 });

/**
 * What whoever is on the clock would do if a bot played for them. Also covers
 * people whose phone dropped off, so it never looks at `isBot`. `mayOffer` lets
 * it open a trade; the caller rations that so nobody gets pestered every turn.
 */
export function decideBotAction(state: GameState, mayOffer = false): GameAction | null {
  if (state.auction) return decideBid(state);
  if (state.trade) return decideTrade(state);

  const bot = state.players.find((p) => p.id === state.currentPlayerId);
  if (!bot) return null;
  const playerId = bot.id;

  if (bot.inJail && state.canRoll) {
    if (bot.jailCards > 0) return { type: "useJailCard", playerId };
    if (bot.money > 4_000 && bot.money >= JAIL_FINE) return { type: "payJail", playerId };
    return roll(playerId);
  }
  if (state.pendingPurchaseTileId) {
    const tile = ownable(state.pendingPurchaseTileId);
    const reserve = tile && hasFoothold(state, playerId, tile.group) ? 300 : CASH_RESERVE;
    return tile && bot.money - tile.price >= reserve ? { type: "buyTile", playerId } : { type: "skipBuy", playerId };
  }
  if (state.canRoll) return roll(playerId);
  return decideBuild(state, bot) ?? (mayOffer ? decideOffer(state, bot) : null) ?? { type: "endTurn", playerId };
}

function hasFoothold(state: GameState, playerId: string, group: GroupId): boolean {
  return groupMembers(group).some((t) => state.ownership[t.id] === playerId);
}

function decideBid(state: GameState): GameAction | null {
  const a = state.auction!;
  const bot = state.players.find((p) => p.id === a.currentBidderId);
  if (!bot) return null;
  const tile = ownable(a.tileId);
  if (!tile) return { type: "passAuction", playerId: bot.id };
  const worth = hasFoothold(state, bot.id, tile.group) ? Math.round(tile.price * 1.25) : tile.price;
  const amount = a.highBid + 100;
  return amount <= Math.min(bot.money, worth)
    ? { type: "bidAuction", playerId: bot.id, amount }
    : { type: "passAuction", playerId: bot.id };
}

/** Accept only fair, affordable offers — and never hand someone a full colour set for face value. */
function decideTrade(state: GameState): GameAction | null {
  const t = state.trade!;
  const bot = state.players.find((p) => p.id === t.toId);
  if (!bot) return null;
  const value = (ids: string[], forPlayer: string) =>
    ids.reduce((sum, id) => {
      const tile = ownable(id);
      if (!tile) return sum;
      const base = state.mortgaged[id] ? tile.price / 2 : tile.price;
      return sum + (completesGroup(state, forPlayer, tile, ids) ? base * 2 : base);
    }, 0);
  const received = value(t.offerProps, t.toId) + t.offerCash;
  const given = value(t.requestProps, t.fromId) + t.requestCash;
  return { type: "respondTrade", playerId: bot.id, accept: bot.money >= t.requestCash && received >= given };
}

function completesGroup(state: GameState, playerId: string, tile: OwnableTile, incoming: string[]): boolean {
  return (
    tile.kind === "property" &&
    groupMembers(tile.group).every((t) => state.ownership[t.id] === playerId || incoming.includes(t.id))
  );
}

/** Build one house on a fully-owned colour group, keeping a cash cushion. */
function decideBuild(state: GameState, bot: Player): GameAction | null {
  for (const id of bot.properties) {
    const tile = ownable(id);
    if (!tile || !ownsGroup(state, bot.id, tile.group) || !canBuildOn(state, bot, tile)) continue;
    if (bot.money - tile.houseCost < 2_500) continue;
    return { type: "buildHouse", playerId: bot.id, tileId: id };
  }
  return null;
}

/**
 * One deed short of a colour set → offer its owner a generous price. Without
 * this, sets never complete at a full table and the game can't come to an end.
 */
function decideOffer(state: GameState, bot: Player): GameAction | null {
  for (const id of bot.properties) {
    const tile = ownable(id);
    if (tile?.kind !== "property") continue;
    const missing = groupMembers(tile.group).filter((t) => state.ownership[t.id] !== bot.id);
    if (missing.length !== 1 || !canTradeTile(state, missing[0].id)) continue;
    const owner = state.players.find((p) => p.id === state.ownership[missing[0].id]);
    if (!owner || owner.status !== "active") continue;
    const offerCash = Math.ceil((missing[0].price * 2) / 100) * 100;
    if (bot.money - offerCash < CASH_RESERVE + tile.houseCost) continue;
    return {
      type: "proposeTrade",
      playerId: bot.id,
      toId: owner.id,
      offerProps: [],
      offerCash,
      requestProps: [missing[0].id],
      requestCash: 0
    };
  }
  return null;
}
