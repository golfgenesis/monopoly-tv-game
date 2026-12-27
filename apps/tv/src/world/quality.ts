/** Graphics levels. "auto" picks one from the GPU name, then the governor trims it to hold the frame rate. */
export type QualityName = "lite" | "balanced" | "high" | "ultra";

export interface Quality {
  name: QualityName;
  /** Pixels rendered per frame before the image is scaled to the screen. */
  pixels: number;
  /** Physically-based materials with reflections. */
  rich: boolean;
  shadow: number;
  bloom: boolean;
  /** Texture pixels per tile width on the board. */
  ppu: number;
  particles: number;
  lanterns: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  lite: { name: "lite", pixels: 1280 * 720, rich: false, shadow: 0, bloom: false, ppu: 220, particles: 260, lanterns: 10 },
  balanced: { name: "balanced", pixels: 1600 * 900, rich: true, shadow: 1024, bloom: false, ppu: 256, particles: 480, lanterns: 18 },
  high: { name: "high", pixels: 1920 * 1080, rich: true, shadow: 2048, bloom: true, ppu: 320, particles: 900, lanterns: 34 },
  ultra: { name: "ultra", pixels: 3200 * 1800, rich: true, shadow: 4096, bloom: true, ppu: 400, particles: 1200, lanterns: 44 }
};

export function detectQuality(): QualityName {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "lite";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return "lite";
  // TV chips: old Mali-4xx/T8xx/G31/G51 and PowerVR Rogue GE are weak; G52/G57 and up cope with reflections.
  if (/mali-(4|t|g31|g51)|powervr.*ge|adreno \(tm\) [345]\d\d|videocore/i.test(gpu)) return "lite";
  if (/mali|adreno|powervr|immortalis|xclipse/i.test(gpu) || /android/i.test(navigator.userAgent)) return "balanced";
  return "high";
}

/**
 * Watches real frame times and gives up resolution first, then bloom, then
 * shadows, until the picture is smooth. Never climbs back mid-game: a visible
 * change in sharpness is worse than staying slightly soft.
 */
export class Governor {
  scale = 1;
  bloom: boolean;
  shadow: boolean;
  private frames = 0;
  private elapsed = 0;
  private slow = 0;
  private grace = 2.5; // ignore start-up hitches (shader compiles, texture uploads)

  constructor(private quality: Quality) {
    this.bloom = quality.bloom;
    this.shadow = quality.shadow > 0;
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? "null") as { scale: number; bloom: boolean; shadow: boolean } | null;
      if (saved) Object.assign(this, { scale: saved.scale, bloom: saved.bloom && this.bloom, shadow: saved.shadow && this.shadow });
    } catch {
      /* start fresh */
    }
  }

  private get key(): string {
    return `siamsetthi.tv.governor.${this.quality.name}`;
  }

  /** Feed one frame; returns true when settings changed. */
  frame(dt: number): boolean {
    if (dt > 0.25) return false; // tab switch or GC, not a rendering cost
    if (this.grace > 0) {
      this.grace -= dt;
      return false;
    }
    this.frames += 1;
    this.elapsed += dt;
    if (this.elapsed < 1.5) return false;
    const fps = this.frames / this.elapsed;
    this.frames = this.elapsed = 0;
    this.slow = fps < 40 ? this.slow + 1 : 0;
    if (this.slow < 2) return false;
    this.slow = 0;
    if (this.scale > 0.72) this.scale -= 0.14;
    else if (this.bloom) [this.bloom, this.scale] = [false, 0.86];
    else if (this.shadow) this.shadow = false;
    else if (this.scale > 0.5) this.scale -= 0.1;
    else return false;
    this.grace = 1;
    try {
      localStorage.setItem(this.key, JSON.stringify({ scale: this.scale, bloom: this.bloom, shadow: this.shadow }));
    } catch {
      /* private mode */
    }
    return true;
  }

  static reset(): void {
    for (const name of Object.keys(QUALITY)) localStorage.removeItem(`siamsetthi.tv.governor.${name}`);
  }
}
