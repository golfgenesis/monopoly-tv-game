export type TileKind =
  | "start"
  | "property"
  | "transport"
  | "utility"
  | "chance"
  | "community"
  | "tax"
  | "jail"
  | "gotojail"
  | "parking";

export type PlayerStatus = "active" | "bankrupt";

/** Color group keys for ownable property sets. */
export type GroupId =
  | "old"
  | "china"
  | "tour"
  | "biz"
  | "shop"
  | "finance"
  | "lux"
  | "hiso"
  | "transport"
  | "utility";

export interface BaseTile {
  id: string;
  name: string;
  kind: TileKind;
  /** Hex accent used for the tile color band / theme. */
  accent: string;
  /** Short emoji/glyph icon shown on the tile. */
  icon?: string;
}

export interface OwnableTile extends BaseTile {
  kind: "property" | "transport" | "utility";
  group: GroupId;
  price: number;
  /** Rent ladder: [base, 1 house, 2, 3, 4, hotel]. For transport/utility see reducer. */
  rent: [number, number, number, number, number, number];
  /** Cost to add one house (or the hotel) on this tile. */
  houseCost: number;
  /** Amount returned when mortgaging (price / 2). */
  mortgage: number;
}

export interface TaxTile extends BaseTile {
  kind: "tax";
  amount: number;
}

export interface ChanceTile extends BaseTile {
  kind: "chance" | "community";
}

export interface StartTile extends BaseTile {
  kind: "start";
  salary: number;
}

export interface CornerTile extends BaseTile {
  kind: "jail" | "gotojail" | "parking";
}

export type Tile = OwnableTile | TaxTile | ChanceTile | StartTile | CornerTile;

export interface Player {
  id: string;
  name: string;
  token: string;
  color: string;
  /** Avatar key for the portrait shown on TV (see AVATARS). */
  avatar: string;
  /** Server-controlled AI player. */
  isBot: boolean;
  /** Played on the TV itself with the remote (no phone). */
  isLocal: boolean;
  /** False while this player's phone is disconnected. Stamped by the engine. */
  online: boolean;
  money: number;
  position: number;
  properties: string[];
  status: PlayerStatus;
  inJail: boolean;
  /** How many turns spent in jail this stint. */
  jailTurns: number;
  /** "Get out of jail" cards held. */
  jailCards: number;
}

export type CardEffectKind =
  | "gain"
  | "pay"
  | "moveTo"
  | "gotoJail"
  | "collectEach"
  | "payEach"
  | "jailCard";

export interface CardEffect {
  id: string;
  text: string;
  tone: "good" | "bad" | "info";
  kind: CardEffectKind;
  /** Money amount for gain/pay/collectEach/payEach. */
  amount?: number;
  /** Destination tile index for moveTo. */
  target?: number;
  /** When moving, whether passing start grants salary. */
  awardSalary?: boolean;
}

export interface GameEvent {
  id: string;
  message: string;
  tone: "info" | "good" | "bad" | "turn";
}

/**
 * What just happened, in order — the script the TV performs. Every reducer
 * action that changes the state replaces `GameState.fx` with its own list and
 * bumps `fxSeq`, so a client can animate each action exactly once and simply
 * snap to the state when it missed some (reconnect).
 */
export type GameFx =
  | { kind: "start" }
  /** The final round of a game with a round limit begins. Comes before that round's first turn. */
  | { kind: "lastRound" }
  | { kind: "turn"; playerId: string }
  | { kind: "roll"; playerId: string; dice: [number, number]; doubles: boolean }
  | { kind: "move"; playerId: string; from: number; to: number; mode: "walk" | "fly" | "jail" }
  | {
      kind: "pay";
      /** null = the bank. */
      from: string | null;
      to: string | null;
      amount: number;
      reason: "salary" | "rent" | "tax" | "card" | "bail";
      tileId?: string;
    }
  | { kind: "card"; playerId: string; deck: "chance" | "community"; card: CardEffect }
  | { kind: "buy"; playerId: string; tileId: string; amount: number; auction: boolean }
  /** The player now holds every deed of this colour. Follows the buy or trade that did it. */
  | { kind: "street"; playerId: string; group: GroupId }
  | { kind: "build"; playerId: string; tileId: string; level: number; amount: number }
  | { kind: "sell"; playerId: string; tileId: string; level: number; amount: number }
  | { kind: "mortgage"; playerId: string; tileId: string; amount: number; on: boolean }
  | { kind: "auctionOpen"; tileId: string }
  | { kind: "bid"; playerId: string; amount: number }
  | { kind: "pass"; playerId: string }
  | { kind: "auctionEnd"; tileId: string; winnerId: string | null }
  | { kind: "offer"; fromId: string; toId: string }
  | { kind: "tradeEnd"; fromId: string; toId: string; accepted: boolean }
  | { kind: "jailStay"; playerId: string }
  | { kind: "jailOut"; playerId: string; how: "doubles" | "fine" | "card" }
  | { kind: "bankrupt"; playerId: string; creditorId: string | null }
  | { kind: "win"; playerId: string | null; byRounds: boolean };

