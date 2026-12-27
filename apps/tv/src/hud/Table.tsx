import { useEffect } from "react";
import { Crown, Dices, Gavel, HandCoins, Hammer, KeyRound, Menu, Repeat2, SkipForward, Ticket, Unplug, WifiOff } from "lucide-react";
import { BOARD, GROUPS, JAIL_FINE, netWorth, ownable, type GameAction, type GameState, type GroupId, type Player } from "@siamsetthi/rules";
import { sound } from "../audio";
import type { Banner, View } from "../director";
import { Art, Btn, Deed, Face, Money, baht, useSecondsLeft } from "./parts";

export type Send = (playerId: string, action: GameAction) => void;
export type PanelName = "menu" | "settings" | "rules" | "assets" | "manage" | "trade";

/** Whoever the table is waiting for: bidder, trade recipient or turn player. */
export function actorOf(state: GameState): Player | null {
  const id = state.auction?.currentBidderId ?? state.trade?.toId ?? state.currentPlayerId;
  return state.players.find((p) => p.id === id) ?? null;
}

const GROUP_ORDER = Object.keys(GROUPS) as GroupId[];

function Plate({ player, state, leader }: { player: Player; state: GameState; leader: boolean }) {
  const current = state.currentPlayerId === player.id && state.phase === "playing";
  const deeds = player.properties
    .map((id) => ownable(id))
    .filter((t) => t !== null)
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  return (
    <li className={`plate ${current ? "current" : ""} ${player.status}`} style={{ ["--c" as string]: player.color }}>
      <Face player={player} size={96} />
      <div>
        <strong>
          {player.name}
          {leader ? <Crown size={22} fill="currentColor" className="crown" /> : null}
        </strong>
        {player.status === "bankrupt" ? <em className="money out">ล้มละลาย</em> : <Money value={player.money} />}
        <div className="pips">
          {deeds.map((t) => (
            <i key={t.id} className={state.mortgaged[t.id] ? "off" : ""} style={{ background: GROUPS[t.group].color }}>
              {state.buildings[t.id] ? (state.buildings[t.id] === 5 ? "★" : state.buildings[t.id]) : ""}
            </i>
          ))}
        </div>
      </div>
      {player.inJail ? <span className="tag jail">ติดคุก</span> : null}
      {!player.online ? (
        <span className="tag gone">
          <Unplug size={16} /> บอทเล่นแทน
        </span>
      ) : null}
    </li>
  );
}

function Clock({ deadline, total, skew }: { deadline: number | null; total: number; skew: number }) {
  const left = useSecondsLeft(deadline, skew);
  const whole = left === null ? null : Math.ceil(left);
  useEffect(() => {
    if (whole !== null && whole > 0 && whole <= 5) sound.play("tick");
  }, [whole]);
  if (left === null || whole === null) return <span className="clock idle" />;
  return (
    <span className={`clock ${whole <= 8 ? "low" : ""}`} style={{ ["--p" as string]: Math.min(1, left / total) }}>
      <b>{Math.min(whole, total)}</b>
    </span>
  );
}

/** One line telling the room what everyone is waiting for. */
function promptFor(state: GameState, actor: Player): string {
  if (state.auction) return "กำลังตัดสินใจสู้ราคา";
  if (state.trade) return "กำลังดูข้อเสนอแลกเปลี่ยน";
  if (state.pendingPurchaseTileId) return "จะซื้อหรือปล่อยประมูล?";
  if (actor.inJail && state.canRoll) return "หาทางออกจากคุก";
  if (state.canRoll) return state.doublesCount > 0 ? "ได้แต้มคู่ ทอยอีกครั้ง" : "ทอยลูกเต๋า";
  return "จัดการทรัพย์สิน หรือจบตา";
}

export function BannerView({ banner }: { banner: Banner | null }) {
  if (!banner) return null;
  return (
    <div key={banner.id} className={`banner ${banner.size}`} style={{ ["--c" as string]: banner.color }}>
      <strong>{banner.title}</strong>
      {banner.sub ? <small>{banner.sub}</small> : null}
    </div>
  );
}

