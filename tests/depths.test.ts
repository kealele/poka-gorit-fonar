import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { DEPTHS } from '../src/content/depths';
import { BALANCE } from '../src/core/balance';
import { validateContent } from '../src/core/content/validate';
import { DepthMap, swimAt } from '../src/core/world/depths';
import { World } from '../src/core/world/world';
import { testContent } from './helpers';

const world = new World(BALANCE, CONTENT.zones, CONTENT.findings, CONTENT.places, CONTENT.island, CONTENT.hazardShapes);
const map = new DepthMap(world, DEPTHS);

describe('Подводный мир (game-concept 5.1)', () => {
  it('крупные сцены — по одной, в море, не под островом и не друг на друге', () => {
    expect(map.scenes.map((s) => s.id)).toEqual(DEPTHS.scenes.map((s) => s.id));
    for (const s of map.scenes) {
      const r = Math.hypot(s.hw, s.hh);
      expect(Math.hypot(s.x, s.y)).toBeGreaterThan(world.island.r + r * 0.7);
      expect(world.radiusOf(s) + r).toBeLessThan(world.edgeRadius);
      for (const o of map.scenes) if (o !== s) expect(Math.abs(o.x - s.x) > o.hw + s.hw || Math.abs(o.y - s.y) > o.hh + s.hh).toBe(true);
    }
  });

  it('над серединой крупной сцены нет скал и обломков — они бы её закрыли', () => {
    for (const s of map.scenes) {
      const over = world.hazards.filter((h) => Math.abs(h.x - s.x) - h.r < s.hw * 0.75 && Math.abs(h.y - s.y) - h.r < s.hh * 0.75);
      expect(over, s.id).toEqual([]);
    }
  });

  it('мелочь расставляется всегда одинаково и не ложится на сцены, остров и причал', () => {
    expect(new DepthMap(world, DEPTHS).scatter).toEqual(map.scatter);
    expect(new Set(map.scatter.map((s) => s.id)).size).toBe(DEPTHS.scatter.items.length);
    for (const s of map.scatter) {
      expect(world.onShore(s, 300)).toBe(false);
      for (const o of map.scenes) expect(Math.abs(o.x - s.x) > o.hw + s.hw || Math.abs(o.y - s.y) > o.hh + s.hh).toBe(true);
    }
  });

  it('в кадре даже широкого экрана не больше 4 подводных мест (столько рисует шейдер), а часто — ни одного', () => {
    let empty = 0;
    let total = 0;
    for (let x = -44000; x <= 44000; x += 900)
      for (let y = -44000; y <= 44000; y += 900) {
        if (Math.hypot(x, y) > 44000) continue;
        const n = map.visible({ x, y, hw: 1150, hh: 500 }, 0.22, 99).length;
        expect(n).toBeLessThanOrEqual(4);
        total++;
        if (n === 0) empty++;
      }
    expect(empty / total).toBeGreaterThan(0.4);
  });

  it('дно отстаёт от поверхности: над самой сценой — на месте, в стороне — ближе к камере', () => {
    const s = map.scenes[0]!;
    const at = (dx: number) => map.visible({ x: s.x + dx, y: s.y, hw: 1000, hh: 500 }, 0.2, 4).find((v) => v.id === s.id)!;
    expect(at(0).screen.x).toBeCloseTo(s.x);
    expect(at(500).screen.x).toBeCloseTo(s.x + 100);
  });

  it('косяк плывёт по своему пути и тает на его концах (без рывка при повторе)', () => {
    const s = { swim: { dirDeg: 0, distance: 900, seconds: 26 }, phase: 0 };
    expect(swimAt(s, 0)).toMatchObject({ dx: -450, alpha: 0 });
    expect(swimAt(s, 13)).toMatchObject({ dx: 0, alpha: 1 });
    expect(swimAt(s, 25.99).alpha).toBeLessThan(0.01);
    expect(swimAt({ phase: 0 }, 5)).toEqual({ dx: 0, dy: 0, alpha: 1 });
  });

  it('кусок за пределами рисунка — ошибка контента', () => {
    const scenes = [{ id: 'x', art: [0, 0, 2100, 100] as const, angleDeg: 0, radiusSec: 10 }];
    const errors = validateContent(testContent({ depths: { ...DEPTHS, scenes } }));
    expect(errors.some((e) => e.startsWith('depths x'))).toBe(true);
  });
});
