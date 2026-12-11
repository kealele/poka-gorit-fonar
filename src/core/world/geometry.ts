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

/** Точка внутри многоугольника (чётность пересечений луча). */
export function insidePolygon(p: Vec, poly: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Vec;
    const b = poly[j] as Vec;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Ближайшая к p точка на границе замкнутого многоугольника. */
export function closestOnPolygon(p: Vec, poly: readonly Vec[]): Vec {
  let best: Vec = poly[0] ?? p;
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j] as Vec;
    const b = poly[i] as Vec;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0;
    const q = { x: a.x + ex * t, y: a.y + ey * t };
    const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}
