import { describe, expect, it } from "vitest";
import type { GameAction, GameState } from "@siamsetthi/rules";
import type { ServerEvent } from "@siamsetthi/shared";
import { GameHub } from "../src";

/** A hub on a fake clock with a seeded RNG, so whole games replay identically. */
function table(seed = 1) {
  let clock = 1_000_000;
  let s = seed;
  const random = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const hub = new GameHub({ now: () => clock, random });
  const client = (id: string) => {
    const inbox: [ServerEvent, any][] = [];
    hub.connect({ id, send: (event, payload) => void inbox.push([event, payload]) });
    return {
      inbox,
      send: (event: string, payload?: unknown) => hub.receive(id, event, payload),
      last: (event: ServerEvent) => inbox.filter(([e]) => e === event).at(-1)?.[1]
    };
  };
  const tv = client("tv");
  tv.send("createRoom");
  const { roomCode, hostKey } = tv.last("roomCreated");
  const state = () => hub.getState(roomCode)!;
  const run = (ms: number, step = 250) => {
    for (let t = 0; t < ms; t += step) {
      clock += step;
      hub.tick();
    }
  };
  const jump = (ms: number) => {
    clock += ms;
    hub.tick();
  };
  return { hub, client, tv, roomCode, hostKey, state, run, jump, now: () => clock };
}

const dao = { name: "ดาว", token: "🐘", color: "#3b82f6", avatar: "elephant" };
const roll = (playerId: string): GameAction => ({ type: "rollDice", playerId, dice: [6, 6], draw: 0 });

function phoneGame() {
  const t = table();
  const phone = t.client("phone");
  phone.send("joinRoom", { roomCode: t.roomCode, ...dao });
  const { playerId, seatKey } = phone.last("joined");
  t.tv.send("hostAddBot", { roomCode: t.roomCode });
  t.tv.send("hostStartGame", { roomCode: t.roomCode });
  const act = (action: unknown, as = playerId) =>
    phone.send("playerAction", { roomCode: t.roomCode, playerId: as, action });
  return { ...t, phone, playerId, seatKey, act };
}

/** Money and deeds must always add up, whatever the bots get up to. */
function checkInvariants(state: GameState) {
  for (const p of state.players) {
    expect(Number.isInteger(p.money) && p.money >= 0, `${p.name} has ${p.money}`).toBe(true);
    for (const id of p.properties) expect(state.ownership[id]).toBe(p.id);
  }
  const held = state.players.flatMap((p) => p.properties);
  expect(new Set(held).size).toBe(held.length);
  expect(Object.keys(state.ownership).length).toBe(held.length);
}

describe("GameHub seats", () => {
  it("gives everyone their own piece and colour even when they pick the same", () => {
    const t = table();
    for (const id of ["a", "b"]) t.client(id).send("joinRoom", { roomCode: t.roomCode, ...dao });
    t.tv.send("hostAddLocal", { roomCode: t.roomCode, ...dao, name: "" });
    for (let i = 0; i < 9; i += 1) t.tv.send("hostAddBot", { roomCode: t.roomCode });
    const { players } = t.state();
    expect(players).toHaveLength(6);
    expect(new Set(players.map((p) => p.avatar)).size).toBe(6);
    expect(new Set(players.map((p) => p.color)).size).toBe(6);
    expect(new Set(players.map((p) => p.name)).size).toBeGreaterThanOrEqual(5);
  });

  it("does not take a second seat on a double tap", () => {
    const t = table();
    const phone = t.client("a");
    phone.send("joinRoom", { roomCode: t.roomCode, ...dao });
    phone.send("joinRoom", { roomCode: t.roomCode, ...dao });
    expect(t.state().players).toHaveLength(1);
  });

  it("frees the seat when someone leaves the lobby", () => {
    const t = table();
    const phone = t.client("a");
    phone.send("joinRoom", { roomCode: t.roomCode, ...dao });
    phone.send("leaveRoom", { roomCode: t.roomCode });
    expect(t.state().players).toHaveLength(0);
  });
});

describe("GameHub authority", () => {
  it("rolls its own dice whatever the phone claims", () => {
    const rolls = new Set<string>();
    for (let seed = 1; seed < 12; seed += 1) {
      const t = table(seed);
      const phone = t.client("p");
      phone.send("joinRoom", { roomCode: t.roomCode, ...dao });
      t.tv.send("hostAddBot", { roomCode: t.roomCode });
      t.tv.send("hostStartGame", { roomCode: t.roomCode });
      const { playerId } = phone.last("joined");
      phone.send("playerAction", { roomCode: t.roomCode, playerId, action: roll(playerId) });
      rolls.add(String(t.state().dice));
    }
    expect(rolls.size).toBeGreaterThan(3);
  });

  it("stops a phone from acting as someone else, or sending host actions", () => {
    const g = phoneGame();
    const other = g.client("other");
    const before = g.state();
    other.send("playerAction", { roomCode: g.roomCode, playerId: g.playerId, action: roll(g.playerId) });
    for (const type of ["resetGame", "startGame", "addPlayer", "removeBot", "removePlayer"]) g.act({ type });
    g.phone.send("hostResetGame", { roomCode: g.roomCode });
    g.phone.send("resumeRoom", { roomCode: g.roomCode, hostKey: "guess" });
    expect(g.state()).toBe(before);
  });

  it("only lets the TV play for its own remote players", () => {
    const g = phoneGame();
    g.tv.send("playerAction", { roomCode: g.roomCode, playerId: g.playerId, action: roll(g.playerId) });
    expect(g.state().rollCount).toBe(0);

    const t = table();
    t.tv.send("hostAddLocal", { roomCode: t.roomCode, ...dao });
    t.tv.send("hostAddBot", { roomCode: t.roomCode });
    t.tv.send("hostStartGame", { roomCode: t.roomCode });
    const me = t.state().players[0].id;
    t.tv.send("playerAction", { roomCode: t.roomCode, playerId: me, action: roll(me) });
    expect(t.state().rollCount).toBe(1);
  });

  it("survives garbage input", () => {
    const g = phoneGame();
    const junk = [undefined, null, 5, "x", [], {}, { roomCode: 5 }, { roomCode: g.roomCode, action: 7 }];
    const events = ["joinRoom", "rejoinRoom", "resumeRoom", "playerAction", "hostSetPace", "leaveRoom", "nope"];
    for (const event of events) for (const payload of junk) g.client(`x${event}`).send(event, payload);
    g.act({ type: "bidAuction", amount: "lots" });
    g.act({ type: "proposeTrade", toId: {}, offerProps: "all", offerCash: {}, requestProps: [1, null] });
    checkInvariants(g.state());
  });

  it("does not hand out extra time for rejected actions", () => {
    const g = phoneGame();
    const deadline = g.state().turnEndsAt;
    g.run(3_000);
    g.act({ type: "buyTile" });
    expect(g.state().turnEndsAt).toBe(deadline);
  });
});

