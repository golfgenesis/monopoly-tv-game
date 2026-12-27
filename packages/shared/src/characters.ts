export interface Character {
  /** Stable id: also names the 3D token on the TV and the portrait image. */
  key: string;
  emoji: string;
  name: string;
  color: string;
}

/** Eight pieces for at most six seats, so everyone can always have their own. */
export const CHARACTERS: Character[] = [
  { key: "tuktuk", emoji: "🛺", name: "ตุ๊กตุ๊ก", color: "#22c55e" },
  { key: "elephant", emoji: "🐘", name: "ช้างไทย", color: "#3b82f6" },
  { key: "boat", emoji: "🛶", name: "เรือหางยาว", color: "#ff8a1f" },
  { key: "cat", emoji: "🐱", name: "วิเชียรมาศ", color: "#a855f7" },
  { key: "rooster", emoji: "🐓", name: "ไก่ชน", color: "#ef4444" },
  { key: "glove", emoji: "🥊", name: "นวมมวยไทย", color: "#ec4899" },
  { key: "tomyum", emoji: "🍲", name: "หม้อไฟต้มยำ", color: "#eab308" },
  { key: "lantern", emoji: "🏮", name: "โคมลอย", color: "#06b6d4" }
];

/** Player colours. They tell owners apart from across the room, so no two are close. */
export const COLORS: string[] = CHARACTERS.map((c) => c.color);

export function characterOf(key: string): Character {
  return CHARACTERS.find((c) => c.key === key) ?? CHARACTERS[0];
}
