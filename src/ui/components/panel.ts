import { stretchUrl } from '../../assets/registry';
import { h } from '../dom';
import { flowLayer } from '../flow';

/**
 * Панель в стиле макета: два слоя из Figma — полупрозрачная подложка (back) и чёрная «рваная» панель (front),
 * поверх — содержимое. Скин = пара ассетов `ui.panel.<skin>.back/front`. Есть только подложка — панель из одного слоя
 * (плашка зоны). Нет файлов — берётся форма запасного скина (PANEL_FALLBACK), а если нет и его — панель рисуется
 * процедурно по токенам. Размер задаёт CSS скина (styles.css). Края подложек медленно «текут» (src/ui/flow.ts).
 *
 * Скины: small (кнопки HUD), money, circle (сумка), big (окна), hint (подсказка у курсора),
 * zone (плашка зоны — одна подложка), tip (подсказка внизу, плашки-сообщения), box (блок с текстом: поручения, «В руке»).
 */
export type PanelSkin = 'small' | 'money' | 'circle' | 'big' | 'hint' | 'zone' | 'tip' | 'box';

/** Пока автор не экспортировал форму — растянуть форму подсказки у курсора (тот же «рваный» стиль). */
const PANEL_FALLBACK: Partial<Record<PanelSkin, PanelSkin>> = { zone: 'hint', tip: 'hint', box: 'hint' };

/** ID слоёв скина с учётом запасной формы. */
function layers(skin: PanelSkin): { back?: string; front?: string } {
  const back = `ui.panel.${skin}.back`;
  const front = `ui.panel.${skin}.front`;
  if (stretchUrl(back)) return { back, front: stretchUrl(front) ? front : undefined };
  const fb = PANEL_FALLBACK[skin];
  return fb ? layers(fb) : {};
}

export function panel(skin: PanelSkin, className = '', ...children: (Node | string)[]): HTMLDivElement {
  const { back, front } = layers(skin);
  const el = h(
    `div.panel.panel--${skin}`,
    {},
    back ? flowLayer(back, 'panel__back', { back: true }) : h('div.panel__back.panel__back--procedural'),
    front ? flowLayer(front, 'panel__front') : back ? null : h('div.panel__front.panel__front--procedural'),
    h('div.panel__content', {}, ...children),
  );
  if (!back) el.classList.add('panel--procedural');
  if (className) el.classList.add(...className.split(' ').filter(Boolean));
  return el;
}
