import { describe, expect, it } from "vitest";
import { createInitialState, ownable, reduceGameState } from "../src";
import type { GameState } from "../src";

function twoPlayerGame(): GameState {
  let state = createInitialState("ABCDE");
  state = reduceGameState(state, {
    type: "addPlayer",
    player: { id: "p1", name: "แดง", token: "รถ", color: "#ef4444", avatar: "pond" }
  });
  state = reduceGameState(state, {
    type: "addPlayer",
    player: { id: "p2", name: "ฟ้า", token: "เรือ", color: "#0ea5e9", avatar: "mind" }
  });
  return reduceGameState(state, { type: "startGame" });
}

describe("เศรษฐีสยาม board rules", () => {
  it("offers an unowned tile then lets the current player buy it", () => {
    let state = twoPlayerGame();
    // [1,2] from GO → position 3 = สำเพ็ง (฿300)
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    expect(state.pendingPurchaseTileId).toBe("sampheng");
    expect(state.canRoll).toBe(false); // not doubles

    state = reduceGameState(state, { type: "buyTile", playerId: "p1" });
    expect(state.ownership["sampheng"]).toBe("p1");
    expect(state.players[0].money).toBe(15000 - 300);
  });

  it("prevents a non-current player from rolling", () => {
    const state = twoPlayerGame();
    const unchanged = reduceGameState(state, { type: "rollDice", playerId: "p2", dice: [1, 2], draw: 0 });
    expect(unchanged.dice).toBeNull();
    expect(unchanged.players[1].position).toBe(0);
  });

  it("charges rent to the visitor and pays the owner", () => {
    let state = twoPlayerGame();
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    state = reduceGameState(state, { type: "buyTile", playerId: "p1" });
    state = reduceGameState(state, { type: "endTurn", playerId: "p1" });

    expect(state.currentPlayerId).toBe("p2");
    state = reduceGameState(state, { type: "rollDice", playerId: "p2", dice: [1, 2], draw: 0 });
    // base rent for สำเพ็ง is 40 (p1 does not own the whole group)
    expect(state.players[1].money).toBe(15000 - 40);
    expect(state.players[0].money).toBe(15000 - 300 + 40);
  });

  it("grants another roll on doubles", () => {
    let state = twoPlayerGame();
    // [2,2] doubles → position 4 = ภาษีที่ดิน (฿1,000)
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [2, 2], draw: 0 });
    expect(state.isDoubles).toBe(true);
    expect(state.canRoll).toBe(true);
    expect(state.players[0].money).toBe(15000 - 1000);
  });

  it("doubles rent when an owner holds the full color group, with no houses", () => {
    const base = twoPlayerGame();
    const owned: GameState = {
      ...base,
      currentPlayerId: "p2",
      ownership: { banglamphu: "p1", sampheng: "p1" },
      players: base.players.map((p) =>
        p.id === "p1" ? { ...p, properties: ["banglamphu", "sampheng"] } : p
      )
    };
    const state = reduceGameState(owned, { type: "rollDice", playerId: "p2", dice: [1, 2], draw: 0 });
    expect(state.players[1].money).toBe(15000 - 80); // 40 base × 2 monopoly
  });

  it("enforces whole-group ownership and even building for houses", () => {
    const base = twoPlayerGame();
    const owned: GameState = {
      ...base,
      currentPlayerId: "p1",
      ownership: { banglamphu: "p1", sampheng: "p1" },
      players: base.players.map((p) =>
        p.id === "p1" ? { ...p, properties: ["banglamphu", "sampheng"], money: 20000 } : p
      )
    };
    const first = reduceGameState(owned, { type: "buildHouse", playerId: "p1", tileId: "banglamphu" });
    expect(first.buildings["banglamphu"]).toBe(1);
    expect(first.players[0].money).toBe(20000 - 500); // old group house cost

    // even-build rule: cannot add a 2nd house to banglamphu before sampheng has 1
    const blocked = reduceGameState(first, { type: "buildHouse", playerId: "p1", tileId: "banglamphu" });
    expect(blocked.buildings["banglamphu"]).toBe(1);
  });

  it("opens an auction when a player declines to buy, and awards the high bidder", () => {
    let state = twoPlayerGame();
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    expect(state.pendingPurchaseTileId).toBe("sampheng");

    state = reduceGameState(state, { type: "skipBuy", playerId: "p1" });
    expect(state.auction?.tileId).toBe("sampheng");
    expect(state.auction?.currentBidderId).toBe("p1");

    state = reduceGameState(state, { type: "passAuction", playerId: "p1" });
    expect(state.auction?.currentBidderId).toBe("p2");

    state = reduceGameState(state, { type: "bidAuction", playerId: "p2", amount: 100 });
    expect(state.auction).toBeNull();
    expect(state.ownership["sampheng"]).toBe("p2");
    expect(state.players[1].money).toBe(15000 - 100);
  });

  it("executes an accepted property-for-cash trade", () => {
    const base = twoPlayerGame();
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      ownership: { banglamphu: "p1" },
      players: base.players.map((p) => (p.id === "p1" ? { ...p, properties: ["banglamphu"] } : p))
    };
    let state = reduceGameState(staged, {
      type: "proposeTrade",
      playerId: "p1",
      toId: "p2",
      offerProps: ["banglamphu"],
      offerCash: 0,
      requestProps: [],
      requestCash: 500
    });
    expect(state.trade?.toId).toBe("p2");

    state = reduceGameState(state, { type: "respondTrade", playerId: "p2", accept: true });
    expect(state.trade).toBeNull();
    expect(state.ownership["banglamphu"]).toBe("p2");
    expect(state.players[0].money).toBe(15000 + 500);
    expect(state.players[1].money).toBe(15000 - 500);
  });

  it("adds and removes bot players in the lobby", () => {
    let state = createInitialState("ABCDE");
    state = reduceGameState(state, {
      type: "addPlayer",
      player: { id: "p1", name: "ฉัน", token: "🧑", color: "#22c55e", avatar: "pond" }
    });
    state = reduceGameState(state, {
      type: "addPlayer",
      player: { id: "bot-1", name: "บอทเฮง", token: "🤖", color: "#a855f7", avatar: "bot", isBot: true }
    });
    expect(state.players[0].isBot).toBe(false);
    expect(state.players[1].isBot).toBe(true);

    // removeBot drops the last bot, never the human.
    state = reduceGameState(state, { type: "removeBot" });
    expect(state.players.map((p) => p.id)).toEqual(["p1"]);
    // removeBot with no bots left is a no-op.
    expect(reduceGameState(state, { type: "removeBot" })).toBe(state);
  });

  it("bumps rollCount on every processed roll (drives roll animations)", () => {
    let state = twoPlayerGame();
    expect(state.rollCount).toBe(0);
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    expect(state.rollCount).toBe(1);
    // A rejected roll from the wrong player must not bump the counter.
    const blocked = reduceGameState(state, { type: "rollDice", playerId: "p2", dice: [1, 2], draw: 0 });
    expect(blocked.rollCount).toBe(1);
  });

  it("sends a player to jail when landing on go-to-jail", () => {
    const base = twoPlayerGame();
    // GOTOJAIL is at index 30; move there directly via a card-free path is hard,
    // so place the player one step away and roll a 1.
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      players: base.players.map((p) => (p.id === "p1" ? { ...p, position: 29 } : p))
    };
    const state = reduceGameState(staged, { type: "rollDice", playerId: "p1", dice: [1, 0] as [number, number], draw: 0 });
    expect(state.players[0].inJail).toBe(true);
  });

  it("pays a 'pay each player' shortfall to the opponent, not the bank", () => {
    const base = twoPlayerGame();
    // p1 short on cash lands on comm-2 (index 17) and draws m-treat (payEach ฿150).
    // draw 0.55 → COMMUNITY_DECK[5] = m-treat. Only opponent is p2.
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      players: base.players.map((p) => (p.id === "p1" ? { ...p, position: 16, money: 100 } : p))
    };
    const state = reduceGameState(staged, {
      type: "rollDice",
      playerId: "p1",
      dice: [1, 0] as [number, number],
      draw: 0.55
    });
    expect(state.activeCard?.id).toBe("m-treat");
    // p1 can't cover ฿150 → hands remaining ฿100 to p2 (the creditor), then bankrupts.
    expect(state.players[0].status).toBe("bankrupt");
    expect(state.players[1].money).toBe(15000 + 100);
  });

  it("credits the creditor for razed buildings on bankruptcy (not bare land)", () => {
    const base = twoPlayerGame();
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      ownership: { banglamphu: "p1", sampheng: "p1", khaosan: "p2" },
      buildings: { banglamphu: 1, sampheng: 1 },
      players: base.players.map((p) =>
        p.id === "p1"
          ? { ...p, position: 8, money: 50, properties: ["banglamphu", "sampheng"] }
          : { ...p, properties: ["khaosan"] }
      )
    };
    // p1 → khaosan (owned by p2, base rent 80) with only ฿50 → bankrupt to p2.
    const state = reduceGameState(staged, {
      type: "rollDice",
      playerId: "p1",
      dice: [1, 0] as [number, number],
      draw: 0
    });
    expect(state.players[0].status).toBe("bankrupt");
    // p2 gets p1's ฿50 + half-cost sellback of 2 houses (2 × ฿250) = +฿550.
    expect(state.players[1].money).toBe(15000 + 50 + 500);
    expect(state.ownership["banglamphu"]).toBe("p2");
    expect(state.buildings["banglamphu"]).toBeUndefined();
  });

  it("rejects a non-finite (NaN) auction bid but accepts a valid one", () => {
    let state = twoPlayerGame();
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    state = reduceGameState(state, { type: "skipBuy", playerId: "p1" });
    expect(state.auction?.currentBidderId).toBe("p1");
    const rejected = reduceGameState(state, { type: "bidAuction", playerId: "p1", amount: Number.NaN });
    expect(rejected).toBe(state); // unchanged
    const ok = reduceGameState(state, { type: "bidAuction", playerId: "p1", amount: 100 });
    expect(ok.auction?.highBid).toBe(100);
  });

  it("blocks building while an auction is open", () => {
    const base = twoPlayerGame();
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      ownership: { banglamphu: "p1", sampheng: "p1" },
      players: base.players.map((p) =>
        p.id === "p1" ? { ...p, position: 5, money: 20000, properties: ["banglamphu", "sampheng"] } : p
      )
    };
    // land on yaowarat (unowned) → decline → auction opens
    let state = reduceGameState(staged, {
      type: "rollDice",
      playerId: "p1",
      dice: [1, 0] as [number, number],
      draw: 0
    });
    expect(state.pendingPurchaseTileId).toBe("yaowarat");
    state = reduceGameState(state, { type: "skipBuy", playerId: "p1" });
    expect(state.auction).not.toBeNull();
    const blocked = reduceGameState(state, { type: "buildHouse", playerId: "p1", tileId: "banglamphu" });
    expect(blocked).toBe(state); // building refused mid-auction
  });

  it("only allows jail pay/card at the decision point (before the escape roll)", () => {
    const base = twoPlayerGame();
    const staged: GameState = {
      ...base,
      currentPlayerId: "p1",
      players: base.players.map((p) => (p.id === "p1" ? { ...p, inJail: true, position: 10, money: 5000 } : p))
    };
    // Before rolling: paying bail works and lets the player then roll to move.
    const paid = reduceGameState(staged, { type: "payJail", playerId: "p1" });
    expect(paid.players[0].inJail).toBe(false);
    expect(paid.players[0].money).toBe(5000 - 500);
    expect(paid.canRoll).toBe(true);

    // After a failed (non-doubles) escape roll, canRoll is spent → pay is refused.
    const failed = reduceGameState(staged, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    expect(failed.canRoll).toBe(false);
    const afterRoll = reduceGameState(failed, { type: "payJail", playerId: "p1" });
    expect(afterRoll).toBe(failed); // refused
    expect(afterRoll.players[0].inJail).toBe(true);
  });
});

