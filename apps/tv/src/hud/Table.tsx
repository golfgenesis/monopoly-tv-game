import { useEffect, useMemo, type ReactNode } from "react";
import { Menu, Smartphone, Unplug, WifiOff } from "lucide-react";
import { GROUPS, JAIL_FINE, BOARD, netWorth, ownable, type GameAction, type GameState, type GroupId, type Player } from "@siamsetthi/rules";
import { sound } from "../audio";
import type { Banner, Flash, View } from "../director";
import { Art, Btn, CountUp, Deed, Face, Money, Plaque, Rays, baht, useFloats, useSecondsLeft } from "./parts";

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

function Plate({ player, state, current, rank, clock }: { player: Player; state: GameState; current: boolean; rank: number; clock: ReactNode }) {
  const floats = useFloats(player.money);
  const out = player.status === "bankrupt";
  return (
    <li className={`plate ${current ? "current" : ""} ${player.status}`} style={color(player.color)}>
      <span className="who">
        <Art name={`token-${player.avatar}`} />
        {rank && player.online && !player.inJail ? (
          <b key={rank} className={`place p${rank}`}>
            {rank}
          </b>
        ) : null}
        {rank === 1 ? <Art name="icon-crown" className="crown" /> : null}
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
        {out ? <em className="money">ล้มละลาย</em> : <Money value={player.money} />}
        <Streets player={player} state={state} />
      </div>
      {clock}
      {floats.map(({ id, by }) => (
        <span key={id} className={`float ${by > 0 ? "up" : "down"}`}>
          {by > 0 ? "+" : "−"}
          {baht(Math.abs(by))}
        </span>
      ))}
    </li>
  );
}

