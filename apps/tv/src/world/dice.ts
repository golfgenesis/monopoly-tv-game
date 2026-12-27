import * as CANNON from "cannon-es";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { PLAZA } from "./city";

const SIZE = 0.5;
const STEP = 1 / 60;

/** Which local axis carries each number (opposite faces add up to seven). */
const AXIS: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  2: new THREE.Vector3(1, 0, 0),
  5: new THREE.Vector3(-1, 0, 0),
  3: new THREE.Vector3(0, 0, 1),
  4: new THREE.Vector3(0, 0, -1)
};
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]
};

interface Throw {
  /** Per die, per frame. */
  frames: { p: THREE.Vector3; q: THREE.Quaternion }[][];
  hits: { frame: number; at: THREE.Vector3; force: number }[];
}

/**
 * A real rigid-body throw. The outcome is already decided by the engine, so we
 * let physics land however it likes and then relabel the faces to match.
 */
function simulate(): Throw {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -26, 0) });
  world.defaultContactMaterial.friction = 0.28;
  world.defaultContactMaterial.restitution = 0.42;
  const fixed = (shape: CANNON.Shape, x: number, y: number, z: number, turn = 0, tip = 0) => {
    const body = new CANNON.Body({ mass: 0, shape });
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(tip, turn, 0, "YXZ");
    world.addBody(body);
  };
  fixed(new CANNON.Plane(), 0, 0, 0, 0, -Math.PI / 2);
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const r = PLAZA.r - 0.15;
    fixed(new CANNON.Plane(), Math.cos(a) * r, 0, Math.sin(a) * r, -a - Math.PI / 2);
  }
  const shape = new CANNON.Box(new CANNON.Vec3(SIZE / 2, SIZE / 2, SIZE / 2));
  const hits: Throw["hits"] = [];
  let frame = 0;
  const bodies = [0, 1].map((i) => {
    const body = new CANNON.Body({ mass: 1, shape, linearDamping: 0.12, angularDamping: 0.16 });
    const spin = () => (Math.random() - 0.5) * 34;
    body.position.set(1.15 - i * 0.75, 2.5 + i * 0.45, 1.25);
    body.velocity.set(-3.4 - Math.random() * 1.4, -1.5, -3.2 - Math.random() * 1.6);
    body.angularVelocity.set(spin(), spin(), spin());
    body.quaternion.setFromEuler(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    body.addEventListener("collide", (e: { contact: CANNON.ContactEquation }) => {
      const force = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (force > 1.2) hits.push({ frame, at: new THREE.Vector3(body.position.x, body.position.y - SIZE / 2, body.position.z), force });
    });
    world.addBody(body);
    return body;
  });
  const frames: Throw["frames"] = [[], []];
  let still = 0;
  for (; frame < 170 && still < 6; frame += 1) {
    world.step(STEP);
    bodies.forEach((b, i) => {
      frames[i].push({ p: new THREE.Vector3(b.position.x, b.position.y, b.position.z), q: new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w) });
    });
    const quiet = bodies.every((b) => b.velocity.length() < 0.12 && b.angularVelocity.length() < 0.25);
    still = quiet ? still + 1 : 0;
  }
  return { frames, hits };
}

/** The local axis pointing up at the end, and how squarely it does (1 = perfectly flat). */
function upAxis(q: THREE.Quaternion): { axis: THREE.Vector3; flat: number } {
  let best = AXIS[1];
  let flat = -1;
  for (const axis of Object.values(AXIS)) {
    const y = axis.clone().applyQuaternion(q).y;
    if (y > flat) [best, flat] = [axis, y];
  }
  return { axis: best, flat };
}

function goodThrow(): Throw {
  let last = simulate();
  for (let i = 0; i < 6; i += 1) {
    const ends = last.frames.map((f) => f[f.length - 1]);
    const apart = ends[0].p.distanceTo(ends[1].p) > SIZE * 0.95;
    if (apart && ends.every((e) => upAxis(e.q).flat > 0.995 && e.p.y < SIZE * 0.6)) break;
    last = simulate();
  }
  return last;
}

