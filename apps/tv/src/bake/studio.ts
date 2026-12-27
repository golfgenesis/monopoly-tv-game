import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * A slow, good-looking renderer for pictures made ahead of time. It takes many
 * exposures, each lit from a slightly different part of the sun and sky, and
 * averages them: soft shadows, light falling into corners, and edges far
 * smoother than a TV could draw live.
 */
export class Studio {
  readonly renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  readonly environment: THREE.Texture;

  constructor() {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  }

  async shoot(
    scene: THREE.Scene,
    aim: (jx: number, jy: number) => THREE.Camera,
    o: { w: number; h: number; samples: number; reach: number; sun: THREE.Vector3; sunColor: string; sunPower: number; skyColor: string; skyPower: number; softness: number; exposure: number; shadowSize: number; saturation?: number }
  ): Promise<HTMLCanvasElement> {
    const { renderer } = this;
    renderer.setPixelRatio(1);
    renderer.setSize(o.w, o.h, false);
    const shot = new THREE.WebGLRenderTarget(o.w, o.h, { type: THREE.HalfFloatType });
    const sum = new THREE.WebGLRenderTarget(o.w, o.h, { type: THREE.FloatType, depthBuffer: false });
    const add = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { t: { value: shot.texture }, k: { value: 1 / o.samples } },
        vertexShader: "varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: "varying vec2 u; uniform sampler2D t; uniform float k; void main() { vec4 c = texture2D(t, u); gl_FragColor = vec4(min(c.rgb, vec3(6.0)) * c.a, c.a) * k; }",
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        depthTest: false,
        depthWrite: false
      })
    );

    const lamp = (color: string, power: number) => {
      const light = new THREE.DirectionalLight(color, power);
      light.castShadow = true;
      light.shadow.mapSize.set(o.shadowSize, o.shadowSize);
      light.shadow.normalBias = o.reach * 0.0016;
      light.shadow.bias = -0.0002;
      Object.assign(light.shadow.camera, { left: -o.reach, right: o.reach, top: o.reach, bottom: -o.reach, near: 1, far: 60 });
      scene.add(light, light.target);
      return light;
    };
    const sun = lamp(o.sunColor, o.sunPower);
    const sky = lamp(o.skyColor, o.skyPower);
    const toSun = o.sun.clone().normalize();
    const side = new THREE.Vector3().crossVectors(toSun, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(side, toSun);

    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(sum);
    renderer.clear();
    // low-discrepancy points: every exposure adds something new
    const halton = (i: number, b: number) => {
      let f = 1;
      let r = 0;
      for (let n = i; n > 0; n = Math.floor(n / b)) r += (f /= b) * (n % b);
      return r;
    };
    for (let i = 0; i < o.samples; i += 1) {
      const [a, b, c, d, e, f] = [2, 3, 5, 7, 11, 13].map((p) => halton(i + 1, p));
      const r = Math.sqrt(c) * o.softness;
      sun.position.copy(toSun).addScaledVector(side, Math.cos(d * 6.283) * r).addScaledVector(up, Math.sin(d * 6.283) * r).normalize().multiplyScalar(30);
      const y = Math.sqrt(1 - e * 0.97);
      const flat = Math.sqrt(1 - y * y);
      sky.position.set(Math.cos(f * 6.283) * flat, y, Math.sin(f * 6.283) * flat).multiplyScalar(30);
      renderer.setRenderTarget(shot);
      renderer.clear();
      // a soft-edged pixel: tent filter one and a half pixels wide
      const tent = (v: number) => (v < 0.5 ? Math.sqrt(2 * v) - 1 : 1 - Math.sqrt(2 - 2 * v)) * 0.75;
      renderer.render(scene, aim(tent(a) / o.w, tent(b) / o.h));
      renderer.setRenderTarget(sum);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      add.render(renderer);
      renderer.autoClear = auto;
      if (i % 16 === 15) await new Promise((next) => setTimeout(next));
    }
    scene.remove(sun, sun.target, sky, sky.target);

    const develop = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { t: { value: sum.texture }, exposure: { value: o.exposure }, saturation: { value: o.saturation ?? 1.06 } },
        vertexShader: "varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        // Khronos PBR Neutral: keeps the paint colours true and only rolls off the brightest light.
        fragmentShader: /* glsl */ `
          varying vec2 u; uniform sampler2D t; uniform float exposure, saturation;
          vec3 neutral(vec3 c) {
            float x = min(c.r, min(c.g, c.b));
            float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
            c -= offset;
            float peak = max(c.r, max(c.g, c.b));
            if (peak < 0.76) return c;
            float d = 0.24;
            float next = 1.0 - d * d / (peak + d - 0.76);
            c *= next / peak;
            float g = 1.0 - 1.0 / (0.15 * (peak - next) + 1.0);
            return mix(c, vec3(next), g);
          }
          void main() {
            vec4 s = texture2D(t, u);
            vec3 c = s.a > 0.0 ? s.rgb / s.a * exposure : vec3(0.0);
            c = max(vec3(0.0), mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, saturation));
            c = neutral(c);
            c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
            gl_FragColor = vec4(c * s.a, s.a);
          }`,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false
      })
    );
    renderer.setRenderTarget(null);
    renderer.clear();
    develop.render(renderer);
    const canvas = document.createElement("canvas");
    canvas.width = o.w;
    canvas.height = o.h;
    canvas.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
    shot.dispose();
    sum.dispose();
    return canvas;
  }
}
