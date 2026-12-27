import type { Kit } from "./kit";

/** Shared paint box. */
const C = {
  ivory: "#fff2dc",
  cream: "#f3dcb4",
  stone: "#cfc3b4",
  dark: "#3b3440",
  asphalt: "#4a4654",
  wood: "#8a5230",
  teak: "#5f3520",
  brick: "#b6532f",
  roof: "#d2502a",
  leafRoof: "#2f8a55",
  gold: "#ffc04a",
  red: "#d92b2b",
  leaf: "#3f9b4c",
  leaf2: "#5cb85a",
  water: "#2a86b8",
  steel: "#8f9bb0",
  navy: "#22355f",
  glass: "#5f8fc4",
  glassDark: "#33527f",
  white: "#ffffff",
  pink: "#ff5fa8",
  cyan: "#4fe3ff",
  lime: "#a6f04a",
  violet: "#a970ff",
  sun: "#ffb627"
};

const tree = (k: Kit, x: number, z: number, s = 1, color = C.leaf) =>
  k.cyl(C.teak, x, 0, z, 0.018 * s, 0.12 * s).ball(color, x, 0.18 * s, z, 0.09 * s, { seg: 8 });

const palm = (k: Kit, x: number, z: number, h = 0.32) => {
  k.cyl(C.wood, x, 0, z, 0.016, h, { r2: 0.01 });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    k.box(C.leaf2, x + Math.cos(a) * 0.06, h - 0.02, z + Math.sin(a) * 0.06, 0.14, 0.008, 0.035, { ry: -a, rz: -0.35 });
  }
};

const lantern = (k: Kit, x: number, y: number, z: number, r = 0.045) =>
  k.ball("#ff3b2b", x, y, z, r, { s: "glow", glow: 1.5, sy: 0.85, seg: 8 }).cyl(C.gold, x, y + r * 0.7, z, r * 0.4, r * 0.3, { s: "gold" });

/** Steep multi-tier Thai temple roof over a w×d hall. */
const thaiRoof = (k: Kit, y: number, w: number, d: number, h: number, tiers = 2, color = C.roof) => {
  for (let i = 0; i < tiers; i += 1) {
    const f = 1 - i * 0.22;
    k.roof(C.leafRoof, 0, y + i * h * 0.3, 0, w * f, h * f, d * f * 1.02);
    k.roof(color, 0, y + i * h * 0.3 + 0.012, 0, w * f + 0.012, h * f * 0.94, d * f * 0.8);
  }
  const top = y + (tiers - 1) * h * 0.3 + h * (1 - (tiers - 1) * 0.22);
  const half = (w * (1 - (tiers - 1) * 0.22)) / 2;
  for (const sx of [-1, 1]) k.cone(C.gold, sx * half, top - 0.02, 0, 0.014, 0.12, { s: "gold", rz: -sx * 0.45, seg: 6 });
};

/** Bell-shaped golden stupa. */
const chedi = (k: Kit, x: number, y: number, z: number, h: number, color = C.gold, s: "gold" | "matte" = "gold") => {
  const p: [number, number][] = [
    [0.36, 0], [0.36, 0.05], [0.31, 0.07], [0.31, 0.12], [0.26, 0.14], [0.26, 0.18], [0.23, 0.22],
    [0.21, 0.34], [0.14, 0.45], [0.09, 0.47], [0.09, 0.51], [0.05, 0.54], [0.035, 0.7], [0.015, 0.88], [0, 1]
  ];
  k.lathe(color, x, y, z, p.map(([r, t]) => [r * h, t * h]), { s });
};

/** Khmer-style corncob tower, as at Wat Arun. */
export const prang = (k: Kit, x: number, y: number, z: number, h: number) => {
  const p: [number, number][] = [
    [0.3, 0], [0.3, 0.05], [0.25, 0.06], [0.25, 0.12], [0.2, 0.13], [0.2, 0.2], [0.15, 0.22], [0.15, 0.3], [0.125, 0.32],
    [0.135, 0.42], [0.13, 0.55], [0.11, 0.68], [0.08, 0.78], [0.04, 0.85], [0, 0.88]
  ];
  k.lathe("#e9dcc6", x, y, z, p.map(([r, t]) => [r * h, t * h]), { seg: 12 });
  for (const t of [0.12, 0.2, 0.3, 0.42, 0.55]) k.ring(C.gold, x, y + t * h, z, (t < 0.25 ? 0.22 : 0.14) * h, 0.008 * h, { s: "gold", seg: 12 });
  k.cone(C.gold, x, y + 0.86 * h, z, 0.018 * h, 0.14 * h, { s: "gold", seg: 6 });
};

const tower = (k: Kit, x: number, z: number, w: number, h: number, d: number, color = C.glass, lit = 0.5) =>
  k.box(color, x, 0, z, w, h, d, { s: "glass" }).windows(x, 0, z, w, h, d, { gap: 0.075, lit }).box(C.dark, x, h, z, w * 0.5, 0.03, d * 0.5);

const boat = (k: Kit, x: number, z: number, ry = 0, color = C.wood) =>
  k.at(x, 0, z, () => {
    k.box(color, 0, 0.02, 0, 0.3, 0.035, 0.08).box(color, 0.17, 0.035, 0, 0.09, 0.025, 0.06, { rz: 0.5 });
    k.box(C.sun, -0.02, 0.12, 0, 0.15, 0.01, 0.1).cyl(C.white, -0.02, 0.04, 0, 0.005, 0.08);
  }, { ry });

const car = (k: Kit, x: number, z: number, color: string, ry = 0) =>
  k.at(x, 0, z, () => {
    k.box(color, 0, 0.015, 0, 0.13, 0.035, 0.065).box(C.dark, -0.005, 0.05, 0, 0.07, 0.03, 0.055, { s: "glass" });
    k.box("#fff0c0", 0.067, 0.025, 0, 0.004, 0.014, 0.05, { s: "glow" }).box("#ff3030", -0.067, 0.025, 0, 0.004, 0.012, 0.05, { s: "glow" });
  }, { ry });

const train = (k: Kit, x: number, y: number, z: number, cars: number, color = C.ivory, stripe = C.red) => {
  for (let i = 0; i < cars; i += 1) {
    const cx = x + (i - (cars - 1) / 2) * 0.27;
    k.box(color, cx, y, z, 0.25, 0.1, 0.1).box(stripe, cx, y + 0.02, z, 0.252, 0.02, 0.102);
    k.box("#ffe6ac", cx, y + 0.05, z, 0.21, 0.028, 0.104, { s: "glow", glow: 1.2 });
  }
};

const sign = (k: Kit, x: number, y: number, z: number, w: number, h: number, color: string, glow = 1.7) =>
  k.box(C.dark, x, y, z, w + 0.02, h + 0.02, 0.02).panel(color, x, y + 0.01, z + 0.012, w, h, { s: "glow", glow });

