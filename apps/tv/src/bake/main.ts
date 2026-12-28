import * as THREE from "three";
import "@fontsource/line-seed-sans-th/700.css";
import "@fontsource/line-seed-sans-th/800.css";
import "@fontsource/line-seed-sans-th/900.css";
import { CHARACTERS } from "@siamsetthi/shared";
import { Kit } from "../world/kit";
import { LANDMARKS, TOKENS } from "../world/landmarks";
import { PICTURE } from "../world/layout";
import { createEye, frame } from "../world/lens";
import { bakeMaterials, createDiorama } from "./diorama";
import { ICONS } from "./icons";
import { Studio } from "./studio";

/**
 * Dev-only page: takes the pictures the game ships with. The board is shot once
 * at twice the TV's sharpness, and every landmark and piece gets a portrait.
 *   ?samples=24   quick look
 *   ?only=board | art | icons
 */
const params = new URLSearchParams(location.search);
const samples = Number(params.get("samples") ?? 256);
const only = params.get("only");
const DENSITY = Number(params.get("density") ?? 200);
const PORTRAIT = 384;
const ICON = 224;
const out: Record<string, string> = {};
const show = (name: string, canvas: HTMLCanvasElement) => {
  const figure = document.createElement("figure");
  figure.innerHTML = `<figcaption>${name}</figcaption>`;
  figure.prepend(canvas);
  document.body.append(figure);
};

async function run(): Promise<void> {
  await Promise.all([700, 800, 900].map((w) => document.fonts.load(`${w} 40px "LINE Seed Sans TH"`, "กฐี฿0A")));
  const studio = new Studio();

  if (!only || only === "board") {
    const scene = createDiorama(studio.environment, studio.renderer.capabilities.getMaxAnisotropy());
    const eye = createEye();
    const canvas = await studio.shoot(
      scene,
      (jx, jy) => (frame(eye, 0, 0, PICTURE.w, PICTURE.h, jx, jy), eye),
      {
        w: Math.round(PICTURE.w * DENSITY), h: Math.round(PICTURE.h * DENSITY), samples, reach: 10.6, shadowSize: 8192,
        sun: new THREE.Vector3(-0.62, 1.15, 0.42), sunColor: "#fff0d8", sunPower: 2.35, softness: 0.07,
        skyColor: "#dbe8ff", skyPower: 1.5, exposure: 0.98
      }
    );
    out.board = canvas.toDataURL("image/webp", 0.93);
    show("board", canvas);
  }

  if (only !== "board") {
    const materials = bakeMaterials(studio.environment);
    const portrait = async (name: string, kit: Kit, size = PORTRAIT) => {
      const scene = new THREE.Scene();
      const model = kit.build(materials);
      scene.add(model);
      const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
      model.position.sub(sphere.center);
      const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 40);
      camera.position.set(0.5, 0.62, 1).normalize().multiplyScalar((sphere.radius * 0.94) / Math.sin(THREE.MathUtils.degToRad(10)));
      camera.lookAt(0, 0, 0);
      const canvas = await studio.shoot(
        scene,
        (jx, jy) => {
          camera.setViewOffset(1, 1, jx, jy, 1, 1);
          return camera;
        },
        {
          w: size, h: size, samples: Math.min(samples, 160), reach: sphere.radius * 1.4, shadowSize: 1024,
          sun: new THREE.Vector3(-0.5, 1.1, 0.75), sunColor: "#fff0d8", sunPower: 2.4, softness: 0.1,
          skyColor: "#e4edff", skyPower: 1.75, exposure: 1.04
        }
      );
      out[name] = canvas.toDataURL("image/webp", 0.9);
      show(name, canvas);
    };
    for (const [key, build] of Object.entries(ICONS)) {
      const kit = new Kit({ soft: true, shade: 0 });
      build(kit);
      await portrait(`icon-${key}`, kit, ICON);
    }
    if (only === "icons") return;
    for (const [key, build] of Object.entries(LANDMARKS)) {
      const kit = new Kit({ soft: true, shade: 0 });
      build(kit);
      await portrait(key, kit);
    }
    for (const { key, color } of CHARACTERS) {
      const kit = new Kit({ soft: true, shade: 0 });
      kit.at(0, 0, 0, () => TOKENS[key](kit, color), { ry: -0.75 });
      await portrait(`token-${key}`, kit);
    }
  }
}

run().then(
  () => void ((window as unknown as { BAKE: typeof out }).BAKE = out),
  (error: Error) => void ((window as unknown as { BAKE_ERROR: string }).BAKE_ERROR = error.stack ?? String(error))
);
