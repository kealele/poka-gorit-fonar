import { assetEntry, assetUrl, stretchUrl } from '../../assets/registry';
import { h } from '../dom';
import { flowLayer } from '../flow';

/** Иконка из реестра (SVG). Нет файла — пустой квадрат-заглушка того же размера. */
export function icon(id: string, className = ''): HTMLElement {
  const e = assetEntry(id);
  const fb = e?.kind === 'svg' && !e.file ? e.fallback : undefined;
  if (fb && assetUrl(fb.id)) {
    const el = icon(fb.id, className);
    if (fb.mirror) el.classList.add('icon--mirror');
    return el;
  }
  const url = assetUrl(id);
  const el = url ? h('img.icon', { src: url, alt: '', draggable: false }) : h('span.icon.icon--missing', { title: `Нет ассета ${id}` });
  if (className) el.classList.add(...className.split(' '));
  return el;
}

/** Плашка хоткея («G», «Q», «B») — показывается только на ПК (класс скрывается на тач-устройствах). */
export function keycap(key: string): HTMLElement {
  // Форма из Figma (bind.svg, «рваный» край, медленно течёт); без файла — серый квадрат по токену.
  const url = stretchUrl('ui.keycap');
  const el = h('span.keycap', {}, url ? flowLayer('ui.keycap', 'keycap__bg') : null, h('span.keycap__label', {}, key));
  if (url) el.classList.add('keycap--asset');
  return el;
}
