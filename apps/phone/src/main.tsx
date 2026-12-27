import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Dices, Gavel, HandCoins, KeyRound, LogIn, Map as MapIcon, Play, Repeat2, ScrollText, SkipForward, Ticket, Tv, Users } from "lucide-react";
import "@fontsource/line-seed-sans-th/400.css";
import "@fontsource/line-seed-sans-th/700.css";
import "@fontsource/line-seed-sans-th/800.css";
import "@fontsource/line-seed-sans-th/900.css";
import { BOARD, JAIL_FINE, canBuildOn, netWorth, ownable, type GameState, type Player } from "@siamsetthi/rules";
import { CHARACTERS } from "@siamsetthi/shared";
import { Art, Deed, Face, Money, baht, preloadArt, useSecondsLeft } from "@siamsetthi/shared/src/ui";
import { Btn, Deeds, Everyone, Offer, Trade, deedsOf, type Send } from "./panels";
import { buzz, useSession, type Session } from "./session";
import "@siamsetthi/shared/src/ui.css";
import "./styles.css";

/* ---------------------------------- join ---------------------------------- */

function Join({ session }: { session: Session }) {
  const [room, setRoom] = useState(session.roomFromLink);
  const [name, setName] = useState(() => localStorage.getItem("siamsetthi.name") ?? "");
  const [character, setCharacter] = useState(CHARACTERS[0]);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (session.error || !session.connected) setWaiting(false);
  }, [session.error, session.connected]);

  return (
    <form
      className="join"
      onSubmit={(e) => {
        e.preventDefault();
        if (!room || waiting) return;
        try {
          localStorage.setItem("siamsetthi.name", name.trim());
        } catch {
          /* private mode */
        }
        setWaiting(true);
        session.join(room.trim(), name.trim(), character);
      }}
    >
      <h1>
        เศรษฐี<b>สยาม</b>
      </h1>
      <div className="sheet">
        <div className="fields">
          <label>
            รหัสห้องบนทีวี
            <input value={room} onChange={(e) => setRoom(e.target.value.toUpperCase())} maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false} className="code" />
          </label>
          <label>
            ชื่อของคุณ
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={14} placeholder={character.name} autoComplete="off" enterKeyHint="done" />
          </label>
        </div>
        <p className="label">เลือกตัวหมาก</p>
        <div className="picks">
          {CHARACTERS.map((c) => (
            <button key={c.key} type="button" aria-pressed={c === character} style={{ ["--c" as string]: c.color }} onClick={() => (buzz(), setCharacter(c))}>
              <Art name={`token-${c.key}`} />
              <strong>{c.name}</strong>
            </button>
          ))}
        </div>
        <div className="foot">
          {session.error ? <p className="error">{session.error}</p> : null}
          <button type="submit" className="btn go wide" disabled={!session.connected || room.trim().length < 4 || waiting}>
            <span>
              <LogIn /> {!session.connected ? "กำลังต่อกับทีวี…" : waiting ? "กำลังเข้าห้อง…" : "เข้าเล่น"}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}

/* ---------------------------------- lobby --------------------------------- */

function Lobby({ state, me, session }: { state: GameState; me: Player; session: Session }) {
  const ready = state.players.length >= 2;
  return (
    <div className="stage center">
      <div className="hero" style={{ ["--c" as string]: me.color }}>
        <Art name={`token-${me.avatar}`} />
      </div>
      <h2>เข้าห้องแล้ว ดูตัวหมากของคุณบนทีวี</h2>
      <ul className="party">
        {state.players.map((p) => (
          <li key={p.id}>
            <Face player={p} size={56} />
            {p.name}
          </li>
        ))}
      </ul>
      <Btn tone="go" className="wide" disabled={!ready} onClick={session.start}>
        <Play fill="currentColor" /> เริ่มเกม
      </Btn>
      <p className="hint">{ready ? "ครบคนแล้วใครกดเริ่มก็ได้" : "ต้องมีอย่างน้อย 2 คน เพิ่มบอทได้ที่หน้าจอทีวี"}</p>
      <Btn tone="quiet" onClick={session.leave}>
        ออกจากห้อง
      </Btn>
    </div>
  );
}

/* -------------------------------- game stage ------------------------------ */

function TimeBar({ state, skew }: { state: GameState; skew: number }) {
  const left = useSecondsLeft(state.turnEndsAt, skew);
  if (left === null) return null;
  return (
    <div className={`time ${left < 8 ? "low" : ""}`}>
      <i style={{ transform: `scaleX(${Math.min(1, left / state.turnSeconds)})` }} />
      <b>{Math.min(state.turnSeconds, Math.ceil(left))}</b>
    </div>
  );
}

