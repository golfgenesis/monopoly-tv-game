import type { QualityName } from "./world/quality";

export interface TvSettings {
  sound: boolean;
  music: boolean;
  /** Moving camera and shake. Off = one steady view of the board. */
  cinematic: boolean;
  pace: number;
  quality: QualityName | "auto";
  /** Overscan compensation: 0.88–1 of the fitted size. */
  zoom: number;
}

const KEY = "siamsetthi.tv.settings";
const DEFAULTS: TvSettings = { sound: true, music: true, cinematic: true, pace: 1, quality: "auto", zoom: 1 };

export function loadSettings(): TvSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<TvSettings>) };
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
