import { TEXTS } from '@content/texts';
import { h } from '../dom';

/**
 * «Поверните телефон» — на тач-устройстве в портретной ориентации (решение автора 2026-12-08: только горизонтально).
 * Показ/скрытие — чистым CSS (@media), здесь только разметка. Пока виден — игра на паузе (см. app/main.ts).
 */
export function rotateOverlay(): HTMLElement {
  return h('div.rotate-overlay', { role: 'alert' }, h('div.rotate-overlay__phone'), h('p.rotate-overlay__text', {}, TEXTS.system.rotate));
}

/** true — сейчас показан оверлей «поверните телефон». */
export const portraitBlocked = (): boolean => matchMedia('(orientation: portrait) and (pointer: coarse)').matches;