function Stage({ state, me, session, openDeeds }: { state: GameState; me: Player; session: Session; openDeeds: () => void }) {
  const { busy, skew } = session;
  const send: Send = session.send;
  const playerId = me.id;
  const nameOf = (id: string | null | undefined) => state.players.find((p) => p.id === id)?.name ?? "";
  const current = state.players.find((p) => p.id === state.currentPlayerId);
  const watching = (title: ReactNode, note?: ReactNode) => (
    <div className="stage center watch">
      {current ? (
        <div className="hero" style={{ ["--c" as string]: current.color }}>
          <Art name={`token-${current.avatar}`} />
        </div>
      ) : null}
      <h2>{title}</h2>
      {note ? <p className="hint">{note}</p> : null}
    </div>
  );

  if (state.phase === "finished") {
    const won = state.winnerId === playerId;
    const rank = [...state.players].sort((a, b) => netWorth(state, b) - netWorth(state, a)).findIndex((p) => p.id === playerId) + 1;
    return (
      <div className="stage center">
        <div className={`hero ${won ? "won" : ""}`} style={{ ["--c" as string]: me.color }}>
          <Art name={`token-${me.avatar}`} />
        </div>
        <h2 className="shout">{won ? "คุณคือมหาเศรษฐี!" : `${nameOf(state.winnerId)} ชนะ`}</h2>
        <p className="hint">{me.status === "bankrupt" ? "รอบหน้าเอาใหม่" : `คุณได้ที่ ${rank} ทรัพย์สินรวม ${baht(netWorth(state, me))}`}</p>
        <p className="hint">เล่นอีกรอบได้ที่หน้าจอทีวี</p>
      </div>
    );
  }
  if (me.status === "bankrupt") return watching("คุณล้มละลายแล้ว", "นั่งเชียร์เพื่อนต่อบนทีวีได้เลย");
  if (busy) return watching(<><Tv /> ดูที่จอทีวี</>, state.currentPlayerId === playerId ? "ตาของคุณกำลังดำเนินอยู่" : `ตาของ ${current?.name ?? ""}`);

  if (state.auction) {
    const a = state.auction;
    const tile = ownable(a.tileId)!;
    const mine = a.currentBidderId === playerId;
    const out = a.passed.includes(playerId);
    const steps = [50, 100, 500].map((n) => a.highBid + n);
    return (
      <div className="stage">
        <h2>
          <Gavel /> ประมูล
        </h2>
        <Deed tile={tile} state={state} compact />
        <div className="bid">
          <small>{a.highBidderId ? (a.highBidderId === playerId ? "คุณให้สูงสุดอยู่" : `${nameOf(a.highBidderId)} ให้สูงสุด`) : "ยังไม่มีใครเสนอ"}</small>
          <b>{a.highBid ? baht(a.highBid) : "฿—"}</b>
        </div>
        {mine ? (
          <>
            <TimeBar state={state} skew={skew} />
            <div className="three">
              {steps.map((amount, i) => (
                <Btn key={i} tone="go" disabled={me.money < amount} onClick={() => send({ type: "bidAuction", playerId, amount })}>
                  {baht(amount)}
                </Btn>
              ))}
            </div>
            <Btn tone="no" className="wide" onClick={() => send({ type: "passAuction", playerId })}>
              ไม่สู้แล้ว
            </Btn>
          </>
        ) : (
          <p className="hint">{out ? "คุณถอนตัวแล้ว" : `รอ ${nameOf(a.currentBidderId)} ตัดสินใจ`}</p>
        )}
      </div>
    );
  }

  if (state.trade) {
    if (state.trade.toId === playerId)
      return (
        <div className="stage">
          <TimeBar state={state} skew={skew} />
          <Offer state={state} me={me} send={send} />
        </div>
      );
    return watching(state.trade.fromId === playerId ? `ส่งข้อเสนอให้ ${nameOf(state.trade.toId)} แล้ว` : "กำลังเจรจาแลกเปลี่ยนกัน", `รอ ${nameOf(state.trade.toId)} ตอบ`);
  }

  const pending = ownable(state.pendingPurchaseTileId);
  if (state.currentPlayerId !== playerId) {
    if (!pending) return watching(`ตาของ ${current?.name ?? ""}`, `คุณอยู่ช่อง ${BOARD[me.position].name}`);
    return (
      <div className="stage">
        <p className="hint">{current?.name} กำลังคิดว่าจะซื้อไหม ถ้าไม่ซื้อ คุณได้ประมูล</p>
        <Deed tile={pending} state={state} />
      </div>
    );
  }

  const time = <TimeBar state={state} skew={skew} />;
  if (pending) {
    const short = me.money < pending.price;
    return (
      <div className="stage">
        {time}
        <Deed tile={pending} state={state} />
        {short ? <p className="hint">เงินขาดอีก {baht(pending.price - me.money)} จำนองที่ดินหาเงินเพิ่มได้</p> : null}
        <div className="two">
          <Btn onClick={() => send({ type: "skipBuy", playerId })}>
            <SkipForward /> ปล่อยประมูล
          </Btn>
          {short && me.properties.length ? (
            <Btn tone="go" onClick={openDeeds}>
              <ScrollText /> หาเงิน
            </Btn>
          ) : (
            <Btn tone="go" disabled={short} onClick={() => send({ type: "buyTile", playerId })}>
              <HandCoins /> ซื้อ {baht(pending.price)}
            </Btn>
          )}
        </div>
      </div>
    );
  }

  const roll = () => {
    buzz([20, 40, 20, 40, 60]);
    send({ type: "rollDice", playerId, dice: [1, 1], draw: 0 });
  };
  const canBuild = deedsOf(me).some((t) => canBuildOn(state, me, t));
  const build = canBuild ? (
    <Btn className="wide" onClick={openDeeds}>
      <ScrollText /> สร้างตึกได้แล้ว ดูโฉนด
    </Btn>
  ) : null;

  if (state.canRoll)
    return (
      <div className="stage center">
        {time}
        <button type="button" className="dice" onClick={roll}>
          <Dices />
          <strong>ทอย</strong>
        </button>
        {me.inJail ? (
          <>
            <h2>คุณติดคุกอยู่</h2>
            <p className="hint">ทอยได้แต้มคู่ก็ออกได้ฟรี ทอยไปแล้ว {me.jailTurns} จาก 3 ครั้ง</p>
            <Btn className="wide" disabled={me.money < JAIL_FINE} onClick={() => send({ type: "payJail", playerId })}>
              <KeyRound /> ประกันตัว {baht(JAIL_FINE)}
            </Btn>
            {me.jailCards > 0 ? (
              <Btn className="wide" onClick={() => send({ type: "useJailCard", playerId })}>
                <Ticket /> ใช้บัตรพ้นโทษ (มี {me.jailCards})
              </Btn>
            ) : null}
          </>
        ) : (
          <>
            <h2>{state.doublesCount > 0 ? "แต้มคู่! ทอยได้อีก" : "ถึงตาคุณแล้ว"}</h2>
            <p className="hint">คุณอยู่ช่อง {BOARD[me.position].name}</p>
            {build}
          </>
        )}
      </div>
    );

  return (
    <div className="stage center">
      {time}
      <h2>ทำอะไรอีกไหม?</h2>
      <p className="hint">คุณอยู่ช่อง {BOARD[me.position].name}</p>
      {build}
      <Btn tone="go" className="wide tall" onClick={() => send({ type: "endTurn", playerId })}>
        จบตา
      </Btn>
    </div>
  );
}