function Auction({ state }: { state: GameState }) {
  const a = state.auction!;
  const tile = ownable(a.tileId)!;
  const high = state.players.find((p) => p.id === a.highBidderId);
  return (
    <section className="panel side auction">
      <h2>
        <Gavel /> ประมูล
      </h2>
      <Deed tile={tile} state={state} compact />
      <div className="bid">
        <small>{high ? `${high.name} ให้สูงสุด` : "ยังไม่มีใครเสนอ"}</small>
        <b style={{ ["--c" as string]: high?.color }}>{high ? baht(a.highBid) : "฿—"}</b>
      </div>
      <ul className="bidders">
        {a.order.map((id) => {
          const p = state.players.find((x) => x.id === id)!;
          return (
            <li key={id} className={`${a.passed.includes(id) ? "passed" : ""} ${a.currentBidderId === id ? "now" : ""}`}>
              <Face player={p} size={52} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Side({ player, props, cash }: { player: Player; props: string[]; cash: number }) {
  return (
    <div className="give" style={{ ["--c" as string]: player.color }}>
      <header>
        <Face player={player} size={52} /> {player.name} ให้
      </header>
      <ul>
        {props.map((id) => (
          <li key={id} style={{ ["--g" as string]: GROUPS[ownable(id)!.group].color }}>
            {ownable(id)!.name}
          </li>
        ))}
        {cash > 0 ? <li className="cash">{baht(cash)}</li> : null}
        {!props.length && !cash ? <li className="none">ไม่มี</li> : null}
      </ul>
    </div>
  );
}

function Trade({ state }: { state: GameState }) {
  const t = state.trade!;
  const from = state.players.find((p) => p.id === t.fromId);
  const to = state.players.find((p) => p.id === t.toId);
  if (!from || !to) return null;
  return (
    <section className="panel side trade">
      <h2>
        <Repeat2 /> ข้อเสนอแลกเปลี่ยน
      </h2>
      <Side player={from} props={t.offerProps} cash={t.offerCash} />
      <Side player={to} props={t.requestProps} cash={t.requestCash} />
    </section>
  );
}

/** Big buttons for someone playing with the TV remote. */
function ActionBar({ state, me, send, open }: { state: GameState; me: Player; send: Send; open: (p: PanelName) => void }) {
  const act = (action: GameAction) => () => send(me.id, action);
  const playerId = me.id;
  const roll = act({ type: "rollDice", playerId, dice: [1, 1], draw: 0 });

  if (state.auction) {
    const { highBid } = state.auction;
    return (
      <Bar me={me} hint={highBid ? `ราคาตอนนี้ ${baht(highBid)}` : "เปิดราคาได้เลย"}>
        {[50, 100, 500].map((step) => (
          <Btn key={step} tone={step === 100 ? "go" : undefined} auto={step === 100} disabled={me.money < highBid + step} onClick={act({ type: "bidAuction", playerId, amount: highBid + step })}>
            {baht(highBid + step)}
          </Btn>
        ))}
        <Btn tone="no" auto={me.money < highBid + 100} onClick={act({ type: "passAuction", playerId })}>
          ไม่สู้
        </Btn>
      </Bar>
    );
  }
  if (state.trade) {
    const short = me.money < state.trade.requestCash;
    return (
      <Bar me={me} hint={short ? "เงินสดไม่พอรับข้อเสนอนี้" : "รับข้อเสนอนี้ไหม?"}>
        <Btn tone="go" disabled={short} onClick={act({ type: "respondTrade", playerId, accept: true })}>
          ตกลงแลก
        </Btn>
        <Btn tone="no" auto onClick={act({ type: "respondTrade", playerId, accept: false })}>
          ไม่แลก
        </Btn>
      </Bar>
    );
  }

  const manage = (
    <Btn onClick={() => open("manage")}>
      <Hammer /> ทรัพย์สิน
    </Btn>
  );
  const tile = ownable(state.pendingPurchaseTileId);
  if (tile) {
    const short = me.money < tile.price;
    return (
      <Bar me={me} hint={short ? `เงินไม่พอ ขาดอีก ${baht(tile.price - me.money)}` : `ซื้อ${tile.name}ไหม?`}>
        <Btn tone="go" auto disabled={short} onClick={act({ type: "buyTile", playerId })}>
          <HandCoins /> ซื้อ {baht(tile.price)}
        </Btn>
        <Btn auto={short} onClick={act({ type: "skipBuy", playerId })}>
          <SkipForward /> ปล่อยประมูล
        </Btn>
        {short ? manage : null}
      </Bar>
    );
  }
  if (me.inJail && state.canRoll) {
    return (
      <Bar me={me} hint={`อยู่ในคุก ทอยไปแล้ว ${me.jailTurns} จาก 3 ครั้ง`}>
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
      </Bar>
    );
  }
  const trade = (
    <Btn onClick={() => open("trade")}>
      <Repeat2 /> แลกเปลี่ยน
    </Btn>
  );
  return state.canRoll ? (
    <Bar me={me} hint={state.doublesCount > 0 ? "แต้มคู่! ได้ทอยอีกครั้ง" : "ตาของคุณ"}>
      <Btn tone="go" auto className="roll" onClick={roll}>
        <Dices /> ทอยลูกเต๋า
      </Btn>
      {me.properties.length ? manage : null}
      {trade}
    </Bar>
  ) : (
    <Bar me={me} hint="ทำอะไรอีกไหม?">
      <Btn tone="go" auto onClick={act({ type: "endTurn", playerId })}>
        จบตา
      </Btn>
      {me.properties.length ? manage : null}
      {trade}
    </Bar>
  );
}

function Bar({ me, hint, children }: { me: Player; hint: string; children: React.ReactNode }) {
  return (
    <div className="bar" style={{ ["--c" as string]: me.color }}>
      <div className="who">
        <Face player={me} size={84} />
        <p>
          <strong>{me.name}</strong>
          <small>{hint}</small>
        </p>
      </div>
      {children}
    </div>
  );
}

export function Table({ view, skew, send, open, qr, connected }: { view: View; skew: number; send: Send; open: (p: PanelName) => void; qr: string; connected: boolean }) {
  const { state, busy, card } = view;
  const actor = actorOf(state);
  const local = !busy && actor?.isLocal ? actor : null;
  const alive = state.players.filter((p) => p.status === "active");
  const leader = alive.reduce((best, p) => (netWorth(state, p) > netWorth(state, best) ? p : best), alive[0]);
  const buying = ownable(state.pendingPurchaseTileId);
  const drawer = card && state.players.find((p) => p.id === card.playerId);

  return (
    <div className="table" data-scope>
      <ol className="plates" data-count={state.players.length}>
        {state.players.map((p) => (
          <Plate key={p.id} player={p} state={state} leader={p === leader && state.fxSeq > 6} />
        ))}
      </ol>

      <div className="status">
        <div className="round">
          <small>รอบ</small>
          <b>{state.round}</b>
          {state.maxRounds ? <small>/ {state.maxRounds}</small> : null}
        </div>
        <Clock deadline={busy || !actor || actor.isBot ? null : state.turnEndsAt} total={state.turnSeconds} skew={skew} />
        <button type="button" className="menu-key" onClick={() => open("menu")} aria-label="เมนู">
          <Menu size={34} />
        </button>
      </div>

      {state.auction ? (
        <Auction state={state} />
      ) : state.trade ? (
        <Trade state={state} />
      ) : buying && !busy ? (
        <section className="side">
          <Deed tile={buying} state={state} />
        </section>
      ) : (
        <section className="feed">
          <ul>
            {state.events.slice(0, 5).map((e) => (
              <li key={e.id} className={e.tone}>
                {e.message}
              </li>
            ))}
          </ul>
          {qr ? (
            <div className="rejoin">
              <img src={qr} alt="" />
              <p>
                <small>หลุด? สแกนกลับเข้าเกม</small>
                <b>{state.roomCode}</b>
              </p>
            </div>
          ) : null}
        </section>
      )}

      {card ? (
        <div className="drawn" key={state.fxSeq}>
          <div className={`flip ${card.deck}`}>
            <div className="back">
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <strong>{card.deck === "chance" ? "ดวง" : "งานบุญ"}</strong>
            </div>
            <div className={`front ${card.card.tone}`}>
              <small>
                {card.deck === "chance" ? "ดวง" : "งานบุญ"} · {drawer?.name}
              </small>
              <Art name={card.deck === "chance" ? "fortune" : "merit"} />
              <p>{card.card.text}</p>
            </div>
          </div>
        </div>
      ) : null}

      {local ? (
        <ActionBar state={state} me={local} send={send} open={open} />
      ) : !busy && actor && state.phase === "playing" ? (
        <div className="waiting" style={{ ["--c" as string]: actor.color }}>
          <Face player={actor} size={60} />
          <p>
            <strong>{actor.name}</strong> {promptFor(state, actor)}
          </p>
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

export function Winner({ state, again, lobbyLabel }: { state: GameState; again: () => void; lobbyLabel: string }) {
  const ranked = [...state.players].sort((a, b) => Number(b.id === state.winnerId) - Number(a.id === state.winnerId) || netWorth(state, b) - netWorth(state, a));
  const [first] = ranked;
  if (!first) return null;
  return (
    <div className="winner" data-scope style={{ ["--c" as string]: first.color }}>
      <div className="champ">
        <Face player={first} size={300} />
        <small>มหาเศรษฐีแห่งสยาม</small>
        <h2>{first.name}</h2>
      </div>
      <div className="panel rank">
        <h3>มูลค่าทรัพย์สินรวม</h3>
        <ol>
          {ranked.map((p, i) => (
            <li key={p.id} style={{ ["--c" as string]: p.color, animationDelay: `${0.5 + i * 0.14}s` }}>
              <b>{i + 1}</b>
              <Face player={p} size={64} />
              <span>{p.name}</span>
              <em>{p.status === "bankrupt" ? "ล้มละลาย" : baht(netWorth(state, p))}</em>
            </li>
          ))}
        </ol>
        <Btn tone="go" auto onClick={again}>
          {lobbyLabel}
        </Btn>
      </div>
    </div>
  );
}

export const tileName = (id: string) => BOARD.find((t) => t.id === id)?.name ?? id;
