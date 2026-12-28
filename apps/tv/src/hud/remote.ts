import { useEffect, useRef } from "react";
import { sound } from "../audio";

/**
 * TV-remote navigation. Arrow keys move focus to the nearest button in that
 * direction, within the topmost `[data-scope]` (so an open dialog traps focus).
 * A button marked `data-autofocus` grabs focus the moment it appears — that is
 * how "roll the dice" is always one press away on your turn.
 */
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const BACK = new Set(["Escape", "Backspace", "GoBack", "BrowserBack"]);

function buttons(): HTMLButtonElement[] {
  const scopes = document.querySelectorAll<HTMLElement>("[data-scope]");
  const scope = scopes[scopes.length - 1];
  return scope ? [...scope.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter((b) => b.offsetParent !== null) : [];
}

function nearest(from: DOMRect, [dx, dy]: [number, number], list: HTMLButtonElement[]): HTMLButtonElement | null {
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  let best: HTMLButtonElement | null = null;
  let bestScore = Infinity;
  for (const button of list) {
    const r = button.getBoundingClientRect();
    const forward = (r.left + r.width / 2 - cx) * dx + (r.top + r.height / 2 - cy) * dy;
    if (forward < 4) continue;
    // Sideways distance only counts beyond the overlap, so rows and columns feel straight.
    const [lo, hi, a, b] = dx ? [from.top, from.bottom, r.top, r.bottom] : [from.left, from.right, r.left, r.right];
    const aside = Math.max(0, a - hi, lo - b);
    const score = forward + aside * 3 + Math.abs(dx ? r.top + r.height / 2 - cy : r.left + r.width / 2 - cx) * 0.3;
    if (score < bestScore) [best, bestScore] = [button, score];
  }
  return best;
}

export function useRemote(onBack: () => boolean): void {
  const back = useRef(onBack);
  back.current = onBack;

  useEffect(() => {
    const seen = new WeakSet<Element>();
    let queued = 0;
    const settle = () => {
      queued = 0;
      const list = buttons();
      const wanted = list.find((b) => b.dataset.autofocus !== undefined && !seen.has(b));
      for (const b of list) if (b.dataset.autofocus !== undefined) seen.add(b);
      const active = document.activeElement as HTMLButtonElement;
      if (wanted) wanted.focus({ preventScroll: false });
      else if (!list.includes(active)) {
        // Nothing to press at the table while others play: leave the menu key unlit.
        const next = list.find((b) => b.dataset.autofocus !== undefined) ?? (list[0]?.closest("[data-panel], .lobby") ? list[0] : null);
        if (next) next.focus();
        else active?.blur?.();
      }
    };
    const observer = new MutationObserver(() => {
      queued ||= requestAnimationFrame(settle);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    settle();

    const onKey = (e: KeyboardEvent) => {
      sound.unlock();
      document.documentElement.dataset.remote = "on";
      const direction = ARROWS[e.key];
      if (direction) {
        e.preventDefault();
        const list = buttons();
        const active = document.activeElement;
        const next = active && list.includes(active as HTMLButtonElement) ? nearest(active.getBoundingClientRect(), direction, list) : list[0];
        if (!next) return;
        next.focus();
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
        sound.play("focus");
      } else if (e.key === "Enter" && e.repeat) {
        e.preventDefault(); // a held OK button must not buy the whole street
      } else if (BACK.has(e.key)) {
        if (back.current()) e.preventDefault();
      }
    };
    const onPointer = () => sound.unlock();
    const onClick = (e: MouseEvent) => {
      const button = (e.target as Element).closest("button");
      if (button) sound.play(button.matches(".quiet, .no") ? "back" : "select");
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("click", onClick);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("click", onClick);
    };
  }, []);
}
