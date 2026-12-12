import { describe, expect, it } from 'vitest';
import { cellsOutline, roughPath } from '../src/ui/holdShape';

const area = (p: { x: number; y: number }[]) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length]!;
    return s + (a.x * b.y - b.x * a.y) / 2;
  }, 0);

describe('Подложка предмета в трюме', () => {
  it('одна клетка — ровно по краю ячейки', () => {
    const [loop, ...rest] = cellsOutline([{ x: 0, y: 0 }]);
    expect(rest).toHaveLength(0);
    expect(loop).toHaveLength(4);
    expect(Math.min(...loop!.map((p) => p.x))).toBe(0);
    expect(Math.max(...loop!.map((p) => p.x))).toBe(64);
    expect(Math.max(...loop!.map((p) => p.y))).toBe(64);
  });

  it('соседние клетки сливаются в одно пятно: зазор закрашен', () => {
    const loops = cellsOutline([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(4);
    expect(area(loops[0]!)).toBe(134 * 64);
  });

  it('уголок: 6 углов, внутренний угол у края ячеек', () => {
    const loops = cellsOutline([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(6);
    expect(area(loops[0]!)).toBe(134 * 64 + 64 * 70);
  });

  it('клетки по диагонали — два отдельных пятна', () => {
    const loops = cellsOutline([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(loops.map(area)).toEqual([4096, 4096]);
  });

  it('рваный край не уходит от ячеек дальше пары пикселей', () => {
    const path = roughPath(cellsOutline([{ x: 0, y: 0 }]), 3.7);
    const nums = [...path.matchAll(/-?\d+\.\d+/g)].map((m) => Number(m[0]));
    expect(Math.min(...nums)).toBeGreaterThan(-3);
    expect(Math.max(...nums)).toBeLessThan(67);
    expect(path.endsWith('Z')).toBe(true);
  });
});
