import { describe, expect, it } from 'vitest';
import { circle, pentagram, polyline } from '../src/core/gesture/shapes';
import type { Point } from '../src/core/gesture/types';
import { buildLine, drawRough, type RoughStyle, type TriSink } from '../src/game/view/roughLine';

const scale = (pts: Point[], k: number): Point[] => pts.map((p) => ({ x: p.x * k, y: p.y * k }));

/** Собирает треугольники и многоугольники вместо Phaser.Graphics. */
function sink() {
  const pts: Point[] = [];
  let tris = 0;
  const s: TriSink = {
    fillTriangle(x0, y0, x1, y1, x2, y2) {
      tris++;
      pts.push({ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 });
    },
    fillPoints(p) {
      pts.push(...p);
    },
  };
  return { s, pts, tris: () => tris };
}

const style: RoughStyle = { width: 10, amp: 1.5, wave: 8, seed: 3 };

describe('Небрежная линия вываживания (roughLine)', () => {
  it('точки разнесены по длине с заданным шагом; изломы фигуры на месте', () => {
    const zig = polyline([
      [0, 0],
      [100, 0],
      [0, 100],
    ]);
    const line = buildLine(zig, 2.5, true);
    expect(line.closed).toBe(false);
    expect(line.length).toBeCloseTo(100 + Math.SQRT2 * 100, 0);
    const corners = [...line.corner.keys()].filter((i) => line.corner[i]);
    expect(corners).toHaveLength(1);
    const c = corners[0] ?? -1;
    expect(line.x[c]).toBeCloseTo(100);
    expect(line.y[c]).toBeCloseTo(0);
    for (let i = 1; i < line.n; i++) {
      const d = Math.hypot((line.x[i] ?? 0) - (line.x[i - 1] ?? 0), (line.y[i] ?? 0) - (line.y[i - 1] ?? 0));
      expect(d).toBeLessThanOrEqual(2.5 + 1e-3);
    }
  });

  it('замкнутая фигура узнаётся (круг, звезда), у штриха изломов нет', () => {
    expect(buildLine(scale(circle(), 100), 2.5, true).closed).toBe(true);
    const star = buildLine(scale(pentagram(), 100), 2.5, true);
    expect(star.closed).toBe(true);
    expect([...star.corner].filter(Boolean)).toHaveLength(5);
    const stroke = buildLine(
      Array.from({ length: 60 }, (_, i) => ({ x: i * 3, y: (i % 2) * 4 })),
      2.5,
      false,
    );
    expect([...stroke.corner].some(Boolean)).toBe(false);
  });

  it('край гуляет не дальше amp от ширины ленты и течёт со временем', () => {
    const line = buildLine(scale(circle(), 100), 2.5, true);
    const a = sink();
    drawRough(a.s, line, style, 0.2);
    expect(a.tris()).toBeGreaterThan(line.n);
    // Все точки ленты — в кольце радиуса 100 ± (ширина/2 + amp).
    for (const p of a.pts) {
      const r = Math.hypot(p.x, p.y);
      // +0.1: круг из 128 хорд, середины хорд чуть внутри окружности.
      expect(Math.abs(r - 100)).toBeLessThanOrEqual(style.width / 2 + style.amp + 0.1);
    }
    const b = sink();
    drawRough(b.s, line, style, 0.7);
    const moved = a.pts.some((p, i) => Math.abs(p.x - (b.pts[i]?.x ?? 0)) > 0.05);
    expect(moved).toBe(true);
  });

  it('проявление: при reveal < 1 рисуется только начало линии', () => {
    const line = buildLine(scale(circle(), 100), 2.5, true);
    const full = sink();
    drawRough(full.s, line, style, 0, 1);
    const half = sink();
    drawRough(half.s, line, style, 0, 0.5);
    expect(half.tris()).toBeLessThan(full.tris() * 0.6);
    expect(half.tris()).toBeGreaterThan(full.tris() * 0.4);
  });
});
