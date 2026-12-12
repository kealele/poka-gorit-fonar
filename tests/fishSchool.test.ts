import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { mulberry32 } from '../src/core/util/rng';
import { ANIM_DEFAULTS } from '../src/game/anim/config';
import { FishSchool, fishBody, type SchoolEnv } from '../src/game/view/fishSchool';

const C = ANIM_DEFAULTS.fishSpot.fish;
const R = BALANCE.splashes.radius;
const CALM: SchoolEnv = { hull: [], hook: null, scared: false };
const school = (seed = 1) => new FishSchool(0, 0, R, 3, C, mulberry32(seed));
const run = (s: FishSchool, env: SchoolEnv, sec: number) => {
  for (let i = 0; i < sec * 60; i++) s.step(1 / 60, env, C);
};
const far = (s: FishSchool, x = 0, y = 0) => s.fish.map((f) => Math.hypot(f.x - x, f.y - y));
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe('Рыбы рыбного места (game-concept 5.7)', () => {
  it('рыб и размеров — в пределах настроек', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = school(seed);
      expect(s.fish.length).toBeGreaterThanOrEqual(C.count[0]);
      expect(s.fish.length).toBeLessThanOrEqual(C.count[1]);
      for (const f of s.fish) {
        expect(f.size).toBeGreaterThanOrEqual(C.size[0]);
        expect(f.size).toBeLessThanOrEqual(C.size[1]);
        expect([0, 1, 2]).toContain(f.kind);
      }
    }
  });

  it('спокойно кружат и не уплывают с места — там, где засчитывается заброс', () => {
    for (let seed = 1; seed < 10; seed++) {
      const s = school(seed);
      run(s, CALM, 30);
      expect(Math.max(...far(s))).toBeLessThan(R * 1.35);
      expect(mean(far(s))).toBeLessThan(R);
      for (const f of s.fish) expect(f.alpha).toBe(1);
    }
  });

  it('от лодки расступаются: у борта рыб нет', () => {
    const s = school(3);
    run(s, CALM, 3);
    run(s, { ...CALM, hull: [{ x: 0, y: 0, r: 40 }] }, 4);
    expect(Math.min(...far(s))).toBeGreaterThan(55);
  });

  it('к крючку стягиваются', () => {
    const s = school(4);
    const hook = { x: 60, y: 30 };
    run(s, CALM, 3);
    const before = mean(far(s, hook.x, hook.y));
    run(s, { ...CALM, hook }, 5);
    expect(mean(far(s, hook.x, hook.y))).toBeLessThan(before * 0.75);
  });

  it('на поклёвке разлетаются и пропадают; бой кончился — возвращаются', () => {
    const s = school(5);
    run(s, CALM, 3);
    const before = mean(far(s));
    run(s, { ...CALM, hook: { x: 0, y: 0 }, scared: true }, 1);
    expect(mean(far(s))).toBeGreaterThan(before + 80);
    for (const f of s.fish) expect(f.alpha).toBe(0);
    run(s, CALM, 6);
    expect(mean(far(s))).toBeLessThan(R);
    for (const f of s.fish) expect(f.alpha).toBe(1);
  });

  it('тело: голова по курсу, длина как у рыбы, хвост машет сильнее головы', () => {
    const f = { x: 10, y: 20, dir: 0, speed: 40, turn: 0, phase: 0, size: 50, kind: 0, alpha: 1, orbit: 0.5, seed: 0 };
    const p = new Float32Array(18);
    let tail = 0;
    let head = 0;
    for (let i = 0; i < 24; i++) {
      fishBody(p, 9, { ...f, phase: (i / 24) * Math.PI * 2 }, C.wave);
      tail = Math.max(tail, Math.abs(p[1]! - f.y));
      head = Math.max(head, Math.abs(p[17]! - f.y));
      expect(p[16]! - p[0]!).toBeCloseTo(f.size);
    }
    expect(head).toBeLessThan(0.5);
    expect(tail).toBeGreaterThan(4);
  });
});
