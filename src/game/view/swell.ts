/**
 * Крупная зыбь моря (решение автора 2026-12-11: «объёмная вода, заметно, но медленно»). Три медленные волны разных
 * направлений и длин. Формула — в шейдере воды (seaShaders.ts: свет и тень склонов, изгиб рисунка текстуры)
 * и здесь, в TS (swellAt — та же зыбь в точке мира, если понадобится в игре; лодку не качает — решение 2026-12-11).
 * Параметры — anim/config.ts, water.swell.
 */

export interface SwellWave {
  /** Куда бежит волна, градусы (0 — вправо, 90 — вниз). */
  dirDeg: number;
  /** Длина волны, px мира. */
  length: number;
  /** Скорость гребня, px/с. */
  speed: number;
  /** Высота (амплитуда), px — от неё крутизна склонов, а значит сила света и тени. */
  amp: number;
}

/** Волна для шейдера: [dirX, dirY, k = 2π/длина, ω = k·скорость] и амплитуда. */
export function waveUniform(w: SwellWave): { v: [number, number, number, number]; amp: number } {
  const a = (w.dirDeg * Math.PI) / 180;
  const k = (Math.PI * 2) / Math.max(1, w.length);
  return { v: [Math.cos(a), Math.sin(a), k, k * w.speed], amp: w.amp };
}

export interface SwellSample {
  /** Высота, px (− впадина, + гребень). */
  h: number;
  /** Доля от наибольшей высоты −1..1. */
  lift: number;
  /** Наклон поверхности (градиент высоты) по x и y. */
  gx: number;
  gy: number;
}

/** Зыбь в точке мира в момент t (с) — так же, как в шейдере воды. */
export function swellAt(waves: readonly SwellWave[], x: number, y: number, t: number): SwellSample {
  let h = 0;
  let gx = 0;
  let gy = 0;
  let total = 0;
  for (const w of waves) {
    const { v, amp } = waveUniform(w);
    const ph = v[2] * (v[0] * x + v[1] * y) - v[3] * t;
    h += amp * Math.sin(ph);
    const c = amp * v[2] * Math.cos(ph);
    gx += c * v[0];
    gy += c * v[1];
    total += Math.abs(amp);
  }
  return { h, lift: total > 0 ? h / total : 0, gx, gy };
}
