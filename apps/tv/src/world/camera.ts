import type * as THREE from "three";
import { PICTURE, SPOTS, VIEW } from "./layout";
import { createEye, frame } from "./lens";
import { clamp } from "./tween";

/** What the screen shows: a middle point and how far we are zoomed in. */
interface Shot {
  x: number;
  z: number;
  zoom: number;
  /** Bigger = snappier. */
  pull: number;
}

const WIDE: Shot = { x: 0, z: 0, zoom: 1, pull: 3.2 };

/** Glides between shots on critically damped springs, and adds a small kick on impacts. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera = createEye();
  /** The part of the painted picture on screen: offset and size in 0–1, bottom-left origin. */
  readonly crop = { x: 0, y: 0, w: 1, h: 1 };
  cinematic = true;
  private shot = WIDE;
  private now = { x: 0, z: 0, zoom: 1 };
  private speed = { x: 0, z: 0, zoom: 0 };
  private trauma = 0;
  private drifting = false;

  private go(x: number, z: number, zoom: number, pull: number): void {
    this.drifting = false;
    this.shot = this.cinematic ? { x, z, zoom, pull } : WIDE;
  }

  overview(): void {
    this.drifting = false;
    this.shot = WIDE;
  }

  /** The lobby and the winner's screen: a slow wander over the city. */
  drift(): void {
    this.drifting = true;
  }

  look(x: number, z: number, zoom: number, pull = 3.4): void {
    this.go(x, z, zoom, pull);
  }

  tile(index: number, zoom = 1.4): void {
    const { x, z } = SPOTS[index];
    this.go(x * 0.9, z * 0.9, zoom, 3.4);
  }

  /** Track a moving piece. Call every frame while it travels. */
  follow(x: number, z: number): void {
    this.go(x * 0.8, z * 0.8, 1.22, 3);
  }

  shake(amount: number): void {
    if (this.cinematic) this.trauma = Math.min(1, this.trauma + amount);
  }

  cut(): void {
    Object.assign(this.now, { x: this.shot.x, z: this.shot.z, zoom: this.shot.zoom });
  }

  tick(dt: number, time: number): void {
    if (this.drifting) this.shot = { x: Math.sin(time * 0.05) * 2.4 - 1.6, z: Math.cos(time * 0.037) * 1.2, zoom: 1.42 + Math.sin(time * 0.06) * 0.1, pull: 1.1 };
    // critically damped spring: x'' = w²(goal − x) − 2w·x'
    const w = this.shot.pull;
    let left = Math.min(dt, 0.1);
    while (left > 0) {
      const step = Math.min(left, 1 / 60);
      left -= step;
      for (const key of ["x", "z", "zoom"] as const) {
        this.speed[key] += (w * w * (this.shot[key] - this.now[key]) - 2 * w * this.speed[key]) * step;
        this.now[key] += this.speed[key] * step;
      }
    }
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const jolt = this.trauma ** 2 * 0.09;
    const [vw, vh] = [VIEW.w / this.now.zoom, VIEW.h / this.now.zoom];
    // never look past the edge of the board, except by the width of a shake
    const x = clamp(this.now.x, -(VIEW.w - vw) / 2, (VIEW.w - vw) / 2) + Math.sin(time * 51) * jolt;
    const z = clamp(this.now.z, -(VIEW.h - vh) / 2, (VIEW.h - vh) / 2) + Math.sin(time * 43 + 2) * jolt;
    frame(this.camera, x, z, vw, vh);
    this.crop.w = vw / PICTURE.w;
    this.crop.h = vh / PICTURE.h;
    this.crop.x = 0.5 + x / PICTURE.w - this.crop.w / 2;
    this.crop.y = 0.5 - z / PICTURE.h - this.crop.h / 2;
  }
}
