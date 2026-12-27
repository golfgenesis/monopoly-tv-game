import { useEffect, type ReactNode } from "react";
import { Crown, Dices, HandCoins, Hammer, KeyRound, Menu, Repeat2, SkipForward, Smartphone, Ticket, Unplug, WifiOff } from "lucide-react";
import { GROUPS, JAIL_FINE, BOARD, netWorth, ownable, type GameAction, type GameState, type GroupId, type Player } from "@siamsetthi/rules";
import { sound } from "../audio";
import type { Banner, View } from "../director";
import { Art, Btn, Deed, Face, Money, baht, useSecondsLeft } from "./parts";

export type Send = (playerId: string, action: GameAction) => void;
export type PanelName = "menu" | "settings" | "rules" | "assets" | "manage" | "trade";
type Open = (p: PanelName) => void;

/** Whoever the table is waiting for: bidder, trade recipient or turn player. */
export function actorOf(state: GameState): Player | null {
  const id = state.auction?.currentBidderId ?? state.trade?.toId ?? state.currentPlayerId;
  return state.players.find((p) => p.id === id) ?? null;
}

const color = (c: string | undefined) => ({ ["--c" as string]: c });

/* --------------------------------- players -------------------------------- */

/** Streets in board order, with every deed that belongs to each. */
const STREETS = (Object.keys(GROUPS) as GroupId[]).map((id) => ({ id, tiles: BOARD.filter((t) => ownable(t.id)?.group === id).map((t) => t.id) }));

/** One bar per street the player has a foot in; a full bar means the set is complete. */
function Streets({ player, state }: { player: Player; state: GameState }) {
  return (
    <div className="streets">
      {STREETS.map(({ id, tiles }) => {
        const held = tiles.filter((t) => state.ownership[t] === player.id).length;
        if (!held) return null;
        return (
          <span key={id} className={held === tiles.length ? "whole" : ""} style={color(GROUPS[id].color)}>
            {tiles.map((t, i) => (
              <i key={t} className={i < held ? "on" : ""} />
            ))}
          </span>
        );
      })}
    </div>
  );
}

function Plate({ player, state, current, leader, clock }: { player: Player; state: GameState; current: boolean; leader: boolean; clock: ReactNode }) {
  return (
    <li className={`plate ${current ? "current" : ""} ${player.status}`} style={color(player.color)}>
      <span className="who">
        <Face player={player} size={84} />
        {leader ? <Crown size={34} fill="currentColor" className="crown" /> : null}
        {!player.online ? (
          <small>
            <Unplug size={17} /> หลุด
          </small>
        ) : player.inJail ? (
          <small>ติดคุก</small>
        ) : null}
      </span>
      <div>
        <strong>{player.name}</strong>
        {player.status === "bankrupt" ? <em className="money">ล้มละลาย</em> : <Money value={player.money} />}
        <Streets player={player} state={state} />
      </div>
      {clock}
    </li>
  );
}

/** Thinking time left: a number and a bar that drains along the bottom of the card. */
function Clock({ deadline, total, skew }: { deadline: number | null; total: number; skew: number }) {
  const left = useSecondsLeft(deadline, skew);
  const whole = left === null ? null : Math.ceil(left);
  useEffect(() => {
    if (whole !== null && whole > 0 && whole <= 5) sound.play("tick");
  }, [whole]);
  if (left === null || whole === null) return null;
  return (
    <span className={`clock ${whole <= 8 ? "low" : ""}`}>
      <b>{Math.min(whole, total)}</b>
      <i style={{ transform: `scaleX(${Math.min(1, left / total)})` }} />
    </span>
  );
}

/** One line telling the room what everyone is waiting for. */
function promptFor(state: GameState, actor: Player): string {
  if (state.auction) return "กำลังตัดสินใจสู้ราคา";
  if (state.trade) return "กำลังดูข้อเสนอ";
  if (state.pendingPurchaseTileId) return "จะซื้อหรือปล่อยประมูล?";
  if (actor.inJail && state.canRoll) return "หาทางออกจากคุก";
  if (state.canRoll) return state.doublesCount > 0 ? "ได้แต้มคู่ ทอยอีกครั้ง" : "ถึงตาทอยลูกเต๋า";
  return "จะจัดการทรัพย์สินหรือจบตา?";
}

