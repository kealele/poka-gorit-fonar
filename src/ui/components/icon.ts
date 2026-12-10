import { assetEntry, assetUrl } from '../../assets/registry';
import { h } from '../dom';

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
  const url = assetUrl('ui.keycap');
  return h('span.keycap', { style: url ? { backgroundImage: `url("${url}")` } : {} }, key);
}
