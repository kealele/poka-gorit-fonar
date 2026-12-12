import { TEXTS } from '@content/texts';
import { DockArrow } from '../components/dockArrow';
import { h } from '../dom';
import { type Box, pointerSpot, type Spot } from '../pointerSpot';
import { TOKENS, uiScale } from '../tokens';

/** Что указатель обходит: панели у краёв, полоса фонаря, нижняя подсказка (null — не видна). */
export interface PointerAround {
  panels: () => readonly Element[];
  lantern: () => Element;
  hint: () => Element | null;
}

/** Раз в сколько мс заново мерить панели (плашка зоны и деньги меняют ширину). */
const MEASURE_MS = 400;

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};
const wrapDeg = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/**
 * Указатель на причал (G, макет «Общий-указатель-причала»): стрелка к причалу внутри экрана, с отступом от
 * краёв, «Причал / 250м» — с внутренней стороны от неё (решения автора 2026-12-12); причал на экране — метка над ним. Где стоять — pointerSpot.ts.
 * Скачки (другой край, под фонарь) сглаживаются. Координаты приходят из сцены каждый кадр.
 */
export class DockPointer {
  readonly el: HTMLElement;
  private readonly arrow = new DockArrow();
  private readonly meters = h('div.dock-pointer__meters');
  private readonly text = h('div.dock-pointer__text', {}, h('div.dock-pointer__label', {}, TEXTS.hud.dock), this.meters);
  private visible = false;
  private spot: Spot | undefined;
  /** Остаток скачка — добавляется к месту и гаснет. */
  private readonly rest = { x: 0, y: 0, tx: 0, ty: 0, angle: 0 };
  private last = 0;
  private measuredAt = Number.NEGATIVE_INFINITY;
  private size = '';
  private panels: Box[] = [];
  private lantern: Box | null = null;
  private inset: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  private textSize = { w: 0, h: 0 };

  constructor(private readonly around: PointerAround) {
    this.el = h('div.dock-pointer', {}, this.arrow.el, this.text);
  }

  setEnabled(v: boolean): void {
    if (v && !this.visible) this.spot = undefined; // появляется сразу на месте
    this.visible = v;
    this.el.classList.toggle('is-visible', v);
  }

  /** x, y — точка причала на экране (может быть за краем); meters — расстояние. */
  update(x: number, y: number, meters: number): void {
    if (!this.visible) return;
    const now = performance.now();
    const dt = Math.min(100, now - this.last);
    this.last = now;
    const label = TEXTS.hud.meters(meters);
    const resized = this.meters.textContent?.length !== label.length;
    if (this.meters.textContent !== label) this.meters.textContent = label;
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (resized || this.size !== `${W}x${H}` || now - this.measuredAt > MEASURE_MS) this.measure(now, W, H);

    const hint = this.around.hint();
    const prev = this.spot;
    const s = pointerSpot(
      {
        x,
        y,
        W,
        H,
        u: uiScale(W, H),
        inset: this.inset,
        panels: this.panels,
        lantern: this.lantern,
        hint: hint && this.hintBox(hint, H),
        text: this.textSize,
      },
      prev,
    );
    const r = this.rest;
    if (!prev) Object.assign(r, { x: 0, y: 0, tx: 0, ty: 0, angle: 0 });
    else if (prev.key !== s.key) {
      r.x += prev.x - s.x;
      r.y += prev.y - s.y;
      r.tx += prev.tx - s.tx;
      r.ty += prev.ty - s.ty;
      r.angle = wrapDeg(r.angle + prev.angle - s.angle);
    }
    const keep = Math.exp((-4 * dt) / TOKENS.motion.slow);
    for (const k of ['x', 'y', 'tx', 'ty', 'angle'] as const) r[k] *= keep;
    this.spot = s;
    this.el.style.transform = `translate(${s.x + r.x}px, ${s.y + r.y}px)`;
    this.text.style.transform = `translate(-50%, -50%) translate(${s.tx + r.tx}px, ${s.ty + r.ty}px)`;
    this.arrow.point(s.angle + r.angle);
  }

  /** Итоговое место подсказки: пока она выезжает, её рамка ещё ниже. */
  private hintBox(el: Element, H: number): Box {
    const b = boxOf(el);
    return { ...b, top: H - this.inset.bottom - (b.bottom - b.top), bottom: H - this.inset.bottom };
  }

  private measure(now: number, W: number, H: number): void {
    this.measuredAt = now;
    this.size = `${W}x${H}`;
    this.panels = this.around.panels().map(boxOf);
    this.lantern = boxOf(this.around.lantern());
    this.textSize = { w: this.text.offsetWidth, h: this.text.offsetHeight };
    const css = getComputedStyle(document.documentElement);
    const px = (side: string) => Number.parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
    this.inset = { left: px('left'), top: px('top'), right: px('right'), bottom: px('bottom') };
  }
}
