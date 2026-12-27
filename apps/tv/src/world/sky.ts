import * as THREE from "three";
import { rng } from "./kit";

/** Bangkok at blue hour: the sun has just gone behind the skyline, the city is switching its lights on. */
export const DUSK = {
  zenith: new THREE.Color("#140f3d"),
  high: new THREE.Color("#4a2272"),
  low: new THREE.Color("#ec4a78"),
  horizon: new THREE.Color("#ff9142"),
  water: new THREE.Color("#0c1c3f"),
  sun: new THREE.Vector3(-0.42, 0.075, -0.9).normalize()
};

const SKY_GLSL = /* glsl */ `
  uniform vec3 zenith, high, low, horizon, sun;
  vec3 duskSky(vec3 dir) {
    float h = max(dir.y, 0.0);
    vec3 c = mix(horizon, low, smoothstep(0.0, 0.10, h));
    c = mix(c, high, smoothstep(0.06, 0.34, h));
    c = mix(c, zenith, smoothstep(0.26, 0.85, h));
    float toSun = max(dot(dir, sun), 0.0);
    c += vec3(1.0, 0.55, 0.22) * (pow(toSun, 6.0) * 0.22 + pow(toSun, 90.0) * 0.4);
    return c;
  }
`;

const skyUniforms = () => ({
  zenith: { value: DUSK.zenith },
  high: { value: DUSK.high },
  low: { value: DUSK.low },
  horizon: { value: DUSK.horizon },
  sun: { value: DUSK.sun }
});

export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms(),
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SKY_GLSL}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 c = duskSky(dir);
        // sun disc
        c += vec3(0.8, 0.5, 0.25) * smoothstep(0.9988, 0.9994, dot(dir, sun));
        // stars, only where the sky is dark
        vec2 cell = vec2(atan(dir.z, dir.x) * 60.0, dir.y * 90.0);
        float star = step(0.985, hash(floor(cell))) * (1.0 - smoothstep(0.0, 0.35, length(fract(cell) - 0.5)));
        c += star * smoothstep(0.25, 0.7, dir.y) * 0.9;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 24), material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Tileable wave slopes: many sine waves with whole-number frequencies, so opposite edges meet. */
function createRipples(): THREE.DataTexture {
  const size = 256;
  const random = rng(11);
  const waves = Array.from({ length: 42 }, () => {
    const angle = random() * Math.PI * 2;
    const f = 2 + random() ** 1.6 * 17;
    const [kx, ky] = [Math.round(Math.cos(angle) * f), Math.round(Math.sin(angle) * f)];
    return { kx, ky, phase: random() * Math.PI * 2, height: 1 / (1 + Math.hypot(kx, ky)) ** 0.85 };
  });
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let [sx, sy] = [0, 0];
      for (const { kx, ky, phase, height } of waves) {
        const c = Math.cos(((kx * x + ky * y) / size) * Math.PI * 2 + phase) * height;
        const k = Math.hypot(kx, ky) || 1;
        sx += (kx / k) * c;
        sy += (ky / k) * c;
      }
      data.set([128 + sx * 95, 128 + sy * 95, 0, 255].map((v) => Math.max(0, Math.min(255, v))), (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** The river the island floats on: drifting ripples, sky reflection and a sun path. */
export function createWater(): { mesh: THREE.Mesh; tick: (t: number) => void } {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms(), deep: { value: DUSK.water }, time: { value: 0 }, ripples: { value: createRipples() } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      uniform float time;
      uniform vec3 deep;
      ${SKY_GLSL}
      uniform sampler2D ripples;
      vec2 slope(vec2 p) {
        vec2 a = texture2D(ripples, p * 0.082 + vec2(0.011, 0.017) * time).rg - 0.5;
        vec2 b = texture2D(ripples, mat2(0.8, -0.6, 0.6, 0.8) * p * 0.19 - vec2(0.023, 0.009) * time).rg - 0.5;
        vec2 c = texture2D(ripples, mat2(0.28, 0.96, -0.96, 0.28) * p * 0.021 + vec2(-0.004, 0.006) * time).rg - 0.5;
        return a + b * 0.85 + c * 0.4;
      }
      void main() {
        vec3 view = normalize(vWorld - cameraPosition);
        float dist = length(vWorld.xz - cameraPosition.xz);
        vec2 s = slope(vWorld.xz) * 0.46 / (1.0 + dist * 0.012);
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
        vec3 c = mix(deep, duskSky(r) * 0.8, clamp(fresnel * 1.25, 0.0, 1.0));
        c += vec3(1.0, 0.62, 0.3) * pow(max(dot(r, sun), 0.0), 260.0) * 1.1;
        c = mix(c, horizon * 0.8 + low * 0.1, smoothstep(55.0, 150.0, dist) * 0.75);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(170, 48).rotateX(-Math.PI / 2), material);
  mesh.position.y = -1.15;
  return { mesh, tick: (t) => void (material.uniforms.time.value = t) };
}

/** A ring of far-away towers in haze, drawn once into a texture. */
export function createSkyline(): THREE.Mesh {
  const width = 4096;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  const random = rng(7);
  const layer = (color: string, min: number, max: number, lights: number) => {
    let x = 0;
    while (x < width) {
      const w = 14 + random() * 44;
      const h = min + random() ** 2.2 * (max - min);
      const top = height - h;
      g.fillStyle = color;
      g.fillRect(x, top, w, h);
      if (random() < 0.22) g.fillRect(x + w / 2 - 1.5, top - 22 * random(), 3, 24);
      if (random() < 0.3) g.fillRect(x + w * 0.2, top - 7 - random() * 9, w * 0.6, 18);
      for (let wy = top + 5; wy < height - 4; wy += 6) {
        for (let wx = x + 3; wx < x + w - 3; wx += 5) {
          if (random() > lights) continue;
          g.fillStyle = random() < 0.8 ? "rgba(255,214,140,.95)" : "rgba(190,230,255,.95)";
          g.fillRect(wx, wy, 2, 2.6);
        }
      }
      x += w + random() * 8;
    }
  };
  layer("#8c3f74", 26, 128, 0.05);
  layer("#4b2560", 14, 92, 0.16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = 2;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(120, 120, 15, 64, 1, true), material);
  mesh.position.y = 6.2;
  return mesh;
}

/** Reflections for metal and glass, baked once from a miniature of the same sky plus a few warm lights. */
export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = createSky();
  scene.add(sky);
  const lamp = (color: string, power: number, x: number, y: number, z: number, size: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide, toneMapped: false })
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  lamp("#fff0d8", 12, 14, 26, 18, 17);
  lamp("#ffb070", 7, -26, 12, -14, 14);
  lamp("#9db8ff", 3, 8, 16, -28, 16);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(100, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#6b3f4a" }));
  floor.position.y = -6;
  scene.add(floor);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(scene, 0.03, 0.1, 400);
  pmrem.dispose();
  return texture;
}