/** Thinking time left: a number and a bar that drains along the bottom of the card. */
function Clock({ deadline, total, skew }: { deadline: number | null; total: number; skew: number }) {
  const left = useSecondsLeft(deadline, skew);
  const whole = left === null ? null : Math.ceil(left);
  useEffect(() => {
    if (whole !== null && whole > 0 && whole <= 10) sound.play(whole <= 5 ? "hurry" : "tick", { gain: whole <= 5 ? 1 : 0.5 });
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

/** Big news. Each kind animates itself in and out within the time the show gives it. */
export function BannerView({ banner, state }: { banner: Banner | null; state: GameState }) {
  if (!banner) return null;
  const player = state.players.find((p) => p.id === banner.playerId);
  const time = { animationDuration: `${banner.ms}ms` };
  const picture = player ? <Art name={`token-${player.avatar}`} className="hero" /> : banner.icon ? <Art name={`icon-${banner.icon}`} className="hero" /> : null;
  if (banner.look === "ribbon")
    return (
      <div key={banner.id} className="ribbon" style={{ ...color(banner.color), ...time }}>
        <i style={time} />
        {picture}
        <p style={time}>
          <small>{banner.sub}</small>
          <strong>{banner.title}</strong>
        </p>
      </div>
    );
  return (
    <div key={banner.id} className="boom" style={{ ...color(banner.color), ...time }}>
      <Rays />
      {picture}
      <strong className={banner.title.length > 11 ? "long" : ""}>{banner.title}</strong>
      {banner.sub ? <small>{banner.sub}</small> : null}
    </div>
  );
}

/** What the dice add up to, too big to miss. */
export function Total({ total }: { total: View["total"] }) {
  if (!total) return null;
  return (
    <div key={total.id} className={`total ${total.doubles ? "doubles" : ""}`} style={{ animationDuration: `${total.ms}ms` }}>
      <b>{total.sum}</b>
      {total.doubles ? <small>แต้มคู่!</small> : null}
    </div>
  );
}

export function FlashView({ flash }: { flash: Flash | null }) {
  if (!flash) return null;
  return (
    <div key={flash.id} className={`flash ${flash.kind}`}>
      <i />
      <i />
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
    <Btn icon="hammer" onClick={() => open("manage")}>
      ทรัพย์สิน
    </Btn>
  );
  const tile = ownable(state.pendingPurchaseTileId);
  if (tile) {
    const short = me.money < tile.price;
    return {
      hint: short ? `เงินขาดอีก ${baht(tile.price - me.money)}` : `คุณมี ${baht(me.money)}`,
      buttons: (
        <>
          <Btn tone="go" icon="coins" auto disabled={short} onClick={act({ type: "buyTile", playerId })}>
            ซื้อ {baht(tile.price)}
          </Btn>
          <Btn icon="gavel" auto={short} onClick={act({ type: "skipBuy", playerId })}>
            ปล่อยประมูล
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
          <Btn tone="go" icon="dice" auto onClick={roll}>
            ทอยหาแต้มคู่
          </Btn>
          <Btn icon="key" disabled={me.money < JAIL_FINE} onClick={act({ type: "payJail", playerId })}>
            ประกันตัว {baht(JAIL_FINE)}
          </Btn>
          {me.jailCards > 0 ? (
            <Btn icon="ticket" onClick={act({ type: "useJailCard", playerId })}>
              ใช้บัตรพ้นโทษ
            </Btn>
          ) : null}
        </>
      )
    };
  }
  const more = (
    <>
      {me.properties.length ? manage : null}
      <Btn icon="swap" onClick={() => open("trade")}>
        แลกเปลี่ยน
      </Btn>
    </>
  );
  return state.canRoll
    ? {
        hint: state.doublesCount > 0 ? "แต้มคู่! ได้ทอยอีกครั้ง" : "ถึงตาคุณแล้ว",
        buttons: (
          <>
            <Btn tone="go" icon="dice" auto className="roll" onClick={roll}>
              ทอยลูกเต๋า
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
          <Face player={actor} size={76} />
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
      <Plaque icon="gavel">ประมูล</Plaque>
      <div className="lot">
        <Deed tile={ownable(a.tileId)!} state={state} compact />
        <div className="bid" style={color(high?.color ?? "#5a78f0")}>
          <small>{high ? `${high.name} ให้สูงสุด` : "ใครจะเปิดราคา?"}</small>
          <b key={a.highBid}>{high ? baht(a.highBid) : "฿—"}</b>
          <ul>
            {a.order.map((id) => {
              const p = state.players.find((x) => x.id === id)!;
              const gone = a.passed.includes(id);
              return (
                <li key={id} className={`${gone ? "passed" : ""} ${a.currentBidderId === id ? "now" : ""} ${id === a.highBidderId ? "top" : ""}`} style={color(p.color)}>
                  <Art name={`token-${p.avatar}`} />
                  <small>{gone ? "ถอนตัว" : id === a.highBidderId ? "นำอยู่" : p.name}</small>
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
        <Art name={`token-${player.avatar}`} />
        <strong>{player.name} ให้</strong>
      </header>
      <ul>
        {cash > 0 ? (
          <li className="cash">
            <Art name="icon-coins" /> {baht(cash)}
          </li>
        ) : null}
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
      <Plaque icon="swap">{from.name} ขอแลกเปลี่ยน</Plaque>
      <div className="swap">
        <Side player={from} props={t.offerProps} cash={t.offerCash} />
        <Art name="icon-swap" className="between" />
        <Side player={to} props={t.requestProps} cash={t.requestCash} />
      </div>
      {answer}
    </section>
  );
}

/* ---------------------------------- table --------------------------------- */

function Round({ state }: { state: GameState }) {
  const { round, maxRounds } = state;
  const left = maxRounds - round;
  const late = maxRounds > 0 && left <= 2;
  return (
    <div className={`round ${late ? "late" : ""}`}>
      <p>
        {late ? (left ? `เหลืออีก ${left + 1} รอบ` : "รอบสุดท้าย!") : "รอบที่"}
        <b>
          {round}
          {maxRounds ? <small>/{maxRounds}</small> : null}
        </b>
      </p>
      {maxRounds ? (
        <span>
          <i style={{ transform: `scaleX(${Math.min(1, round / maxRounds)})` }} />
        </span>
      ) : null}
    </div>
  );
}

export function Table({ view, skew, send, open, qr, connected }: { view: View; skew: number; send: Send; open: Open; qr: string; connected: boolean }) {
  const { state, busy, card, note, banner } = view;
  const playing = state.phase === "playing";
  const actor = playing ? actorOf(state) : null;
  const ways = !busy && actor?.isLocal ? waysFor(state, actor, send, open) : null;
  const places = useMemo(() => {
    const worth = new Map(state.players.filter((p) => p.status === "active").map((p) => [p.id, netWorth(state, p)]));
    const order = [...worth].sort((a, b) => b[1] - a[1]);
    return new Map(order.map(([id]) => [id, order.findIndex(([, w]) => w === worth.get(id)) + 1]));
  }, [state]);
  const buying = ownable(state.pendingPurchaseTileId);
  const drawer = card && state.players.find((p) => p.id === card.playerId);
  const clock = playing && !busy && actor && !actor.isBot ? <Clock deadline={state.turnEndsAt} total={state.turnSeconds} skew={skew} /> : null;
  const answer = <Answer state={state} actor={actor} ways={ways} busy={busy} />;

  const sheet =
    !playing || card ? null : state.auction && !banner ? (
      <Auction state={state} answer={answer} />
    ) : state.trade && !banner ? (
      <Trade state={state} answer={answer} />
    ) : buying && !busy ? (
      <section className="sheet buy">
        <Plaque icon="house">ที่ดินว่าง ซื้อเลยไหม?</Plaque>
        <Deed tile={buying} state={state} />
        {answer}
      </section>
    ) : null;

  const speaker = busy ? state.players.find((p) => p.id === note?.playerId) : actor;
  const caption = busy ? note?.text : actor ? promptFor(state, actor) : "";

  return (
    <div className="table" data-scope>
      <aside className="rail">
        <Round state={state} />
        <ol className="plates" data-count={state.players.length}>
          {state.players.map((p) => (
            <Plate key={p.id} player={p} state={state} current={p === actor} rank={state.round > 1 ? places.get(p.id) ?? 0 : 0} clock={p === actor ? clock : null} />
          ))}
        </ol>
        <footer>
          {qr ? <img src={qr} alt="" /> : null}
          <p>
            <small>รหัสห้อง</small>
            <b>{state.roomCode}</b>
          </p>
          <button type="button" className="menu-key" onClick={() => open("menu")} aria-label="เมนู">
            <Menu size={36} strokeWidth={3} />
          </button>
        </footer>
      </aside>

      {sheet ? <div className="mid">{sheet}</div> : null}

      {card ? (
        <div className="mid" key={state.fxSeq}>
          {card.card.tone === "good" ? <Rays /> : null}
          <div className={`drawn ${card.deck} ${card.card.tone}`}>
            <div className="back">
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <strong>{card.deck === "chance" ? "ดวง" : "งานบุญ"}</strong>
            </div>
            <div className="front">
              <header>{card.deck === "chance" ? "ดวง" : "งานบุญ"}</header>
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <p>{card.card.text}</p>
              <footer>
                {drawer ? <Face player={drawer} size={56} /> : null} {drawer?.name}
              </footer>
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
          <div className="caption" key={busy ? caption : "prompt"} style={color(speaker?.color)}>
            {speaker ? <Face player={speaker} size={64} /> : null}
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

/** Third, second, then first: the order the room should find out in. */
const REVEAL = [1500, 800, 300];

export function Winner({ state, again }: { state: GameState; again: () => void }) {
  const ranked = [...state.players].sort((a, b) => Number(b.id === state.winnerId) - Number(a.id === state.winnerId) || netWorth(state, b) - netWorth(state, a));
  const [first] = ranked;
  if (!first) return null;
  const score = (p: Player) => (p.status === "bankrupt" ? 0 : netWorth(state, p));
  const podium = [1, 0, 2].filter((i) => ranked[i]);
  return (
    <div className="final" data-scope data-panel>
      <div className="crest">
        <Rays />
        <small>มหาเศรษฐีแห่งสยาม</small>
        <h2>{first.name}</h2>
      </div>
      <ol className="podium">
        {podium.map((i) => {
          const p = ranked[i];
          return (
            <li key={p.id} className={`step s${i + 1}`} style={{ ...color(p.color), animationDelay: `${REVEAL[i]}ms` }}>
              {i === 0 ? <Art name="icon-crown" className="crown" /> : null}
              <Art name={`token-${p.avatar}`} className="hero" />
              <div>
                <b>{i + 1}</b>
                <strong>{p.name}</strong>
                <em>{p.status === "bankrupt" ? "ล้มละลาย" : <CountUp to={score(p)} delay={REVEAL[i] + 200} />}</em>
              </div>
            </li>
          );
        })}
      </ol>
      {ranked.length > 3 ? (
        <ol className="rest">
          {ranked.slice(3).map((p, i) => (
            <li key={p.id} style={color(p.color)}>
              <b>{i + 4}</b>
              <Face player={p} size={52} />
              <span>{p.name}</span>
              <em>{p.status === "bankrupt" ? "ล้มละลาย" : baht(score(p))}</em>
            </li>
          ))}
        </ol>
      ) : null}
      <Btn tone="go" icon="dice" auto onClick={again}>
        เล่นอีกรอบ
      </Btn>
    </div>
  );
}
