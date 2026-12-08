import { describe, expect, it } from 'vitest';
import { FIGURES } from '../src/content/figures';
import { BALANCE } from '../src/core/balance';
import { contourAccuracy, fitPath } from '../src/core/gesture/contour';
import { resample } from '../src/core/gesture/geometry';
import type { Point } from '../src/core/gesture/types';
import { scoreStroke, speedFactor, speedMultiplier } from '../src/core/reel/scoring';
import { mulberry32 } from '../src/core/util/rng';

// Перенесено из magic-fishing (tests/fishing.test.ts: «Заброс» и «Точность заброса по контуру»).
// В этой игре та же оценка штриха — механика вываживания.
const cfg = BALANCE.reel.scoring;

describe('Скорость штриха', () => {
  it('≤ fastMs → 1, ≥ slowMs → 0, между — 1 − t² (небольшое опоздание почти не наказывается)', () => {
    const scale = { fastMs: 300, slowMs: 2100 };
    expect(speedFactor(200, scale, cfg)).toBe(1);
    expect(speedFactor(300, scale, cfg)).toBe(1);
    expect(speedFactor(750, scale, cfg)).toBeCloseTo(0.9375);
    expect(speedFactor(1200, scale, cfg)).toBeCloseTo(0.75);
    expect(speedFactor(1650, scale, cfg)).toBeCloseTo(0.4375);
    expect(speedFactor(2100, scale, cfg)).toBe(0);
    expect(speedFactor(20_000, scale, cfg)).toBe(0);
  });

  it('у каждой фигуры своя шкала: одно и то же время — разная скорость', () => {
    const speed = (id: string) => FIGURES.find((f) => f.id === id)!.speed;
    expect(speed('check')).toEqual({ fastMs: 250, slowMs: 750 });
    expect(speed('zigzag')).toEqual({ fastMs: 500, slowMs: 1300 });
    expect(speed('circle')).toEqual({ fastMs: 530, slowMs: 1250 });
    expect(speedFactor(500, speed('zigzag'), cfg)).toBe(1);
    expect(speedFactor(500, speed('check'), cfg)).toBeCloseTo(0.75);
  });
});

describe('Результат штриха', () => {
  const scale = { fastMs: 500, slowMs: 1300 };

  it('результат = точность × (70% + 30% × скорость)', () => {
    expect(speedMultiplier(1, cfg)).toBe(1);
    expect(speedMultiplier(0, cfg)).toBeCloseTo(0.7);
    expect(speedMultiplier(0.5, cfg)).toBeCloseTo(0.85);
    const r = (acc: number, ms: number) => {
      const s = scoreStroke(acc, ms, scale, cfg);
      return s.counted ? s.result : Number.NaN;
    };
    expect(r(0.91, 500)).toBeCloseTo(0.91);
    expect(r(0.91, 1300)).toBeCloseTo(0.637);
    expect(r(0.91, 900)).toBeCloseTo(0.91 * 0.925);
    expect(r(1, 500)).toBe(1);
  });

  it('ниже порога 50% — штрих не засчитан (урона нет)', () => {
    expect(cfg.minAccuracy).toBe(0.5);
    expect(scoreStroke(0.49, 400, scale, cfg).counted).toBe(false);
    expect(scoreStroke(0.5, 400, scale, cfg).counted).toBe(true);
  });

  it('результат никогда не выше точности и не растёт от замедления или потери точности', () => {
    for (let acc = 0.5; acc <= 1.0001; acc += 0.05) {
      let prev = Number.POSITIVE_INFINITY;
      for (let ms = 0; ms <= 2000; ms += 50) {
        const s = scoreStroke(acc, ms, scale, cfg);
        if (!s.counted) throw new Error('должен быть засчитан');
        expect(s.result).toBeLessThanOrEqual(acc + 1e-9);
        expect(s.result).toBeLessThanOrEqual(prev + 1e-9);
        prev = s.result;
      }
    }
  });
});

describe('Точность обводки контура', () => {
  const zero = cfg.contourZeroDeviation;
  const box = { x: 800, y: 500, width: 580, height: 580 };
  const contour = (id: string) => fitPath(FIGURES.find((f) => f.id === id)!.path, box);
  const noisy = (pts: Point[], amp: number, seed = 3) => {
    const rng = mulberry32(seed);
    return resample(pts, 200).map((p) => ({ x: p.x + (rng() - 0.5) * 2 * amp, y: p.y + (rng() - 0.5) * 2 * amp }));
  };
  const move = (pts: Point[], dx: number, dy: number, k = 1) => {
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    return pts.map((p) => ({ x: cx + (p.x - cx) * k + dx, y: cy + (p.y - cy) * k + dy }));
  };
  const ids = FIGURES.map((f) => f.id);

  it('строгий допуск: отклонение 13.3% размера → 50% (порог), 8% → 70%, 1.33% → 95%', () => {
    expect(1 - 0.1333 / zero).toBeCloseTo(0.5, 2);
    expect(1 - 0.08 / zero).toBeCloseTo(0.7);
    expect(1 - 0.0133 / zero).toBeCloseTo(0.95, 2);
  });

  it.each(ids)('%s: точная обводка ~100%, в любом направлении', (id) => {
    const c = contour(id);
    expect(contourAccuracy(c, c, zero).accuracy).toBeGreaterThan(0.98);
    expect(contourAccuracy([...c].reverse(), c, zero).accuracy).toBeGreaterThan(0.98);
  });

  it.each(ids)('%s: аккуратная обводка с дрожанием проходит', (id) => {
    const c = contour(id);
    expect(contourAccuracy(noisy(c, 6), c, zero).accuracy).toBeGreaterThan(0.85);
  });

  it.each(ids)('%s: та же фигура не на месте или не того размера — не засчитывается', (id) => {
    const c = contour(id);
    const size = 580 * 0.76;
    expect(contourAccuracy(move(c, size * 0.4, 0), c, zero).accuracy).toBeLessThan(cfg.minAccuracy);
    expect(contourAccuracy(move(c, 0, 0, 0.5), c, zero).accuracy).toBeLessThan(cfg.minAccuracy);
    expect(contourAccuracy(move(c, 0, 0, 1.6), c, zero).accuracy).toBeLessThan(cfg.minAccuracy);
    expect(contourAccuracy(move(c, 650, 150, 0.25), c, zero).accuracy).toBe(0);
  });

  it('треть круга не засчитывается; половина — с низкой точностью', () => {
    const c = contour('circle');
    expect(contourAccuracy(c.slice(0, Math.floor(c.length / 3)), c, zero).accuracy).toBeLessThan(cfg.minAccuracy);
    expect(contourAccuracy(c.slice(0, Math.floor(c.length / 2)), c, zero).accuracy).toBeLessThan(0.7);
  });
});
