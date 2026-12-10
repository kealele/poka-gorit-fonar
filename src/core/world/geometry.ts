/** Простая 2D-геометрия мира моря (без Phaser). */
export interface Vec {
  x: number;
  y: number;
}

export interface Circle extends Vec {
  r: number;
}

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const len = (v: Vec): number => Math.hypot(v.x, v.y);

/** Детерминированный хеш клетки → [0, 1). Одинаковый на всех устройствах (без Math.random). */
export function hash01(x: number, y: number, salt = 0): number {
  let n = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(salt + 1, 3266489917);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Угол к направлению с кратчайшим поворотом на шаг ≤ maxStep (рад). */
export function rotateTowards(angle: number, target: number, maxStep: number): number {
  let d = wrapAngle(target - angle);
  if (Math.abs(d) <= maxStep) return target;
  d = Math.sign(d) * maxStep;
  return wrapAngle(angle + d);
}

/** Угол в (−π, π]. */
export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}
