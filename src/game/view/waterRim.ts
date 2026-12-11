import { edgeNoise } from '@ui/noise';
import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import type { AnimConfig } from '../anim/config';
import { DEPTH } from './boatView';

/**
 * Лента воды с рваным краем, который течёт шумом (src/ui/noise.ts) — общая для следа лодки (wakeView.ts) и каёмки
 * у неподвижных объектов. px/py — точки оси ленты, pw — ширина в каждой точке; closed — замкнутая (вокруг объекта).
 * У замкнутой шум сворачивается в кольцо по периметру — на стыке нет «ступеньки».
 */
export function drawRoughBand(
  g: Phaser.GameObjects.Graphics,
  px: Float32Array,
  py: Float32Array,
  pw: Float32Array,
  n: number,
  closed: boolean,
  seed: number,
  tt: number,
  rough: number,
  roughWave: number,
): void {
  const total = closed ? n + 1 : n;
  let per = 0;
  if (closed) for (let i = 0; i < n; i++) per += Math.hypot(px[(i + 1) % n]! - px[i]!, py[(i + 1) % n]! - py[i]!);
  let s = 0;
  let lx0 = 0;
  let ly0 = 0;
  let rx0 = 0;
  let ry0 = 0;
  for (let k = 0; k < total; k++) {
    const i = k % n;
    const i0 = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const i1 = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    let tx = px[i1]! - px[i0]!;
    let ty = py[i1]! - py[i0]!;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    if (k > 0) {
      const j = (k - 1) % n;
      s += Math.hypot(px[i]! - px[j]!, py[i]! - py[j]!);
    }
    let nx: number;
    let ny: number;
    if (closed && per > 0) {
      const ang = (s / per) * Math.PI * 2;
      const R = per / (Math.PI * 2 * roughWave);
      nx = Math.cos(ang) * R + seed;
      ny = Math.sin(ang) * R;
    } else {
      nx = s / roughWave + seed;
      ny = 0;
    }
    const half = pw[i]! / 2;
    const amp = pw[i]! * rough;
    const wl = Math.max(0, half + amp * edgeNoise(nx, ny, tt));
    const wr = Math.max(0, half + amp * edgeNoise(nx, ny + 17.9, tt));
    const lx = px[i]! - ty * wl;
    const ly = py[i]! + tx * wl;
    const rx = px[i]! + ty * wr;
    const ry = py[i]! - tx * wr;
    if (k > 0) {
      g.fillTriangle(lx0, ly0, rx0, ry0, lx, ly);
      g.fillTriangle(rx0, ry0, rx, ry, lx, ly);
    }
    lx0 = lx;
    ly0 = ly;
    rx0 = rx;
    ry0 = ry;
  }
}

interface Rim {
  /** Точки контура в мире, разнесённые равномерно по периметру, с наружной нормалью. */
  pts: { x: number; y: number; nx: number; ny: number }[];
  seed: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Шаг точек по контуру, px; сколько точек максимум (берег острова — длинный контур). */
const STEP = 9;
const MAX_PTS = 1400;

/**
 * Каёмка воды у неподвижных объектов (решение автора 2026-12-11: «как вокруг лодки — будто вода обтекает», вместо
 * пульсирующих кругов): вдоль контура объекта лежит тонкая лента пены с рваным текущим краем, по ней бежит волна
 * плеска. Слой — под объектами (внутренняя половина ленты прячется под картинкой). Числа — anim/config.ts → objectRim
 * (рваный край и мягкость — как у следа лодки, wake.rough/roughWave/soft).
 */
export class WaterRims {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly blur: Phaser.Filters.Blur | null;
  private readonly rims = new Map<string, Rim>();
  private t = 0;
  private readonly px = new Float32Array(MAX_PTS + 1);
  private readonly py = new Float32Array(MAX_PTS + 1);
  private readonly pw = new Float32Array(MAX_PTS + 1);

  constructor(
    scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
  ) {
    this.g = scene.add.graphics().setDepth(DEPTH.hazards - 0.5);
    this.blur = this.g.enableFilters().filters?.internal.addBlur(0, 1, 1, 1) ?? null;
  }

  /** Добавить каёмку по замкнутому контуру объекта (точки в мире, по порядку обхода). */
  set(id: string, outline: readonly { x: number; y: number }[], seed: number): void {
    const pts = resampleClosed(outline);
    if (pts.length < 3) return;
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    this.rims.set(id, { pts, seed, x0, y0, x1, y1 });
  }

  remove(id: string): void {
    this.rims.delete(id);
  }

  update(dtMs: number, timeScale: number, view: Phaser.Geom.Rectangle): void {
    const c = this.cfg().objectRim;
    const w = this.cfg().wake;
    this.t += (dtMs * timeScale) / 1000;
    if (this.blur) {
      this.blur.x = w.soft;
      this.blur.y = w.soft;
    }
    const g = this.g;
    g.clear();
    g.fillStyle(hex(TOKENS.color.foam), c.alpha);
    const tt = (this.t * 1000) / TOKENS.flow.periodMs;
    const pad = 40;
    for (const rim of this.rims.values()) {
      if (rim.x1 < view.x - pad || rim.x0 > view.right + pad || rim.y1 < view.y - pad || rim.y0 > view.bottom + pad) continue;
      const n = rim.pts.length;
      let s = 0;
      for (let i = 0; i < n; i++) {
        const p = rim.pts[i]!;
        this.px[i] = p.x + p.nx * c.margin;
        this.py[i] = p.y + p.ny * c.margin;
        if (i > 0) s += Math.hypot(this.px[i]! - this.px[i - 1]!, this.py[i]! - this.py[i - 1]!);
        // Плеск: волна бежит вдоль контура (у каждого объекта свой сдвиг — не в такт с соседями).
        const wave = 0.65 + 0.35 * Math.sin(Math.PI * 2 * (c.lapHz * this.t - s / c.lapWave) + rim.seed);
        this.pw[i] = c.width * wave;
      }
      drawRoughBand(g, this.px, this.py, this.pw, n, true, rim.seed, tt, w.rough, w.roughWave);
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}

/** Замкнутый контур → точки равномерно по периметру (шаг STEP) с наружной нормалью (по знаку площади). */
function resampleClosed(loop: readonly { x: number; y: number }[]): Rim['pts'] {
  const m = loop.length;
  if (m < 3) return [];
  const seg = loop.map((p, i) => {
    const q = loop[(i + 1) % m]!;
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
  const per = seg.reduce((a, b) => a + b, 0);
  const n = Math.max(12, Math.min(MAX_PTS, Math.round(per / STEP)));
  const pts: { x: number; y: number }[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * per;
    while (i < m - 1 && acc + seg[i]! < want) acc += seg[i++]!;
    const p = loop[i]!;
    const q = loop[(i + 1) % m]!;
    const f = (want - acc) / (seg[i]! || 1);
    pts.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });
  }
  // Направление обхода: площадь > 0 — по часовой на экране (y вниз); наружу — поворот касательной на −90° или +90°.
  let area = 0;
  for (let k = 0; k < n; k++) {
    const p = pts[k]!;
    const q = pts[(k + 1) % n]!;
    area += p.x * q.y - q.x * p.y;
  }
  const sign = area > 0 ? 1 : -1;
  return pts.map((p, k) => {
    const prev = pts[(k - 1 + n) % n]!;
    const next = pts[(k + 1) % n]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    return { ...p, nx: (sign * ty) / tl, ny: (-sign * tx) / tl };
  });
}
