import type { Cell } from '@core/hold/hold';
import { edgeNoise } from './noise';

/** Клетка и зазор трюма, px макета («Награда»): в этих единицах строится подложка предмета. */
export const HOLD_CELL = 64;
export const HOLD_GAP = 6;

type Pt = { x: number; y: number };

/**
 * Контур фигуры из клеток — единое пятно (решение автора 2026-12-12): зазоры между соседними клетками закрашены, край
 * совпадает с краем ячеек. Замкнутые ломаные, px макета; (0, 0) — левый верхний угол рамки фигуры.
 */
export function cellsOutline(cells: readonly Cell[], cell = HOLD_CELL, gap = HOLD_GAP): Pt[][] {
  const has = new Set(cells.map((c) => `${c.x},${c.y}`));
  // Стороны клеток без соседа, обход по часовой (фигура — справа по ходу). Ключ — начало стороны.
  const from = new Map<string, { dx: number; dy: number }[]>();
  const add = (x: number, y: number, dx: number, dy: number) => {
    const k = `${x},${y}`;
    from.set(k, [...(from.get(k) ?? []), { dx, dy }]);
  };
  for (const { x, y } of cells) {
    if (!has.has(`${x},${y - 1}`)) add(x, y, 1, 0);
    if (!has.has(`${x + 1},${y}`)) add(x + 1, y, 0, 1);
    if (!has.has(`${x},${y + 1}`)) add(x + 1, y + 1, -1, 0);
    if (!has.has(`${x - 1},${y}`)) add(x, y + 1, 0, -1);
  }
  const step = cell + gap;
  const loops: Pt[][] = [];
  while (from.size) {
    const start = [...from.keys()][0]!;
    let [x, y] = start.split(',').map(Number) as [number, number];
    let prev: { dx: number; dy: number } | null = null;
    let first: { dx: number; dy: number } | null = null;
    const loop: Pt[] = [];
    const corner = (cx: number, cy: number, a: { dx: number; dy: number }, b: { dx: number; dy: number }) => {
      if (a.dx === b.dx && a.dy === b.dy) return;
      // Линия сетки идёт по середине зазора; край фигуры — на ползазора внутрь (вправо по ходу).
      const h = a.dx ? a : b;
      const v = a.dx ? b : a;
      loop.push({ x: cx * step - gap / 2 - (v.dy * gap) / 2, y: cy * step - gap / 2 + (h.dx * gap) / 2 });
    };
    for (;;) {
      const k = `${x},${y}`;
      const list = from.get(k);
      if (!list) break;
      // В точке касания двух клеток по диагонали — поворот направо: пятна остаются раздельными.
      const p = prev;
      const i = Math.max(0, p ? list.findIndex((d) => d.dx === -p.dy && d.dy === p.dx) : 0);
      const d = list.splice(i, 1)[0]!;
      if (!list.length) from.delete(k);
      if (prev) corner(x, y, prev, d);
      else first = d;
      prev = d;
      x += d.dx;
      y += d.dy;
    }
    if (prev && first) corner(x, y, prev, first);
    loops.push(loop);
  }
  return loops;
}

/**
 * Контур → SVG-путь с тем же «рваным» краем и скруглением, что у ячеек из Figma (item-slot.svg: радиус 4, сдвиг ±2):
 * край гуляет шумом вдоль нормали. Вектор — гладко в любом масштабе. seed — чтобы соседние предметы не были копиями.
 */
export function roughPath(loops: readonly Pt[][], seed = 0, radius = 5, amp = 1.5, wave = 13): string {
  let out = '';
  for (const loop of loops) {
    const n = loop.length;
    const pts: { x: number; y: number; nx: number; ny: number }[] = [];
    for (let i = 0; i < n; i++) {
      const p = loop[i]!;
      const a = loop[(i - 1 + n) % n]!;
      const b = loop[(i + 1) % n]!;
      const la = Math.hypot(p.x - a.x, p.y - a.y);
      const lb = Math.hypot(b.x - p.x, b.y - p.y);
      const ia = { x: (p.x - a.x) / la, y: (p.y - a.y) / la };
      const ib = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb };
      const r = Math.min(radius, la / 2, lb / 2);
      // Скруглённый угол (квадратичная кривая), затем прямая до следующего угла.
      for (let s = 0; s <= 4; s++) {
        const t = s / 4;
        const u = 1 - t;
        const nx = ia.y * u + ib.y * t;
        const ny = -(ia.x * u + ib.x * t);
        const nl = Math.hypot(nx, ny) || 1;
        pts.push({
          x: p.x - ia.x * r * u * u + ib.x * r * t * t,
          y: p.y - ia.y * r * u * u + ib.y * r * t * t,
          nx: nx / nl,
          ny: ny / nl,
        });
      }
      const straight = lb - r * 2;
      const m = Math.max(1, Math.round(straight / 4));
      for (let s = 1; s < m; s++) {
        const d = r + (straight * s) / m;
        pts.push({ x: p.x + ib.x * d, y: p.y + ib.y * d, nx: ib.y, ny: -ib.x });
      }
    }
    out += pts
      .map((p, i) => {
        const k = amp * edgeNoise(p.x / wave + seed, p.y / wave, seed);
        return `${i ? 'L' : 'M'}${(p.x + p.nx * k).toFixed(2)} ${(p.y + p.ny * k).toFixed(2)}`;
      })
      .join('');
    out += 'Z';
  }
  return out;
}
