import { describe, expect, it } from 'vitest';
import { HOOK_SWING, newSwing, swingStep } from '../src/ui/cursor';

const dt = 1 / 60;

describe('Курсор-крючок: маятник на ушке', () => {
  it('мышь стоит — крючок висит отвесно', () => {
    const s = newSwing();
    let a = 1;
    for (let i = 0; i < 120; i++) a = swingStep(s, 100, 100, 100, 100, dt);
    expect(Math.abs(a)).toBeLessThan(1e-6);
  });

  it('мышь пошла вправо — крючок отстаёт влево (наклон > 0), потом качается и успокаивается', () => {
    const s = newSwing();
    swingStep(s, 0, 0, 0, 0, dt);
    let x = 0;
    let a = 0;
    let peak = 0;
    for (let i = 0; i < 12; i++) {
      a = swingStep(s, x, 0, x + 15, 0, dt);
      x += 15;
      peak = Math.max(peak, a);
    }
    expect(peak).toBeGreaterThan(0.2);
    // Остановились: крючок проходит через отвес в другую сторону и гаснет.
    let min = 0;
    for (let i = 0; i < 60; i++) min = Math.min(min, swingStep(s, x, 0, x, 0, dt));
    expect(min).toBeLessThan(0);
    for (let i = 0; i < 400; i++) a = swingStep(s, x, 0, x, 0, dt);
    expect(Math.abs(a)).toBeLessThan(0.02);
  });

  it('резкий рывок — наклон не больше предельного', () => {
    const s = newSwing();
    swingStep(s, 0, 0, 0, 0, dt);
    const max = (HOOK_SWING.maxDeg * Math.PI) / 180;
    let x = 0;
    for (let i = 0; i < 20; i++) {
      const a = swingStep(s, x, 0, x + 400, 0, dt);
      x += 400;
      expect(Math.abs(a)).toBeLessThanOrEqual(max + 1e-9);
    }
  });
});