describe("GameHub flow", () => {
  it("starts the think-timer only after the TV has finished performing", () => {
    const g = phoneGame();
    g.act(roll(g.playerId));
    const s = g.state();
    expect(s.fxUntil).toBeGreaterThan(g.now() + 2_000);
    expect(s.turnEndsAt! - s.fxUntil).toBe(30_000);
  });

  it("plays for someone whose phone dropped, and gives the seat back when they return", () => {
    const g = phoneGame();
    g.hub.disconnect("phone");
    expect(g.state().players[0].online).toBe(false);
    g.run(6_000);
    expect(g.state().rollCount).toBe(0); // grace period
    g.run(20_000);
    expect(g.state().rollCount).toBeGreaterThan(0);

    const back = g.client("phone-2");
    back.send("rejoinRoom", { roomCode: g.roomCode, playerId: g.playerId, seatKey: "wrong" });
    expect(back.last("joined")).toBeUndefined();
    back.send("rejoinRoom", { roomCode: g.roomCode, playerId: g.playerId, seatKey: g.seatKey });
    expect(back.last("joined").playerId).toBe(g.playerId);
    expect(g.state().players[0].online).toBe(true);
  });

  it("holds the game while the TV is gone and while the app was suspended", () => {
    const g = phoneGame();
    g.hub.disconnect("tv");
    g.run(120_000);
    expect(g.state().rollCount).toBe(0);
    const tv2 = g.client("tv-2");
    tv2.send("resumeRoom", { roomCode: g.roomCode, hostKey: g.hostKey });
    expect(tv2.last("roomCreated").roomCode).toBe(g.roomCode);
    g.jump(10 * 60_000); // app sent to the background for ten minutes
    expect(g.state().rollCount).toBe(0);
    g.run(1_000);
    expect(g.state().rollCount).toBe(0);
  });

  it("brings a saved game back exactly where it was", () => {
    const g = phoneGame();
    g.act(roll(g.playerId));
    const saved = JSON.parse(JSON.stringify(g.hub.exportRoom(g.roomCode)));
    const other = table(9);
    other.hub.importRoom(saved);
    const tv = other.client("tv-new");
    tv.send("resumeRoom", { roomCode: g.roomCode, hostKey: g.hostKey });
    const phone = other.client("phone-new");
    phone.send("rejoinRoom", { roomCode: g.roomCode, playerId: g.playerId, seatKey: g.seatKey });
    expect(phone.last("joined").state.players[0].position).toBe(g.state().players[0].position);
  });

  it("times out an idle player and moves the game along", () => {
    const g = phoneGame();
    g.run(90_000);
    expect(g.state().rollCount).toBeGreaterThan(1);
  });
});

describe("whole games", () => {
  /** Plays all-bot tables to the end; returns how long each took in table minutes. */
  function playOut(count: number, maxRounds: number, seeds: number) {
    const minutes: number[] = [];
    let built = 0;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const t = table(seed * 77 + count);
      for (let i = 0; i < count; i += 1) t.tv.send("hostAddBot", { roomCode: t.roomCode });
      t.tv.send("hostSetRounds", { roomCode: t.roomCode, maxRounds });
      t.tv.send("hostStartGame", { roomCode: t.roomCode });
      const began = t.now();
      for (let guard = 0; t.state().phase === "playing" && guard < 8_000; guard += 1) {
        t.run(2_000, 500);
        if (guard % 50 === 0) checkInvariants(t.state());
      }
      checkInvariants(t.state());
      expect(t.state().phase, `seed ${seed} never finished`).toBe("finished");
      expect(t.state().winnerId).toBeTruthy();
      built += Object.values(t.state().buildings).reduce((a, b) => a + b, 0);
      minutes.push(Math.round((t.now() - began) / 60_000));
    }
    console.log(`${count} bots, ${maxRounds || "no"} round limit: ${minutes.join(", ")} min, ${built} houses`);
    return { minutes, built };
  }

  it.each([2, 4, 6])("%i bots finish on time under the default round limit", (count) => {
    const { minutes } = playOut(count, 20, 6);
    expect(Math.max(...minutes)).toBeLessThan(count * 10);
  });

  it.each([2, 3, 4, 6])("%i bots reach a last player standing with no round limit", (count) => {
    const { built } = playOut(count, 0, 6);
    expect(built).toBeGreaterThan(0); // they trade up to colour sets and develop them
  });
});
