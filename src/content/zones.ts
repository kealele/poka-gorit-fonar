import type { ZoneDef } from '@core/content/types';

/**
 * Три зоны по удалённости от деревни (game-concept.md, 5.2). Границы зон (расстояния) — п. 3.
 * Какое улучшение лодки открывает зону — автор (15.3): пока undefined.
 */
export const ZONES: readonly ZoneDef[] = [
  { id: 'shallows', name: 'Мелководье', order: 0, unlockedBy: null },
  { id: 'big-water', name: 'Большая вода', order: 1 },
  { id: 'fog', name: 'Туман', order: 2 },
];
