import type { Boat } from '@core/boat/boat';
import { edgeNoise } from '@ui/noise';
import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import type { AnimConfig } from '../anim/config';
import { DEPTH } from './boatView';

/**
 * След лодки — как в Don't Starve (решение автора 2026-12-11): не сплошные линии, а отдельные «вздохи» воды.
 *  - По ходу лодки через равные отрезки пути за кормой рождается развод: пара дуг цвета гребней воды расходится
 *    в стороны и назад, расплывается и тает. Развод остаётся на воде, лодка уходит — так складывается след.
 *  - Вокруг корпуса — живая каёмка воды: стоя слегка плещется, на ходу сильнее у носа (лодка сидит в воде).
 * Край рваный и течёт тем же шумом, что у подложек и линий вываживания (src/ui/noise.ts); мягкий край без «ступенек» —
 * фильтр Blur слоя. Числа — anim/config.ts, раздел wake.
 */

interface Puff {
  x: number;
  y: number;
  /** Направление «назад» в момент рождения (единичное). */
  bx: number;
  by: number;
  age: number;
  life: number;
  /** Сила по скорости лодки 0..1. */
  power: number;
  seed: number;
}

const MAX_PUFFS = 40;
const ARC_SEG = 12;
const RIM_SEG = 56;

/**
 * Контур корпуса сверху — снят с картинки 'world.boat' (boat1, нос вправо) по непрозрачным пикселям, без кранцев
 * и бушприта; упрощён до ±2,5 px картинки. Доли длины картинки от её центра: a — вдоль (+ к носу), b — поперёк
 * (+ правый борт). Обход: нос → правый борт → корма → левый борт. Новая лодка — снять контур заново.
 */
const HULL: readonly (readonly [number, number])[] = [
  [0.435, -0.001],
  [0.432, 0.044],
  [0.359, 0.125],
  [0.284, 0.178],
  [0.239, 0.195],
  [0.158, 0.211],
  [-0.053, 0.219],
  [-0.162, 0.214],
  [-0.312, 0.199],
  [-0.335, 0.203],
  [-0.352, 0.197],
  [-0.427, 0.186],
  [-0.432, 0.172],
  [-0.444, 0.105],
  [-0.472, 0.105],
  [-0.476, 0.102],
  [-0.478, -0.027],
  [-0.476, -0.108],
  [-0.474, -0.112],
  [-0.445, -0.111],
  [-0.434, -0.18],
  [-0.406, -0.187],
  [-0.162, -0.21],
  [-0.032, -0.214],
  [0.197, -0.201],
  [0.261, -0.18],
  [0.329, -0.144],
  [0.37, -0.11],
  [0.432, -0.046],
];