/** One little scene per tile. Footprint ≈ 0.95 × 0.95, base at y=0, front facing +z. */
export const LANDMARKS: Record<string, (k: Kit) => void> = {
  /* ชุมชนเก่า */
  banglamphu: (k) => {
    ["#e8b98a", "#9fc6b8", "#f0d79a"].forEach((color, i) => {
      const x = (i - 1) * 0.29;
      k.box(color, x, 0, -0.08, 0.28, 0.42, 0.42).roof(C.brick, x, 0.42, -0.08, 0.29, 0.14, 0.46);
      k.windows(x, 0.17, -0.08, 0.26, 0.22, 0.42, { gap: 0.1, lit: 0.8 });
      k.box(["#d94b3d", "#2e8b6f", "#e0a030"][i], x, 0.15, 0.18, 0.27, 0.012, 0.14, { rx: 0.35 });
      k.box("#ffcf80", x, 0, 0.132, 0.2, 0.12, 0.005, { s: "glow", glow: 1.1 });
    });
    tree(k, 0.42, 0.32);
  },
  sampheng: (k) => {
    for (const [x, z, color] of [[-0.28, 0.12, "#e2483d"], [0.02, 0.18, "#f2b134"], [0.32, 0.12, "#2f9e8f"]] as const) {
      k.box(C.wood, x, 0, z, 0.24, 0.1, 0.18).pyramid(color, x, 0.24, z, 0.15, 0.1).cyl(C.white, x, 0.08, z, 0.008, 0.18);
      for (let i = 0; i < 4; i += 1) k.ball(["#ff8a3c", "#ffd23f", "#7ddf64", "#ff5d8f"][i], x - 0.08 + i * 0.055, 0.12, z + 0.04, 0.026, { seg: 6 });
    }
    k.box("#c9503a", 0, 0, -0.26, 0.86, 0.46, 0.24).roof(C.leafRoof, 0, 0.46, -0.26, 0.92, 0.12, 0.32).windows(0, 0.14, -0.26, 0.82, 0.3, 0.24, { gap: 0.11, lit: 0.7 });
    for (let i = 0; i < 5; i += 1) lantern(k, -0.36 + i * 0.18, 0.4 + Math.abs(i - 2) * 0.02, -0.02);
  },
  yaowarat: (k) => {
    for (const x of [-0.34, 0.34]) k.cyl(C.red, x, 0, 0.1, 0.045, 0.56).box(C.stone, x, 0, 0.1, 0.14, 0.05, 0.14);
    k.box(C.gold, 0, 0.5, 0.1, 0.82, 0.05, 0.08, { s: "gold" }).box(C.red, 0, 0.55, 0.1, 0.72, 0.09, 0.06);
    k.roof(C.leafRoof, 0, 0.64, 0.1, 0.94, 0.12, 0.26).roof(C.leafRoof, 0, 0.74, 0.1, 0.5, 0.12, 0.2);
    k.ball(C.gold, 0, 0.89, 0.1, 0.035, { s: "gold" });
    lantern(k, -0.18, 0.42, 0.1).box("#8a3a35", -0.22, 0, -0.28, 0.4, 0.62, 0.3).box("#a8604a", 0.22, 0, -0.28, 0.4, 0.5, 0.3);
    lantern(k, 0.18, 0.42, 0.1);
    k.windows(-0.22, 0.05, -0.28, 0.38, 0.52, 0.3, { lit: 0.6 }).windows(0.22, 0.05, -0.28, 0.38, 0.4, 0.3, { lit: 0.6 });
    sign(k, -0.36, 0.2, -0.1, 0.08, 0.34, "#ff3d6e");
    sign(k, 0.12, 0.16, -0.1, 0.08, 0.3, "#ffd23f");
    sign(k, 0.34, 0.2, -0.1, 0.07, 0.24, "#4fe3ff");
  },
  talingnam: (k) => {
    k.box(C.water, 0, 0, 0.12, 0.94, 0.02, 0.64, { s: "glass" });
    boat(k, -0.22, 0.24, 0.3);
    boat(k, 0.24, 0.1, -0.5, "#a8683c");
    boat(k, 0.12, 0.36, 0.1, "#6b3f27");
    k.at(0, 0, -0.26, () => {
      for (const x of [-0.3, 0, 0.3]) for (const z of [-0.1, 0.1]) k.cyl(C.teak, x, 0, z, 0.018, 0.16);
      k.box(C.wood, 0, 0.14, 0, 0.8, 0.03, 0.34).box("#a8683c", 0, 0.17, -0.02, 0.6, 0.2, 0.24);
      k.box("#ffcf80", 0, 0.2, 0.102, 0.18, 0.13, 0.004, { s: "glow", glow: 1.1 });
      k.at(0, 0, -0.02, () => thaiRoof(k, 0.37, 0.72, 0.34, 0.26, 1, "#9c4a2c"));
    });
    palm(k, -0.42, -0.1, 0.4);
    palm(k, 0.43, -0.14, 0.34);
  },
  khaosan: (k) => {
    k.box("#7a5a86", -0.24, 0, -0.18, 0.42, 0.52, 0.46).box("#d9824a", 0.24, 0, -0.18, 0.42, 0.42, 0.46);
    k.windows(-0.24, 0.2, -0.18, 0.4, 0.3, 0.46, { lit: 0.7 }).windows(0.24, 0.2, -0.18, 0.4, 0.2, 0.46, { lit: 0.7 });
    sign(k, -0.33, 0.16, 0.08, 0.16, 0.1, "#ff4fa0");
    sign(k, -0.12, 0.24, 0.08, 0.14, 0.12, "#4fe3ff");
    sign(k, 0.16, 0.18, 0.08, 0.2, 0.08, "#b6f04a");
    sign(k, 0.36, 0.26, 0.08, 0.1, 0.16, "#ffb627");
    for (const [x, color] of [[-0.3, C.red], [0.05, C.sun], [0.34, "#2fa36b"]] as const) {
      k.cone(color, x, 0.16, 0.28, 0.12, 0.06, { seg: 8 }).cyl(C.white, x, 0, 0.28, 0.007, 0.18).cyl(C.wood, x, 0.07, 0.28, 0.05, 0.01);
    }
  },

  /* ท่องเที่ยว */
  muaythai: (k) => {
    k.box(C.navy, 0, 0, 0, 0.84, 0.12, 0.72).box("#e8eef8", 0, 0.12, 0, 0.74, 0.015, 0.62);
    const corners = [[-0.36, -0.3, C.red], [0.36, -0.3, C.white], [-0.36, 0.3, C.white], [0.36, 0.3, "#2f6fe0"]] as const;
    for (const [x, z, color] of corners) k.cyl(color, x, 0.12, z, 0.026, 0.3);
    [0.22, 0.3, 0.38].forEach((y, i) => {
      const color = [C.white, C.red, "#2f6fe0"][i];
      for (const z of [-0.3, 0.3]) k.box(color, 0, y, z, 0.72, 0.012, 0.012);
      for (const x of [-0.36, 0.36]) k.box(color, x, y, 0, 0.012, 0.012, 0.6);
    });
    for (const [x, color, face] of [[-0.12, C.red, 1], [0.13, "#2f6fe0", -1]] as const) {
      k.cyl("#d59a6a", x, 0.13, 0, 0.032, 0.12).cyl(color, x, 0.13, 0, 0.036, 0.06).ball("#d59a6a", x, 0.29, 0, 0.034, { seg: 8 });
      k.ball(color, x + face * 0.075, 0.23, 0.02, 0.026, { seg: 8 });
    }
    k.box(C.dark, 0, 0.72, 0, 0.5, 0.02, 0.4);
    for (const x of [-0.18, 0, 0.18]) k.box("#fff6d8", x, 0.705, 0, 0.12, 0.014, 0.3, { s: "glow", glow: 1.8 });
    for (const x of [-0.4, 0.4]) k.box(C.steel, x, 0, -0.38, 0.03, 0.74, 0.03).box(C.steel, x / 2, 0.73, -0.2, 0.42, 0.015, 0.02, { ry: x > 0 ? 0.7 : -0.7 });
  },
  lumpini: (k) => {
    k.box("#4fa352", 0, 0, 0, 0.94, 0.03, 0.92).cyl(C.water, 0.08, 0.03, 0.12, 0.28, 0.012, { s: "glass", seg: 20 });
    k.at(-0.2, 0.03, -0.22, () => {
      k.cyl(C.ivory, 0, 0, 0, 0.18, 0.03, { seg: 8 });
      for (let i = 0; i < 6; i += 1) k.cyl(C.white, Math.cos((i / 6) * 6.283) * 0.14, 0.03, Math.sin((i / 6) * 6.283) * 0.14, 0.012, 0.18);
      k.cone(C.roof, 0, 0.21, 0, 0.21, 0.16, { seg: 8 }).cone(C.gold, 0, 0.36, 0, 0.014, 0.08, { s: "gold" });
    });
    k.at(0.14, 0.045, 0.14, () => k.ball(C.white, 0, 0.02, 0, 0.06, { sy: 0.6 }).cyl(C.white, 0.05, 0.03, 0, 0.012, 0.09, { rz: -0.25 }).ball(C.white, 0.075, 0.12, 0, 0.022).cone("#ff9f1c", 0.095, 0.115, 0, 0.01, 0.03, { rz: -1.5 }), { ry: 0.6 });
    for (const [x, z, s] of [[0.36, -0.3, 1.7], [0.16, -0.36, 1.4], [-0.4, 0.1, 1.5], [-0.34, 0.36, 1.2], [0.42, 0.02, 1.1], [0.4, 0.38, 1.3]]) tree(k, x, z, s, s > 1.3 ? C.leaf : C.leaf2);
  },
  siamsquare: (k) => {
    k.box("#e9e4f2", 0, 0, -0.14, 0.9, 0.4, 0.5).box(C.glassDark, 0, 0.05, 0.115, 0.84, 0.13, 0.01, { s: "glass" });
    k.box("#ffcf80", 0, 0.03, 0.122, 0.78, 0.09, 0.004, { s: "glow", glow: 1.1 });
    k.box(C.pink, -0.3, 0.4, -0.14, 0.26, 0.22, 0.4).box(C.cyan, 0.02, 0.4, -0.14, 0.3, 0.12, 0.44).box(C.sun, 0.34, 0.4, -0.14, 0.2, 0.3, 0.4);
    sign(k, 0, 0.2, 0.13, 0.36, 0.17, "#ff66c4");
    sign(k, -0.32, 0.21, 0.13, 0.18, 0.15, "#66e6ff");
    sign(k, 0.32, 0.21, 0.13, 0.18, 0.15, "#d9ff5c");
    for (let i = 0; i < 5; i += 1) k.cyl(["#ff5d8f", "#4f8cff", "#ffd23f", "#53d18c", "#c77dff"][i], -0.32 + i * 0.16, 0, 0.32, 0.018, 0.075).ball("#f0c39a", -0.32 + i * 0.16, 0.095, 0.32, 0.02, { seg: 6 });
  },

  /* ย่านธุรกิจ */
  bangrak: (k) => {
    k.box("#e6d3a8", -0.18, 0, 0.02, 0.5, 0.36, 0.42).roof(C.brick, -0.18, 0.36, 0.02, 0.54, 0.14, 0.46).windows(-0.18, 0.04, 0.02, 0.48, 0.3, 0.42, { gap: 0.1, lit: 0.7 });
    k.box("#e6d3a8", -0.18, 0, 0.24, 0.18, 0.5, 0.06).roof(C.brick, -0.18, 0.5, 0.24, 0.08, 0.1, 0.2, { ry: Math.PI / 2 }).ball("#fff3cf", -0.18, 0.42, 0.275, 0.035, { s: "glow" });
    tower(k, 0.28, -0.12, 0.3, 0.86, 0.3, C.glass);
    tower(k, 0.04, -0.34, 0.24, 0.66, 0.2, C.glassDark);
    k.ball(C.gold, 0.28, 0.94, -0.12, 0.07, { s: "gold" });
    tree(k, 0.32, 0.34, 1.1);
  },
  ladprao: (k) => {
    k.box(C.asphalt, 0, 0, 0.18, 0.94, 0.02, 0.5).box(C.white, 0, 0.021, 0.18, 0.8, 0.002, 0.014).box(C.white, 0, 0.021, 0.18, 0.014, 0.002, 0.44);
    k.box("#d9d3e6", 0, 0, -0.26, 0.86, 0.44, 0.34).box("#e2483d", 0, 0.34, -0.085, 0.5, 0.08, 0.02).windows(0, 0.02, -0.26, 0.82, 0.3, 0.34, { gap: 0.1, lit: 0.75 });
    sign(k, 0, 0.44, -0.12, 0.42, 0.13, "#ff8a3c");
    car(k, -0.22, 0.12, "#ff5fa8");
    car(k, 0.24, 0.24, "#7ddf64", Math.PI);
    car(k, 0.05, 0.36, "#ffd23f", Math.PI / 2);
    k.cyl(C.dark, -0.4, 0, 0.36, 0.01, 0.2).box(C.dark, -0.4, 0.2, 0.36, 0.035, 0.1, 0.03);
    ["#ff4040", "#ffc04a", "#4fe36a"].forEach((c, i) => k.ball(c, -0.4, 0.28 - i * 0.03, 0.378, 0.011, { s: "glow", glow: 2, seg: 6 }));
  },
  /* ตึกช้าง */
  phaholyothin: (k) => {
    const body = "#d9d5cf";
    for (const x of [-0.27, 0, 0.27]) k.box(body, x, 0, 0, 0.17, 0.62, 0.3).windows(x, 0.05, 0, 0.15, 0.54, 0.3, { gap: 0.08, lit: 0.55 });
    k.box(body, 0, 0.62, 0, 0.72, 0.22, 0.32).box("#5c6a86", 0, 0.68, 0, 0.73, 0.06, 0.325, { s: "glass" });
    k.cyl(C.dark, 0.27, 0.72, 0.162, 0.05, 0.02, { rx: Math.PI / 2, seg: 16 }).cyl(C.white, 0.27, 0.72, 0.17, 0.026, 0.02, { rx: Math.PI / 2, seg: 12 });
    k.box(C.gold, 0.4, 0.42, 0, 0.07, 0.24, 0.09).box(C.white, 0.42, 0.34, 0.09, 0.03, 0.14, 0.03, { rz: 0.25 }).box("#b9b2ab", 0.1, 0.56, 0.17, 0.2, 0.24, 0.02);
    tree(k, -0.42, 0.34, 1.2);
    tree(k, 0.4, 0.36, 1.1, C.leaf2);
    car(k, 0, 0.36, C.cyan);
  },

  /* ช้อปปิ้ง */
  silom: (k) => {
    tower(k, -0.26, -0.1, 0.28, 0.78, 0.32, "#6f86a8");
    tower(k, 0.08, -0.22, 0.3, 1, 0.3, C.glassDark);
    k.pyramid(C.gold, 0.08, 1.03, -0.22, 0.13, 0.16, { s: "gold" });
    k.box(C.ivory, 0.32, 0, 0.14, 0.32, 0.24, 0.32).roof(C.stone, 0.32, 0.24, 0.14, 0.34, 0.09, 0.34, { ry: Math.PI / 2 });
    for (let i = 0; i < 4; i += 1) k.cyl(C.white, 0.21 + i * 0.075, 0, 0.32, 0.016, 0.22);
    k.cyl(C.gold, -0.26, 0.05, 0.2, 0.09, 0.025, { s: "gold", rx: Math.PI / 2, seg: 20 });
    k.box(C.asphalt, 0, 0, 0.4, 0.94, 0.012, 0.12);
    car(k, -0.1, 0.4, C.red);
  },
  sukhumvit: (k) => {
    tower(k, -0.3, -0.2, 0.24, 0.9, 0.26, C.glass);
    tower(k, 0, -0.26, 0.26, 1.08, 0.24, "#8b7fb8");
    tower(k, 0.31, -0.2, 0.24, 0.72, 0.28, C.glassDark);
    for (const x of [-0.34, 0, 0.34]) k.cyl(C.stone, x, 0, 0.16, 0.035, 0.26);
    k.box(C.stone, 0, 0.25, 0.16, 0.94, 0.03, 0.16);
    train(k, 0.05, 0.285, 0.16, 3, C.ivory, "#2f6fe0");
    car(k, -0.2, 0.36, "#ff5fa8");
    car(k, 0.22, 0.4, C.sun, Math.PI);
  },
  /* ไอคอนสยาม */
  iconsiam: (k) => {
    k.box(C.glassDark, 0, 0, -0.16, 0.92, 0.3, 0.46, { s: "glass" }).windows(0, 0, -0.16, 0.9, 0.28, 0.46, { gap: 0.07, lit: 0.8 });
    for (let i = 0; i < 9; i += 1) {
      const t = (i - 4) / 4;
      const h = 0.42 + Math.cos(t * 1.5) * 0.22;
      k.box(C.gold, t * 0.42, 0, 0.1 - Math.abs(t) * 0.08, 0.06, h, 0.05, { s: "gold", rx: -0.1 });
      k.box("#ffd98a", t * 0.42 + 0.05, 0.02, 0.1 - Math.abs(t) * 0.08, 0.025, h * 0.85, 0.02, { s: "glow", rx: -0.1, glow: 1.3 });
    }
    k.box(C.glass, -0.26, 0.3, -0.28, 0.22, 0.86, 0.18, { s: "glass", rz: 0 }).windows(-0.26, 0.3, -0.28, 0.22, 0.86, 0.18, { gap: 0.07 });
    k.box(C.glass, 0.24, 0.3, -0.28, 0.2, 0.66, 0.18, { s: "glass" }).windows(0.24, 0.3, -0.28, 0.2, 0.66, 0.18, { gap: 0.07 });
    k.box(C.water, 0, 0, 0.38, 0.94, 0.015, 0.18, { s: "glass" });
    boat(k, 0.1, 0.38);
  },

  /* ไลฟ์สไตล์ */
  thonglor: (k) => {
    k.box("#3f3a5c", -0.12, 0, -0.14, 0.62, 0.5, 0.46).windows(-0.12, 0.04, -0.14, 0.6, 0.42, 0.46, { lit: 0.5 }).box(C.wood, -0.12, 0.5, -0.14, 0.66, 0.02, 0.5);
    for (let i = 0; i < 5; i += 1) k.ball("#ffd98a", -0.38 + i * 0.13, 0.62 + (i % 2) * 0.02, 0.08, 0.016, { s: "glow", glow: 2, seg: 6 });
    // cocktail glass
    k.at(0.33, 0, 0.12, () => {
      k.cyl(C.steel, 0, 0, 0, 0.12, 0.02, { s: "glass" }).cyl(C.steel, 0, 0.02, 0, 0.014, 0.3, { s: "glass" });
      k.cyl("#ff4fa0", 0, 0.3, 0, 0.012, 0.2, { r2: 0.19, s: "glow", glow: 1.25, seg: 20 });
      k.ball("#8be04e", 0.1, 0.53, 0.02, 0.035).cyl(C.white, 0.05, 0.4, 0, 0.006, 0.3, { rz: -0.5 });
    });
    k.box(C.teak, -0.2, 0, 0.3, 0.4, 0.09, 0.08);
  },
  ekkamai: (k) => {
    k.box("#2e2a44", 0, 0, -0.24, 0.8, 0.5, 0.3).box("#ff5fa8", 0, 0.44, -0.08, 0.7, 0.03, 0.01, { s: "glow" });
    for (const x of [-0.33, 0.33]) {
      k.box(C.dark, x, 0, 0.06, 0.2, 0.44, 0.18);
      k.cyl("#5a5568", x, 0.13, 0.152, 0.075, 0.012, { rx: Math.PI / 2, seg: 18 }).cyl("#5a5568", x, 0.32, 0.152, 0.045, 0.012, { rx: Math.PI / 2, seg: 16 });
      k.ring(C.violet, x, 0.13, 0.166, 0.075, 0.008, { s: "glow", rx: Math.PI / 2, glow: 2 });
    }
    k.cyl("#15121f", 0, 0.05, 0.2, 0.22, 0.02, { seg: 28 }).cyl(C.sun, 0, 0.07, 0.2, 0.07, 0.006, { s: "glow", glow: 1.2, seg: 20 }).box(C.dark, 0, 0, 0.2, 0.5, 0.05, 0.46);
    k.ball("#53f0c4", -0.09, 0.6, 0, 0.05, { s: "glow" }).ball("#53f0c4", 0.12, 0.65, 0, 0.05, { s: "glow" });
    k.box("#53f0c4", -0.047, 0.62, 0, 0.014, 0.22, 0.014, { s: "glow" }).box("#53f0c4", 0.163, 0.67, 0, 0.014, 0.22, 0.014, { s: "glow" }).box("#53f0c4", 0.058, 0.84, 0, 0.23, 0.035, 0.014, { s: "glow", rz: 0.23 });
  },
  phrompong: (k) => {
    k.box(C.ivory, 0, 0, -0.16, 0.9, 0.3, 0.52).windows(0, 0.02, -0.16, 0.86, 0.26, 0.52, { gap: 0.09, lit: 0.8 });
    for (let i = 0; i < 14; i += 1) {
      const a = i * 0.72;
      k.cyl(i % 2 ? C.white : "#dfe8f5", Math.cos(a) * 0.13 + 0.08, 0.3 + i * 0.035, Math.sin(a) * 0.1 - 0.12, 0.17, 0.018, { seg: 16 });
      if (i % 2) k.ball(C.leaf2, Math.cos(a) * 0.24 + 0.08, 0.335 + i * 0.035, Math.sin(a) * 0.2 - 0.12, 0.04, { seg: 6 });
    }
    k.cyl(C.glass, 0.08, 0.3, -0.12, 0.1, 0.5, { s: "glass" });
    tower(k, -0.32, -0.28, 0.2, 0.84, 0.2, C.glass);
    for (const x of [-0.36, -0.12, 0.14, 0.38]) palm(k, x, 0.26, 0.26);
  },

  /* ห้างหรู */
  gaysorn: (k) => {
    k.box(C.ivory, 0, 0, -0.08, 0.84, 0.36, 0.56).windows(0, 0.02, -0.08, 0.8, 0.3, 0.56, { gap: 0.12, lit: 0.9 }).box(C.gold, 0, 0.35, -0.08, 0.88, 0.03, 0.6, { s: "gold" });
    k.at(0, 0.42, -0.08, () => {
      k.lathe("#5fe0ff", 0, 0, 0, [[0, 0], [0.24, 0.22]], { s: "glow", glow: 0.75, seg: 8, fade: 0.45 });
      k.lathe("#d6f8ff", 0, 0, 0, [[0.24, 0.22], [0.15, 0.31], [0, 0.31]], { s: "glass", seg: 8, facet: true });
      for (let i = 0; i < 8; i += 1) k.box("#e8fcff", Math.cos((i / 8) * 6.283) * 0.12, 0.105, Math.sin((i / 8) * 6.283) * 0.12, 0.008, 0.008, 0.32, { s: "glow", glow: 1.3, ry: Math.PI / 2 - (i / 8) * 6.283, rx: 0.74 });
    });
    for (const x of [-0.3, 0.3]) k.cyl(C.white, x, 0, 0.24, 0.03, 0.34);
    k.box(C.red, 0, 0.005, 0.32, 0.16, 0.006, 0.26);
  },
  centralworld: (k) => {
    k.box("#8b2030", 0, 0, -0.14, 0.94, 0.46, 0.5).box(C.glassDark, 0, 0.06, 0.112, 0.88, 0.3, 0.01, { s: "glass" });
    k.windows(0, 0.04, 0.0, 0.86, 0.32, 0.24, { gap: 0.08, lit: 0.75 });
    sign(k, 0, 0.36, 0.12, 0.44, 0.14, "#ff3d3d", 1.9);
    tower(k, 0.28, -0.28, 0.24, 1.06, 0.2, C.glass);
    k.at(-0.26, 0, 0.32, () => {
      k.cone("#1f7a4a", 0, 0, 0, 0.13, 0.4, { seg: 10 });
      for (let i = 0; i < 10; i += 1) k.ball(["#ff5050", "#ffd23f", "#66e6ff"][i % 3], Math.cos(i * 2.2) * (0.12 - i * 0.011), 0.04 + i * 0.034, Math.sin(i * 2.2) * (0.12 - i * 0.011), 0.013, { s: "glow", glow: 2, seg: 5 });
      k.ball(C.sun, 0, 0.42, 0, 0.03, { s: "glow", glow: 2.2, seg: 6 });
    });
  },
  paragon: (k) => {
    k.box(C.ivory, 0, 0, -0.2, 0.94, 0.34, 0.44).windows(0, 0.02, -0.2, 0.9, 0.3, 0.44, { gap: 0.1, lit: 0.8 });
    k.at(0, 0, 0.02, () => {
      k.lathe("#a9deff", 0, 0, 0, [[0.3, 0], [0.34, 0.22], [0.2, 0.5], [0, 0.66]], { s: "glass", seg: 6, facet: true });
      k.cyl("#ffd98a", 0, 0, 0, 0.345, 0.012, { s: "glow", seg: 6 }).ring("#bff0ff", 0, 0.22, 0, 0.342, 0.008, { s: "glow", seg: 6 }).ring("#bff0ff", 0, 0.5, 0, 0.202, 0.007, { s: "glow", seg: 6 });
    });
    k.cyl(C.water, 0, 0, 0.38, 0.12, 0.02, { s: "glass", seg: 16 }).cone("#cdf3ff", 0, 0.02, 0.38, 0.035, 0.16, { s: "glow", glow: 1.2 });
    for (const x of [-0.38, 0.38]) palm(k, x, 0.3, 0.36);
  },

  /* ไฮโซ */
  asoke: (k) => {
    tower(k, -0.26, -0.16, 0.3, 1.05, 0.34, "#7a9cc6", 0.6);
    tower(k, 0.26, -0.18, 0.28, 0.88, 0.32, "#4a6490", 0.6);
    k.box(C.gold, -0.26, 1.05, -0.16, 0.32, 0.03, 0.36, { s: "gold" });
    k.box(C.ivory, 0, 0, 0.02, 0.24, 0.32, 0.24).box("#ffcf80", 0, 0.03, 0.142, 0.18, 0.22, 0.004, { s: "glow", glow: 1.2 });
    for (const x of [-0.34, 0, 0.34]) k.cyl(C.stone, x, 0, 0.34, 0.03, 0.2);
    k.box(C.stone, 0, 0.2, 0.34, 0.94, 0.025, 0.13);
    train(k, 0, 0.228, 0.34, 3, C.ivory, "#2fa36b");
  },
  /* มหานคร */
  sathorn: (k) => {
    const steps = 22;
    for (let i = 0; i < steps; i += 1) {
      const bite = i > 4 && i < 18 ? 1 : 0;
      const a = i * 0.55;
      const dx = bite * Math.cos(a) * 0.035;
      const dz = bite * Math.sin(a) * 0.035;
      k.box(i % 2 ? "#5b7fb0" : "#456690", dx, i * 0.062, -0.1 + dz, 0.34 - bite * 0.03, 0.058, 0.34 - bite * 0.03, { s: "glass" });
    }
    k.windows(0, 0, -0.1, 0.36, steps * 0.062, 0.36, { gap: 0.062, lit: 0.4 });
    k.box(C.gold, 0, steps * 0.062, -0.1, 0.24, 0.05, 0.24, { s: "gold" }).cone("#ff5050", 0, steps * 0.062 + 0.05, -0.1, 0.012, 0.16, { s: "glow" });
    k.box(C.ivory, 0.32, 0, 0.18, 0.24, 0.2, 0.26).box(C.ivory, -0.32, 0, 0.2, 0.22, 0.14, 0.24).windows(0.32, 0, 0.18, 0.24, 0.2, 0.26, { lit: 0.9 });
    for (const x of [-0.16, 0.12]) tree(k, x, 0.34, 1.3);
  },

  /* ขนส่ง */
  hualamphong: (k) => {
    k.arch(C.ivory, 0, 0.06, -0.12, 0.36, 0.52).arch("#ffd98a", 0, 0.065, 0.142, 0.29, 0.012, { s: "glow", glow: 0.9 });
    for (let i = 0; i < 5; i += 1) k.box(C.stone, -0.24 + i * 0.12, 0.065, 0.152, 0.012, 0.3 - Math.abs(i - 2) * 0.05, 0.008);
    k.box(C.stone, 0, 0, 0.0, 0.94, 0.06, 0.8).box(C.ivory, 0, 0.06, 0.14, 0.86, 0.2, 0.12);
    for (let i = 0; i < 8; i += 1) k.box(C.stone, -0.36 + i * 0.103, 0.06, 0.21, 0.02, 0.18, 0.02);
    k.ball("#fff3cf", 0, 0.36, 0.115, 0.05, { s: "glow", glow: 1.5 });
    k.box(C.dark, 0, 0.061, 0.32, 0.94, 0.006, 0.1);
    train(k, 0.04, 0.07, 0.32, 3, "#e9d9c0", "#7d3cc2");
  },
  bangkokport: (k) => {
    k.box(C.asphalt, 0, 0, -0.05, 0.94, 0.05, 0.6).box(C.water, 0, 0, 0.36, 0.94, 0.015, 0.22, { s: "glass" });
    const boxes = ["#e2483d", "#2f6fe0", "#f2b134", "#2fa36b", "#ff8a3c", "#7a5af0"];
    for (let i = 0; i < 9; i += 1) k.box(boxes[i % 6], -0.32 + (i % 3) * 0.2, 0.05 + Math.floor(i / 3) * 0.085, -0.22, 0.18, 0.08, 0.1);
    k.at(0.3, 0.05, 0.02, () => {
      for (const z of [-0.12, 0.12]) k.box("#ff6b35", 0, 0, z, 0.03, 0.56, 0.03);
      k.box("#ff6b35", 0, 0.54, 0.1, 0.05, 0.035, 0.72).box("#ff6b35", 0, 0.56, 0, 0.03, 0.18, 0.03).box(C.dark, 0, 0.36, 0.34, 0.004, 0.18, 0.004).box("#2f6fe0", 0, 0.28, 0.34, 0.16, 0.08, 0.09);
    });
    k.at(-0.18, 0.012, 0.37, () => k.box(C.navy, 0, 0, 0, 0.44, 0.07, 0.11).box(C.ivory, -0.15, 0.07, 0, 0.08, 0.1, 0.08).box("#e2483d", 0.04, 0.07, 0, 0.2, 0.05, 0.08));
  },
  btsstation: (k) => {
    for (const x of [-0.3, 0.3]) k.cyl(C.stone, x, 0, 0, 0.05, 0.34).box(C.stone, x, 0.3, 0, 0.12, 0.05, 0.5);
    k.box("#d8dde8", 0, 0.35, 0, 0.94, 0.04, 0.6);
    train(k, 0, 0.395, 0.14, 3, C.white, "#2f6fe0");
    for (const x of [-0.38, 0, 0.38]) k.box(C.steel, x, 0.39, -0.22, 0.02, 0.26, 0.02);
    k.box("#2fa36b", 0, 0.65, -0.06, 0.9, 0.022, 0.5, { rx: 0.12 }).box("#fff3cf", 0, 0.62, -0.06, 0.7, 0.012, 0.04, { s: "glow" });
    for (let i = 0; i < 6; i += 1) k.box(C.steel, 0.36, i * 0.06, 0.3 + (5 - i) * 0.03, 0.14, 0.02, 0.04);
    car(k, -0.1, 0.4, C.pink);
  },
  laemchabang: (k) => {
    k.box(C.water, 0, 0, 0, 0.94, 0.02, 0.9, { s: "glass" });
    k.at(0, 0.02, 0.02, () => {
      k.box("#b3282d", 0, 0, 0, 0.8, 0.07, 0.24).box(C.navy, 0, 0.07, 0, 0.84, 0.07, 0.26).box(C.navy, 0.44, 0.09, 0, 0.1, 0.07, 0.18, { ry: 0.78 });
      const boxes = ["#e2483d", "#f2b134", "#2fa36b", "#ff8a3c", "#4f8cff", "#c77dff"];
      for (let i = 0; i < 24; i += 1) k.box(boxes[(i * 5 + (i >> 2)) % 6], -0.12 + (i % 4) * 0.125, 0.14 + Math.floor(i / 8) * 0.075, i % 8 < 4 ? -0.06 : 0.06, 0.115, 0.07, 0.11);
      k.box(C.ivory, -0.32, 0.14, 0, 0.13, 0.28, 0.22).windows(-0.32, 0.2, 0, 0.13, 0.2, 0.22, { gap: 0.06, lit: 0.8 }).cyl("#ff6b35", -0.32, 0.42, 0, 0.035, 0.12);
    });
  },

  /* สาธารณูปโภค */
  power: (k) => {
    k.box("#59505f", 0, 0, 0, 0.9, 0.03, 0.84);
    k.at(-0.14, 0.03, -0.1, () => {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(C.steel, sx * 0.075, 0, sz * 0.075, 0.018, 0.86, 0.018, { rz: sx * 0.085, rx: -sz * 0.085 });
      for (const [y, w] of [[0.2, 0.24], [0.42, 0.18], [0.64, 0.5], [0.78, 0.36]]) k.box(C.steel, 0, y, 0, w, 0.018, 0.03);
      for (const x of [-0.23, 0.23, -0.16, 0.16]) k.ball("#7fe9ff", x, Math.abs(x) > 0.2 ? 0.61 : 0.75, 0, 0.018, { s: "glow", glow: 2.2, seg: 6 });
    });
    k.at(0.26, 0.03, 0.14, () => {
      k.box("#6d7f96", 0, 0, 0, 0.26, 0.2, 0.2);
      for (const x of [-0.08, 0, 0.08]) k.cyl("#b46a3c", x, 0.2, 0, 0.022, 0.09).ball(C.steel, x, 0.3, 0, 0.018, { seg: 6 });
    });
    // lightning bolt
    k.at(0.24, 0.42, -0.12, () => k.box("#ffe14a", 0.03, 0.16, 0, 0.09, 0.2, 0.03, { s: "glow", rz: -0.35, glow: 2 }).box("#ffe14a", -0.02, 0, 0, 0.09, 0.2, 0.03, { s: "glow", rz: -0.35, glow: 2 }));
  },
  water: (k) => {
    k.box("#59605f", 0, 0, 0, 0.9, 0.03, 0.84);
    for (let i = 0; i < 6; i += 1) k.cyl(C.stone, Math.cos((i / 6) * 6.283) * 0.19 - 0.1, 0.03, Math.sin((i / 6) * 6.283) * 0.19 - 0.1, 0.022, 0.42);
    k.lathe("#d8e6f0", -0.1, 0.44, -0.1, [[0, 0], [0.24, 0.03], [0.3, 0.14], [0.28, 0.26], [0.14, 0.34], [0, 0.36]], { seg: 20 }).ring("#2f8fe0", -0.1, 0.6, -0.1, 0.3, 0.014);
    k.lathe("#4fc3ff", 0.28, 0.16, 0.2, [[0, 0], [0.1, 0.05], [0.12, 0.13], [0.07, 0.24], [0, 0.36]], { s: "glow", glow: 1.15, seg: 14 });
    k.cyl(C.water, 0.28, 0.03, 0.2, 0.16, 0.03, { s: "glass", seg: 20 }).cyl("#2f8fe0", -0.1, 0.03, 0.26, 0.04, 0.5, { rz: Math.PI / 2 });
  },

  /* งานบุญ / ดวง / ภาษี */
  merit: (k) => {
    k.cyl(C.stone, 0, 0, 0, 0.42, 0.05, { seg: 8 }).cyl(C.ivory, 0, 0.05, 0, 0.34, 0.05, { seg: 8 });
    // พุ่มผ้าป่า — the money tree
    k.lathe(C.gold, 0, 0.1, 0, [[0.2, 0], [0.23, 0.05], [0.12, 0.1], [0.06, 0.16]], { s: "gold", seg: 12 });
    for (let i = 0; i < 34; i += 1) {
      const t = i / 34;
      const a = i * 2.4;
      const r = 0.24 * (1 - t) + 0.02;
      k.box(["#7ddf9a", "#ff9ec2", "#8fd0ff", "#ffe08a", "#ff8a6b"][i % 5], Math.cos(a) * r, 0.26 + t * 0.48, Math.sin(a) * r, 0.1, 0.055, 0.008, { ry: -a + Math.PI / 2, rx: -0.3 });
    }
    k.cyl(C.wood, 0, 0.2, 0, 0.02, 0.56).cone(C.gold, 0, 0.76, 0, 0.03, 0.12, { s: "gold" });
    for (const [x, z] of [[-0.3, 0.22], [0.3, 0.22]]) k.cyl(C.sun, x, 0.05, z, 0.02, 0.14).cone("#ffd98a", x, 0.19, z, 0.016, 0.06, { s: "glow", glow: 2.4 });
  },
  fortune: (k) => {
    k.cyl("#3d2466", 0, 0, 0, 0.42, 0.06, { seg: 10 }).ring(C.gold, 0, 0.06, 0, 0.4, 0.014, { s: "gold" });
    // กระบอกเซียมซี — fortune sticks
    k.at(-0.02, 0.06, 0.02, () => {
      k.cyl(C.red, 0, 0, 0, 0.13, 0.3, { r2: 0.15, seg: 14 }).ring(C.gold, 0, 0.03, 0, 0.135, 0.014, { s: "gold" }).ring(C.gold, 0, 0.29, 0, 0.152, 0.014, { s: "gold" });
      for (let i = 0; i < 11; i += 1) {
        const a = i * 2.4;
        const r = 0.02 + (i / 11) * 0.09;
        k.box(i % 4 === 0 ? C.sun : C.cream, Math.cos(a) * r, 0.18, Math.sin(a) * r, 0.022, 0.32 + (i % 3) * 0.05, 0.008, { rz: -Math.cos(a) * 0.28, rx: Math.sin(a) * 0.28 });
      }
    }, { ry: 0.2 });
    for (let i = 0; i < 5; i += 1) k.ball(["#c9a0ff", "#ffe08a"][i % 2], Math.cos(i * 1.26 + 0.4) * 0.34, 0.42 + (i % 3) * 0.12, Math.sin(i * 1.26 + 0.4) * 0.26, 0.026, { s: "glow", glow: 2, seg: 4 });
  },
  "tax-land": (k) => {
    k.box(C.stone, 0, 0, 0, 0.92, 0.05, 0.74).box(C.stone, 0, 0.05, -0.02, 0.84, 0.04, 0.6).box(C.ivory, 0, 0.09, -0.12, 0.76, 0.3, 0.34);
    for (let i = 0; i < 6; i += 1) k.cyl(C.white, -0.33 + i * 0.132, 0.09, 0.16, 0.026, 0.3);
    k.box(C.ivory, 0, 0.39, 0, 0.82, 0.05, 0.5).roof(C.roof, 0, 0.44, 0, 0.5, 0.16, 0.84, { ry: Math.PI / 2 }).ball(C.gold, 0, 0.5, 0.256, 0.045, { s: "gold", sy: 1 });
    k.cyl(C.steel, 0, 0.58, -0.05, 0.008, 0.34);
    ["#d92b2b", "#ffffff", "#2b3f9e", "#ffffff", "#d92b2b"].forEach((c, i) => k.box(c, 0.1, 0.8 + i * 0.022, -0.05, 0.19, 0.022, 0.006));
  },
  "tax-hospital": (k) => {
    k.box(C.white, 0, 0, -0.1, 0.6, 0.62, 0.46).windows(0, 0.06, -0.1, 0.58, 0.5, 0.46, { gap: 0.1, lit: 0.75, warm: false });
    k.box("#dfe8f5", -0.36, 0, -0.02, 0.22, 0.34, 0.4).box("#dfe8f5", 0.36, 0, -0.02, 0.22, 0.34, 0.4).box("#2fa39b", 0, 0.62, -0.1, 0.62, 0.03, 0.48);
    k.box("#ff3b3b", 0, 0.42, 0.135, 0.2, 0.06, 0.02, { s: "glow" }).box("#ff3b3b", 0, 0.35, 0.135, 0.06, 0.2, 0.02, { s: "glow" });
    k.at(0.16, 0, 0.34, () => k.box(C.white, 0, 0.02, 0, 0.2, 0.09, 0.09).box(C.red, 0, 0.05, 0, 0.202, 0.02, 0.092).box("#4f8cff", 0.05, 0.11, 0, 0.03, 0.016, 0.05, { s: "glow", glow: 2.4 }));
  },

  /* มุมกระดาน */
  go: (k) => {
    for (const x of [-0.42, 0.42]) k.box(C.gold, x, 0, 0, 0.09, 0.66, 0.09, { s: "gold" }).box(C.red, x, 0, 0, 0.13, 0.08, 0.13);
    k.box(C.red, 0, 0.6, 0, 0.98, 0.17, 0.1).box(C.gold, 0, 0.76, 0, 1.02, 0.03, 0.12, { s: "gold" }).box(C.gold, 0, 0.58, 0, 1.02, 0.025, 0.12, { s: "gold" });
    k.box("#7dff9a", -0.02, 0.665, 0.056, 0.34, 0.035, 0.008, { s: "glow" }).box("#7dff9a", -0.17, 0.695, 0.056, 0.13, 0.035, 0.008, { s: "glow", rz: 0.8 }).box("#7dff9a", -0.17, 0.635, 0.056, 0.13, 0.035, 0.008, { s: "glow", rz: -0.8 });
    for (const [x, z, n] of [[-0.18, 0.02, 7], [0, -0.06, 11], [0.17, 0.04, 5], [0.05, 0.14, 3]]) {
      for (let i = 0; i < n; i += 1) k.cyl(C.gold, x + Math.sin(i * 3) * 0.006, i * 0.027, z, 0.075, 0.022, { s: "gold", seg: 18 });
    }
  },
  jail: (k) => {
    k.box("#8d8490", 0, 0, 0, 0.92, 0.05, 0.78).box("#6f6675", 0, 0.05, -0.34, 0.92, 0.6, 0.08);
    for (const x of [-0.42, 0.42]) k.box("#8d8490", x, 0.05, 0, 0.1, 0.72, 0.1).pyramid("#5b5262", x, 0.77, 0, 0.075, 0.12);
    for (let i = 0; i < 7; i += 1) k.cyl(C.steel, -0.31 + i * 0.103, 0.05, 0.02, 0.013, 0.6);
    k.box("#5b5262", 0, 0.62, 0, 0.86, 0.06, 0.09).box("#ff8a3c", 0, 0.7, 0.03, 0.4, 0.1, 0.03);
    k.box(C.gold, 0.1, 0.3, 0.035, 0.06, 0.07, 0.02, { s: "gold" });
  },
  parking: (k) => {
    k.box(C.asphalt, 0, 0, 0.02, 0.96, 0.02, 0.84);
    for (const x of [-0.32, 0, 0.32]) k.box(C.white, x, 0.021, 0.1, 0.014, 0.002, 0.5);
    k.cyl(C.steel, 0, 0, -0.32, 0.02, 0.5).box("#1f7fe8", 0, 0.46, -0.32, 0.3, 0.3, 0.04);
    k.at(0, 0.5, -0.294, () => k.box(C.white, -0.055, 0, 0, 0.045, 0.22, 0.01, { s: "glow", glow: 1.3 }).box(C.white, 0.01, 0.18, 0, 0.12, 0.04, 0.01, { s: "glow", glow: 1.3 }).box(C.white, 0.01, 0.08, 0, 0.12, 0.04, 0.01, { s: "glow", glow: 1.3 }).box(C.white, 0.055, 0.1, 0, 0.04, 0.1, 0.01, { s: "glow", glow: 1.3 }));
    k.at(-0.17, 0.02, 0.06, () => TOKENS.tuktuk(k, "#2fa36b"), { s: 0.62, ry: -Math.PI / 2 });
    k.at(0.16, 0.02, 0.06, () => TOKENS.tuktuk(k, "#ff5fa8"), { s: 0.62, ry: -Math.PI / 2 });
  },
  gotojail: (k) => {
    k.box(C.stone, 0, 0, 0, 0.94, 0.05, 0.8).box("#e8e3da", 0, 0.05, -0.1, 0.74, 0.36, 0.44).box("#8b2030", 0, 0.41, -0.1, 0.8, 0.06, 0.5);
    k.windows(0, 0.1, -0.1, 0.7, 0.26, 0.44, { gap: 0.13, lit: 0.9 });
    k.box("#ff3030", -0.1, 0.47, -0.06, 0.16, 0.07, 0.09, { s: "glow", glow: 2.6 }).box("#3a6bff", 0.1, 0.47, -0.06, 0.16, 0.07, 0.09, { s: "glow", glow: 2.6 });
    k.at(-0.06, 0.05, 0.3, () => {
      k.box(C.white, 0, 0.03, 0, 0.36, 0.07, 0.16).box("#8b2030", 0, 0.05, 0, 0.362, 0.025, 0.162).box(C.dark, -0.01, 0.1, 0, 0.18, 0.06, 0.14, { s: "glass" });
      k.box("#ff3030", 0, 0.16, 0.035, 0.035, 0.022, 0.05, { s: "glow", glow: 2.6 }).box("#3a6bff", 0, 0.16, -0.035, 0.035, 0.022, 0.05, { s: "glow", glow: 2.6 });
      for (const [x, z] of [[-0.11, 0.08], [0.11, 0.08], [-0.11, -0.08], [0.11, -0.08]]) k.cyl(C.dark, x, 0.035, z - 0.012, 0.035, 0.024, { rx: Math.PI / 2 });
    });
  }
};

