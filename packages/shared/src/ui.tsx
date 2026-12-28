/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import { GROUPS, currentRent, type GameState, type OwnableTile, type Player } from "@siamsetthi/rules";

const files = import.meta.glob<string>("../art/*.webp", { eager: true, query: "?url", import: "default" });
const ART = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split("/").pop()!.replace(".webp", ""), url]));

// React pieces used by both the TV and the phone. Imported as "@siamsetthi/shared/src/ui"; the server never loads this file.

/** Portrait of a landmark or token, rendered from the same 3D models that stand on the board. */
export function Art({ name, className }: { name: string; className?: string }) {
  const key = name.startsWith("comm-") ? "merit" : name.startsWith("chance-") ? "fortune" : name;
  // The pictures come from the TV. If it drops out mid-download, stay blank and try again until it is back.
  const [tries, setTries] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed) return;
    const again = setTimeout(() => {
      setFailed(false);
      setTries((n) => n + 1);
    }, Math.min(8000, 1000 * 2 ** tries));
    return () => clearTimeout(again);
  }, [failed]);
  if (!ART[key]) return null;
  return <img key={tries} className={`art ${className ?? ""}`} src={ART[key]} alt="" style={failed ? { visibility: "hidden" } : undefined} onError={() => setFailed(true)} />;
}

/** Fetch every picture now (about 600 KB), so none is missing later. */
export function preloadArt() {
  for (const url of Object.values(ART)) new Image().src = url;
}

export const baht = (n: number) => `฿${n.toLocaleString()}`;

/** A cash figure that rolls to its new value and flashes green or red. */
export function Money({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [way, setWay] = useState<"" | "up" | "down">("");
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    setWay(value > from ? "up" : "down");
    const t0 = performance.now();
    let drawn = 0;
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - t0) / 650);
      current.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      // Outlined text is slow to redraw on a TV; twenty times a second still reads as rolling.
      if (t === 1 || now - drawn > 48) {
        drawn = now;
        setShown(current.current);
      }
      if (t < 1) raf = requestAnimationFrame(step);
    });
    const calm = setTimeout(() => setWay(""), 1100);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(calm);
    };
  }, [value]);
  return <em className={`money ${way}`}>{baht(shown)}</em>;
}

export function Face({ player, size = 84 }: { player: Pick<Player, "avatar" | "color">; size?: number }) {
  return (
    <span className="face" style={{ width: size, height: size, ["--c" as string]: player.color }}>
      <Art name={`token-${player.avatar}`} />
    </span>
  );
}

const LEVELS = ["ค่าเช่าที่ดินเปล่า", "บ้าน 1 หลัง", "บ้าน 2 หลัง", "บ้าน 3 หลัง", "บ้าน 4 หลัง", "โรงแรม"];

/** Title deed with the full rent ladder; the row that applies now is lit. */
export function Deed({ tile, state, compact }: { tile: OwnableTile; state: GameState; compact?: boolean }) {
  const group = GROUPS[tile.group];
  const level = state.buildings[tile.id] ?? 0;
  const owned = Boolean(state.ownership[tile.id]);
  const rows: [string, string][] =
    tile.kind === "property"
      ? tile.rent.map((r, i) => [LEVELS[i], baht(r)])
      : tile.kind === "transport"
        ? [1, 2, 3, 4].map((n) => [`ถือ ${n} แห่ง`, baht(tile.rent[n - 1])])
        : [["ถือ 1 แห่ง", `แต้มเต๋า × ${tile.rent[0]}`], ["ถือครบ 2 แห่ง", `แต้มเต๋า × ${tile.rent[1]}`]];
  const active = tile.kind === "property" ? level : tile.rent.indexOf(currentRent(state, tile));
  return (
    <div className={`deed ${compact ? "compact" : ""}`} style={{ ["--c" as string]: group.color }}>
      <div className="pic">
        <Art name={tile.id} />
      </div>
      <div className="info">
        <small>{group.name}</small>
        <strong>{tile.name}</strong>
        <b className="price">{baht(tile.price)}</b>
        {compact ? null : (
          <ul>
            {rows.map(([label, value], i) => (
              <li key={label} className={owned && i === active ? "on" : ""}>
                <span>{label}</span>
                <b>{value}</b>
              </li>
            ))}
          </ul>
        )}
        {tile.kind === "property" && !compact ? <footer>ถือครบสี ค่าเช่าที่ดินเปล่า ×2 · ค่าสร้างหลังละ {baht(tile.houseCost)}</footer> : null}
      </div>
    </div>
  );
}

/** Seconds left, ticking on its own so nothing else re-renders. `skew` = host clock − our clock. */
export function useSecondsLeft(deadline: number | null, skew: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, (deadline - now - skew) / 1000);
}