/* ----------------------------------- app ---------------------------------- */

type Tab = "play" | "deeds" | "trade" | "all";

function App() {
  const session = useSession();
  const { state, busy, playerId } = session;
  const me = state?.players.find((p) => p.id === playerId);
  const [tab, setTab] = useState<Tab>("play");

  // Something needs an answer from this phone: come to the front and buzz once.
  const call = useMemo(() => {
    if (!state || busy || state.phase !== "playing") return "";
    if (state.auction) return state.auction.currentBidderId === playerId ? `bid-${state.auction.highBid}` : "";
    if (state.trade) return state.trade.toId === playerId ? "trade" : "";
    return state.currentPlayerId === playerId ? `turn-${state.fxSeq}` : "";
  }, [state, busy, playerId]);
  const seated = Boolean(me);
  useEffect(() => {
    if (seated) preloadArt();
  }, [seated]);

  const kind = call.split("-")[0];
  useEffect(() => {
    if (!kind) return;
    setTab("play");
    buzz([50, 60, 50]);
  }, [kind]);

  if (!state || !me) {
    if (session.returning)
      return (
        <div className="stage center full">
          <h1>
            เศรษฐี<b>สยาม</b>
          </h1>
          <p className="hint">กำลังพากลับเข้าเกมเดิม…</p>
        </div>
      );
    return <Join session={session} />;
  }

  const tabs: [Tab, string, ReactNode][] = [
    ["play", "เล่น", <MapIcon />],
    ["deeds", `โฉนด ${me.properties.length}`, <ScrollText />],
    ["trade", "แลก", <Repeat2 />],
    ["all", "ทุกคน", <Users />]
  ];
  const lobby = state.phase === "lobby";
  return (
    <div className="app" style={{ ["--me" as string]: me.color }}>
      <header className={kind ? "live" : ""}>
        <Face player={me} size={52} />
        <div>
          <strong>{me.name}</strong>
          <small>{lobby ? `ห้อง ${state.roomCode}` : state.maxRounds ? `รอบ ${state.round} จาก ${state.maxRounds}` : `รอบ ${state.round}`}</small>
        </div>
        <Money value={me.money} />
      </header>
      {!session.connected ? <p className="offline">หลุดจากทีวี กำลังต่อใหม่…</p> : null}
      <main>
        {lobby ? (
          <Lobby state={state} me={me} session={session} />
        ) : tab === "deeds" ? (
          <Deeds state={state} me={me} busy={busy} send={session.send} />
        ) : tab === "trade" && me.status === "active" ? (
          <Trade state={state} me={me} busy={busy} send={session.send} done={() => setTab("play")} />
        ) : tab === "all" ? (
          <Everyone state={state} me={me} onLeave={session.leave} />
        ) : (
          <Stage state={state} me={me} session={session} openDeeds={() => setTab("deeds")} />
        )}
      </main>
      {lobby ? null : (
        <nav>
          {tabs.map(([key, label, icon]) => (
            <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => (buzz(8), setTab(key))}>
              {icon}
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
