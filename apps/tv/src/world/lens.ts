import * as THREE from "three";

/** The eye hangs high over the near side of the board and looks straight down… */
export const EYE = { height: 44, back: 37 };
const NEAR = EYE.height - 6;
const FAR = EYE.height + 2;

/**
 * …through a lens shifted towards the board, like an architect's camera. The
 * ground keeps its true shape, so showing any part of it is a plain crop of the
 * same picture. That is what lets the city be painted once, in full quality,
 * and still pan and zoom with live models standing exactly in place.
 */
export function createEye(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, EYE.height, EYE.back);
  camera.rotation.x = -Math.PI / 2;
  camera.updateMatrixWorld();
  return camera;
}

/** Show the ground rectangle centred on (x, z). `jx`/`jy` nudge the picture by a fraction of its size. */
export function frame(camera: THREE.PerspectiveCamera, x: number, z: number, w: number, h: number, jx = 0, jy = 0): void {
  const k = NEAR / EYE.height;
  const cx = x + jx * w;
  const cy = EYE.back - z + jy * h;
  camera.projectionMatrix.makePerspective((cx - w / 2) * k, (cx + w / 2) * k, (cy + h / 2) * k, (cy - h / 2) * k, NEAR, FAR);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