/** Tile id → landmark. Cards share a scene; everything else has its own. */
export function landmarkFor(tileId: string): (k: Kit) => void {
  if (tileId.startsWith("comm-")) return LANDMARKS.merit;
  if (tileId.startsWith("chance-")) return LANDMARKS.fortune;
  return LANDMARKS[tileId];
}

/** The eight pieces. About 0.5 wide and 0.6 tall, facing +x (the way they travel). */
export const TOKENS: Record<string, (k: Kit, color: string) => void> = {
  tuktuk: (k, color) => {
    k.box(color, -0.03, 0.07, 0, 0.42, 0.1, 0.27).box(color, 0.2, 0.09, 0, 0.12, 0.16, 0.2).box(C.sun, -0.05, 0.42, 0, 0.44, 0.03, 0.3).box(color, -0.05, 0.445, 0, 0.36, 0.02, 0.24);
    for (const [x, z] of [[0.13, 0.12], [0.13, -0.12], [-0.23, 0.12], [-0.23, -0.12]]) k.cyl(C.white, x, 0.16, z, 0.012, 0.27);
    k.box("#a63a2c", -0.17, 0.16, 0, 0.12, 0.09, 0.23).box("#a63a2c", -0.24, 0.2, 0, 0.04, 0.16, 0.23).box(C.dark, 0.05, 0.16, 0, 0.09, 0.06, 0.12);
    k.box("#bfe6ff", 0.16, 0.25, 0, 0.012, 0.15, 0.2, { s: "glass" }).ball("#fff0c0", 0.265, 0.17, 0, 0.04, { s: "glow", glow: 2 });
    for (const [x, z] of [[0.2, 0], [-0.17, 0.12], [-0.17, -0.12]]) k.cyl(C.dark, x, 0.07, z - 0.025, 0.07, 0.05, { rx: Math.PI / 2, seg: 14 }).cyl(C.steel, x, 0.07, z - 0.028, 0.035, 0.056, { rx: Math.PI / 2, seg: 10, s: "gold" });
  },
  elephant: (k, color) => {
    const skin = "#a9a3b5";
    k.ball(skin, -0.05, 0.27, 0, 0.18, { sy: 0.92, seg: 16 }).ball(skin, 0.17, 0.36, 0, 0.125, { seg: 14 });
    for (const [x, z] of [[-0.15, 0.09], [-0.15, -0.09], [0.06, 0.09], [0.06, -0.09]]) k.cyl(skin, x, 0, z, 0.05, 0.2).cyl(C.cream, x, 0, z, 0.052, 0.025);
    k.cyl(skin, 0.27, 0.2, 0, 0.03, 0.17, { r2: 0.05, rz: 0.25 }).cyl(skin, 0.27, 0.14, 0, 0.026, 0.09, { rz: -0.5 }).ball(skin, 0.31, 0.21, 0, 0.03, { seg: 8 });
    for (const z of [0.13, -0.13]) k.cyl("#c0b9cb", 0.1, 0.38, z * 1.1, 0.12, 0.02, { rx: Math.PI / 2 - z * 2, rz: 0, seg: 16 }).cone(C.white, 0.25, 0.25, z * 0.5, 0.018, 0.12, { rz: -1.9 }).ball(C.dark, 0.255, 0.41, z * 0.52, 0.016, { seg: 6 });
    k.box(color, -0.05, 0.43, 0, 0.26, 0.03, 0.26).box(color, -0.05, 0.26, 0.17, 0.24, 0.18, 0.02).box(color, -0.05, 0.26, -0.17, 0.24, 0.18, 0.02).box(C.gold, -0.05, 0.255, 0.18, 0.25, 0.02, 0.012, { s: "gold" }).box(C.gold, -0.05, 0.255, -0.18, 0.25, 0.02, 0.012, { s: "gold" });
    k.box(C.gold, -0.05, 0.46, 0, 0.18, 0.04, 0.18, { s: "gold" }).pyramid(C.gold, 0.17, 0.46, 0, 0.05, 0.08, { s: "gold" });
  },
  boat: (k, color) => {
    k.lathe(color, 0, 0.08, 0, [[0, 0], [0.09, 0.015], [0.12, 0.07], [0.125, 0.09]], { seg: 20 });
    k.box(color, 0, 0.08, 0, 0.44, 0.075, 0.18).box(C.wood, 0, 0.155, 0, 0.46, 0.014, 0.2);
    k.box(color, 0.29, 0.14, 0, 0.22, 0.05, 0.11, { rz: 0.55 }).box(color, 0.39, 0.23, 0, 0.13, 0.035, 0.06, { rz: 1 }).box(color, -0.26, 0.11, 0, 0.12, 0.05, 0.13, { rz: -0.4 });
    ["#ff5fa8", "#ffd23f", "#53d18c"].forEach((c, i) => k.ring(c, 0.36 + i * 0.012, 0.22 + i * 0.022, 0, 0.045, 0.014, { rz: 0.9, seg: 10 }));
    for (const x of [-0.14, 0.12]) for (const z of [-0.08, 0.08]) k.cyl(C.white, x, 0.16, z, 0.009, 0.2);
    k.box(C.sun, -0.01, 0.35, 0, 0.36, 0.022, 0.24).box("#2f6fe0", -0.2, 0.17, 0, 0.09, 0.08, 0.09).cyl(C.steel, -0.34, 0.14, 0, 0.01, 0.28, { rz: 1.1 });
    k.cyl("#7fd0ff", 0, 0.02, 0, 0.3, 0.05, { s: "glass", seg: 24 });
  },
  cat: (k, color) => {
    const fur = "#f3e3c8";
    const tip = "#5b3a2b";
    k.lathe(fur, -0.04, 0.02, 0, [[0.16, 0], [0.18, 0.06], [0.14, 0.2], [0.1, 0.3], [0, 0.34]], { seg: 16 }).ball(fur, 0.05, 0.42, 0, 0.13, { seg: 16, sy: 0.92 }).ball(tip, 0.13, 0.4, 0, 0.075, { seg: 12 });
    for (const z of [0.075, -0.075]) k.cone(tip, 0.03, 0.49, z, 0.05, 0.11, { seg: 4, rx: z * 2 }).ball("#4fc3ff", 0.158, 0.44, z * 0.72, 0.026, { s: "glow", glow: 1.3, seg: 8 }).ball(C.dark, 0.178, 0.44, z * 0.72, 0.012, { seg: 6 }).cyl(tip, 0.11, 0, z, 0.035, 0.12);
    k.ball("#ff8fa8", 0.2, 0.405, 0, 0.014, { seg: 6 }).ring(color, 0.02, 0.31, 0, 0.105, 0.022).ball(C.gold, 0.13, 0.29, 0, 0.03, { s: "gold" });
    for (let i = 0; i < 7; i += 1) k.ball(tip, -0.2 - Math.sin(i * 0.42) * 0.07, 0.06 + i * 0.05, 0, 0.034 - i * 0.002, { seg: 8 });
  },
  rooster: (k, color) => {
    k.ball("#8a2f1c", -0.02, 0.27, 0, 0.16, { sy: 0.85, seg: 14 }).cyl("#e0892f", 0.09, 0.3, 0, 0.1, 0.2, { r2: 0.05, rz: -0.3 }).ball("#e0892f", 0.17, 0.51, 0, 0.065, { seg: 10 });
    k.cone(C.sun, 0.225, 0.49, 0, 0.026, 0.09, { rz: -1.57, seg: 6 });
    for (let i = 0; i < 4; i += 1) k.ball("#ff2f2f", 0.11 + i * 0.04, 0.575 + Math.sin(i * 1.1) * 0.018, 0, 0.026, { seg: 6 });
    k.ball("#ff2f2f", 0.21, 0.44, 0, 0.026, { seg: 6, sy: 1.5 });
    for (const z of [1, -1]) k.ball(C.dark, 0.2, 0.525, z * 0.05, 0.012, { seg: 6 }).ball(color, -0.03, 0.28, z * 0.13, 0.1, { sy: 0.65, seg: 10 }).cyl(C.sun, 0.02, 0.02, z * 0.06, 0.014, 0.16).box(C.sun, 0.04, 0.01, z * 0.06, 0.1, 0.014, 0.05);
    for (let i = 0; i < 6; i += 1) k.box(i % 2 ? color : "#1f5f4a", -0.2 - i * 0.012, 0.27 + i * 0.035, (i - 2.5) * 0.026, 0.05, 0.3 - i * 0.012, 0.024, { rz: 0.75 - i * 0.09 });
  },
  glove: (k, color) => {
    k.ball(color, 0.04, 0.36, 0, 0.18, { seg: 18, sy: 1.02 }).ball(color, 0.13, 0.3, 0, 0.14, { seg: 14 }).ball(color, 0.05, 0.32, 0.15, 0.085, { seg: 12, sy: 1.3 });
    k.cyl(C.white, -0.02, 0.05, 0, 0.12, 0.17, { r2: 0.13, seg: 18 }).ring(C.gold, -0.02, 0.06, 0, 0.122, 0.016, { s: "gold" }).ring(C.gold, -0.02, 0.21, 0, 0.132, 0.016, { s: "gold" });
    k.box(C.gold, 0.095, 0.11, 0, 0.02, 0.06, 0.1, { s: "gold" });
    // มงคล — the fighter's headband, resting over the glove
    k.ring(C.sun, 0.02, 0.5, 0, 0.11, 0.022).cyl(C.red, -0.1, 0.5, 0, 0.012, 0.16, { rz: 1.2 });
  },
  tomyum: (k, color) => {
    k.lathe(C.steel, 0, 0.12, 0, [[0.09, 0], [0.2, 0.03], [0.25, 0.12], [0.26, 0.15], [0.235, 0.15], [0.22, 0.1]], { s: "gold", seg: 24 });
    k.cyl(color, 0, 0, 0, 0.17, 0.12, { r2: 0.11, seg: 18 }).cyl("#ff6a2b", 0, 0.225, 0, 0.225, 0.012, { s: "glow", glow: 0.95, seg: 24 });
    k.cyl(C.steel, 0, 0.2, 0, 0.085, 0.24, { r2: 0.05, s: "gold", seg: 16 }).cone("#ffb347", 0, 0.42, 0, 0.045, 0.14, { s: "glow", glow: 2.2 }).cone("#fff0b0", 0, 0.42, 0, 0.025, 0.09, { s: "glow", glow: 2.4 });
    for (let i = 0; i < 3; i += 1) k.ring("#ff9a76", Math.cos(i * 2.1) * 0.155, 0.25, Math.sin(i * 2.1) * 0.155, 0.032, 0.016, { rx: 0.7, seg: 10 });
    for (let i = 0; i < 4; i += 1) k.ball(["#7ddf64", "#e53935"][i % 2], Math.cos(i * 1.57 + 0.9) * 0.16, 0.245, Math.sin(i * 1.57 + 0.9) * 0.16, 0.022, { seg: 6 });
    for (const z of [0.27, -0.27]) k.ring(color, 0, 0.23, z, 0.05, 0.016, { rx: 0.3, seg: 12 });
  },
  lantern: (k, color) => {
    k.lathe(color, 0, 0.14, 0, [[0.1, 0], [0.19, 0.08], [0.21, 0.2], [0.16, 0.34], [0.07, 0.4], [0, 0.41]], { s: "glow", glow: 1.7, seg: 18, fade: 0.78 });
    for (let i = 0; i < 8; i += 1) k.box(C.gold, Math.cos((i / 8) * 6.283) * 0.207, 0.2, Math.sin((i / 8) * 6.283) * 0.207, 0.018, 0.2, 0.018, { s: "gold" });
    k.ring(C.gold, 0, 0.32, 0, 0.212, 0.012, { s: "gold" });
    k.ring(C.gold, 0, 0.145, 0, 0.11, 0.014, { s: "gold" }).ring(C.gold, 0, 0.5, 0, 0.09, 0.012, { s: "gold" }).cone("#fff0b0", 0, 0.1, 0, 0.05, 0.1, { s: "glow", glow: 2.6 });
    for (let i = 0; i < 6; i += 1) k.box(C.red, Math.cos((i / 6) * 6.283) * 0.1, 0.03, Math.sin((i / 6) * 6.283) * 0.1, 0.016, 0.11, 0.016);
  }
};
