import type { Cue } from "./world/world";

/**
 * Every sound is synthesised — no files to load. Effects sit on top of a small
 * generative Thai ensemble (ranat, ching, drum, drone) that never quite repeats.
 */
export type Mood = "lobby" | "play" | "tense" | "off";

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private band!: GainNode;
  private room!: ConvolverNode;
  private noise!: AudioBuffer;
  private sfxOn = true;
  private musicOn = true;
  private mood: Mood = "lobby";
  private timer = 0;
  private beat = 0;
  private nextAt = 0;
  private degree = 5;

  /** Browsers only allow audio after a key press or tap; the TV app allows it at once. */
  unlock(): void {
    if (!this.ctx) this.build();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  set(o: { sound: boolean; music: boolean }): void {
    this.sfxOn = o.sound;
    this.musicOn = o.music;
    this.applyLevels();
  }

  setMood(mood: Mood): void {
    this.mood = mood;
    this.applyLevels();
  }

  private applyLevels(): void {
    if (!this.ctx) return;
    const level = !this.musicOn || this.mood === "off" ? 0 : this.mood === "lobby" ? 0.34 : 0.2;
    this.band.gain.setTargetAtTime(level, this.ctx.currentTime, 0.5);
  }

  private build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = (this.ctx = new Ctor());
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(squash).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.band = ctx.createGain();
    this.band.gain.value = 0;
    this.band.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const white = this.noise.getChannelData(0);
    for (let i = 0; i < white.length; i += 1) white[i] = Math.random() * 2 - 1;
    // a small wooden room
    const tail = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) {
      const data = tail.getChannelData(c);
      for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.24;
    this.room.connect(wet).connect(this.master);
    this.sfx.connect(this.room);
    this.band.connect(this.room);

    this.applyLevels();
    this.nextAt = ctx.currentTime + 0.3;
    this.timer = window.setInterval(() => this.schedule(), 180);
  }

  /* --------------------------------- voices ------------------------------- */

  private tone(freq: number, at: number, dur: number, type: OscillatorType, gain: number, o: { to?: number; bus?: AudioNode; attack?: number } = {}): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + dur);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + (o.attack ?? 0.006));
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(o.bus ?? this.sfx);
    osc.start(at);
    osc.stop(at + dur + 0.03);
  }

  private hiss(at: number, dur: number, gain: number, freq: number, o: { to?: number; q?: number; type?: BiquadFilterType; bus?: AudioNode } = {}): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type ?? "bandpass";
    filter.Q.value = o.q ?? 1.2;
    filter.frequency.setValueAtTime(freq, at);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(env).connect(o.bus ?? this.sfx);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.03);
  }

  /** Ranat bar: a sine with one bright, quickly dying overtone and a mallet click. */
  private ranat(freq: number, at: number, gain: number, bus: AudioNode): void {
    this.tone(freq, at, 0.55, "sine", gain, { bus, attack: 0.003 });
    this.tone(freq * 3.93, at, 0.09, "sine", gain * 0.4, { bus, attack: 0.002 });
    this.hiss(at, 0.018, gain * 0.35, 2600, { bus });
  }

  private bell(freq: number, at: number, gain: number, dur = 0.7, bus?: AudioNode): void {
    this.tone(freq, at, dur, "sine", gain, { bus });
    this.tone(freq * 2.76, at, dur * 0.6, "sine", gain * 0.45, { bus });
    this.tone(freq * 5.4, at, dur * 0.3, "sine", gain * 0.2, { bus });
  }

  private boom(at: number, gain: number, freq = 120): void {
    this.tone(freq, at, 0.42, "sine", gain, { to: 38 });
    this.hiss(at, 0.13, gain * 0.5, 420, { type: "lowpass", to: 110 });
  }

  /* ---------------------------------- cues -------------------------------- */

  play(cue: Cue | "focus" | "select" | "tick" | "join", strength = 1): void {
    if (!this.sfxOn || !this.ctx || this.ctx.state !== "running") return;
    const t = this.ctx.currentTime + 0.005;
    const s = Math.max(0.05, Math.min(1, strength));
    switch (cue) {
      case "dice":
        this.hiss(t, 0.05, 0.6 * s, 2100 + Math.random() * 900, { q: 2.4 });
        this.tone(230 + Math.random() * 90, t, 0.07, "triangle", 0.5 * s, { to: 120 });
        return;
      case "hop":
        return this.ranat(thai(4 + Math.round(s * 9)), t, 0.2, this.sfx);
      case "land":
        this.boom(t, 0.4, 150);
        return;
      case "coin":
        this.bell(1850 + Math.random() * 500, t, 0.11 * s, 0.35);
        this.bell(2600 + Math.random() * 500, t + 0.05, 0.08 * s, 0.3);
        return;
      case "coinOut":
        this.hiss(t, 0.3, 0.14, 1500, { to: 420 });
        return this.tone(420, t, 0.28, "triangle", 0.18, { to: 230 });
      case "buy":
        [0, 2, 4, 7].forEach((d, i) => this.ranat(thai(7 + d), t + i * 0.07, 0.24, this.sfx));
        this.bell(1760, t + 0.3, 0.14, 1);
        return this.boom(t, 0.4);
      case "build":
        this.boom(t, 0.55 + s * 0.35, 170);
        this.hiss(t, 0.24, 0.35 * s, 900, { to: 240 });
        if (s === 1) [0, 2, 4, 7, 9].forEach((d, i) => this.bell(thai(9 + d), t + 0.12 + i * 0.07, 0.13, 0.6));
        return;
      case "card":
        this.hiss(t, 0.22, 0.24, 700, { to: 4200 });
        return [4, 7, 9, 11].forEach((d, i) => this.bell(thai(7 + d), t + 0.14 + i * 0.06, 0.11, 0.7));
      case "jail":
        for (let i = 0; i < 3; i += 1) {
          this.tone(740, t + i * 0.34, 0.17, "square", 0.075 * s);
          this.tone(560, t + 0.17 + i * 0.34, 0.17, "square", 0.075 * s);
        }
        return;
      case "stamp":
        this.boom(t, 0.6, 200);
        return this.bell(310, t, 0.14, 0.5);
      case "free":
        return [0, 2, 4, 7].forEach((d, i) => this.bell(thai(8 + d), t + i * 0.08, 0.15, 0.6));
      case "gavel":
        for (const d of [0, 0.19]) {
          this.hiss(t + d, 0.06, 0.55, 900, { q: 1 });
          this.tone(330, t + d, 0.11, "triangle", 0.5, { to: 160 });
        }
        return;
      case "bid":
        return this.ranat(thai(11), t, 0.24, this.sfx), this.ranat(thai(13), t + 0.07, 0.2, this.sfx);
      case "whoosh":
        return this.hiss(t, 0.6 * s + 0.2, 0.3 * s, 300, { to: 2600, q: 0.8 });
      case "turn":
        this.ranat(thai(7), t, 0.22, this.sfx);
        return this.ranat(thai(11), t + 0.1, 0.22, this.sfx);
      case "bust":
        this.boom(t + 0.5, 0.95, 220);
        this.hiss(t + 0.5, 0.8, 0.55, 1200, { to: 130, type: "lowpass" });
        return [7, 5, 4, 2, 0].forEach((d, i) => this.tone(thai(d), t + i * 0.13, 0.32, "sawtooth", 0.12));
      case "win":
        [0, 2, 4, 7, 9, 11, 14].forEach((d, i) => {
          this.ranat(thai(7 + d), t + i * 0.1, 0.27, this.sfx);
          this.bell(thai(14 + d), t + 0.7 + i * 0.05, 0.09, 1.2);
        });
        return this.boom(t + 0.7, 0.75);
      case "firework":
        this.hiss(t, 0.5, 0.18 * s, 500, { to: 90, type: "lowpass" });
        this.boom(t, 0.34 * s, 90);
        return this.hiss(t + 0.12, 0.6, 0.06 * s, 5200, { q: 0.6 });
      case "start":
        [0, 4, 7, 11].forEach((d, i) => this.ranat(thai(4 + d), t + i * 0.11, 0.3, this.sfx));
        this.bell(880, t + 0.44, 0.24, 2);
        return this.boom(t + 0.44, 0.85, 110);
      case "join":
        this.ranat(thai(9), t, 0.24, this.sfx);
        return this.ranat(thai(14), t + 0.09, 0.24, this.sfx);
      case "focus":
        return this.tone(920, t, 0.045, "sine", 0.05);
      case "select":
        return this.ranat(thai(11), t, 0.17, this.sfx);
      case "tick":
        return this.hiss(t, 0.03, 0.3, 3200, { q: 5 });
    }
  }

  /* --------------------------------- music -------------------------------- */

  private schedule(): void {
    const ctx = this.ctx!;
    if (ctx.state !== "running") return;
    if (this.nextAt < ctx.currentTime - 1) this.nextAt = ctx.currentTime + 0.1; // resumed from the background
    const step = this.mood === "tense" ? 0.15 : this.mood === "lobby" ? 0.235 : 0.2; // sixteenths
    while (this.nextAt < ctx.currentTime + 0.5) {
      if (this.musicOn && this.mood !== "off") this.sixteenth(this.beat, this.nextAt);
      this.beat = (this.beat + 1) % 256;
      this.nextAt += step;
    }
  }

  private sixteenth(n: number, at: number): void {
    const bus = this.band;
    const bar = Math.floor(n / 16);
    const s = n % 16;
    // ching (open) and chap (closed) carry the pulse
    if (s === 4 || s === 12) {
      if (s === 4) this.bell(2480, at, 0.1, 0.9, bus);
      else this.hiss(at, 0.05, 0.16, 5200, { bus, q: 3 });
    }
    if (s === 0 || s === 10 || (s === 7 && bar % 2)) {
      this.tone(s === 0 ? 104 : 150, at, 0.24, "sine", s === 0 ? 0.5 : 0.28, { to: 62, bus });
    }
    if (s === 0 && bar % 2 === 0) {
      const root = [0, 0, 3, 4][(bar / 2) % 4];
      this.tone(thai(root) / 2, at, 3, "triangle", 0.13, { bus, attack: 0.5 });
      this.tone(thai(root + 4) / 2, at, 3, "sine", 0.1, { bus, attack: 0.7 });
    }
    // the ranat wanders over the five main degrees, resting at phrase ends
    const phrase = bar % 4;
    const rest = phrase === 3 && s > 7;
    if (rest || (s % 2 && Math.random() > 0.38) || Math.random() < 0.16) return;
    const scale = [0, 1, 2, 4, 5];
    this.degree = Math.max(0, Math.min(14, this.degree + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
    if (phrase === 3 && s === 6) this.degree = 5;
    const note = scale[this.degree % 5] + 7 * Math.floor(this.degree / 5) + 3;
    this.ranat(thai(note), at, 0.26 + Math.random() * 0.12, bus);
  }
}

/** Classical Thai tuning: the octave split into seven equal steps. */
function thai(degree: number): number {
  return 233 * 2 ** (degree / 7);
}

export const sound = new Sound();
