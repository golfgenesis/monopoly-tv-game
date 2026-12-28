import { useState } from "react";
import { Plus } from "lucide-react";
import type { GameState } from "@siamsetthi/rules";
import { CHARACTERS, MAX_PLAYERS, type Character } from "@siamsetthi/shared";
import { Art, Btn, Logo, Plaque } from "./parts";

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
        <Logo />
        <p>ซื้อที่ดิน สร้างตึก เก็บค่าเช่า ใครรวยที่สุดชนะ!</p>
        <nav>
          {players.length === 0 ? (
            <Btn tone="go" icon="dice" auto className="main" onClick={() => setPicking("quick")}>
              เล่นเลย
              <small>คุณกับบอท 3 คน</small>
            </Btn>
          ) : (
            <Btn tone="go" icon="dice" auto className="main" disabled={players.length < 2 || !connected} onClick={act.start}>
              เริ่มเกม
              <small>{players.length < 2 ? "ต้องมี 2 คน" : `${players.length} คนพร้อม`}</small>
            </Btn>
          )}
          <Btn icon="remote" disabled={full} onClick={() => setPicking("join")}>
            เพิ่มคนเล่นด้วยรีโมท
          </Btn>
          <Btn icon="robot" disabled={full} onClick={act.addBot}>
            เพิ่มบอท
          </Btn>
          <Btn icon="clock" onClick={() => act.rounds(nextLength.rounds)}>
            {length.label}
            <small>{length.note}</small>
          </Btn>
          <div className="pair">
            <Btn icon="book" onClick={() => act.open("rules")}>
              วิธีเล่น
            </Btn>
            <Btn icon="gear" onClick={() => act.open("settings")}>
              ตั้งค่า
            </Btn>
          </div>
        </nav>
      </aside>

      <section className={`join ${joinUrl ? "" : "nonet"}`}>
        <Plaque icon="phone">{joinUrl ? "สแกนเล่นด้วยมือถือ" : "เล่นด้วยมือถือ"}</Plaque>
        {joinUrl ? (
          <>
            {qr ? <img className="qr" src={qr} alt="" /> : <div className="qr" />}
            <div>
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
            ทีวียังไม่ได้ต่อเครือข่าย
            <br />
            ต่อ Wi-Fi แล้ว QR จะขึ้นตรงนี้ หรือใช้รีโมทเล่นได้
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
                  <Art name={`token-${p.avatar}`} />
                  <span>
                    <strong>{p.name}</strong>
                    <small className="how">{p.isBot ? "บอท" : p.isLocal ? "รีโมท" : p.online ? "มือถือ" : "หลุดการเชื่อมต่อ"}</small>
                    <small className="out">กดเพื่อเอาออก</small>
                  </span>
                </button>
              ) : (
                <div className="seat empty">
                  <Plus size={64} strokeWidth={3.4} />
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
            <Plaque>เลือกตัวหมากของคุณ</Plaque>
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
