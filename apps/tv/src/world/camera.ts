import * as THREE from "three";
import { HALF, SPOTS } from "./layout";
import { PLAZA } from "./city";
import { clamp } from "./tween";

export interface Shot {
  target: THREE.Vector3;
  /** Degrees above the horizon. */
  pitch: number;
  /** Degrees to the right of straight-on. */
  yaw: number;
  distance: number;
  fov?: number;
  /** Slides the picture right/up, as a fraction of the screen, to clear the HUD. */
  shift?: { x: number; y: number };
  /** Bigger = snappier. */
  pull?: number;
}

const FOV = 30;

/** A camera operator: glides between shots on critically damped springs and adds hand-held life and impact shake. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 400);
  /** Room the HUD takes at each edge, as a fraction of the screen; the board is framed in what's left. */
  safe = { x: 0.35, top: 0.06, bottom: 0.135 };
  cinematic = true;
  private shot: Shot;
  private now = { target: new THREE.Vector3(0, 0, 0), pitch: 24, yaw: -30, distance: 60, fov: FOV, shiftX: 0, shiftY: 0 };
  private speed = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, distance: 0, fov: 0, shiftX: 0, shiftY: 0 };
  private trauma = 0;
  private wide: Shot;
  private orbiting = false;

  constructor() {
    this.wide = this.fitBoard();
    this.shot = this.wide;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const framed = this.shot === this.wide;
    this.wide = this.fitBoard();
    if (framed) this.shot = this.wide;
  }

  /** The nearest straight-on view that shows the whole board between the HUD columns. */
  private fitBoard(): Shot {
    const probe = this.camera.clone();
    probe.fov = FOV;
    probe.clearViewOffset();
    probe.updateProjectionMatrix();
    const reach = HALF + 1.05;
    const corners = [[-reach, 0.9, -reach], [reach, 0.9, -reach], [-reach, 0, HALF], [reach, 0, HALF]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    let best: Shot = { target: new THREE.Vector3(0, 0, -0.4), pitch: 54, yaw: 0, distance: 40 };
    for (let distance = 44; distance > 16; distance -= 0.25) {
      // slide the target so the board sits centred vertically in the free area
      for (let slide = -1.6; slide <= 1.2; slide += 0.2) {
        const shot: Shot = { target: new THREE.Vector3(0, 0, slide), pitch: 54, yaw: 0, distance };
        aim(probe, shot);
        const fits = corners.every((c) => {
          const p = c.clone().project(probe);
          return Math.abs(p.x) < 1 - this.safe.x && p.y < 1 - this.safe.top * 2 && p.y > -1 + this.safe.bottom * 2;
        });
        if (fits) {
          best = shot;
          break;
        }
      }
      if (best.distance > distance) break;
    }
    return best;
  }

  private go(shot: Shot): void {
    this.orbiting = false;
    this.shot = shot;
  }

  overview(): void {
    this.go(this.wide);
  }

  /** Slow circle round the diorama for the lobby and the winner. */
  orbit(distance: number, pitch: number, shift: { x: number; y: number }): void {
    this.shot = { target: new THREE.Vector3(0, 0.9, 0), shift, pitch, yaw: this.now.yaw, distance, fov: 35, pull: 1.3 };
    this.orbiting = true;
  }

  dice(): void {
    if (!this.cinematic) return this.overview();
    this.go({ target: new THREE.Vector3(PLAZA.x, 0.3, PLAZA.z), pitch: 48, yaw: 7, distance: 9.6, pull: 3.4 });
  }

  /** Swing round so the subject is seen from outside its edge without turning the text upside-down. */
  private around(p: THREE.Vector3, distance: number, lift: number): Shot {
    const yaw = clamp(p.x / HALF, -1, 1) * 30;
    const back = clamp((HALF - p.z) / (HALF * 2), 0, 1);
    // Lean towards the middle of the board: city makes a better backdrop than the table edge.
    const target = new THREE.Vector3(p.x * 0.9, p.y, p.z * 0.88);
    return { target, pitch: 38 + back * 12 + lift, yaw, distance };
  }

  /** Track a moving piece. Call every frame while it travels. */
  follow(p: THREE.Vector3): void {
    if (!this.cinematic) return this.overview();
    const shot = this.around(p, 11, 0);
    shot.target.y = 0.35;
    this.go({ ...shot, pull: 3 });
  }

  tile(index: number, distance = 9.4): void {
    if (!this.cinematic) return this.overview();
    const { x, z } = SPOTS[index];
    const shot = this.around(new THREE.Vector3(x, 0.35, z), distance, -3);
    this.go({ ...shot, pull: 2.6 });
  }

  shake(amount: number): void {
    if (this.cinematic) this.trauma = Math.min(1, this.trauma + amount);
  }

  cut(): void {
    Object.assign(this.now, { pitch: this.shot.pitch, yaw: this.shot.yaw, distance: this.shot.distance, fov: this.shot.fov ?? FOV, shiftX: this.shot.shift?.x ?? 0, shiftY: this.shot.shift?.y ?? 0 });
    this.now.target.copy(this.shot.target);
  }

  tick(dt: number, time: number): void {
    if (this.orbiting) this.shot.yaw += dt * 3.2;
    const w = this.shot.pull ?? 2.1;
    // critically damped spring: x'' = w²(goal − x) − 2w·x'
    const spring = (key: keyof typeof this.speed, value: number, goal: number) => {
      const step = Math.min(dt, 0.05);
      this.speed[key] += (w * w * (goal - value) - 2 * w * this.speed[key]) * step;
      return value + this.speed[key] * step;
    };
    const { target } = this.now;
    target.set(spring("x", target.x, this.shot.target.x), spring("y", target.y, this.shot.target.y), spring("z", target.z, this.shot.target.z));
    this.now.pitch = spring("pitch", this.now.pitch, this.shot.pitch);
    this.now.yaw = spring("yaw", this.now.yaw, this.shot.yaw);
    this.now.distance = spring("distance", this.now.distance, this.shot.distance);
    this.now.fov = spring("fov", this.now.fov, this.shot.fov ?? FOV);

    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const jolt = this.trauma ** 2;
    const float = this.cinematic ? 1 : 0;
    aim(this.camera, {
      target,
      pitch: this.now.pitch + float * Math.sin(time * 0.31) * 0.35 + jolt * Math.sin(time * 47) * 1.1,
      yaw: this.now.yaw + float * Math.sin(time * 0.23) * 0.7 + jolt * Math.sin(time * 53 + 2) * 1.1,
      distance: this.now.distance
    });
    this.camera.rotation.z += jolt * Math.sin(time * 41) * 0.012;
    this.now.shiftX = spring("shiftX", this.now.shiftX, this.shot.shift?.x ?? 0);
    this.now.shiftY = spring("shiftY", this.now.shiftY, this.shot.shift?.y ?? 0);
    this.camera.fov = this.now.fov;
    const { aspect } = this.camera;
    this.camera.setViewOffset(aspect, 1, -this.now.shiftX * aspect, this.now.shiftY, aspect, 1);
  }
}

function aim(camera: THREE.PerspectiveCamera, { target, pitch, yaw, distance }: Shot): void {
  const p = THREE.MathUtils.degToRad(pitch);
  const y = THREE.MathUtils.degToRad(yaw);
  camera.position.set(target.x + Math.sin(y) * Math.cos(p) * distance, target.y + Math.sin(p) * distance, target.z + Math.cos(y) * Math.cos(p) * distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}
