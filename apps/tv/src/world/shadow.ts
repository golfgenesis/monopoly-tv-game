import * as THREE from "three";

let shared: THREE.Texture | null = null;

/** One soft dark blob, stretched under everything that moves. It matches the baked shadows for almost nothing. */
export function shadowTexture(): THREE.Texture {
  if (shared) return shared;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const blob = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  blob.addColorStop(0, "rgba(16,24,58,1)");
  blob.addColorStop(0.45, "rgba(16,24,58,.72)");
  blob.addColorStop(1, "rgba(16,24,58,0)");
  g.fillStyle = blob;
  g.fillRect(0, 0, 64, 64);
  shared = new THREE.CanvasTexture(canvas);
  shared.colorSpace = THREE.SRGBColorSpace;
  return shared;
}

export function shadowMesh(opacity = 0.5): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity, toneMapped: false })
  );
  mesh.renderOrder = 2;
  return mesh;
}
