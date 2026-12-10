import { h } from './dom';
import { flowLayer } from './flow';

/**
 * Курсор мыши из ассетов Figma (решения автора 2026-12-10): ДВА СЛОЯ — задний полупрозрачный ореол `ui.cursor.back`
 * (35×41) и передняя белая стрелка `ui.cursor.front` (28×32) по центру ореола. Края обоих слоёв, как у всех подложек,
 * плавно меняют форму (src/ui/flow.ts) — поэтому курсор рисует страница, а системный скрыт (styles.css: --cursor: none).
 * Ореол обведён тонкой тёмной каймой — виден и на светлом (на тёмной воде кайма почти незаметна).
 * Только мышь/перо; на тач-экранах курсора нет.
 */
export const CURSOR = {
  /** Размер ореола, CSS px. */
  width: 35,
  height: 41,
  /** Где передняя стрелка лежит внутри ореола, px (ровная кайма ореола со всех сторон, подобрано замером). */
  frontX: 3.2,
  frontY: 4.2,
  frontWidth: 28,
  frontHeight: 32,
  /** Точка нажатия — кончик стрелки, px от левого верхнего угла ореола. */
  hotX: 5,
  hotY: 7,
  /** Течение края: курсор маленький — размах и волна меньше, чем у панелей (доли TOKENS.flow). */
  ampK: 0.3,
  waveK: 0.45,
} as const;

let el: HTMLElement | null = null;

export function applyCursor(): void {
  if (el || !matchMedia('(any-pointer: fine)').matches) return;
  const opts = { ampK: CURSOR.ampK, waveK: CURSOR.waveK, fixed: true } as const;
  const back = flowLayer('ui.cursor.back', 'cursor__back', { ...opts, back: true });
  const front = flowLayer('ui.cursor.front', 'cursor__front', opts);
  el = h('div.cursor', { ariaHidden: 'true' }, back, front);
  el.style.setProperty('--cursor-w', `${CURSOR.width}px`);
  el.style.setProperty('--cursor-h', `${CURSOR.height}px`);
  front.style.left = `${CURSOR.frontX}px`;
  front.style.top = `${CURSOR.frontY}px`;
  front.style.width = `${CURSOR.frontWidth}px`;
  front.style.height = `${CURSOR.frontHeight}px`;
  document.body.append(el);
  document.documentElement.classList.add('has-page-cursor');

  const move = (e: PointerEvent) => {
    if (!el) return;
    if (e.pointerType === 'touch') {
      el.classList.remove('is-visible');
      return;
    }
    el.style.transform = `translate(${e.clientX - CURSOR.hotX}px, ${e.clientY - CURSOR.hotY}px)`;
    el.classList.add('is-visible');
  };
  // pointerrawupdate (где есть) — без ожидания кадра, курсор меньше отстаёт от мыши.
  const evt = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
  window.addEventListener(evt as 'pointermove', move, { passive: true, capture: true });
  window.addEventListener('pointerdown', move, { passive: true, capture: true });
  document.addEventListener('mouseleave', () => el?.classList.remove('is-visible'));
  window.addEventListener('blur', () => el?.classList.remove('is-visible'));
}
