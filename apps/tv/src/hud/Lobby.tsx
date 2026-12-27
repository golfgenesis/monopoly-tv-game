import { useState } from "react";
import { Bot, Clock3, Gamepad2, HelpCircle, Play, Settings, Smartphone, UserPlus } from "lucide-react";
import type { GameState } from "@siamsetthi/rules";
import { CHARACTERS, MAX_PLAYERS, type Character } from "@siamsetthi/shared";
import { Art, Btn } from "./parts";

const LENGTHS = [
  { rounds: 10, label: "10 รอบ", note: "สั้น" },
  { rounds: 20, label: "20 รอบ", note: "กำลังดี" },
  { rounds: 40, label: "40 รอบ", note: "ยาว" },
  { rounds: 0, label: "จนเหลือคนเดียว", note: "มาราธอน" }
];

export interface LobbyActions {
  start(): void;
  addBot(): void;
  addLocal(c: Character): void;
  remove(playerId: string): void;
  rounds(n: number): void;
  open(panel: "settings" | "rules"): void;
}

export function Lobby({ state, qr, joinUrl, connected, act }: { state: GameState; qr: string; joinUrl: string; connected: boolean; act: LobbyActions }) {
  const [picking, setPicking] = useState<null | "join" | "quick">(null);
  const { players } = state;
  const full = players.length >= MAX_PLAYERS;
  const length = LENGTHS.find((l) => l.rounds === state.maxRounds) ?? LENGTHS[1];
  const nextLength = LENGTHS[(LENGTHS.indexOf(length) + 1) % LENGTHS.length];
  const taken = new Set(players.map((p) => p.avatar));

  const pick = (c: Character) => {
    const mode = picking;
    setPicking(null);
    act.addLocal(c);
    if (mode !== "quick") return;
    for (let i = 0; i < 3; i += 1) act.addBot();
    act.start();
  };

  return (
    <div className="lobby" data-scope>
      <aside className="start">
        <h1>
          เศรษฐี<b>สยาม</b>
        </h1>
        <p>ซื้อที่ดิน สร้างตึก เก็บค่าเช่า ใครรวยที่สุดในกรุงเทพฯ คนนั้นชนะ</p>
        <nav>
          {players.length === 0 ? (
            <Btn tone="go" auto className="main" onClick={() => setPicking("quick")}>
              <Play fill="currentColor" /> เล่นเลย
              <small>คุณกับบอท 3 คน</small>
            </Btn>
          ) : (
            <Btn tone="go" auto className="main" disabled={players.length < 2 || !connected} onClick={act.start}>
              <Play fill="currentColor" /> เริ่มเกม
              <small>{players.length < 2 ? "ต้องมีอย่างน้อย 2 คน" : `${players.length} คนพร้อมแล้ว`}</small>
            </Btn>
          )}
          <Btn disabled={full} onClick={() => setPicking("join")}>
            <Gamepad2 /> เพิ่มคนเล่นด้วยรีโมท
          </Btn>
          <Btn disabled={full} onClick={act.addBot}>
            <Bot /> เพิ่มบอท
          </Btn>
          <Btn onClick={() => act.rounds(nextLength.rounds)}>
            <Clock3 /> {length.label}
            <small>{length.note}</small>
          </Btn>
          <div className="pair">
            <Btn onClick={() => act.open("rules")}>
              <HelpCircle /> วิธีเล่น
            </Btn>
            <Btn onClick={() => act.open("settings")}>
              <Settings /> ตั้งค่า
            </Btn>
          </div>
        </nav>
      </aside>

      <section className={`join ${joinUrl ? "" : "nonet"}`}>
        {joinUrl ? (
          <>
            {qr ? <img className="qr" src={qr} alt="" /> : <div className="qr" />}
            <div>
              <h2>สแกนเล่นด้วยมือถือ</h2>
              <p>ต่อ Wi-Fi เดียวกับทีวีก่อน</p>
              <div className="code">
                <small>รหัสห้อง</small>
                <b>{state.roomCode}</b>
              </div>
              <p className="url">{joinUrl.replace(/^https?:\/\//, "").replace(/\/?\?.*$/, "")}</p>
            </div>
          </>
        ) : (
          <p>
            <Smartphone size={44} /> ทีวียังไม่ได้ต่อเครือข่าย ต่อ Wi-Fi แล้ว QR จะขึ้นตรงนี้ ระหว่างนี้เล่นด้วยรีโมทได้เลย
          </p>
        )}
      </section>

      <ol className="seats">
        {Array.from({ length: MAX_PLAYERS }).map((_, i) => {
          const p = players[i];
          return (
            <li key={p?.id ?? `empty-${i}`}>
              {p ? (
                <button type="button" className="seat" style={{ ["--c" as string]: p.color }} onClick={() => act.remove(p.id)}>
                  <span className="stand">
                    <Art name={`token-${p.avatar}`} />
                  </span>
                  <strong>{p.name}</strong>
                  <small className="how">{p.isBot ? "บอท" : p.isLocal ? "รีโมท" : p.online ? "มือถือ" : "หลุดการเชื่อมต่อ"}</small>
                  <small className="out">กดเพื่อเอาออก</small>
                </button>
              ) : (
                <div className="seat empty">
                  <UserPlus size={40} />
                  <small>ที่ว่าง</small>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {picking ? (
        <div className="veil" data-scope data-panel>
          <div className="sheet picker">
            <h2>เลือกตัวหมากของคุณ</h2>
            <div className="grid">
              {CHARACTERS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="pick"
                  disabled={taken.has(c.key)}
                  style={{ ["--c" as string]: c.color }}
                  data-autofocus={CHARACTERS.find((x) => !taken.has(x.key)) === c ? "" : undefined}
                  onClick={() => pick(c)}
                >
                  <Art name={`token-${c.key}`} />
                  <strong>{c.name}</strong>
                </button>
              ))}
            </div>
            <Btn tone="quiet" onClick={() => setPicking(null)}>
              ยกเลิก
            </Btn>
          </div>
        </div>
      ) : null}
    </div>
  );
}
