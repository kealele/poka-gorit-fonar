/**
 * Плавный шум для «небрежного» края: подложки интерфейса (src/ui/flow.ts) и линии вываживания
 * (src/game/view/roughLine.ts) течут одним и тем же рисунком.
 */

// ---------- Плавный 3D-шум (значения в решётке, сглаживание smoothstep), результат −1..1 ----------

function hash3(x: number, y: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return ((n >>> 0) / 4294967295) * 2 - 1;
}

const sm = (t: number) => t * t * (3 - 2 * t);

/**
 * Шум края: крупная волна + мелкая рябь (вдвое чаще), растянут почти на весь диапазон −1..1 — у шума значений
 * типичный размах мал, без усиления край едва шевелится.
 */
export function edgeNoise(x: number, y: number, t: number): number {
  const v = noise3(x, y, t) + 0.5 * noise3(x * 2 + 17.3, y * 2 + 9.1, t * 1.6);
  return Math.max(-1, Math.min(1, v * 1.4));
}

export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = sm(x - xi);
  const fy = sm(y - yi);
  const fz = sm(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}
