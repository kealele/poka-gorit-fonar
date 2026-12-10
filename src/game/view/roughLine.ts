import type { Point } from '@core/gesture/types';
import { edgeNoise } from '@ui/noise';

/**
 * «Небрежная» линия вываживания — как в макетах Figma (Вываживание, Рисунок, Результат): плоская лента с рваным
 * краем, край медленно течёт тем же шумом, что и подложки интерфейса (src/ui/flow.ts). Решение автора 2026-12-11.
 *
 * Здесь только геометрия (без Phaser): точки линии разносятся по длине, у каждой — нормаль и путь от начала;
 * каждый кадр левый и правый края сдвигаются по нормали своим шумом (рисунок края у сторон разный).
 * Рисуется непрозрачно и белым; цвет, прозрачность всей линии и мягкость края задаёт слой (ReelView, фильтры) —
 * так на стыках и пересечениях полупрозрачной линии нет тёмных пятен.
 */

export interface RoughStyle {
  /** Ширина ленты, px мира. */
  width: number;
  /** Насколько «гуляет» каждый край, px мира. */
  amp: number;
  /** Длина волны неровностей края, px мира. */
  wave: number;
  /** Сдвиг рисунка шума: у разных линий разный край. */
  seed: number;
}

export interface RoughLine {
  x: Float32Array;
  y: Float32Array;
  /** Нормаль (единичная). */
  nx: Float32Array;
  ny: Float32Array;
  /** Путь от начала, px. */
  s: Float32Array;
  /** Излом: в этой точке лента «ломается» и закрывается кругом (углы прямоугольника, звезды, зигзага). */
  corner: Uint8Array;
  closed: boolean;
  length: number;
  n: number;
}

/** Излом — если направление меняется круче этого угла (косинус). */
const CORNER_COS = Math.cos((35 * Math.PI) / 180);

/**
 * Линия из точек: разнести на ~step px по длине. keepCorners — изломы фигуры сохраняются точно (контур);
 * для штриха игрока (дрожь руки) изломов нет, а точки чуть сглаживаются.
 */
export function buildLine(src: readonly Point[], step: number, keepCorners: boolean): RoughLine {
  const pts = dedupe(src);
  const size = extent(pts);
  const closed = pts.length > 3 && dist(pts[0]!, pts[pts.length - 1]!) < size * 0.01;
  if (closed) pts.pop();
  const m = pts.length;
  // Изломы исходной линии.
  const isCorner: boolean[] = pts.map((p, i) => {
    if (!keepCorners) return false;
    if (!closed && (i === 0 || i === m - 1)) return false;
    const a = pts[(i - 1 + m) % m]!;
    const b = pts[(i + 1) % m]!;
    const d1 = norm(p.x - a.x, p.y - a.y);
    const d2 = norm(b.x - p.x, b.y - p.y);
    return d1.x * d2.x + d1.y * d2.y < CORNER_COS;
  });
  // Разнос по длине: точки через step px; изломы ставятся точно, после излома отсчёт начинается заново.
  const out: { x: number; y: number; c: boolean }[] = [{ x: pts[0]!.x, y: pts[0]!.y, c: isCorner[0]! }];
  const segs = closed ? m : m - 1;
  let acc = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i]!;
    const bi = (i + 1) % m;
    const b = pts[bi]!;
    const len = dist(a, b);
    let pos = 0;
    while (len - pos + acc >= step) {
      pos += step - acc;
      acc = 0;
      const k = pos / len;
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, c: false });
    }
    acc += len - pos;
    if (bi === 0) break;
    if (isCorner[bi]) {
      const q = out[out.length - 1]!;
      if (Math.hypot(q.x - b.x, q.y - b.y) < step * 0.3) out.pop();
      out.push({ x: b.x, y: b.y, c: true });
      acc = 0;
    }
  }
  if (closed) {
    // Последняя точка не должна лечь на первую.
    const q = out[out.length - 1]!;
    if (out.length > 2 && Math.hypot(q.x - out[0]!.x, q.y - out[0]!.y) < step * 0.3) out.pop();
  } else if (acc > step * 0.05) {
    const last = pts[m - 1]!;
    out.push({ x: last.x, y: last.y, c: false });
  }
  if (!keepCorners) smooth(out, closed);

  const n = out.length;
  const line: RoughLine = {
    x: new Float32Array(n),
    y: new Float32Array(n),
    nx: new Float32Array(n),
    ny: new Float32Array(n),
    s: new Float32Array(n),
    corner: new Uint8Array(n),
    closed,
    length: 0,
    n,
  };
  let path = 0;
  for (let i = 0; i < n; i++) {
    const p = out[i]!;
    line.x[i] = p.x;
    line.y[i] = p.y;
    line.corner[i] = p.c ? 1 : 0;
    if (i > 0) path += Math.hypot(p.x - out[i - 1]!.x, p.y - out[i - 1]!.y);
    line.s[i] = path;
  }
  line.length = path + (closed && n > 1 ? Math.hypot(out[0]!.x - out[n - 1]!.x, out[0]!.y - out[n - 1]!.y) : 0);
  for (let i = 0; i < n; i++) {
    // Нормаль — по соседям; у излома — по входящему отрезку (выходящая сторона рисуется своим кусочком).
    const prev = i > 0 ? out[i - 1]! : closed ? out[n - 1]! : out[i]!;
    const next = out[i]!.c ? out[i]! : i < n - 1 ? out[i + 1]! : closed ? out[0]! : out[i]!;
    const d = norm(next.x - prev.x, next.y - prev.y);
    line.nx[i] = -d.y;
    line.ny[i] = d.x;
  }
  return line;
}

