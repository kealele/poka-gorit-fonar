import { BALANCE } from '@core/balance';
import { hasUiAsset } from '../assetVars';
import { h } from '../dom';
import { edgeNoise } from '../noise';
import { createFlame } from './glFlame';
import { icon } from './icon';

/**
 * Геометрия картинок полосы (доли), напечатана scripts/make-lantern-ui.py — заменил картинки, перезапусти и перенеси.
 * Коробка рамки: ширина 722 × uiScale, высота — по frameAspect; обе рамки (обычная и «на исходе») в одной коробке.
 */
const ART = {
  frameAspect: 3.6331,
  /** Ось канала (доля высоты коробки) и высота пустого канала. */
  channelY: 0.5172,
  channelH: 0.0814,
  /** Где начинается и кончается заливка (доли ширины коробки: от острия до острия). */
  fillFrom: 0.0418,
  fillTo: 0.959,
  /** Центр кольца и его внешний диаметр (доли ширины коробки). */
  ringX: 0.5008,
  ringD: 0.2073,
  /** Фонарь: ширина / высота; стекло (маска ui.lantern.glass) — его рамка в долях картинки фонаря. */
  lanternAspect: 0.4418,
  glassTop: 0.4177,
  glassBottom: 0.6681,
  glassLeft: 0.25,
  glassRight: 0.7876,
} as const;

/** Высота фонаря относительно внешнего диаметра кольца (как на экранах автора: ушко — у верхнего шипа). */
const LANTERN_TO_RING = 1.35;
/**
 * Огонь — по центру фонаря (решение автора 2026-12-11): по горизонтали — у середины корпуса (чуть левее: в ракурсе
 * 3/4 середина приходится на угловую стойку, она заслоняет лишь край огня), по вертикали — тело огня на середине стекла. height — высота блока огня от высоты стекла (видимый язык ≈ 0,78 блока).
 */
const FLAME = { x: 0.47, height: 1.3 };

/**
 * Полоса света фонаря (вверху по центру, макет «Общий»): рамка со стрелками и кольцом, заливка по маске канала,
 * в кольце — фонарь. Огонь горит внутри фонаря (решение автора 2026-12-11, референс — экран автора): стекло светится
 * тёплым светом от огня (непрозрачно — задняя рама не просвечивает), металл фонаря подсвечен, ореол — за рамкой
 * (кольцо и рамка не освещаются). Огонь — шейдер (glFlame.ts; без WebGL — вектор flame.ts), уменьшается вместе
 * со светом. fraction 1 → полная, 0 → погас.
 * «Свет на исходе» (BALANCE.lantern.lowFraction, автор: 20%): рамка прорастает щупальцами и рунами от кольца к концам
 * (≈ 1,5 с, --motion-lantern-grow), в конце лёгкая дрожь; огонь неспокойнее и чаще мерцает, полоса «дышит».
 * Нет картинок — процедурная «стрела» по токенам.
 */
export class LanternBar {
  readonly el: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly flame = createFlame();
  private last = -1;
  private low = false;
  private t = 0;
  private prevMs = 0;

  constructor() {
    this.fill = h('div.lantern__fill');
    this.el = h(
      'div.lantern',
      {},
      // Ореол — за рамкой: подсвечивает воду вокруг, но не кольцо и не рамку (решение автора 2026-12-11).
      h('div.lantern__glow'),
      h('div.lantern__channel', {}, this.fill),
      h('div.lantern__frame'),
      h('div.lantern__frame.lantern__frame--low'),
      h(
        'div.lantern__lamp',
        {},
        icon('ui.icon.lantern', 'lantern__icon'),
        // Свет в стекле — полупрозрачный, тем прозрачнее, чем слабее огонь; огонь — отдельным слоем (яркий всегда).
        h('div.lantern__light', {}, h('div.lantern__glass-glow')),
        h('div.lantern__fire', {}, this.flame.el),
        h('div.lantern__warm'),
      ),
    );
    const lampH = LANTERN_TO_RING * ART.ringD * ART.frameAspect;
    const glassH = ART.glassBottom - ART.glassTop;
    const glassMid = (ART.glassTop + ART.glassBottom) / 2;
    const vars: Record<string, number> = {
      '--frame-aspect': ART.frameAspect,
      '--channel-y': ART.channelY,
      '--channel-h': ART.channelH,
      '--fill-from': ART.fillFrom,
      '--fill-to': ART.fillTo,
      '--ring-x': ART.ringX,
      '--lamp-h': lampH,
      '--lamp-aspect': ART.lanternAspect,
      // Стекло на оси канала: середина стекла — на линии полосы.
      '--glass-mid': glassMid,
      // Фонарь свисает с верхнего края экрана: насколько верх фонаря выше верха коробки рамки (доля её высоты).
      '--lamp-overhang': glassMid * lampH - ART.channelY,
      '--flame-x': FLAME.x,
      // Фитиль ниже середины стекла так, чтобы середина видимого языка пришлась на середину стекла.
      '--wick-y': glassMid + 0.42 * 0.78 * glassH * FLAME.height,
      '--flame-h': glassH * FLAME.height,
    };
    for (const [k, v] of Object.entries(vars)) this.el.style.setProperty(k, String(v));
    if (hasUiAsset('ui.lantern.frame') && hasUiAsset('ui.lantern.mask')) this.el.classList.add('has-frame');
    if (hasUiAsset('ui.lantern.frame.low')) this.el.classList.add('has-low-frame');
    if (hasUiAsset('ui.lantern.glass')) this.el.classList.add('has-glass');
    this.animate();
  }

  set(fraction: number, lit: boolean): void {
    const f = Math.round(fraction * 1000) / 1000;
    if (f === this.last) return;
    this.last = f;
    this.fill.style.transform = `scaleX(${f})`;
    // Огонь: от полного к маленькому огоньку (не исчезает, пока свет есть).
    const flame = f > 0 ? 0.3 + 0.7 * f ** 0.6 : 0;
    this.el.style.setProperty('--flame', flame.toFixed(3));
    this.low = f > 0 && f < BALANCE.lantern.lowFraction;
    this.el.classList.toggle('is-out', !lit && f <= 0);
    this.el.classList.toggle('is-low', this.low);
  }

  /** Огонь живёт каждый кадр (форма языков, яркость света в стекле); на скрытой вкладке и вне документа — стоит. */
  private animate(): void {
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (ms: number) => {
      const dt = this.prevMs ? Math.min(0.1, (ms - this.prevMs) / 1000) : 0;
      this.prevMs = ms;
      if (this.el.isConnected && !document.hidden && !still) {
        const agitation = this.low ? 1.7 : 1;
        this.t += dt * (this.low ? 1.9 : 1);
        this.flame.draw(this.t, agitation);
        // Свет в стекле дрожит вместе с огнём.
        const flick = 1 + (this.low ? 0.16 : 0.07) * edgeNoise(3.1, this.t * 2.3, 0.7);
        this.el.style.setProperty('--flick', flick.toFixed(3));
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}
