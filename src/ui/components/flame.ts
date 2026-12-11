import { edgeNoise } from '../noise';

/**
 * Живой огонь фонаря — вектор (гладкий на любом масштабе), цвета — токены (CSS-классы стопов в styles.css).
 * Устроен как пламя свечи (решение автора 2026-12-11: «реалистичнее»), слои сзади вперёд:
 *  - мягкое свечение вокруг;
 *  - два боковых «лизка» — то вытягиваются, то гаснут;
 *  - внешняя оболочка: оранжевая у основания, к кончику — красноватая и прозрачная, размытый край;
 *  - тело: золотое, светлее к середине (лучистый градиент), складывается со светом (screen);
 *  - сердцевина — почти белая, выше фитиля (у самого фитиля в настоящем огне — тёмная голубоватая зона);
 *  - голубое основание и тёмная прозрачная зона над фитилём, сам фитиль с тлеющим кончиком.
 * Форма каждого языка каждый кадр пересчитывается по шуму: кончик хлещет сильнее основания, край дрожит,
 * высота «дышит». agitation — насколько огонь неспокоен (на исходе света — сильнее и чаще).
 */

/** Координаты вьюбокса: фитиль внизу по центру. */
const VB = { w: 100, h: 200, cx: 50, base: 182 };

interface Tongue {
  path: SVGPathElement;
  halfW: number;
  h: number;
  seed: number;
  /** Смещение основания: вбок (лизки) и вверх от фитиля (сердцевина). */
  dx?: number;
  lift?: number;
  /** Лизок: то вытягивается, то гаснет (прозрачность и высота по шуму). */
  lick?: boolean;
  /** Насколько охотно хлещет кончик (1 — как у оболочки). */
  whip?: number;
}

let uid = 0;

export class Flame {
  readonly el: SVGSVGElement;
  private readonly tongues: Tongue[] = [];
  private readonly core: SVGElement;
  private readonly blue: SVGElement;

