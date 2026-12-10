import type { CellShape, GameContent } from '../src/core/content/types';
import { ManualClock, MemoryStorage } from '../src/core/deps';
import { mulberry32 } from '../src/core/util/rng';

/** Тестовые фигуры рыб (из прототипа magic-fishing): числа рыб игры задаёт автор, тесты от них не зависят. */
export const TEST_SHAPES: Record<string, CellShape> = {
  sparkfin: ['##'],
  runeperch: ['##', '##'],
  witchpike: ['####'],
  mooncat: ['####', '####'],
};

/** Прямоугольная сетка 6×4 — как стартовый инвентарь прототипа (для перенесённых тестов). */
export const RECT_6x4: CellShape = ['######', '######', '######', '######'];

export const shapeLookup = (id: string): CellShape | undefined => TEST_SHAPES[id];

export function testDeps(seed = 1) {
  return { clock: new ManualClock(), random: mulberry32(seed), storage: new MemoryStorage() };
}

/** Минимальный контент для тестов модели. */
export function testContent(over: Partial<GameContent> = {}): GameContent {
  return {
    fish: [],
    zones: [{ id: 'shallows', name: 'Мелководье', order: 0, unlockedBy: null }],
    figures: [],
    upgrades: [],
    findings: [],
    orders: [],
    places: [],
    holds: { start: RECT_6x4 },
    ...over,
  };
}
