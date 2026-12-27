import { useState, type ReactNode } from "react";
import { DoorOpen, Hammer, HelpCircle, LogOut, Minus, Play, Plus, Repeat2, RotateCcw, ScrollText, Settings as Cog } from "lucide-react";
import {
  GROUPS,
  canBuildOn,
  canMortgage,
  canSellOn,
  canTradeTile,
  netWorth,
  ownable,
  ownsGroup,
  unmortgageCost,
  type GameState,
  type OwnableTile,
  type Player
} from "@siamsetthi/rules";
import type { TvSettings } from "../settings";
import { Governor } from "../world/quality";
import { Art, Btn, Face, baht } from "./parts";
import type { PanelName, Send } from "./Table";

function Panel({ title, icon, onClose, children, wide }: { title: string; icon: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="veil" data-scope data-panel>
      <div className={`panel dialog ${wide ? "wide" : ""}`}>
        <h2>
          {icon} {title}
        </h2>
        {children}
        <Btn tone="quiet" className="close" onClick={onClose}>
          ปิด
        </Btn>
      </div>
    </div>
  );
}

const deedsOf = (p: Player) => p.properties.map((id) => ownable(id)).filter((t): t is OwnableTile => t !== null);

/* ---------------------------------- menu ---------------------------------- */

export function MenuPanel({ onClose, open, restart, exit }: { onClose: () => void; open: (p: PanelName) => void; restart: () => void; exit: (() => void) | null }) {
  const [sure, setSure] = useState(false);
  return (
    <Panel title="เมนู" icon={null} onClose={onClose}>
      <div className="stack">
        <Btn tone="go" auto onClick={onClose}>
          <Play fill="currentColor" /> เล่นต่อ
        </Btn>
        <Btn onClick={() => open("assets")}>
          <ScrollText /> ใครมีอะไรบ้าง
        </Btn>
        <Btn onClick={() => open("rules")}>
          <HelpCircle /> วิธีเล่น
        </Btn>
        <Btn onClick={() => open("settings")}>
          <Cog /> ตั้งค่า
        </Btn>
        <Btn tone={sure ? "no" : undefined} onClick={() => (sure ? restart() : setSure(true))}>
          <RotateCcw /> {sure ? "กดอีกครั้งเพื่อเลิกเกมนี้" : "กลับหน้าเริ่มเกม"}
        </Btn>
        {exit ? (
          <Btn onClick={exit}>
            <LogOut /> ออกจากแอป
          </Btn>
        ) : null}
      </div>
    </Panel>
  );
}

