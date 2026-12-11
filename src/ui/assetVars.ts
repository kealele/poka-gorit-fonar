import { assetUrl, maskUrl, stretchUrl } from '../assets/registry';

/**
 * Ассеты интерфейса, которые CSS берёт как переменные (фон, маска): --shape-button, --asset-lantern-frame…
 * Вызвать один раз при старте (main.ts, витрина). Нет файла — переменная не задаётся, CSS рисует запасной вид по токенам,
 * а компонент не ставит класс has-* (см. hasUiAsset).
 */
const CSS_ASSETS: Record<string, { id: string; mode: 'mask' | 'stretch' | 'url' }> = {
  '--asset-lantern-frame': { id: 'ui.lantern.frame', mode: 'stretch' },
  '--asset-lantern-frame-low': { id: 'ui.lantern.frame.low', mode: 'url' },
  '--asset-lantern-mask': { id: 'ui.lantern.mask', mode: 'url' },
  '--asset-lantern': { id: 'ui.icon.lantern', mode: 'url' },
  '--asset-lantern-glass': { id: 'ui.lantern.glass', mode: 'url' },
  '--asset-hold-wood': { id: 'ui.hold.wood', mode: 'stretch' },
  '--asset-hold-cell': { id: 'ui.hold.cell', mode: 'stretch' },
  '--asset-dock-arrow': { id: 'ui.dock.arrow', mode: 'url' },
};

export function applyAssetVars(root: HTMLElement = document.documentElement): void {
  for (const [name, { id, mode }] of Object.entries(CSS_ASSETS)) {
    const url = mode === 'mask' ? maskUrl(id) : mode === 'stretch' ? stretchUrl(id) : assetUrl(id);
    if (url) root.style.setProperty(name, `url("${url}")`);
    else root.style.removeProperty(name);
  }
}

/** Есть ли файл ассета (компонент ставит класс has-*, чтобы CSS взял картинку вместо заглушки). */
export const hasUiAsset = (id: string): boolean => !!assetUrl(id);
