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
