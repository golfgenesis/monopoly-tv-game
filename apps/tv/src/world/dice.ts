import * as CANNON from "cannon-es";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GROUND, PLAZA, SQUASH } from "./layout";
import { shadowMesh } from "./shadow";
import { ease } from "./tween";

const SIZE = 0.66;
/** Shown bigger than life: the board stays in full view, and the room must read them from the sofa. */
const BIG = 1.4;
/** Radius of the ring that keeps the dice on the plaza. */
const REACH = 1.42;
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
    const r = REACH;
    fixed(new CANNON.Plane(), Math.cos(a) * r, 0, Math.sin(a) * r, -a - Math.PI / 2);
  }
  const shape = new CANNON.Box(new CANNON.Vec3(SIZE / 2, SIZE / 2, SIZE / 2));
  const hits: Throw["hits"] = [];
  let frame = 0;
  const bodies = [0, 1].map((i) => {
    const body = new CANNON.Body({ mass: 1, shape, linearDamping: 0.12, angularDamping: 0.16 });
    const spin = () => (Math.random() - 0.5) * 34;
    body.position.set(0.95 - i * 0.85, 2.9 + i * 0.5, 0.95);
    body.velocity.set(-2.6 - Math.random() * 1.4, -1.5, -2.6 - Math.random() * 1.6);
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

function diceTexture(paper: string, pip: string, one: string): THREE.Texture {
  const cell = 192;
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
      g.fillStyle = value === 1 ? one : pip;
      g.fill();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function diceGeometry(): THREE.BufferGeometry {
  const geometry = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 4, 0.11);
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
  private shadows = [shadowMesh(0.6), shadowMesh(0.6)];
  private next: Throw | null = null;

  constructor(environment: THREE.Texture) {
    const geometry = diceGeometry();
    this.meshes = [
      ["#f0142d", "#ffffff", "#ffe270"],
      ["#ffffff", "#17203f", "#f0142d"]
    ].map(([paper, pip, one]) => {
      const map = diceTexture(paper, pip, one);
      const material = new THREE.MeshStandardMaterial({ map, roughness: 0.24, envMap: environment, envMapIntensity: 0.55 });
      // Seen from this steep the front is as big as the top: darken the sides, so the top is the face you read.
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUp;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.25, 0.85, vUp));");
      };
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
    this.group.add(...this.shadows);
    this.group.position.set(PLAZA.x, GROUND, PLAZA.z + 0.05);
    this.group.scale.set(BIG, BIG * SQUASH, BIG * SQUASH);
    this.hide();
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
    // Once they stop, slide the dice side by side and square to the room, so the roll reads at a glance.
    const order = frames[0][last].p.x <= frames[1][last].p.x ? [-1, 1] : [1, -1];
    const tidy = frames.map((track, i) => {
      const q = track[last].q.clone().multiply(relabel[i]);
      const level = new THREE.Quaternion().setFromUnitVectors(AXIS[values[i]].clone().applyQuaternion(q), new THREE.Vector3(0, 1, 0)).multiply(q);
      const flat = Object.values(AXIS).map((a) => a.clone().applyQuaternion(level)).find((a) => Math.abs(a.y) < 0.5)!;
      const a = Math.atan2(-flat.z, flat.x);
      const square = Math.round(a / (Math.PI / 2)) * (Math.PI / 2) - a;
      return { p: new THREE.Vector3(order[i] * 0.52, SIZE / 2, 0.1), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), square).multiply(level) };
    });
    const STOP = 0.86;
    return (whole) => {
      const t = Math.min(1, whole / STOP);
      const at = t * last;
      const a = Math.floor(at);
      const b = Math.min(last, a + 1);
      this.meshes.forEach((mesh, i) => {
        mesh.visible = true;
        mesh.position.lerpVectors(frames[i][a].p, frames[i][b].p, at - a);
        mesh.quaternion.slerpQuaternions(frames[i][a].q, frames[i][b].q, at - a).multiply(relabel[i]);
        if (whole > STOP) {
          const k = ease.inOut((whole - STOP) / (1 - STOP));
          mesh.position.lerp(tidy[i].p, k);
          mesh.quaternion.slerp(tidy[i].q, k);
        }
        this.cast(i);
      });
      while (played < hits.length && hits[played].frame <= at) {
        onHit(this.toBoard(hits[played].at), hits[played].force);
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

  private toBoard(p: THREE.Vector3): THREE.Vector3 {
    return p.clone().multiply(this.group.scale).add(this.group.position);
  }

  private cast(i: number): void {
    const { x, y, z } = this.meshes[i].position;
    const lift = Math.max(0, y - SIZE / 2);
    this.shadows[i].visible = true;
    this.shadows[i].position.set(x + 0.16 + lift * 0.4, 0.012, z - 0.04 - lift * 0.2);
    this.shadows[i].scale.set(SIZE * 1.75 * (1 + lift * 0.35), 1, SIZE * 1.5 * (1 + lift * 0.35));
    this.shadows[i].material.opacity = 0.75 / (1 + lift);
  }

  /** Middle of the two dice, on the board. */
  center(): THREE.Vector3 {
    return this.toBoard(this.meshes[0].position.clone().add(this.meshes[1].position).multiplyScalar(0.5));
  }

  get shown(): boolean {
    return this.meshes.some((mesh) => mesh.visible);
  }

  hide(): void {
    for (const mesh of [...this.meshes, ...this.shadows]) mesh.visible = false;
  }
}
