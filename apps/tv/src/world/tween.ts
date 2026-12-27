/** Promise-based animation driven by the render loop, so everything pauses and speeds up together. */
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  bounce: (t: number) => {
    if (t < 0.36) return (t / 0.36) ** 2;
    if (t < 0.72) return 1 - 0.24 * (1 - ((t - 0.54) / 0.18) ** 2);
    if (t < 0.9) return 1 - 0.07 * (1 - ((t - 0.81) / 0.09) ** 2);
    return 1;
  }
} satisfies Record<string, Ease>;

interface Job {
  elapsed: number;
  duration: number;
  step: (t: number) => void;
  done: () => void;
}

export class Tweens {
  private jobs = new Set<Job>();
  /** Presentation speed (see GameState.pace). Durations are given at speed 1. */
  speed = 1;

  /** Calls `step` with eased 0→1 over `ms`; resolves when finished. */
  run(ms: number, step: (t: number) => void, curve: Ease = ease.linear): Promise<void> {
    return new Promise((done) => {
      step(curve(0));
      this.jobs.add({ elapsed: 0, duration: Math.max(1, ms), step: (t) => step(curve(t)), done });
    });
  }

  wait(ms: number): Promise<void> {
    return this.run(ms, () => undefined);
  }

  tick(dt: number): void {
    for (const job of [...this.jobs]) {
      job.elapsed += dt * 1000 * this.speed;
      const t = Math.min(1, job.elapsed / job.duration);
      job.step(t);
      if (t < 1) continue;
      this.jobs.delete(job);
      job.done();
    }
  }

  /** Jump every running animation to its end (used when a game is reset mid-show). */
  finishAll(): void {
    for (const job of [...this.jobs]) {
      this.jobs.delete(job);
      job.step(1);
      job.done();
    }
  }
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
