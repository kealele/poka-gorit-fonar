import { describe, expect, it } from 'vitest';
import { placeForGrab, type TentaclePose, tentacleCurve } from '../src/game/view/tentacleShape';

const N = 64;
const curl: TentaclePose = { lean: -0.4, bend: 0.8, tip: 4.6 };
const curve = (o: Partial<Parameters<typeof tentacleCurve>[2]> = {}) => {
  const out = new Float32Array(N * 2);
  tentacleCurve(out, N, { length: 600, emerge: 1, dir: 0.3, side: 1, pose: curl, wave: 0, phase: 0, ...o });
  return Array.from({ length: N }, (_, i) => ({ x: out[i * 2]!, y: out[i * 2 + 1]! }));
};
const len = (p: { x: number; y: number }[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i]!.x, q.y - p[i]!.y), 0);

describe('Форма щупальца', () => {
  it('не растягивается: длина почти та же в любой позе', () => {
    for (const pose of [curl, { lean: 0, bend: 0, tip: 0 }, { lean: -0.5, bend: 0.2, tip: 6.8 }])
      for (const emerge of [0.2, 0.6, 1]) {
        const l = len(curve({ pose, emerge, wave: 0.7, phase: 1 }));
        expect(l).toBeGreaterThan(590);
        expect(l).toBeLessThanOrEqual(600.01);
      }
  });

  it('выдвигается из одной точки: у поверхности ось всегда проходит через (0, 0)', () => {
    for (const emerge of [0.15, 0.4, 0.77, 1]) {
      const p = curve({ emerge });
      expect(Math.min(...p.map((q) => Math.hypot(q.x, q.y)))).toBeLessThan(600 / (N - 1));
    }
  });

  it('side = −1 — зеркальная форма', () => {
    const a = curve({ dir: 0 });
    const b = curve({ dir: 0, side: -1 });
    a.forEach((p, i) => {
      expect(b[i]!.x).toBeCloseTo(p.x, 2);
      expect(b[i]!.y).toBeCloseTo(-p.y, 2);
    });
  });

  it.each([1, -1] as const)('захват ложится завитком на цель с любой стороны (side %i)', (side) => {
    for (const approach of [0, 1.5, 3, 5]) {
      const target = { x: 100, y: -50 };
      const at = placeForGrab(target, approach, 600, side, curl);
      const p = curve({ dir: at.dir, side }).slice(Math.floor(N * 0.55));
      const cx = p.reduce((s, q) => s + q.x, 0) / p.length + at.x;
      const cy = p.reduce((s, q) => s + q.y, 0) / p.length + at.y;
      expect(Math.hypot(cx - target.x, cy - target.y)).toBeLessThan(12);
    }
  });
});
