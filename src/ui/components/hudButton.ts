import { h } from '../dom';
import { icon, keycap } from './icon';
import { type PanelSkin, panel } from './panel';

/** Кнопка HUD: панель-скин + иконка + плашка хоткея. Активная кнопка подсвечена (как «Причал» в Figma). */
export function hudButton(opts: {
  skin: PanelSkin;
  icon: string;
  key: string;
  label: string;
  className: string;
  onPress: () => void;
}): HTMLButtonElement {
  const btn = h(
    'button.hud-button',
    { type: 'button', ariaLabel: `${opts.label} (${opts.key})`, title: `${opts.label} [${opts.key}]` },
    panel(opts.skin, 'hud-button__panel', icon(opts.icon, 'hud-button__icon')),
    keycap(opts.key),
  );
  btn.classList.add(...opts.className.split(' '));
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    opts.onPress();
  });
  return btn;
}
