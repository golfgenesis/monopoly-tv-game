import { Mixer, type Hit } from "@siamsetthi/shared/src/audio";

const files = import.meta.glob<string>("../../../packages/shared/sound/*.mp3", { eager: true, query: "?url", import: "default" });
const sounds: Record<string, string> = {};
const music: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) {
  const name = path.split("/").pop()!.replace(".mp3", "");
  if (name.startsWith("music-")) music[name.slice(6)] = url;
  else sounds[name] = url;
}

export type Mood = "lobby" | "play" | "tense" | "off";
/** Settings go from 0 (off) to 3 (loud). */
const EFFECTS = [0, 0.5, 1, 1.6];
const MUSIC = [0, 0.16, 0.34, 0.6];

/** Big moments: seconds the music steps aside, so they land. */
const DIPS: Record<string, number> = {
  start: 3.4, win: 8, monopoly: 3.2, last: 3, bust: 2.6, hotel: 2.4, auction: 1.6, siren: 1.8, buy: 1.3, doubles: 1.2, deal: 1.4, good: 1.3, bad: 1.8, rent: 1.2, slam: 0.8, free: 1.2, roll: 1.4
};

class Sound {
  private mixer = new Mixer({ sounds, music, ahead: ["play", "tense"], sampleRate: 32000 });
  private mood: Mood = "off";

  unlock(): void {
    this.mixer.unlock();
  }
  suspend(): void {
    this.mixer.suspend();
  }
  set({ sound, music }: { sound: number; music: number }): void {
    this.mixer.setLevels(EFFECTS[sound] ?? 1, MUSIC[music] ?? MUSIC[2]);
  }

  /** `hurry` = the last rounds: the same tune, faster and higher. */
  setMood(mood: Mood, hurry = false): void {
    this.mixer.playMusic(mood, hurry && mood === "play" ? 1.07 : 1);
    if (mood === "play" && this.mood === "lobby") setTimeout(() => this.mood === "lobby" || this.mixer.forget("lobby"), 3000);
    this.mood = mood;
  }

  play(name: string, hit?: Hit): void {
    this.mixer.play(name, hit);
    if (DIPS[name]) this.mixer.dip(DIPS[name] + (hit?.delay ?? 0));
  }

  /** For tests: is anything actually able to come out? */
  get state(): string {
    return this.mixer.state;
  }
}

export const sound = new Sound();
