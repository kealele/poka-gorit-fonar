import type { FindingDef } from '@core/content/types';

/**
 * Находки в море (game-concept.md, 5.6): подплыл — подобрал, окно с текстом, запись в коллекцию.
 * ТЕКСТЫ ПИШЕТ АВТОР — пока 6 заглушек (решение автора 2026-12-09). Место в мире выбирается
 * автоматически в зоне находки (src/core/world/world.ts). ID не менять — они в сохранениях. Скилл `add-content`.
 */
const stub = (n: number, zone: string): FindingDef => ({
  id: `finding-${n}`,
  title: `Находка ${n}`,
  text: 'Текст находки пишет автор.',
  zone,
});

export const FINDINGS: readonly FindingDef[] = [
  stub(1, 'shallows'),
  stub(2, 'shallows'),
  stub(3, 'shallows'),
  stub(4, 'big-water'),
  stub(5, 'big-water'),
  stub(6, 'fog'),
];
