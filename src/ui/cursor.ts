import { figmaSvg, rasterizeSvg } from '../assets/registry';

/**
 * Курсор мыши из ассетов Figma (решение автора 2026-12-10): ДВА СЛОЯ, как у всех элементов — задний полупрозрачный
 * ореол `ui.cursor.back` (35×41) и передняя белая стрелка `ui.cursor.front` (28×32) по центру ореола.
 * Слои собираются в одну картинку и растеризуются ГЛАДКО (правило автора: никакой «пиксельности»): ×8 с запасом,
 * уменьшение ступенями, ровно под плотность пикселей экрана (100/125/150/200%). Результат — CSS-переменная --cursor.
 */
export const CURSOR = {
  /**
   * Где передняя стрелка лежит внутри ореола, px. Подобрано замером: ореол виден ровной каймой со всех сторон
   * (не тоньше 1.25 px, в среднем ~2.3 px), как в макете «индикатор заброса».
   */
  frontX: 3.2,
  frontY: 4.2,
  /** Точка нажатия — кончик стрелки, px от левого верхнего угла картинки. */
  hotX: 5,
  hotY: 7,
  /** Запас растеризации: курсор маленький, «рваный» край нужно сглаживать сильнее, чем панели. */
  supersample: 8,
} as const;

const W = 35;
const H = 41;

const inner = (svg: string, x: number, y: number) => svg.replace(/<\?xml[^>]*>/, '').replace('<svg', `<svg x="${x}" y="${y}"`);

function cursorSvg(): string | undefined {
  const back = figmaSvg('ui.cursor.back');
  const front = figmaSvg('ui.cursor.front');
  if (!back || !front) return undefined;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${inner(back, 0, 0)}${inner(front, CURSOR.frontX, CURSOR.frontY)}</svg>`;
}

let dprWatch: MediaQueryList | null = null;

/** Собрать курсор под текущую плотность экрана; при её смене (масштаб Windows, другой монитор) — пересобрать. */
export async function applyCursor(root: HTMLElement = document.documentElement): Promise<void> {
  const svg = cursorSvg();
  if (!svg) return;
  const dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));
  try {
    const scales = [...new Set([1, Math.round(dpr * 100) / 100])];
    const urls = await Promise.all(scales.map((s) => rasterizeSvg(svg, W * s, H * s, CURSOR.supersample)));
    const hot = `${CURSOR.hotX} ${CURSOR.hotY}`;
    const set = scales.map((s, i) => `url("${urls[i]}") ${s}x`).join(', ');
    const sharp = `image-set(${set}) ${hot}, default`;
    const plain = `url("${urls[0]}") ${hot}, default`;
    root.style.setProperty('--cursor', CSS.supports('cursor', sharp) ? sharp : plain);
  } catch (err) {
    console.warn('Курсор из ассетов не собрался — остаётся системный', err);
  }
  dprWatch?.removeEventListener('change', onDprChange);
  dprWatch = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  dprWatch.addEventListener('change', onDprChange);
}

function onDprChange(): void {
  void applyCursor();
}
