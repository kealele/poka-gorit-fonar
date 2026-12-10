import { boundingBox, resample } from './geometry';
import type { Point, Rect } from './types';

/**
 * Точность обводки показанного контура (заброс, docs/cast.md п. 4): в отличие от распознавателя,
 * здесь важны положение и размер — штрих сравнивается с контуром в экранных координатах.
 * Направление и точка старта не важны.
 */

/** Вписать форму в прямоугольник с сохранением пропорций и отступом (доля стороны). */
export function fitPath(path: readonly Point[], r: Rect, padding = 0.12): Point[] {
  const b = boundingBox(path);
  const s = Math.min((r.width * (1 - 2 * padding)) / (b.width || 1), (r.height * (1 - 2 * padding)) / (b.height || 1));
  const ox = r.x + r.width / 2 - (b.x + b.width / 2) * s;
  const oy = r.y + r.height / 2 - (b.y + b.height / 2) * s;
  return path.map((p) => ({ x: p.x * s + ox, y: p.y * s + oy }));
}

export interface ContourMatch {
  /** 0..1: 1 — штрих точно на контуре, 0 — отклонение ≥ zeroDeviation. */
  accuracy: number;
  /** Среднее отклонение (доля размера фигуры) = среднее из onContour и coverage. */
  deviation: number;
  /** Насколько штрих лежит на контуре: среднее расстояние от точек штриха до контура, доля размера. */
  onContour: number;
  /** Насколько контур обведён целиком: среднее расстояние от точек контура до штриха, доля размера. */
  coverage: number;
  /** Размер фигуры, px (большая сторона контура). */
  sizePx: number;
  /** Штраф за размер (доля размера фигуры, прибавлен к deviation): штрих заметно меньше или больше контура. */
  sizePenalty: number;
}

/**
 * Размер важен (game-concept, раздел 7). У сложных фигур (звезда, спираль, восьмёрка) уменьшенная копия почти целиком
 * ложится на линии контура, и одно расстояние её не отличает — поэтому отдельный штраф за разницу размеров
 * (по диагонали рамки). В допуске ±30% штрафа нет, так что обычная обводка не меняется.
 */
export const SIZE_TOLERANCE = 1.3;
export const SIZE_PENALTY_K = 0.35;

/**
 * Симметричное среднее расстояние (chamfer) между штрихом и контуром, нормированное на размер фигуры.
 *  - штрих не на месте или другого размера → большое отклонение в обе стороны;
 *  - недорисовал часть контура → растёт coverage;
 *  - лишние петли и хвосты → растёт onContour.
 * accuracy = 1 − deviation / zeroDeviation (линейно, не меньше 0).
 */
export function contourAccuracy(stroke: readonly Point[], contour: readonly Point[], zeroDeviation: number, samples = 64): ContourMatch {
  const b = boundingBox(contour);
  const sizePx = Math.max(b.width, b.height) || 1;
  if (stroke.length < 2 || contour.length < 2)
    return { accuracy: 0, deviation: Infinity, onContour: Infinity, coverage: Infinity, sizePx, sizePenalty: 0 };
  const s = resample(stroke, samples);
  const c = resample(contour, samples);
  const onContour = meanDistance(s, contour) / sizePx;
  const coverage = meanDistance(c, stroke) / sizePx;
  const sb = boundingBox(stroke);
  const ratio = Math.hypot(sb.width, sb.height) / (Math.hypot(b.width, b.height) || 1);
  const sizePenalty = ratio > 0 ? Math.max(0, Math.abs(Math.log(ratio)) - Math.log(SIZE_TOLERANCE)) * SIZE_PENALTY_K : 1;
  const deviation = (onContour + coverage) / 2 + sizePenalty;
  return { accuracy: Math.max(0, 1 - deviation / zeroDeviation), deviation, onContour, coverage, sizePx, sizePenalty };
}

function meanDistance(points: readonly Point[], poly: readonly Point[]): number {
  let sum = 0;
  for (const p of points) sum += distanceToPolyline(p, poly);
  return sum / points.length;
}

export function distanceToPolyline(p: Point, poly: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1]!,
      b = poly[i]!;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = t < 0 ? 0 : Math.min(t, 1);
    const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    if (d < best) best = d;
  }
  return best;
}