export function ResumePanel({ onResume, onNew }: { onResume: () => void; onNew: () => void }) {
  return (
    <div className="veil" data-scope data-panel>
      <div className="panel dialog">
        <h2>มีเกมที่เล่นค้างไว้</h2>
        <p className="lead">เงินและที่ดินของทุกคนยังอยู่ครบ มือถือที่เคยเข้าจะกลับมาเองเมื่อเปิดหน้าเกม</p>
        <div className="stack">
          <Btn tone="go" auto onClick={onResume}>
            <Play fill="currentColor" /> เล่นต่อ
          </Btn>
          <Btn onClick={onNew}>
            <DoorOpen /> เริ่มเกมใหม่
          </Btn>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- settings -------------------------------- */

const PACES: [number, string][] = [[1, "ปกติ"], [1.6, "เร็ว"], [2.6, "เร็วมาก"]];
const LEVELS: [TvSettings["quality"], string][] = [["auto", "อัตโนมัติ"], ["lite", "ประหยัด"], ["balanced", "กลาง"], ["high", "สูง"], ["ultra", "สูงสุด (4K)"]];

export function SettingsPanel({ settings, update, onClose, stats }: { settings: TvSettings; update: (p: Partial<TvSettings>) => void; onClose: () => void; stats: string }) {
  const cycle = <T,>(list: [T, string][], value: T): T => list[(list.findIndex(([v]) => v === value) + 1) % list.length][0];
  const row = (label: string, note: string, control: ReactNode) => (
    <div className="row">
      <p>
        <strong>{label}</strong>
        <small>{note}</small>
      </p>
      {control}
    </div>
  );
  const toggle = (key: "sound" | "music" | "cinematic", auto?: boolean) => (
    <Btn tone={settings[key] ? "go" : undefined} auto={auto} className="switch" onClick={() => update({ [key]: !settings[key] })}>
      {settings[key] ? "เปิด" : "ปิด"}
    </Btn>
  );
  return (
    <Panel title="ตั้งค่า" icon={<Cog />} onClose={onClose}>
      {row("เสียงเอฟเฟกต์", "ลูกเต๋า เหรียญ ตึก", toggle("sound", true))}
      {row("ดนตรี", "วงไทยบรรเลงคลอ", toggle("music"))}
      {row("กล้องเคลื่อนไหว", "ปิดถ้าดูแล้วเวียนหัว", toggle("cinematic"))}
      {row("ความเร็วเกม", "ความเร็วแอนิเมชันและบอท", <Btn onClick={() => update({ pace: cycle(PACES, settings.pace) })}>{PACES.find(([v]) => v === settings.pace)?.[1] ?? "ปกติ"}</Btn>)}
      {row(
        "กราฟิก",
        stats,
        <Btn
          onClick={() => {
            Governor.reset();
            update({ quality: cycle(LEVELS, settings.quality) });
          }}
        >
          {LEVELS.find(([v]) => v === settings.quality)?.[1]}
        </Btn>
      )}
      {row(
        "ขนาดภาพ",
        "ลดลงถ้าขอบจอทีวีตัดภาพ",
        <div className="stepper">
          <Btn disabled={settings.zoom <= 0.88} onClick={() => update({ zoom: Math.round((settings.zoom - 0.01) * 100) / 100 })}>
            <Minus />
          </Btn>
          <b>{Math.round(settings.zoom * 100)}%</b>
          <Btn disabled={settings.zoom >= 1} onClick={() => update({ zoom: Math.round((settings.zoom + 0.01) * 100) / 100 })}>
            <Plus />
          </Btn>
        </div>
      )}
    </Panel>
  );
}

/* ---------------------------------- rules --------------------------------- */

const RULES: [string, string, string][] = [
  ["go", "ทอยแล้วเดิน", "ผลัดกันทอยเต๋าสองลูก ผ่านช่องเงินเดือนรับ ฿2,000 ทอยได้แต้มคู่ได้ทอยอีก แต่คู่สามครั้งติดโดนจับเข้าคุก"],
  ["sampheng", "ซื้อที่ดิน", "ตกช่องว่างจะซื้อหรือปล่อยประมูลก็ได้ ถ้าปล่อย ทุกคนแย่งราคากัน"],
  ["yaowarat", "เก็บค่าเช่า", "ใครตกช่องของเราต้องจ่าย ถือครบทั้งสีค่าเช่าคูณสอง"],
  ["sathorn", "สร้างตึก", "ถือครบสีแล้วสร้างบ้านได้ ครบ 4 หลังอัปเป็นโรงแรม ค่าเช่าพุ่งถึง 95 เท่า"],
  ["fortune", "ดวงกับงานบุญ", "เปิดการ์ดลุ้นรับโชคหรือเจอเคราะห์"],
  ["merit", "แลกเปลี่ยน จำนอง", "ขาดที่ดินอีกใบจะครบสี ยื่นข้อเสนอกับเจ้าของได้เลย เงินขาดมือก็จำนองได้"]
];

export function RulesPanel({ onClose, maxRounds }: { onClose: () => void; maxRounds: number }) {
  return (
    <Panel title="วิธีเล่น" icon={<HelpCircle />} onClose={onClose} wide>
      <ul className="rules">
        {RULES.map(([art, title, body]) => (
          <li key={title}>
            <Art name={art} />
            <p>
              <strong>{title}</strong>
              {body}
            </p>
          </li>
        ))}
      </ul>
      <p className="lead">
        จ่ายหนี้ไม่ไหวคือล้มละลาย {maxRounds ? `ครบ ${maxRounds} รอบแล้วใครมีทรัพย์สินรวมมากที่สุดชนะ` : "เหลือคนสุดท้ายคือผู้ชนะ"}
      </p>
    </Panel>
  );
}

/* --------------------------------- assets --------------------------------- */

export function AssetsPanel({ state, onClose }: { state: GameState; onClose: () => void }) {
  return (
    <Panel title="ใครมีอะไรบ้าง" icon={<ScrollText />} onClose={onClose} wide>
      <div className="assets" data-count={state.players.length}>
        {state.players.map((p) => (
          <section key={p.id} style={{ ["--c" as string]: p.color }}>
            <header>
              <Face player={p} size={60} />
              <p>
                <strong>{p.name}</strong>
                <small>รวม {baht(netWorth(state, p))}</small>
              </p>
            </header>
            <ul>
              {deedsOf(p).map((t) => (
                <li key={t.id} className={state.mortgaged[t.id] ? "off" : ""} style={{ ["--g" as string]: GROUPS[t.group].color }}>
                  {t.name}
                  <b>{state.mortgaged[t.id] ? "จำนอง" : state.buildings[t.id] === 5 ? "โรงแรม" : state.buildings[t.id] ? `บ้าน ${state.buildings[t.id]}` : ""}</b>
                </li>
              ))}
              {p.properties.length === 0 ? <li className="none">ยังไม่มีที่ดิน</li> : null}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}

/* ------------------------- managing deeds by remote ----------------------- */

export function ManagePanel({ state, me, send, onClose }: { state: GameState; me: Player; send: Send; onClose: () => void }) {
  const playerId = me.id;
  const deeds = deedsOf(me).sort((a, b) => a.price - b.price);
  return (
    <Panel title={`ทรัพย์สินของ ${me.name} · เงินสด ${baht(me.money)}`} icon={<Hammer />} onClose={onClose} wide>
      <ul className="manage">
        {deeds.map((t) => {
          const level = state.buildings[t.id] ?? 0;
          const mortgaged = Boolean(state.mortgaged[t.id]);
          const whole = ownsGroup(state, playerId, t.group);
          return (
            <li key={t.id} style={{ ["--g" as string]: GROUPS[t.group].color }}>
              <Art name={t.id} />
              <p>
                <strong>{t.name}</strong>
                <small>{mortgaged ? "จำนองอยู่ ไม่ได้ค่าเช่า" : level === 5 ? "โรงแรม" : level ? `บ้าน ${level} หลัง` : t.kind !== "property" ? GROUPS[t.group].name : whole ? "ครบสี สร้างได้" : "ยังไม่ครบสี"}</small>
              </p>
              {t.kind === "property" && whole && !mortgaged ? (
                <Btn disabled={!canBuildOn(state, me, t)} onClick={() => send(playerId, { type: "buildHouse", playerId, tileId: t.id })}>
                  สร้าง {baht(t.houseCost)}
                </Btn>
              ) : null}
              {level > 0 ? (
                <Btn disabled={!canSellOn(state, me, t)} onClick={() => send(playerId, { type: "sellHouse", playerId, tileId: t.id })}>
                  ขายคืน +{baht(Math.round(t.houseCost / 2))}
                </Btn>
              ) : mortgaged ? (
                <Btn disabled={me.money < unmortgageCost(t)} onClick={() => send(playerId, { type: "unmortgage", playerId, tileId: t.id })}>
                  ไถ่ถอน {baht(unmortgageCost(t))}
                </Btn>
              ) : (
                <Btn disabled={!canMortgage(state, me, t)} onClick={() => send(playerId, { type: "mortgage", playerId, tileId: t.id })}>
                  จำนอง +{baht(t.mortgage)}
                </Btn>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function CashStep({ value, max, set }: { value: number; max: number; set: (n: number) => void }) {
  return (
    <div className="stepper">
      <Btn disabled={value <= 0} onClick={() => set(Math.max(0, value - 100))}>
        <Minus />
      </Btn>
      <b>{baht(value)}</b>
      <Btn disabled={value >= max} onClick={() => set(Math.min(max, value + 100))}>
        <Plus />
      </Btn>
      <Btn disabled={value >= max} onClick={() => set(Math.min(max, value + 1000))}>
        +฿1,000
      </Btn>
    </div>
  );
}

export function TradePanel({ state, me, send, onClose }: { state: GameState; me: Player; send: Send; onClose: () => void }) {
  const others = state.players.filter((p) => p.id !== me.id && p.status === "active");
  const [toId, setTo] = useState(others[0]?.id ?? "");
  const [give, setGive] = useState<string[]>([]);
  const [want, setWant] = useState<string[]>([]);
  const [giveCash, setGiveCash] = useState(0);
  const [wantCash, setWantCash] = useState(0);
  const other = others.find((p) => p.id === toId);
  if (!other) return null;
  const flip = (list: string[], set: (l: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const column = (title: string, p: Player, list: string[], set: (l: string[]) => void, cash: number, setCash: (n: number) => void) => (
    <section style={{ ["--c" as string]: p.color }}>
      <h3>
        <Face player={p} size={48} /> {title}
      </h3>
      <div className="chips">
        {deedsOf(p).map((t) => (
          <button
            key={t.id}
            type="button"
            className={`chip ${list.includes(t.id) ? "on" : ""}`}
            disabled={!canTradeTile(state, t.id)}
            style={{ ["--g" as string]: GROUPS[t.group].color }}
            onClick={() => flip(list, set, t.id)}
          >
            {t.name}
          </button>
        ))}
        {p.properties.length === 0 ? <p className="none">ไม่มีที่ดิน</p> : null}
      </div>
      <CashStep value={cash} max={p.money} set={setCash} />
    </section>
  );
  const empty = !give.length && !want.length && !giveCash && !wantCash;
  return (
    <Panel title="ยื่นข้อเสนอแลกเปลี่ยน" icon={<Repeat2 />} onClose={onClose} wide>
      <div className="partners">
        {others.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`chip who ${p.id === toId ? "on" : ""}`}
            data-autofocus={i === 0 ? "" : undefined}
            style={{ ["--g" as string]: p.color }}
            onClick={() => {
              setTo(p.id);
              setWant([]);
              setWantCash(0);
            }}
          >
            <Face player={p} size={48} /> {p.name}
          </button>
        ))}
      </div>
      <div className="deal">
        {column("คุณให้", me, give, setGive, giveCash, setGiveCash)}
        {column(`ขอจาก ${other.name}`, other, want, setWant, wantCash, setWantCash)}
      </div>
      <Btn
        tone="go"
        disabled={empty}
        onClick={() => {
          send(me.id, { type: "proposeTrade", playerId: me.id, toId, offerProps: give, offerCash: giveCash, requestProps: want, requestCash: wantCash });
          onClose();
        }}
      >
        ส่งข้อเสนอให้ {other.name}
      </Btn>
    </Panel>
  );
}