export interface AuctionState {
  tileId: string;
  highBid: number;
  highBidderId: string | null;
  /** Whose turn it is to bid or pass. */
  currentBidderId: string;
  /** Active player ids in bidding order. */
  order: string[];
  /** Players who have passed (out of this auction). */
  passed: string[];
}

export interface TradeState {
  fromId: string;
  toId: string;
  offerProps: string[];
  offerCash: number;
  requestProps: string[];
  requestCash: number;
}

export interface GameState {
  roomCode: string;
  phase: "lobby" | "playing" | "finished";
  players: Player[];
  currentPlayerId: string | null;
  dice: [number, number] | null;
  /** Monotonic counter bumped on every processed roll — drives roll animations. */
  rollCount: number;
  /** 1-based lap of the turn order. */
  round: number;
  /** The game ends after this many rounds and the richest player wins. 0 = play until one is left. */
  maxRounds: number;
  isDoubles: boolean;
  doublesCount: number;
  canRoll: boolean;
  hasRolled: boolean;
  pendingPurchaseTileId: string | null;
  /** Owner id per tile id. */
  ownership: Record<string, string>;
  /** House count per tile id: 0-4 houses, 5 = hotel. */
  buildings: Record<string, number>;
  /** Mortgaged tiles. */
  mortgaged: Record<string, boolean>;
  /** Card currently shown to the table (after drawing chance/community). */
  activeCard: CardEffect | null;
  /** Active auction for a declined property, if any. */
  auction: AuctionState | null;
  /** Pending trade proposal awaiting a response, if any. */
  trade: TradeState | null;
  events: GameEvent[];
  /** Effects of the most recent action, in the order they happened. */
  fx: GameFx[];
  /** Monotonic counter bumped whenever an action changed the state. */
  fxSeq: number;
  winnerId: string | null;
  /** Epoch ms when the TV finishes performing `fx`. Stamped by the engine; phones hold prompts until then. */
  fxUntil: number;
  /** Presentation speed multiplier (1 = normal). Set by the host. */
  pace: number;
  /** Epoch ms when the current turn auto-advances. Stamped by the server. */
  turnEndsAt: number | null;
  turnSeconds: number;
}

export type GameAction =
  | {
      type: "addPlayer";
      player: Pick<Player, "id" | "name" | "token" | "color" | "avatar"> & {
        isBot?: boolean;
        isLocal?: boolean;
      };
    }
  | { type: "removeBot" }
  | { type: "removePlayer"; playerId: string }
  | { type: "setMaxRounds"; maxRounds: number }
  | { type: "startGame" }
  | { type: "resetGame" }
  | { type: "rollDice"; playerId: string; dice: [number, number]; draw: number }
  | { type: "buyTile"; playerId: string }
  | { type: "skipBuy"; playerId: string }
  | { type: "buildHouse"; playerId: string; tileId: string }
  | { type: "sellHouse"; playerId: string; tileId: string }
  | { type: "mortgage"; playerId: string; tileId: string }
  | { type: "unmortgage"; playerId: string; tileId: string }
  | { type: "payJail"; playerId: string }
  | { type: "useJailCard"; playerId: string }
  | { type: "dismissCard"; playerId: string }
  | { type: "bidAuction"; playerId: string; amount: number }
  | { type: "passAuction"; playerId: string }
  | {
      type: "proposeTrade";
      playerId: string;
      toId: string;
      offerProps: string[];
      offerCash: number;
      requestProps: string[];
      requestCash: number;
    }
  | { type: "respondTrade"; playerId: string; accept: boolean }
  | { type: "endTurn"; playerId: string };
