import type { Point, Rect } from './types';

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function pathLength(points: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += distance(points[i - 1]!, points[i]!);
  return len;
}

export function boundingBox(points: readonly Point[]): Rect {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function centroid(points: readonly Point[]): Point {
  let x = 0,
    y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

/**
 * Ресэмплинг до n равноудалённых по длине пути точек (шаг из $1).
 * Убирает зависимость от скорости рисования и FPS: важна только форма.
 */
export function resample(points: readonly Point[], n: number): Point[] {
  if (points.length === 0) return [];
  const total = pathLength(points);
  if (total === 0 || points.length === 1) return Array.from({ length: n }, () => ({ x: points[0]!.x, y: points[0]!.y }));
  const interval = total / (n - 1);
  const out: Point[] = [{ x: points[0]!.x, y: points[0]!.y }];
  let acc = 0;
  let prev: Point = points[0]!;
  for (let i = 1; i < points.length; i++) {
    let cur = points[i]!;
    let d = distance(prev, cur);
    while (acc + d >= interval && d > 0) {
      const k = (interval - acc) / d;
      const q = { x: prev.x + k * (cur.x - prev.x), y: prev.y + k * (cur.y - prev.y) };
      out.push(q);
      prev = q;
      d = distance(prev, cur);
      acc = 0;
      if (out.length === n) return out;
    }
    acc += d;
    prev = cur;
    cur = points[i]!;
  }
  const last = points[points.length - 1]!;
  while (out.length < n) out.push({ x: last.x, y: last.y });
  return out;
}

export function translate(points: readonly Point[], dx: number, dy: number): Point[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** Поворот вокруг начала координат. */
export function rotate(points: readonly Point[], angle: number): Point[] {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return points.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
}

export function scale(points: readonly Point[], k: number): Point[] {
  return points.map((p) => ({ x: p.x * k, y: p.y * k }));
}

export interface Normalized {
  points: Point[];
  /** Центр масс исходного штриха. */
  center: Point;
  /** Во сколько раз уменьшили: исходный размер = нормализованный * scale. */
  scale: number;
}

/**
 * Нормализация: центр → (0,0), РАВНОМЕРНОЕ масштабирование к боксу 1×1 по большей стороне.
 * Равномерное (а не как в оригинальном $1 — растяжение до квадрата) — чтобы не ломать
 * вытянутые фигуры и не терять соотношение сторон.
 */
export function normalize(points: readonly Point[], n: number): Normalized {
  const r = resample(points, n);
  const box = boundingBox(r);
  const size = Math.max(box.width, box.height) || 1;
  const c = centroid(r);
  return {
    points: r.map((p) => ({ x: (p.x - c.x) / size, y: (p.y - c.y) / size })),
    center: c,
    scale: size,
  };
}

/** Средняя попарная дистанция между двумя наборами точек одинаковой длины. */
export function pathDistance(a: readonly Point[], b: readonly Point[]): number {
  let d = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) d += distance(a[i]!, b[i]!);
  return d / n;
}

export const degToRad = (d: number): number => (d * Math.PI) / 180;
export const radToDeg = (r: number): number => (r * 180) / Math.PI;
