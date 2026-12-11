import { describe, expect, it } from 'vitest';
import { ANIM_DEFAULTS } from '../src/game/anim/config';
import { swellAt, waveUniform } from '../src/game/view/swell';

const waves = Object.values(ANIM_DEFAULTS.water.swell);

describe('Зыбь (вода и качка лодки по одной формуле)', () => {
  it('наклон — производная высоты: по нему лодка кренится, шейдер освещает склоны', () => {
    const e = 0.01;
    for (const [x, y, t] of [
      [0, 0, 0],
      [350, -900, 3.7],
      [-1200, 2400, 41.2],
    ] as const) {
      const s = swellAt(waves, x, y, t);
      const dx = (swellAt(waves, x + e, y, t).h - swellAt(waves, x - e, y, t).h) / (2 * e);
      const dy = (swellAt(waves, x, y + e, t).h - swellAt(waves, x, y - e, t).h) / (2 * e);
      expect(s.gx).toBeCloseTo(dx, 4);
      expect(s.gy).toBeCloseTo(dy, 4);
      expect(Math.abs(s.lift)).toBeLessThanOrEqual(1);
    }
  });

  it('волны бегут со своей скоростью: через время гребень сдвигается по направлению волны', () => {
    const w = waves[0]!;
    const { v } = waveUniform(w);
    const t = 2;
    const shift = w.speed * t;
    const a = swellAt([w], 100, 200, 0).h;
    const b = swellAt([w], 100 + v[0] * shift, 200 + v[1] * shift, t).h;
    expect(b).toBeCloseTo(a, 6);
  });
});