export class WakeView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly blur: Phaser.Filters.Blur | null;
  private readonly puffs: Puff[] = [];
  private run = 0;
  private t = 0;
  private seedN = 0;
  /** Контур каёмки (доли длины лодки), разнесённый равномерно по периметру. */
  private readonly rim: { a: number; b: number; na: number; nb: number }[];
  /** Буферы точек ленты. */
  private readonly px = new Float32Array(RIM_SEG + 1);
  private readonly py = new Float32Array(RIM_SEG + 1);
  private readonly pw = new Float32Array(RIM_SEG + 1);

  constructor(
    scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
    /** Длина лодки в мире, px. */
    private readonly length: number,
  ) {
    this.g = scene.add.graphics().setDepth(DEPTH.wake);
    this.blur = this.g.enableFilters().filters?.internal.addBlur(0, 1, 1, 1) ?? null;
    this.rim = resampleHull(RIM_SEG);
  }

  update(boat: Boat, dtMs: number, timeScale: number): void {
    const c = this.cfg().wake;
    const dt = (dtMs * timeScale) / 1000;
    this.t += dt;
    const L = this.length;
    const fx = Math.cos(boat.heading);
    const fy = Math.sin(boat.heading);
    const on = Math.max(0, (boat.speedFraction - c.minSpeed) / (1 - c.minSpeed));

    // ---- Разводы: через равные отрезки пути ----
    this.run += boat.speed * dt;
    if (on > 0 && this.run >= c.puffStep) {
      this.run = 0;
      if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
      this.puffs.push({
        x: boat.x + fx * c.puffFrom * L,
        y: boat.y + fy * c.puffFrom * L,
        bx: -fx,
        by: -fy,
        age: 0,
        life: (c.puffLifeMs / 1000) * (0.9 + Math.random() * 0.2),
        power: on,
        seed: this.seedN++ * 7.13,
      });
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) this.puffs.splice(i, 1);
    }

    // ---- Рисование ----
    if (this.blur) {
      this.blur.x = c.soft;
      this.blur.y = c.soft;
    }
    const g = this.g;
    g.clear();
    const rgb = hex(TOKENS.color.foam);
    const tt = (this.t * 1000) / TOKENS.flow.periodMs;
    const open = (c.puffOpen * Math.PI) / 180;
    const span = (c.puffSpan * Math.PI) / 180;
    for (const p of this.puffs) {
      const k = p.age / p.life;
      const alpha = c.puffAlpha * p.power * Math.min(1, k * 6) * (1 - k) ** 1.3;
      if (alpha < 0.005) continue;
      const grow = 1 - (1 - k) ** 2;
      const r = L * (c.puffR0 + (c.puffR1 - c.puffR0) * grow);
      const cx = p.x + p.bx * c.puffDrift * k;
      const cy = p.y + p.by * c.puffDrift * k;
      const back = Math.atan2(p.by, p.bx);
      g.fillStyle(rgb, alpha);
      for (const side of [-1, 1]) {
        for (let i = 0; i <= ARC_SEG; i++) {
          const u = i / ARC_SEG;
          // Радиус дуги гуляет шумом, чтобы разводы не были циркульными.
          const a = back + side * (open + span * u);
          const rr = r * (1 + 0.12 * edgeNoise(u * 2.3 + p.seed + side * 9.1, 3.3, tt));
          this.px[i] = cx + Math.cos(a) * rr;
          this.py[i] = cy + Math.sin(a) * rr;
          this.pw[i] = c.puffWidth * (1 - 0.5 * k) * Math.sin(u * Math.PI) ** 0.6;
        }
        this.drawBand(g, ARC_SEG + 1, false, p.seed + side * 31.7, tt);
      }
    }

    // Каёмка у корпуса: стоя слабая, на ходу сильнее к носу; плещется волной вдоль борта.
    let s = 0;
    for (let i = 0; i < RIM_SEG; i++) {
      const h = this.rim[i]!;
      // Отступ от борта — по нормали к контуру (углы кормы и скулы повторяются точно).
      const a = h.a + h.na * c.rimMargin;
      const b = h.b + h.nb * c.rimMargin;
      this.px[i] = boat.x + fx * a * L - fy * b * L;
      this.py[i] = boat.y + fy * a * L + fx * b * L;
      if (i > 0) s += Math.hypot(this.px[i]! - this.px[i - 1]!, this.py[i]! - this.py[i - 1]!);
      // Стоя — везде одинаково слабая (rimIdle); на ходу добавка плавно растёт от кормы (rimBack) к носу (rimFront).
      const u = Math.max(0, Math.min(1, (h.a + 0.48) / 0.92));
      const front = u * u * (3 - 2 * u);
      const force = c.rimIdle + on * (c.rimBack + (c.rimFront - c.rimBack) * front);
      const wave = 0.65 + 0.35 * Math.sin(Math.PI * 2 * (c.rimLapHz * this.t - s / c.rimLapWave));
      this.pw[i] = c.rimWidth * force * wave;
    }
    g.fillStyle(rgb, c.rimAlpha);
    this.drawBand(g, RIM_SEG, true, 91.3, tt);
  }

  /** Лента по px/py шириной pw с рваным краем (край течёт шумом). closed — замкнутая (каёмка вокруг корпуса). */
  private drawBand(g: Phaser.GameObjects.Graphics, n: number, closed: boolean, seed: number, tt: number): void {
    const c = this.cfg().wake;
    const { px, py, pw } = this;
    const total = closed ? n + 1 : n;
    // Периметр — чтобы шум замкнутой ленты сворачивался в кольцо (на стыке нет «ступеньки»).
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
        const R = per / (Math.PI * 2 * c.roughWave);
        nx = Math.cos(ang) * R + seed;
        ny = Math.sin(ang) * R;
      } else {
        nx = s / c.roughWave + seed;
        ny = 0;
      }
      const half = pw[i]! / 2;
      const amp = pw[i]! * c.rough;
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

  destroy(): void {
    this.g.destroy();
  }
}

/** Контур корпуса, разнесённый на n точек равномерно по периметру, с наружной нормалью в каждой точке. */
function resampleHull(n: number): { a: number; b: number; na: number; nb: number }[] {
  const loop = HULL.map(([a, b]) => ({ a, b }));
  const seg = loop.map((p, i) => {
    const q = loop[(i + 1) % loop.length]!;
    return Math.hypot(q.a - p.a, q.b - p.b);
  });
  const per = seg.reduce((x, y) => x + y, 0);
  const pts: { a: number; b: number }[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * per;
    while (acc + seg[i]! < want) acc += seg[i++]!;
    const p = loop[i]!;
    const q = loop[(i + 1) % loop.length]!;
    const f = (want - acc) / (seg[i]! || 1);
    pts.push({ a: p.a + (q.a - p.a) * f, b: p.b + (q.b - p.b) * f });
  }
  // Нормаль — по соседям (обход по часовой стрелке в осях a, b: наружу — поворот касательной на −90°).
  return pts.map((p, k) => {
    const prev = pts[(k - 1 + n) % n]!;
    const next = pts[(k + 1) % n]!;
    const ta = next.a - prev.a;
    const tb = next.b - prev.b;
    const tl = Math.hypot(ta, tb) || 1;
    let na = tb / tl;
    let nb = -ta / tl;
    // Наружу — от центра корпуса.
    if (na * p.a + nb * p.b < 0) {
      na = -na;
      nb = -nb;
    }
    return { ...p, na, nb };
  });
}