export function BannerView({ banner, state }: { banner: Banner | null; state: GameState }) {
  if (!banner) return null;
  const player = state.players.find((p) => p.id === banner.playerId);
  return (
    <div key={banner.id} className={`banner ${banner.low ? "low" : ""}`} style={color(banner.color)}>
      {player ? <Face player={player} size={132} /> : null}
      <p>
        <strong>{banner.title}</strong>
        {banner.sub ? <small>{banner.sub}</small> : null}
      </p>
    </div>
  );
}

/* ----------------------------- what can be done --------------------------- */

interface Ways {
  hint: string;
  buttons: ReactNode;
}

/** The buttons for someone playing with the TV remote. */
function waysFor(state: GameState, me: Player, send: Send, open: Open): Ways {
  const act = (action: GameAction) => () => send(me.id, action);
  const playerId = me.id;

  if (state.auction) {
    const { highBid } = state.auction;
    return {
      hint: highBid ? `ตาคุณ สู้ต่อจาก ${baht(highBid)}?` : "ตาคุณ เปิดราคาได้เลย",
      buttons: (
        <>
          {[50, 100, 500].map((step) => (
            <Btn key={step} tone="go" auto={step === 100} disabled={me.money < highBid + step} onClick={act({ type: "bidAuction", playerId, amount: highBid + step })}>
              {baht(highBid + step)}
            </Btn>
          ))}
          <Btn tone="no" auto={me.money < highBid + 100} onClick={act({ type: "passAuction", playerId })}>
            ไม่สู้
          </Btn>
        </>
      )
    };
  }
  if (state.trade) {
    const short = me.money < state.trade.requestCash;
    return {
      hint: short ? "เงินสดไม่พอรับข้อเสนอนี้" : "รับข้อเสนอนี้ไหม?",
      buttons: (
        <>
          <Btn tone="go" disabled={short} onClick={act({ type: "respondTrade", playerId, accept: true })}>
            ตกลงแลก
          </Btn>
          <Btn tone="no" auto onClick={act({ type: "respondTrade", playerId, accept: false })}>
            ไม่แลก
          </Btn>
        </>
      )
    };
  }

  const manage = (
    <Btn onClick={() => open("manage")}>
      <Hammer /> ทรัพย์สิน
    </Btn>
  );
  const tile = ownable(state.pendingPurchaseTileId);
  if (tile) {
    const short = me.money < tile.price;
    return {
      hint: short ? `เงินขาดอีก ${baht(tile.price - me.money)}` : `คุณมี ${baht(me.money)}`,
      buttons: (
        <>
          <Btn tone="go" auto disabled={short} onClick={act({ type: "buyTile", playerId })}>
            <HandCoins /> ซื้อ {baht(tile.price)}
          </Btn>
          <Btn auto={short} onClick={act({ type: "skipBuy", playerId })}>
            <SkipForward /> ปล่อยประมูล
          </Btn>
          {short && me.properties.length ? manage : null}
        </>
      )
    };
  }
  const roll = act({ type: "rollDice", playerId, dice: [1, 1], draw: 0 });
  if (me.inJail && state.canRoll) {
    return {
      hint: `ติดคุกอยู่ ทอยไปแล้ว ${me.jailTurns} จาก 3 ครั้ง`,
      buttons: (
        <>
          <Btn tone="go" auto onClick={roll}>
            <Dices /> ทอยหาแต้มคู่
          </Btn>
          <Btn disabled={me.money < JAIL_FINE} onClick={act({ type: "payJail", playerId })}>
            <KeyRound /> ประกันตัว {baht(JAIL_FINE)}
          </Btn>
          {me.jailCards > 0 ? (
            <Btn onClick={act({ type: "useJailCard", playerId })}>
              <Ticket /> ใช้บัตรพ้นโทษ
            </Btn>
          ) : null}
        </>
      )
    };
  }
  const more = (
    <>
      {me.properties.length ? manage : null}
      <Btn onClick={() => open("trade")}>
        <Repeat2 /> แลกเปลี่ยน
      </Btn>
    </>
  );
  return state.canRoll
    ? {
        hint: state.doublesCount > 0 ? "แต้มคู่! ได้ทอยอีกครั้ง" : "ถึงตาคุณแล้ว",
        buttons: (
          <>
            <Btn tone="go" auto onClick={roll}>
              <Dices /> ทอยลูกเต๋า
            </Btn>
            {more}
          </>
        )
      }
    : {
        hint: "ทำอะไรอีกไหม?",
        buttons: (
          <>
            <Btn tone="go" auto onClick={act({ type: "endTurn", playerId })}>
              จบตา
            </Btn>
            {more}
          </>
        )
      };
}