function diceTexture(paper: string, pip: string): THREE.Texture {
  const cell = 128;
  const canvas = document.createElement("canvas");
  canvas.width = cell * 3;
  canvas.height = cell * 2;
  const g = canvas.getContext("2d")!;
  // BoxGeometry face order is +x −x +y −y +z −z
  [2, 5, 1, 6, 3, 4].forEach((value, i) => {
    const x = (i % 3) * cell;
    const y = Math.floor(i / 3) * cell;
    g.fillStyle = paper;
    g.fillRect(x, y, cell, cell);
    for (const [px, py] of PIPS[value]) {
      g.beginPath();
      g.arc(x + cell / 2 + px * cell * 0.27, y + cell / 2 + py * cell * 0.27, value === 1 ? cell * 0.17 : cell * 0.105, 0, Math.PI * 2);
      g.fillStyle = value === 1 ? "#ffe14a" : pip;
      g.fill();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function diceGeometry(): THREE.BufferGeometry {
  const geometry = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 3, 0.075);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (const { start, count, materialIndex = 0 } of geometry.groups) {
    for (let i = start; i < start + count; i += 1) {
      const v = geometry.index ? geometry.index.getX(i) : i;
      uv.setXY(v, ((materialIndex % 3) + uv.getX(v)) / 3, (1 - Math.floor(materialIndex / 3) + uv.getY(v)) / 2);
    }
  }
  geometry.clearGroups();
  return geometry;
}

export class Dice {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh[];
  private next: Throw | null = null;

  constructor(rich: boolean) {
    const geometry = diceGeometry();
    this.meshes = [
      ["#c9162b", "#ffffff"],
      ["#fff6e2", "#8f1222"]
    ].map(([paper, pip]) => {
      const map = diceTexture(paper, pip);
      const material = rich ? new THREE.MeshStandardMaterial({ map, roughness: 0.22, envMapIntensity: 1.1 }) : new THREE.MeshLambertMaterial({ map });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
    this.group.position.set(PLAZA.x, PLAZA.y, PLAZA.z);
  }

  /** Work out the next throw ahead of time, while nothing is moving. */
  prepare(): void {
    this.next ??= goodThrow();
  }

  /** Returns a stepper for progress 0→1 that shows the throw ending on `values`. */
  play(values: [number, number], onHit: (at: THREE.Vector3, force: number) => void): (t: number) => void {
    const { frames, hits } = this.next ?? goodThrow();
    this.next = null;
    const relabel = frames.map((track, i) => {
      const { axis } = upAxis(track[track.length - 1].q);
      return new THREE.Quaternion().setFromUnitVectors(AXIS[values[i]], axis);
    });
    const last = frames[0].length - 1;
    let played = 0;
    return (t) => {
      const at = t * last;
      const a = Math.floor(at);
      const b = Math.min(last, a + 1);
      this.meshes.forEach((mesh, i) => {
        mesh.visible = true;
        mesh.position.lerpVectors(frames[i][a].p, frames[i][b].p, at - a);
        mesh.quaternion.slerpQuaternions(frames[i][a].q, frames[i][b].q, at - a).multiply(relabel[i]);
      });
      while (played < hits.length && hits[played].frame <= at) {
        onHit(hits[played].at.clone().add(this.group.position), hits[played].force);
        played += 1;
      }
    };
  }

  /** Shown value of each die, read back from its actual orientation (used by tests). */
  read(): number[] {
    return this.meshes.map((mesh) => {
      const { axis } = upAxis(mesh.quaternion);
      return Number(Object.entries(AXIS).find(([, a]) => a === axis)![0]);
    });
  }

  center(): THREE.Vector3 {
    return this.meshes[0].position.clone().add(this.meshes[1].position).multiplyScalar(0.5).add(this.group.position);
  }

  hide(): void {
    for (const mesh of this.meshes) mesh.visible = false;
  }
}