  constructor() {
    const NS = 'http://www.w3.org/2000/svg';
    const id = `fl${++uid}`;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${VB.w} ${VB.h}`);
    svg.setAttribute('class', 'lantern__flame');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('overflow', 'visible');
    const el = (tag: string, attrs: Record<string, string | number>, parent: Element = svg) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      parent.append(n);
      return n;
    };
    const defs = el('defs', {});
    const grad = (name: string, kind: 'linear' | 'radial', stops: [number, string][], attrs: Record<string, string | number>) => {
      const g = el(kind === 'linear' ? 'linearGradient' : 'radialGradient', { id: `${id}-${name}`, ...attrs }, defs);
      for (const [offset, cls] of stops) el('stop', { offset, class: cls }, g);
    };
    const up = { x1: 0, y1: 1, x2: 0, y2: 0 };
    grad(
      'halo',
      'radial',
      [
        [0, 'fs-halo'],
        [1, 'fs-clear'],
      ],
      { cx: 0.5, cy: 0.62, r: 0.5 },
    ); // prettier-ignore
    // Оболочка: оранжевая у основания → красноватая → прозрачный кончик.
    grad(
      'outer',
      'linear',
      [
        [0, 'fs-orange'],
        [0.45, 'fs-ember'],
        [1, 'fs-ember-clear'],
      ],
      up,
    ); // prettier-ignore
    // Тело: светлее в середине низа, к краям — оранжевое.
    grad(
      'body',
      'radial',
      [
        [0, 'fs-core'],
        [0.38, 'fs-gold'],
        [0.78, 'fs-orange'],
        [1, 'fs-orange-clear'],
      ],
      { cx: 0.5, cy: 0.7, r: 0.62 },
    ); // prettier-ignore
    grad(
      'core',
      'radial',
      [
        [0, 'fs-core'],
        [0.55, 'fs-core-soft'],
        [1, 'fs-gold-clear'],
      ],
      { cx: 0.5, cy: 0.6, r: 0.6 },
    ); // prettier-ignore
    grad(
      'blue',
      'radial',
      [
        [0, 'fs-base'],
        [1, 'fs-base-clear'],
      ],
      { cx: 0.5, cy: 0.65, r: 0.55 },
    ); // prettier-ignore
    grad(
      'dark',
      'radial',
      [
        [0, 'fs-dark'],
        [1, 'fs-dark-clear'],
      ],
      { cx: 0.5, cy: 0.6, r: 0.5 },
    ); // prettier-ignore
    const blur = (name: string, sd: number, pad: number) => {
      const f = el('filter', { id: `${id}-${name}`, x: -pad, y: -pad, width: 1 + 2 * pad, height: 1 + 2 * pad }, defs);
      el('feGaussianBlur', { stdDeviation: sd }, f);
    };
    blur('glow', 9, 1);
    blur('soft', 2.6, 0.5);
    blur('edge', 1, 0.3);

    el('ellipse', { cx: VB.cx, cy: 120, rx: 46, ry: 78, fill: `url(#${id}-halo)`, filter: `url(#${id}-glow)` });
    const add = (t: Omit<Tongue, 'path'>, fill: string, filter: string, cls = '') => {
      const path = el('path', { fill: `url(#${id}-${fill})`, filter: `url(#${id}-${filter})`, class: cls });
      this.tongues.push({ path: path as SVGPathElement, ...t });
    };
    add({ halfW: 8, h: 78, seed: 31, dx: -11, lick: true, whip: 1.4 }, 'outer', 'soft');
    add({ halfW: 8, h: 70, seed: 47, dx: 12, lick: true, whip: 1.4 }, 'outer', 'soft');
    add({ halfW: 36, h: 162, seed: 3, whip: 1 }, 'outer', 'soft');
    add({ halfW: 27, h: 128, seed: 11, whip: 0.8 }, 'body', 'edge', 'fl-add');
    add({ halfW: 14, h: 80, seed: 19, lift: 16, whip: 0.6 }, 'core', 'edge', 'fl-add');
    // Голубое основание и тёмная зона над фитилём (в настоящем огне у фитиля нет яркого света).
    this.blue = el('ellipse', { cx: VB.cx, cy: VB.base - 4, rx: 15, ry: 9, fill: `url(#${id}-blue)`, class: 'fl-add' });
    this.core = el('ellipse', { cx: VB.cx, cy: VB.base - 13, rx: 7, ry: 14, fill: `url(#${id}-dark)` });
    // Фитиль: тёмный загнутый кончик, тлеет на конце.
    el('path', { d: `M${VB.cx - 0.5} ${VB.base + 6} Q${VB.cx} ${VB.base - 4} ${VB.cx + 3} ${VB.base - 11}`, class: 'fl-wick' });
    el('circle', { cx: VB.cx + 3, cy: VB.base - 11, r: 1.6, class: 'fl-ember', filter: `url(#${id}-edge)` });
    this.el = svg;
    this.draw(0, 1);
  }

  /** Перерисовать огонь на момент t (с). */
  draw(t: number, agitation: number): void {
    for (const tg of this.tongues) {
      let h = tg.h;
      let alpha = 1;
      if (tg.lick) {
        // Лизок живёт волнами: вытягивается и гаснет, у каждого свой ритм.
        const life = (edgeNoise(tg.seed, 0.5, t * 0.9 * agitation) + 1) / 2;
        h *= 0.45 + 0.75 * life;
        alpha = Math.max(0, life * 1.4 - 0.3);
      }
      const base = VB.base - (tg.lift ?? 0);
      tg.path.setAttribute('d', tongue(VB.cx + (tg.dx ?? 0), base, tg.halfW, h, t, tg.seed, agitation, tg.whip ?? 1));
      if (tg.lick) tg.path.setAttribute('opacity', alpha.toFixed(3));
    }
    // Основание и тёмная зона чуть «дышат» вместе с огнём.
    const breathe = edgeNoise(7.7, t * 1.4, 0.2);
    this.blue.setAttribute('opacity', (0.75 + 0.25 * breathe).toFixed(3));
    this.core.setAttribute('ry', (14 + 2.5 * breathe).toFixed(2));
  }
}

/**
 * Контур одного языка пламени: округлое основание, вытянутый кончик; ось языка изгибается по шуму сильнее к кончику
 * (кончик хлещет), край мелко дрожит. Замкнутый сглаженный путь.
 */
function tongue(cx: number, baseY: number, halfW: number, h: number, t: number, seed: number, agit: number, whip: number): string {
  const N = 12;
  const hh = h * (1 + 0.1 * agit * edgeNoise(seed + 9, t * 1.7, 0.3));
  const sway = halfW * 0.7 * agit * whip;
  // Ось: медленная волна (поток воздуха) + быстрая мелкая (дрожь кончика).
  const axis = (v: number) =>
    cx + sway * v ** 1.6 * edgeNoise(seed, v * 1.3 - t * 1.2, t * 0.5) + sway * 0.35 * v ** 3 * edgeNoise(seed + 21, v * 3 - t * 4.2, t);
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const v = i / N;
    // Профиль ширины: округлое «брюшко» у основания, плавное сужение к кончику.
    const prof = v < 0.22 ? 0.6 + 0.4 * Math.sin((v / 0.22) * (Math.PI / 2)) : ((1 - v) / 0.78) ** 1.35;
    const x = axis(v);
    const jitter = 1 + 0.14 * agit * edgeNoise(seed + 5, v * 3.2 - t * 2.8, t);
    const w = halfW * Math.max(0.04, prof) * jitter;
    const y = baseY - v * hh;
    left.push([x - w, y]);
    right.push([x + w * (1 + 0.06 * edgeNoise(seed + 13, v * 2 - t, 0)), y]);
  }
  // Низ скруглён: точка чуть ниже основания замыкает контур.
  const pts: [number, number][] = [...left, [axis(1), baseY - hh], ...right.reverse(), [cx, baseY + halfW * 0.38]];
  return closedSpline(pts);
}

/** Замкнутая кривая Катмулла — Рома через точки → кубические Безье (гладкий контур без углов). */
function closedSpline(p: [number, number][]): string {
  const n = p.length;
  const at = (i: number) => p[((i % n) + n) % n] as [number, number];
  let d = `M${at(0)[0].toFixed(2)} ${at(0)[1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    const c1x = x1 + (x2 - x0) / 6;
    const c1y = y1 + (y2 - y0) / 6;
    const c2x = x2 - (x3 - x1) / 6;
    const c2y = y2 - (y3 - y1) / 6;
    d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  return `${d}Z`;
}