/** The bottom row of a sheet: buttons for a remote player, or who the room is waiting for. */
function Answer({ state, actor, ways, busy }: { state: GameState; actor: Player | null; ways: Ways | null; busy: boolean }) {
  return (
    <footer className="answer">
      {actor && !busy ? (
        <p>
          <Face player={actor} size={68} />
          <span>
            <strong>{actor.name}</strong>
            <small>{ways ? ways.hint : promptFor(state, actor)}</small>
          </span>
        </p>
      ) : null}
      {ways ? <div className="buttons">{ways.buttons}</div> : actor && !busy && !actor.isBot ? <Smartphone size={44} className="hand" /> : null}
    </footer>
  );
}

/* ---------------------------------- sheets -------------------------------- */

function Auction({ state, answer }: { state: GameState; answer: ReactNode }) {
  const a = state.auction!;
  const high = state.players.find((p) => p.id === a.highBidderId);
  return (
    <section className="sheet auction">
      <div className="lot">
        <Deed tile={ownable(a.tileId)!} state={state} compact />
        <div className="bid" style={color(high?.color)}>
          <small>{high ? `${high.name} ให้สูงสุด` : "ประมูลอยู่ ยังไม่มีใครเสนอ"}</small>
          <b key={a.highBid}>{high ? baht(a.highBid) : "฿—"}</b>
          <ul>
            {a.order.map((id) => {
              const p = state.players.find((x) => x.id === id)!;
              return (
                <li key={id} className={`${a.passed.includes(id) ? "passed" : ""} ${a.currentBidderId === id ? "now" : ""}`} style={color(p.color)}>
                  <Face player={p} size={72} />
                  <small>{a.passed.includes(id) ? "ถอนตัว" : id === a.highBidderId ? "นำอยู่" : p.name}</small>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {answer}
    </section>
  );
}

function Side({ player, props, cash }: { player: Player; props: string[]; cash: number }) {
  return (
    <div className="give" style={color(player.color)}>
      <header>
        <Face player={player} size={64} /> {player.name} ให้
      </header>
      <ul>
        {cash > 0 ? <li className="cash">{baht(cash)}</li> : null}
        {props.map((id) => (
          <li key={id} style={{ ["--g" as string]: GROUPS[ownable(id)!.group].color }}>
            {ownable(id)!.name}
          </li>
        ))}
        {!props.length && !cash ? <li className="none">ไม่มี</li> : null}
      </ul>
    </div>
  );
}

function Trade({ state, answer }: { state: GameState; answer: ReactNode }) {
  const t = state.trade!;
  const from = state.players.find((p) => p.id === t.fromId);
  const to = state.players.find((p) => p.id === t.toId);
  if (!from || !to) return null;
  return (
    <section className="sheet trade">
      <h2>{from.name} ขอแลกเปลี่ยน</h2>
      <div className="swap">
        <Side player={from} props={t.offerProps} cash={t.offerCash} />
        <Repeat2 size={52} />
        <Side player={to} props={t.requestProps} cash={t.requestCash} />
      </div>
      {answer}
    </section>
  );
}

/* ---------------------------------- table --------------------------------- */

export function Table({ view, skew, send, open, qr, connected }: { view: View; skew: number; send: Send; open: Open; qr: string; connected: boolean }) {
  const { state, busy, card, note, banner } = view;
  const playing = state.phase === "playing";
  const actor = playing ? actorOf(state) : null;
  const ways = !busy && actor?.isLocal ? waysFor(state, actor, send, open) : null;
  const alive = state.players.filter((p) => p.status === "active");
  const leader = alive.reduce((best, p) => (netWorth(state, p) > netWorth(state, best) ? p : best), alive[0]);
  const buying = ownable(state.pendingPurchaseTileId);
  const drawer = card && state.players.find((p) => p.id === card.playerId);
  const clock = playing && !busy && actor && !actor.isBot ? <Clock deadline={state.turnEndsAt} total={state.turnSeconds} skew={skew} /> : null;
  const answer = <Answer state={state} actor={actor} ways={ways} busy={busy} />;

  const sheet =
    !playing || card ? null : state.auction ? (
      <Auction state={state} answer={answer} />
    ) : state.trade ? (
      <Trade state={state} answer={answer} />
    ) : buying && !busy ? (
      <section className="sheet buy">
        <Deed tile={buying} state={state} />
        {answer}
      </section>
    ) : null;

  const speaker = busy ? state.players.find((p) => p.id === note?.playerId) : actor;
  const caption = busy ? note?.text : actor ? promptFor(state, actor) : "";

  return (
    <div className="table" data-scope>
      <aside className="rail">
        <header>
          <strong>
            เศรษฐี<b>สยาม</b>
          </strong>
          <span>
            รอบ <b>{state.round}</b>
            {state.maxRounds ? `/${state.maxRounds}` : ""}
          </span>
        </header>
        <ol className="plates" data-count={state.players.length}>
          {state.players.map((p) => (
            <Plate key={p.id} player={p} state={state} current={p === actor} leader={p === leader && state.round > 1} clock={p === actor ? clock : null} />
          ))}
        </ol>
        <footer>
          {qr ? <img src={qr} alt="" /> : null}
          <p>
            <small>รหัสห้อง</small>
            <b>{state.roomCode}</b>
          </p>
          <button type="button" className="menu-key" onClick={() => open("menu")} aria-label="เมนู">
            <Menu size={36} />
          </button>
        </footer>
      </aside>

      {sheet ? <div className="mid">{sheet}</div> : null}

      {card ? (
        <div className="mid" key={state.fxSeq}>
          <div className={`drawn ${card.deck}`}>
            <div className="back">
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <strong>{card.deck === "chance" ? "ดวง" : "งานบุญ"}</strong>
            </div>
            <div className={`front ${card.card.tone}`}>
              <header>
                {drawer ? <Face player={drawer} size={60} /> : null} {drawer?.name}
              </header>
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <p>{card.card.text}</p>
            </div>
          </div>
        </div>
      ) : null}

      {sheet || card || !playing ? null : ways && actor ? (
        <div className="under">
          <div className="dock">{answer}</div>
        </div>
      ) : caption && !banner ? (
        <div className="under">
          <div className="caption" key={busy ? caption : "prompt"}>
            {speaker ? <Face player={speaker} size={60} /> : null}
            <p>
              {busy ? null : <strong>{speaker?.name} </strong>}
              {caption}
            </p>
          </div>
        </div>
      ) : null}

      {!connected ? (
        <div className="offline">
          <WifiOff /> หลุดจากเซิร์ฟเวอร์ กำลังต่อใหม่
        </div>
      ) : null}
    </div>
  );
}

export function Winner({ state, again }: { state: GameState; again: () => void }) {
  const ranked = [...state.players].sort((a, b) => Number(b.id === state.winnerId) - Number(a.id === state.winnerId) || netWorth(state, b) - netWorth(state, a));
  const [first] = ranked;
  if (!first) return null;
  return (
    <div className="mid" data-scope data-panel>
      <section className="sheet winner">
        <div className="champ" style={color(first.color)}>
          <Art name={`token-${first.avatar}`} />
          <small>มหาเศรษฐีแห่งสยาม</small>
          <h2>{first.name}</h2>
        </div>
        <div className="rank">
          <h3>ทรัพย์สินรวม</h3>
          <ol>
            {ranked.map((p, i) => (
              <li key={p.id} style={{ animationDelay: `${0.35 + i * 0.12}s` }}>
                <b>{i + 1}</b>
                <Face player={p} size={64} />
                <span>{p.name}</span>
                <em>{p.status === "bankrupt" ? "ล้มละลาย" : baht(netWorth(state, p))}</em>
              </li>
            ))}
          </ol>
          <Btn tone="go" auto onClick={again}>
            เล่นอีกรอบ
          </Btn>
        </div>
      </section>
    </div>
  );
}