/** Куда рисовать: Phaser.Graphics подходит как есть. */
export interface TriSink {
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): unknown;
  fillPoints(points: { x: number; y: number }[], closeShape?: boolean): unknown;
}

/**
 * Нарисовать ленту на момент t (с) до доли reveal (0..1) длины. Время шума — в «периодах» течения подложек
 * (TOKENS.flow.periodMs), чтобы линия и интерфейс текли одинаково.
 */
export function drawRough(g: TriSink, line: RoughLine, st: RoughStyle, tt: number, reveal = 1): void {
  const n = line.n;
  if (n < 2) {
    if (n === 1) drawBlob(g, line.x[0]!, line.y[0]!, st.width / 2, st, tt);
    return;
  }
  const upto = Math.min(line.length, line.length * reveal);
  const half = st.width / 2;
  let px0 = 0;
  let py0 = 0;
  let lx0 = 0;
  let ly0 = 0;
  let rx0 = 0;
  let ry0 = 0;
  let has = false;
  const edge = (i: number, x: number, y: number, s: number) => {
    const wl = half + st.amp * sideNoise(line, s, 0, st, tt);
    const wr = half + st.amp * sideNoise(line, s, 1, st, tt);
    const nx = line.nx[i]!;
    const ny = line.ny[i]!;
    return { lx: x + nx * wl, ly: y + ny * wl, rx: x - nx * wr, ry: y - ny * wr };
  };
  const total = line.closed ? n + 1 : n;
  for (let k = 0; k < total; k++) {
    const i = k % n;
    const s = k === n ? line.length : line.s[i]!;
    let x = line.x[i]!;
    let y = line.y[i]!;
    let stop = false;
    if (s > upto) {
      // Конец проявленной части — внутри отрезка.
      const pi = (k - 1 + n) % n;
      const ps = line.s[pi]!;
      const f = Math.max(0, Math.min(1, (upto - ps) / Math.max(1e-6, s - ps)));
      x = line.x[pi]! + (x - line.x[pi]!) * f;
      y = line.y[pi]! + (y - line.y[pi]!) * f;
      stop = true;
    }
    const e = edge(i, x, y, stop ? upto : s);
    if (has) {
      g.fillTriangle(lx0, ly0, rx0, ry0, e.lx, e.ly);
      g.fillTriangle(rx0, ry0, e.rx, e.ry, e.lx, e.ly);
    }
    // Излом: стык закрывается кругом, дальше лента идёт с нормалью выходящего отрезка.
    if (line.corner[i] && !stop) {
      drawBlob(g, x, y, half, st, tt, s);
      const j = (i + 1) % n;
      const d = norm(line.x[j]! - x, line.y[j]! - y);
      const wl = half + st.amp * sideNoise(line, s, 0, st, tt);
      const wr = half + st.amp * sideNoise(line, s, 1, st, tt);
      lx0 = x - d.y * wl;
      ly0 = y + d.x * wl;
      rx0 = x + d.y * wr;
      ry0 = y - d.x * wr;
    } else {
      lx0 = e.lx;
      ly0 = e.ly;
      rx0 = e.rx;
      ry0 = e.ry;
    }
    px0 = x;
    py0 = y;
    has = true;
    if (stop) break;
  }
  // Круглые концы незамкнутой линии (и «пишущий» конец, пока линия проявляется).
  if (!line.closed || upto < line.length) {
    drawBlob(g, line.x[0]!, line.y[0]!, half, st, tt, 0);
    drawBlob(g, px0, py0, half, st, tt, upto);
  }
}

/** Рваное круглое пятно (концы линии, изломы, точка старта); край течёт тем же шумом. */
export function drawBlob(g: TriSink, x: number, y: number, r: number, st: RoughStyle, tt: number, salt = 0): void {
  const k = Math.max(12, Math.min(48, Math.round((Math.PI * 2 * r) / Math.max(1.5, st.wave / 6))));
  const pts: { x: number; y: number }[] = [];
  const rw = r / st.wave;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const rr = r + st.amp * edgeNoise(c * rw + st.seed + salt * 0.37, s * rw + 41.7, tt);
    pts.push({ x: x + c * rr, y: y + s * rr });
  }
  g.fillPoints(pts, true);
}

/**
 * Шум края стороны side (0 — левый, 1 — правый) в точке пути s. У замкнутой линии путь сворачивается в кольцо
 * в пространстве шума — на стыке начала и конца край не «ступенькой».
 */
function sideNoise(line: RoughLine, s: number, side: number, st: RoughStyle, tt: number): number {
  const off = st.seed + side * 53.1;
  if (line.closed && line.length > 0) {
    const a = (s / line.length) * Math.PI * 2;
    const R = line.length / (Math.PI * 2 * st.wave);
    return edgeNoise(Math.cos(a) * R + off, Math.sin(a) * R + side * 17.9, tt);
  }
  return edgeNoise(s / st.wave + off, side * 17.9, tt);
}

function smooth(pts: { x: number; y: number; c: boolean }[], closed: boolean): void {
  const n = pts.length;
  if (n < 4) return;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    pts[i]!.x = (xs[a]! + 2 * xs[i]! + xs[b]!) / 4;
    pts[i]!.y = (ys[a]! + 2 * ys[i]! + ys[b]!) / 4;
  }
}

function dedupe(src: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of src) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q.x - p.x) + Math.abs(q.y - p.y) > 1e-3) out.push({ x: p.x, y: p.y });
  }
  return out;
}

function extent(pts: readonly Point[]): number {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return Math.max(1e-6, x1 - x0, y1 - y0);
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function norm(x: number, y: number): { x: number; y: number } {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}
