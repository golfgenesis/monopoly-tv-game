export interface TvSettings {
  /** 0 off, 1 soft, 2 normal, 3 loud. */
  sound: number;
  music: number;
  pace: number;
  /** Overscan compensation: 0.88–1 of the fitted size. */
  zoom: number;
}

const KEY = "siamsetthi.tv.settings";
const DEFAULTS: TvSettings = { sound: 2, music: 2, pace: 1, zoom: 1 };

export function loadSettings(): TvSettings {
  try {
    const saved = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<TvSettings>) };
    // Before 2.1 these were on/off.
    const level = (v: unknown) => (typeof v === "number" ? v : v ? 2 : 0);
    return { ...saved, sound: level(saved.sound), music: level(saved.music) };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(settings: TvSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode */
  }
}
