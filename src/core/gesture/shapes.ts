import type { Point } from './types';

/**
 * Генераторы идеальных форм сигилов. Координаты: y вниз (как на экране), размер ~1.
 * Масштаб и позиция не важны — шаблоны всё равно нормализуются.
 */

/** Ломаная по вершинам; closed — вернуться в первую вершину. */
export function polyline(vertices: ReadonlyArray<readonly [number, number]>, closed = false): Point[] {
  const pts = vertices.map(([x, y]) => ({ x, y }));
  if (closed && pts.length > 0) pts.push({ ...pts[0]! });
  return pts;
}

/** Параметрическая кривая t ∈ [t0, t1]. */
export function parametric(fn: (t: number) => readonly [number, number], t0: number, t1: number, steps = 128): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, y] = fn(t0 + ((t1 - t0) * i) / steps);
    out.push({ x, y });
  }
  return out;
}

/** Окружность: старт сверху, по часовой стрелке (на экране). */
export const circle = (): Point[] => parametric((t) => [Math.sin(t), -Math.cos(t)], 0, Math.PI * 2);

/** Сердце: старт в верхней ложбинке, по часовой стрелке. */
export const heart = (): Point[] =>
  parametric(
    (t) => {
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [x, -y];
    },
    0,
    Math.PI * 2,
  );

/** Спираль Архимеда из центра наружу, `turns` оборотов, по часовой стрелке. */
export const spiral = (turns = 2.25): Point[] => parametric((t) => [t * Math.cos(t), t * Math.sin(t)], 0, Math.PI * 2 * turns, 200);

/** Пятиконечная звезда одним росчерком (пентаграмма), старт с верхней вершины. */
export function pentagram(): Point[] {
  const verts: Array<[number, number]> = [];
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + k * ((4 * Math.PI) / 5);
    verts.push([Math.cos(a), Math.sin(a)]);
  }
  return polyline(verts, true);
}

/** Плавная кривая через точки (Catmull-Rom): для фигур «как нарисовано от руки» — S-кривая, буква C и т. п. */
export function spline(vertices: ReadonlyArray<readonly [number, number]>, closed = false, stepsPerSegment = 24): Point[] {
  const v = vertices.map(([x, y]) => ({ x, y }));
  const n = v.length;
  if (n < 2) return v;
  const at = (i: number): Point => (closed ? v[((i % n) + n) % n]! : v[Math.max(0, Math.min(n - 1, i))]!);
  const segs = closed ? n : n - 1;
  const out: Point[] = [];
  for (let s = 0; s < segs; s++) {
    const p0 = at(s - 1),
      p1 = at(s),
      p2 = at(s + 1),
      p3 = at(s + 2);
    for (let k = 0; k < stepsPerSegment; k++) {
      const t = k / stepsPerSegment;
      const t2 = t * t,
        t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push({ ...(closed ? v[0]! : v[n - 1]!) });
  return out;
}

/** Восьмёрка, лежащая на боку (лемниската Бернулли), один росчерк, замкнутая. */
export const lemniscate = (): Point[] =>
  parametric(
    (t) => {
      const d = 1 + Math.sin(t) ** 2;
      return [Math.cos(t) / d, (Math.sin(t) * Math.cos(t)) / d];
    },
    0,
    Math.PI * 2,
    160,
  );

/** Синусоида: periods периодов, амплитуда относительно длины. */
export const sineWave = (periods = 1.5, amplitude = 0.18): Point[] =>
  parametric((t) => [t, -Math.sin(t * Math.PI * 2 * periods) * amplitude], 0, 1, 120);

/** Дуга окружности от угла a0 до a1 (рад, 0 — вправо, по часовой на экране). */
export const arcPath = (a0: number, a1: number): Point[] => parametric((t) => [Math.cos(t), Math.sin(t)], a0, a1, 96);
