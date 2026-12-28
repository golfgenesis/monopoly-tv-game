import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import {
  GROUPS,
  canBuildOn,
  canMortgage,
  canSellOn,
  canTradeTile,
  currentRent,
  netWorth,
  ownable,
  ownsGroup,
  unmortgageCost,
  type GameAction,
  type GameState,
  type OwnableTile,
  type Player
} from "@siamsetthi/rules";
import { Art, Face, baht } from "@siamsetthi/shared/src/ui";
import { sound } from "./sound";

export type Send = (action: GameAction) => void;

export function Btn({ tone, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "go" | "no" | "quiet"; children: ReactNode }) {
  return (
    <button type="button" className={`btn ${tone ?? ""} ${className ?? ""}`} {...rest}>
      <span>{children}</span>
    </button>
  );
}

export const deedsOf = (p: Player): OwnableTile[] =>
  p.properties
    .map((id) => ownable(id))
    .filter((t): t is OwnableTile => t !== null)
    .sort((a, b) => a.price - b.price);

const isMyTurn = (state: GameState, me: Player) => state.phase === "playing" && state.currentPlayerId === me.id && !state.auction && !state.trade;

/* ---------------------------------- deeds --------------------------------- */

export function Deeds({ state, me, busy, send }: { state: GameState; me: Player; busy: boolean; send: Send }) {
  const mine = isMyTurn(state, me) && !busy;
  const playerId = me.id;
  const deeds = deedsOf(me);
  if (!deeds.length)
    return (
      <div className="empty">
        <Art name="sampheng" />
        <p>ยังไม่มีที่ดิน เดินไปตกช่องว่างแล้วซื้อได้เลย</p>
      </div>
    );
  return (
    <div className="deeds">
      <p className="hint">{mine ? "ถือครบทั้งสีแล้วสร้างบ้านได้ ต้องสร้างให้เท่า ๆ กัน" : "สร้างหรือจำนองได้เมื่อถึงตาของคุณ"}</p>
      <ul>
        {deeds.map((t) => {
          const level = state.buildings[t.id] ?? 0;
          const mortgaged = Boolean(state.mortgaged[t.id]);
          const whole = ownsGroup(state, playerId, t.group);
          const rent = currentRent(state, t);
          return (
            <li key={t.id} style={{ ["--g" as string]: GROUPS[t.group].color }}>
              <Art name={t.id} />
              <div>
                <strong>{t.name}</strong>
                <small>
                  {mortgaged ? "จำนองอยู่ ไม่ได้ค่าเช่า" : `${level === 5 ? "โรงแรม · " : level ? `บ้าน ${level} หลัง · ` : ""}ค่าเช่า ${t.kind === "utility" ? `แต้มเต๋า × ${rent}` : baht(rent)}`}
                </small>
              </div>
              <div className="acts">
                {t.kind === "property" && whole && !mortgaged && level < 5 ? (
                  <Btn tone="go" disabled={!mine || !canBuildOn(state, me, t)} onClick={() => send({ type: "buildHouse", playerId, tileId: t.id })}>
                    สร้าง {baht(t.houseCost)}
                  </Btn>
                ) : null}
                {level > 0 ? (
                  <Btn disabled={!mine || !canSellOn(state, me, t)} onClick={() => send({ type: "sellHouse", playerId, tileId: t.id })}>
                    ขายคืน +{baht(Math.round(t.houseCost / 2))}
                  </Btn>
                ) : mortgaged ? (
                  <Btn disabled={!mine || me.money < unmortgageCost(t)} onClick={() => send({ type: "unmortgage", playerId, tileId: t.id })}>
                    ไถ่ถอน {baht(unmortgageCost(t))}
                  </Btn>
                ) : (
                  <Btn disabled={!mine || !canMortgage(state, me, t)} onClick={() => send({ type: "mortgage", playerId, tileId: t.id })}>
                    จำนอง +{baht(t.mortgage)}
                  </Btn>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------------------------- trade --------------------------------- */

function Cash({ value, max, set }: { value: number; max: number; set: (n: number) => void }) {
  const to = (n: number) => set(Math.max(0, Math.min(max, n)));
  return (
    <div className="cash">
      <Btn aria-label="ลดเงิน" disabled={value <= 0} onClick={() => to(value - 100)}>
        <Minus />
      </Btn>
      <b>{baht(value)}</b>
      <Btn aria-label="เพิ่มเงิน" disabled={value >= max} onClick={() => to(value + 100)}>
        <Plus />
      </Btn>
      <Btn disabled={value >= max} onClick={() => to(value + 1000)}>
        +1,000
      </Btn>
    </div>
  );
}

export function Trade({ state, me, busy, send, done }: { state: GameState; me: Player; busy: boolean; send: Send; done: () => void }) {
  const others = state.players.filter((p) => p.id !== me.id && p.status === "active");
  const [toId, setTo] = useState("");
  const [give, setGive] = useState<string[]>([]);
  const [want, setWant] = useState<string[]>([]);
  const [giveCash, setGiveCash] = useState(0);
  const [wantCash, setWantCash] = useState(0);
  const other = others.find((p) => p.id === toId) ?? others[0];
  if (!other) return null;
  const ready = isMyTurn(state, me) && !busy && !state.pendingPurchaseTileId;
  // Deeds may have changed hands since they were ticked.
  const offerProps = give.filter((id) => state.ownership[id] === me.id && canTradeTile(state, id));
  const requestProps = want.filter((id) => state.ownership[id] === other.id && canTradeTile(state, id));
  const offerCash = Math.min(giveCash, me.money);
  const requestCash = Math.min(wantCash, other.money);
  const empty = !offerProps.length && !requestProps.length && !offerCash && !requestCash;
  const chips = (p: Player, list: string[], set: (l: string[]) => void) => (
    <div className="chips">
      {deedsOf(p).map((t) => (
        <button
          key={t.id}
          type="button"
          className={`chip ${list.includes(t.id) ? "on" : ""}`}
          disabled={!canTradeTile(state, t.id)}
          style={{ ["--g" as string]: GROUPS[t.group].color }}
          onClick={() => set(list.includes(t.id) ? list.filter((x) => x !== t.id) : [...list, t.id])}
        >
          {t.name}
        </button>
      ))}
      {p.properties.length === 0 ? <p className="none">ยังไม่มีที่ดิน</p> : null}
    </div>
  );
  return (
    <div className="deal">
      <div className="partners">
        {others.map((p) => (
          <button
            key={p.id}
            type="button"
            className={p === other ? "on" : ""}
            onClick={() => {
              setTo(p.id);
              setWant([]);
              setWantCash(0);
            }}
          >
            <Face player={p} size={54} />
            {p.name}
          </button>
        ))}
      </div>
      <section style={{ ["--c" as string]: me.color }}>
        <h3>คุณให้</h3>
        {chips(me, offerProps, setGive)}
        <Cash value={offerCash} max={me.money} set={setGiveCash} />
      </section>
      <section style={{ ["--c" as string]: other.color }}>
        <h3>ขอจาก {other.name}</h3>
        {chips(other, requestProps, setWant)}
        <Cash value={requestCash} max={other.money} set={setWantCash} />
      </section>
      <Btn
        tone="go"
        className="wide"
        disabled={!ready || empty}
        onClick={() => {
          send({ type: "proposeTrade", playerId: me.id, toId: other.id, offerProps, offerCash, requestProps, requestCash });
          setGive([]);
          setWant([]);
          setGiveCash(0);
          setWantCash(0);
          done();
        }}
      >
        {ready ? "ส่งข้อเสนอ" : "ส่งได้เมื่อถึงตาของคุณ"}
      </Btn>
    </div>
  );
}

export function Offer({ state, me, send }: { state: GameState; me: Player; send: Send }) {
  const t = state.trade!;
  const from = state.players.find((p) => p.id === t.fromId);
  const list = (title: string, props: string[], cash: number, tone: string) => (
    <div className={`side ${tone}`}>
      <h3>{title}</h3>
      <ul>
        {props.map((id) => {
          const tile = ownable(id)!;
          return (
            <li key={id} style={{ ["--g" as string]: GROUPS[tile.group].color }}>
              {tile.name}
              <small>{baht(tile.price)}</small>
            </li>
          );
        })}
        {cash > 0 ? <li className="money">{baht(cash)}</li> : null}
        {!props.length && !cash ? <li className="none">ไม่มี</li> : null}
      </ul>
    </div>
  );
  const short = me.money < t.requestCash;
  return (
    <>
      <h2>
        {from ? <Face player={from} size={44} /> : null} {from?.name} ขอแลกกับคุณ
      </h2>
      <div className="offer">
        {list("คุณได้", t.offerProps, t.offerCash, "get")}
        {list("คุณเสีย", t.requestProps, t.requestCash, "lose")}
      </div>
      {short ? <p className="hint">เงินสดของคุณไม่พอรับข้อเสนอนี้</p> : null}
      <div className="two">
        <Btn tone="no" onClick={() => send({ type: "respondTrade", playerId: me.id, accept: false })}>
          <X /> ไม่แลก
        </Btn>
        <Btn tone="go" disabled={short} onClick={() => send({ type: "respondTrade", playerId: me.id, accept: true })}>
          <Check /> ตกลง
        </Btn>
      </div>
    </>
  );
}

/* --------------------------------- everyone ------------------------------- */

export function Everyone({ state, me, onLeave }: { state: GameState; me: Player; onLeave: () => void }) {
  const [sure, setSure] = useState(false);
  const [loud, setLoud] = useState(sound.on);
  const ranked = [...state.players].sort((a, b) => netWorth(state, b) - netWorth(state, a));
  return (
    <div className="everyone">
      <ol>
        {ranked.map((p) => (
          <li key={p.id} style={{ ["--c" as string]: p.color }} className={p.status}>
            <Face player={p} size={50} />
            <div>
              <strong>
                {p.name} {p.id === me.id ? <i>คุณ</i> : null}
              </strong>
              <div className="pips">
                {deedsOf(p).map((t) => (
                  <i key={t.id} style={{ background: GROUPS[t.group].color, opacity: state.mortgaged[t.id] ? 0.4 : 1 }}>
                    {state.buildings[t.id] === 5 ? "★" : state.buildings[t.id] || ""}
                  </i>
                ))}
              </div>
            </div>
            <p>
              {p.status === "bankrupt" ? "ล้มละลาย" : baht(p.money)}
              <small>รวม {baht(netWorth(state, p))}</small>
            </p>
          </li>
        ))}
      </ol>
      <h3>ล่าสุด</h3>
      <ul className="log">
        {state.events.map((e) => (
          <li key={e.id} className={e.tone}>
            {e.message}
          </li>
        ))}
      </ul>
      <Btn className="wide" onClick={() => setLoud(sound.toggle())}>
        เสียงบนมือถือ: {loud ? "เปิด" : "ปิด"}
      </Btn>
      <Btn tone="quiet" className="wide" onClick={() => (sure ? onLeave() : setSure(true))}>
        {sure ? (state.phase === "playing" ? "กดอีกครั้ง บอทจะเล่นแทนคุณจนจบ" : "กดอีกครั้งเพื่อออก") : "ออกจากเกม"}
      </Btn>
    </div>
  );
}
