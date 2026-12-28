/**
 * Plays recorded sounds and looping music through Web Audio. The files are made
 * by scripts/sound; each app decides which of them it ships.
 */
export interface Hit {
  /** Loudness, 1 = as recorded. */
  gain?: number;
  /** Speed and pitch, 1 = as recorded. */
  rate?: number;
  /** −1 left … 1 right. */
  pan?: number;
  /** Seconds from now. */
  delay?: number;
}

/** Exact length of each loop in seconds: bars × 4 beats at its tempo. */
export const LOOPS: Record<string, number> = { lobby: (16 * 240) / 100, play: (32 * 240) / 116, tense: (8 * 240) / 132 };
/** Every loop file repeats a little of itself at both ends, so the seam never touches the blurred edge of an MP3. */
const SKIP = 0.1;
const VOICES = 26;

export interface MixerOptions {
  /** Sound name → address. Names ending in a digit ("dice1", "dice2") are takes of one sound, played in turn. */
  sounds: Record<string, string>;
  music?: Record<string, string>;
  /** Loops to decode ahead of time, so the game doesn't stutter when they are first needed. */
  ahead?: string[];
  /** Decode to this rate. Lower takes less memory. */
  sampleRate?: number;
}

export class Mixer {
  private ctx: AudioContext | null = null;
  private effects!: GainNode;
  private music!: GainNode;
  private duck!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private takes = new Map<string, string[]>();
  private lastTake = new Map<string, number>();
  private voices = 0;
  private levels = { effects: 1, music: 1 };
  private track: { name: string; rate: number; gain: GainNode; source: AudioBufferSourceNode; from: number; at: number } | null = null;
  private wanted: { name: string; rate: number } | null = null;
  /** Where each loop was left, so the tune carries on after an auction instead of starting over. */
  private places = new Map<string, number>();

  constructor(private o: MixerOptions) {
    for (const name of Object.keys(o.sounds)) {
      const base = name.replace(/\d+$/, "");
      this.takes.set(base, [...(this.takes.get(base) ?? []), name]);
    }
  }

  /** Browsers only allow audio after a key press or tap; the TV app allows it at once. Safe to call often. */
  unlock(): void {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  get state(): string {
    return this.ctx?.state ?? "off";
  }

  private build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = (this.ctx = new Ctor(this.o.sampleRate ? { sampleRate: this.o.sampleRate, latencyHint: "interactive" } : undefined));
    // Many big sounds can land together: catch the peaks instead of clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 4;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    // The compressor makes everything louder to compensate and lets the first instant of a hit through.
    const out = ctx.createGain();
    out.gain.value = 0.78;
    limiter.connect(out).connect(ctx.destination);
    this.effects = ctx.createGain();
    this.effects.connect(limiter);
    this.duck = ctx.createGain();
    this.duck.connect(limiter);
    this.music = ctx.createGain();
    this.music.connect(this.duck);
    this.setLevels(this.levels.effects, this.levels.music);
    void this.loadAll();
    if (this.wanted) this.playMusic(this.wanted.name, this.wanted.rate);
  }

  private async loadAll(): Promise<void> {
    // one after another: decoding everything at once would make the first screen stutter
    for (const [name, url] of Object.entries(this.o.sounds)) if (!this.buffers.has(name)) await this.load(name, url);
    for (const name of this.o.ahead ?? []) if (this.o.music?.[name]) await this.load(`music:${name}`, this.o.music[name]);
  }

  private load(name: string, url: string): Promise<AudioBuffer | null> {
    const ready = this.buffers.get(name);
    if (ready) return Promise.resolve(ready);
    let job = this.loading.get(name);
    if (!job) this.loading.set(name, (job = this.decode(name, url).finally(() => this.loading.delete(name))));
    return job;
  }

  private async decode(name: string, url: string): Promise<AudioBuffer | null> {
    try {
      const data = await (await fetch(url)).arrayBuffer();
      // the callback form also works on older iPhones
      const buffer = await new Promise<AudioBuffer>((done, fail) => void this.ctx!.decodeAudioData(data, done, fail)?.catch(fail));
      this.buffers.set(name, buffer);
      return buffer;
    } catch (error) {
      console.warn("sound missing:", name, error);
      return null;
    }
  }

  setLevels(effects: number, music: number): void {
    this.levels = { effects, music };
    if (!this.ctx) return;
    this.effects.gain.setTargetAtTime(effects, this.ctx.currentTime, 0.03);
    this.music.gain.setTargetAtTime(music, this.ctx.currentTime, 0.12);
    if (this.wanted) this.playMusic(this.wanted.name, this.wanted.rate);
  }

  play(name: string, { gain = 1, rate = 1, pan = 0, delay = 0 }: Hit = {}): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== "running" || !this.levels.effects || this.voices >= VOICES) return;
    const takes = this.takes.get(name);
    if (!takes) return;
    let pick = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && pick === this.lastTake.get(name)) pick = (pick + 1) % takes.length;
    this.lastTake.set(name, pick);
    const buffer = this.buffers.get(takes[pick]);
    if (!buffer) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const level = ctx.createGain();
    level.gain.value = gain;
    source.connect(level);
    if (pan && ctx.createStereoPanner) {
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      level.connect(side).connect(this.effects);
    } else level.connect(this.effects);
    this.voices += 1;
    source.onended = () => {
      this.voices -= 1;
      level.disconnect();
    };
    source.start(ctx.currentTime + delay);
  }

  /** Lower the music for a moment so something important is heard over it. */
  dip(seconds: number, to = 0.3): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const { gain } = this.duck;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(to, now, 0.05);
    gain.setTargetAtTime(1, now + seconds, 0.4);
  }

  /** Cross-fade to another loop. `rate` above 1 plays it faster and higher. */
  playMusic(name: string, rate = 1): void {
    this.wanted = { name, rate };
    if (!this.ctx || !this.levels.music) return this.fadeOut();
    if (this.track?.name === name) {
      if (this.track.rate === rate) return;
      this.leave();
      this.track.source.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.2);
      Object.assign(this.track, { rate, at: this.ctx.currentTime, from: this.places.get(name)! });
      return;
    }
    this.fadeOut();
    const url = this.o.music?.[name];
    if (!url) return;
    void this.load(`music:${name}`, url).then((buffer) => {
      if (!buffer || this.wanted?.name !== name || this.track || !this.levels.music) return;
      const ctx = this.ctx!;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = SKIP;
      source.loopEnd = SKIP + LOOPS[name];
      source.playbackRate.value = this.wanted.rate;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, ctx.currentTime, 0.18);
      source.connect(gain).connect(this.music);
      const from = this.places.get(name) ?? 0;
      source.start(0, SKIP + from);
      this.track = { name, rate: this.wanted.rate, gain, source, from, at: ctx.currentTime };
    });
  }

  /** Remember how far into the loop we are. */
  private leave(): void {
    const { track } = this;
    if (track) this.places.set(track.name, (track.from + (this.ctx!.currentTime - track.at) * track.rate) % LOOPS[track.name]);
  }

  private fadeOut(): void {
    const { track, ctx } = this;
    if (!track || !ctx) return;
    this.leave();
    track.gain.gain.cancelScheduledValues(ctx.currentTime);
    track.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.16);
    track.source.stop(ctx.currentTime + 0.9);
    track.source.onended = () => track.gain.disconnect();
    this.track = null;
  }

  /** Free a loop that won't be needed for a long time (a minute of music is about 15 MB in memory). */
  forget(name: string): void {
    this.buffers.delete(`music:${name}`);
    this.places.delete(name);
  }
}
