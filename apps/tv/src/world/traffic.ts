import * as THREE from "three";
import { Copies } from "./board";
import { Kit, type Materials } from "./kit";
import { GROUND, RAIL, RIVER, ROAD, SPOTS, loop } from "./layout";

const CARS = 9;
const BOATS = 3;
const COACH = 0.4;

/** Small things that keep the painted city alive: a sky train, cars and boats. */
export class Traffic {
  readonly group = new THREE.Group();
  private train: Copies;
  private cars: Copies[];
  private boats: Copies;
  private river = new THREE.CatmullRomCurve3(RIVER.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  private at = new THREE.Vector3();
  private to = new THREE.Vector3();

  constructor(materials: Materials) {
    const o = { soft: true, shade: 0.16 };
    const coach = new Kit(o).box("#ffffff", 0, 0, 0, 0.37, 0.15, 0.15).box("#17203f", 0, 0.07, 0, 0.31, 0.05, 0.154).box("#4b7bec", 0, 0.02, 0, 0.374, 0.026, 0.154);
    this.train = new Copies(coach, materials, 4);
    this.cars = ["#ff4757", "#ffc53d", "#ffffff"].map((color) => {
      const car = new Kit(o).box("#434b66", 0, 0, 0, 0.25, 0.003, 0.15).box(color, 0, 0.014, 0, 0.21, 0.05, 0.105).box("#17203f", -0.008, 0.062, 0, 0.115, 0.042, 0.092).box(color, -0.008, 0.1, 0, 0.1, 0.008, 0.088);
      return new Copies(car, materials, CARS / 3);
    });
    const boat = new Kit(o).box("#a8683c", 0, 0, 0, 0.4, 0.06, 0.13).box("#a8683c", 0.24, 0.03, 0, 0.12, 0.045, 0.08, { rz: 0.45 }).box("#ffffff", -0.02, 0.16, 0, 0.24, 0.018, 0.15).box("#ff4757", -0.02, 0.176, 0, 0.24, 0.012, 0.05);
    for (const x of [-0.12, 0.08]) boat.box("#ffffff", x, 0.05, 0.05, 0.012, 0.12, 0.012).box("#ffffff", x, 0.05, -0.05, 0.012, 0.12, 0.012);
    this.boats = new Copies(boat, materials, BOATS);
    this.group.add(this.train.group, this.boats.group, ...this.cars.map((c) => c.group), this.cover());
  }

  /** Invisible stand-ins for the painted bridges, railway and tiles that boats pass under. */
  private cover(): THREE.Group {
    const group = new THREE.Group();
    const hide = new THREE.MeshBasicMaterial({ colorWrite: false });
    const block = (x: number, top: number, z: number, w: number, d: number, h = 0.05) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, top - h / 2, z), hide);
      mesh.renderOrder = -1;
      group.add(mesh);
    };
    for (const z of [ROAD.top, ROAD.bottom]) block(-3.2, GROUND + 0.02, z, 2.6, ROAD.width + 0.12, 0.06);
    for (const z of [RAIL.top, RAIL.bottom]) block(-3.1, RAIL.y, z, 1.9, 0.14);
    for (const index of [7, 22]) block(SPOTS[index].x, 0, SPOTS[index].z, SPOTS[index].w, SPOTS[index].d, 0.1);
    return group;
  }

  tick(time: number): void {
    const around = 2 * (RAIL.hw * 2 + RAIL.bottom - RAIL.top) - 1.3;
    for (let i = 0; i < 4; i += 1) {
      const { x, z, turn } = loop(time * 0.034 - (i * COACH) / around, RAIL.hw, RAIL.top, RAIL.bottom, RAIL.r);
      this.train.place(i, x, RAIL.y, z, { ry: turn });
    }
    for (let i = 0; i < CARS; i += 1) {
      const out = i % 2 === 0;
      const side = out ? 0.115 : -0.115;
      const t = i / CARS + time * (0.017 + (i % 3) * 0.0015) * (out ? 1 : -1);
      const { x, z, turn } = loop(t, ROAD.hw + side, ROAD.top - side, ROAD.bottom + side, ROAD.r + side);
      this.cars[i % 3].place(Math.floor(i / 3), x, GROUND + 0.002, z, { ry: out ? turn : turn + Math.PI });
    }
    for (let i = 0; i < BOATS; i += 1) {
      const t = (time * 0.014 + i / BOATS) % 1;
      this.river.getPoint(t, this.at);
      this.river.getTangent(t, this.to);
      this.boats.place(i, this.at.x + (i - 1) * 0.12, GROUND - 0.15 + Math.sin(time * 2 + i) * 0.006, this.at.z, { ry: Math.atan2(-this.to.z, this.to.x), s: 0.95 });
    }
  }
}
