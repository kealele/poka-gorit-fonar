import { stretchUrl } from '../../assets/registry';
import { h } from '../dom';

/**
 * Панель в стиле макета: два слоя SVG из Figma — полупрозрачная подложка (back) и чёрная «рваная» панель (front),
 * поверх — содержимое. Скин = пара ассетов `ui.panel.<skin>.back/front`. Нет файла — панель рисуется процедурно
 * по токенам (класс panel--procedural). Размер задаёт CSS скина (styles.css, раздел «Панели»).
 */
export type PanelSkin = 'small' | 'money' | 'circle' | 'big' | 'hint' | 'zone' | 'cursor';

export function panel(skin: PanelSkin, className = '', ...children: (Node | string)[]): HTMLDivElement {
  const back = stretchUrl(`ui.panel.${skin}.back`);
  const front = stretchUrl(`ui.panel.${skin}.front`);
  const el = h(
    `div.panel.panel--${skin}`,
    {},
    ...[
      back ? h('img.panel__back', { src: back, alt: '', draggable: false }) : h('div.panel__back.panel__back--procedural'),
      front ? h('img.panel__front', { src: front, alt: '', draggable: false }) : h('div.panel__front.panel__front--procedural'),
      h('div.panel__content', {}, ...children),
    ],
  );
  if (!back || !front) el.classList.add('panel--procedural');
  if (className) el.classList.add(...className.split(' '));
  return el;
}
