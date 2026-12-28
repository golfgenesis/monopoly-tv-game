import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Art } from "@siamsetthi/shared/src/ui";

export { Art, Deed, Face, Money, baht, useSecondsLeft } from "@siamsetthi/shared/src/ui";

export type Icon = "dice" | "coins" | "hammer" | "house" | "gavel" | "key" | "ticket" | "trophy" | "robot" | "remote" | "phone" | "clock" | "gear" | "book" | "swap" | "crown" | "flag" | "door";

export function Btn({
  children,
  tone,
  auto,
  icon,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "go" | "no" | "quiet"; auto?: boolean; icon?: Icon; children: ReactNode }) {
  return (
    <button type="button" className={`btn ${tone ?? ""} ${icon ? "iconic" : ""} ${className ?? ""}`} data-autofocus={auto ? "" : undefined} {...rest}>
      <span>
        {icon ? <Art name={`icon-${icon}`} /> : null}
        {children}
      </span>
    </button>
  );
}

/** Light turning slowly behind something worth looking at. */
export function Rays() {
  return <Art name="rays" className="rays" />;
}

export function Logo() {
  return (
    <h1 className="logo">
      <span>เศรษฐี</span>
      <b>สยาม</b>
    </h1>
  );
}

/** A panel's name on a plaque that sits across its top edge. */
export function Plaque({ icon, children }: { icon?: Icon; children: ReactNode }) {
  return (
    <h2 className="plaque">
      {icon ? <Art name={`icon-${icon}`} /> : null}
      <span>{children}</span>
    </h2>
  );
}

/** Every change of a number, as a list of amounts that float away. */
export function useFloats(value: number): { id: number; by: number }[] {
  const [list, setList] = useState<{ id: number; by: number }[]>([]);
  const last = useRef(value);
  const count = useRef(0);
  useEffect(() => {
    const by = value - last.current;
    last.current = value;
    if (!by) return;
    const id = (count.current += 1);
    setList((l) => [...l.slice(-2), { id, by }]);
    const gone = setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 1700);
    return () => clearTimeout(gone);
  }, [value]);
  return list;
}

/** Counts up from zero, for the final scores. */
export function CountUp({ to, delay, ms = 1100 }: { to: number; delay: number; ms?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    let drawn = 0;
    const t0 = performance.now() + delay;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      if (t === 1 || now - drawn > 48) {
        drawn = now;
        setShown(Math.round(to * (1 - (1 - t) ** 3)));
      }
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>฿{shown.toLocaleString()}</>;
}
