import { Mixer, type Hit } from "@siamsetthi/shared/src/audio";

// The TV makes the big noises. The phone only answers its own player, so it ships just these.
const files = import.meta.glob<string>("../../../packages/shared/sound/{select,back,error,join,your,shake,cash,spend,hurry,win,bust}.mp3", { eager: true, query: "?url", import: "default" });
const sounds = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split("/").pop()!.replace(".mp3", ""), url]));
const KEY = "siamsetthi.phone.sound";

class PhoneSound {
  private mixer = new Mixer({ sounds });
  on = true;

  constructor() {
    try {
      this.on = localStorage.getItem(KEY) !== "off";
    } catch {
      /* private mode */
    }
    this.apply();
    // Browsers only allow sound after a tap, and stop it again when the phone locks.
    for (const kind of ["pointerup", "keydown"]) window.addEventListener(kind, () => this.on && this.mixer.unlock(), { capture: true });
    // Every button answers at once, wherever it is on the page.
    window.addEventListener("click", (e) => {
      const button = (e.target as Element).closest?.("button");
      if (button && !button.dataset.quiet) this.play(button.matches(".no, .quiet") ? "back" : "select");
    });
    document.addEventListener("visibilitychange", () => document.hidden && this.mixer.suspend());
  }

  toggle(): boolean {
    this.on = !this.on;
    try {
      localStorage.setItem(KEY, this.on ? "on" : "off");
    } catch {
      /* private mode */
    }
    this.apply();
    return this.on;
  }

  play(name: string, hit?: Hit): void {
    this.mixer.play(name, hit);
  }

  private apply(): void {
    this.mixer.setLevels(this.on ? 0.7 : 0, 0);
  }
}

export const sound = new PhoneSound();