describe("effect script (fx) for the TV", () => {
  const kinds = (s: GameState) => s.fx.map((f) => f.kind);

  it("lists what a roll did, in order, and bumps fxSeq once per action", () => {
    const start = twoPlayerGame();
    expect(kinds(start)).toEqual(["start", "turn"]);
    // [2,2] → position 4 = ภาษีที่ดิน (฿1,000)
    const rolled = reduceGameState(start, { type: "rollDice", playerId: "p1", dice: [2, 2], draw: 0 });
    expect(rolled.fxSeq).toBe(start.fxSeq + 1);
    expect(rolled.fx).toEqual([
      { kind: "roll", playerId: "p1", dice: [2, 2], doubles: true },
      { kind: "move", playerId: "p1", from: 0, to: 4, mode: "walk" },
      { kind: "pay", from: "p1", to: null, amount: 1000, reason: "tax", tileId: "tax-land" }
    ]);
  });

  it("does not bump fxSeq when an action is rejected", () => {
    const start = twoPlayerGame();
    const same = reduceGameState(start, { type: "rollDice", playerId: "p2", dice: [2, 2], draw: 0 });
    expect(same).toBe(start);
  });

  it("scripts a card that moves the token: walk → card → fly → salary", () => {
    let state = twoPlayerGame();
    // [3,4] → 7 = ดวง; draw .2 → index 2 = c-home (go to start, salary)
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [3, 4], draw: 0.2 });
    expect(kinds(state)).toEqual(["roll", "move", "card", "move", "pay"]);
    expect(state.fx[3]).toEqual({ kind: "move", playerId: "p1", from: 7, to: 0, mode: "fly" });
    expect(state.fx[4]).toMatchObject({ reason: "salary", to: "p1", amount: 2000 });
  });

  it("finishes the game the moment the last opponent goes bankrupt", () => {
    let state = twoPlayerGame();
    state.players[0].money = 300;
    // [2,2] → ภาษีที่ดิน ฿1,000 with only ฿300 in hand
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [2, 2], draw: 0 });
    expect(state.phase).toBe("finished");
    expect(state.winnerId).toBe("p2");
    expect(kinds(state)).toEqual(["roll", "move", "pay", "bankrupt", "win"]);
    expect(state.fx[2]).toMatchObject({ amount: 300 }); // only the cash that existed
  });

  it("announces a colour the moment its last deed is bought, and not before", () => {
    let state = twoPlayerGame();
    // บางลำพู and สำเพ็ง are the whole of their colour; p1 starts next to the second one
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    const half = reduceGameState(state, { type: "buyTile", playerId: "p1" });
    expect(kinds(half)).toEqual(["buy"]);
    state.ownership["banglamphu"] = "p1";
    state.players[0].properties = ["banglamphu"];
    const whole = reduceGameState(state, { type: "buyTile", playerId: "p1" });
    expect(kinds(whole)).toEqual(["buy", "street"]);
    expect(whole.fx[1]).toEqual({ kind: "street", playerId: "p1", group: ownable("sampheng")!.group });
  });

  it("announces a colour completed by an auction", () => {
    let state = twoPlayerGame();
    state.ownership["banglamphu"] = "p2";
    state.players[1].properties = ["banglamphu"];
    state = reduceGameState(state, { type: "rollDice", playerId: "p1", dice: [1, 2], draw: 0 });
    state = reduceGameState(state, { type: "skipBuy", playerId: "p1" });
    state = reduceGameState(state, { type: "passAuction", playerId: "p1" });
    state = reduceGameState(state, { type: "bidAuction", playerId: "p2", amount: 100 });
    expect(kinds(state).slice(-3)).toEqual(["auctionEnd", "buy", "street"]);
    expect(state.fx[state.fx.length - 1]).toMatchObject({ playerId: "p2" });
  });

  it("announces colours completed on either side of a trade", () => {
    let state = twoPlayerGame();
    const own = (id: string, ids: string[]) => {
      state.players.find((p) => p.id === id)!.properties = ids;
      for (const t of ids) state.ownership[t] = id;
    };
    own("p1", ["banglamphu", "sathorn"]);
    own("p2", ["sampheng", "asoke"]);
    state = reduceGameState(state, { type: "proposeTrade", playerId: "p1", toId: "p2", offerProps: ["sathorn"], offerCash: 0, requestProps: ["sampheng"], requestCash: 0 });
    state = reduceGameState(state, { type: "respondTrade", playerId: "p2", accept: true });
    expect(state.fx).toEqual([
      { kind: "tradeEnd", fromId: "p1", toId: "p2", accepted: true },
      { kind: "street", playerId: "p2", group: ownable("sathorn")!.group },
      { kind: "street", playerId: "p1", group: ownable("sampheng")!.group }
    ]);
  });

  it("rejects a trade with a non-finite cash amount", () => {
    const state = twoPlayerGame();
    const same = reduceGameState(state, {
      type: "proposeTrade",
      playerId: "p1",
      toId: "p2",
      offerProps: [],
      offerCash: Number.NaN,
      requestProps: [],
      requestCash: 100
    });
    expect(same).toBe(state);
  });

  it("removes a player from the lobby but never mid-game", () => {
    let state = createInitialState("ABCDE");
    state = reduceGameState(state, {
      type: "addPlayer",
      player: { id: "p1", name: "แดง", token: "🛺", color: "#ef4444", avatar: "tuktuk", isLocal: true }
    });
    expect(state.players[0]).toMatchObject({ isLocal: true, isBot: false, online: true });
    expect(reduceGameState(state, { type: "removePlayer", playerId: "p1" }).players).toHaveLength(0);
    const playing = twoPlayerGame();
    expect(reduceGameState(playing, { type: "removePlayer", playerId: "p1" })).toBe(playing);
  });

  it("ends after the agreed number of rounds and crowns the richest by net worth", () => {
    let state = createInitialState("ABCDE");
    for (const id of ["p1", "p2"]) {
      state = reduceGameState(state, {
        type: "addPlayer",
        player: { id, name: id, token: "", color: id, avatar: id }
      });
    }
    state = reduceGameState(state, { type: "setMaxRounds", maxRounds: 2 });
    state = reduceGameState(state, { type: "startGame" });
    // p2 has less cash but owns land worth more than the difference
    state.players[1].money = 14900;
    state.players[1].properties = ["sathorn"];
    state.ownership["sathorn"] = "p2";
    const endTurn = (playerId: string) => {
      state.canRoll = false;
      state = reduceGameState(state, { type: "endTurn", playerId });
    };
    endTurn("p1");
    endTurn("p2");
    expect(state).toMatchObject({ phase: "playing", round: 2 });
    // round 2 of 2: the TV is told before the first turn of it
    expect(state.fx).toEqual([{ kind: "lastRound" }, { kind: "turn", playerId: "p1" }]);
    endTurn("p1");
    endTurn("p2");
    expect(state).toMatchObject({ phase: "finished", winnerId: "p2" });
    expect(state.fx).toEqual([{ kind: "win", playerId: "p2", byRounds: true }]);
  });
});
