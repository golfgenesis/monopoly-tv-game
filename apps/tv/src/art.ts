import * as THREE from "three";
import { CHARACTERS } from "@siamsetthi/shared";
import { Kit, createMaterials } from "./world/kit";
import { LANDMARKS, TOKENS } from "./world/landmarks";
import { createEnvironment } from "./world/sky";

/** Renders every landmark and token to a transparent portrait (see art.html). */
const SIZE = 320;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
const environment = createEnvironment(renderer);
const materials = createMaterials(true);

function portrait(kit: Kit): string {
  const scene = new THREE.Scene();
  scene.environment = environment;
  const model = kit.build(materials);
  const sun = new THREE.DirectionalLight("#ffe2b8", 3.4);
  sun.position.set(2.2, 3.4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.4, bottom: -1.2 });
  const rim = new THREE.DirectionalLight("#ff7fb0", 1.6);
  rim.position.set(-3, 2, -2.5);
  scene.add(model, sun, rim, new THREE.HemisphereLight("#cdd6ff", "#6b3a4a", 1.1));

  const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  const direction = new THREE.Vector3(0.55, 0.5, 1).normalize();
  camera.position.copy(sphere.center).addScaledVector(direction, (sphere.radius * 0.93) / Math.sin(THREE.MathUtils.degToRad(12)));
  camera.lookAt(sphere.center);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL("image/webp", 0.9);
}

const art: Record<string, string> = {};
for (const [key, build] of Object.entries(LANDMARKS)) {
  const kit = new Kit();
  build(kit);
  art[key] = portrait(kit);
}
for (const { key, color } of CHARACTERS) {
  const kit = new Kit();
  kit.at(0, 0, 0, () => TOKENS[key](kit, color), { ry: -0.75 });
  art[`token-${key}`] = portrait(kit);
}
for (const [name, src] of Object.entries(art)) {
  const figure = document.createElement("figure");
  figure.innerHTML = `<img src="${src}" alt=""><figcaption>${name}</figcaption>`;
  document.body.append(figure);
}
(window as unknown as { ART: typeof art }).ART = art;
