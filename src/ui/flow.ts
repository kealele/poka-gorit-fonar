import { assetIds, assetUrl, maskUrl, stretchUrl, uiAssetSize } from '../assets/registry';
import { h } from './dom';
import { TOKENS } from './tokens';

/**
 * «Течение» небрежных подложек (решение автора 2026-12-10): «рваный» край панелей, кнопок, хоткеев и плашки зоны
 * плавно МЕНЯЕТ ФОРМУ — не кадры через прозрачность, а живой морфинг контура.
 *
 * Как устроено (без «пиксельности» — правило автора):
 *  1. Из гладкой картинки подложки (растр SVG Figma или PNG автора) один раз снимается контур (marching squares по
 *     прозрачности) и цвет заливки. Контур хранится в долях размера ассета (0..1), поэтому подходит к любому размеру.
 *  2. Слой подложки — векторный <path> в SVG размером с элемент (в CSS-пикселях). Каждый кадр точки контура (через
 *     ~3 px) сдвигаются по нормали плавным трёхмерным шумом (x, y, время) — форма края непрерывно перетекает.
 *     Браузер рисует вектор со сглаживанием на любой плотности экрана.
 *  3. Края, прижатые к краю картинки (панели у края экрана), не сдвигаются — щели у края экрана нет.
 *  4. Пока контур снимается (после старта, ~доли секунды), слой показывает обычную гладкую картинку.
 * Параметры — TOKENS.flow. Новый ассет-подложка подхватывается сам, если его ID попадает в isFlowAsset.
 */

type FlowMode = 'img' | 'mask';

interface Shape {
  /** Контур в долях размера ассета. */
  u: Float32Array;
  v: Float32Array;
  /** Цвет заливки (для mask — не используется: цвет задаёт CSS). */
  fill: string;
  opacity: number;
}

interface Live {
  el: HTMLElement;
  path: SVGPathElement;
  svg: SVGSVGElement;
  shape: Shape;
  back: boolean;
  /** Множители размаха и длины волны; fixed — размеры в CSS px без масштаба интерфейса (курсор). */
  ampK: number;
  waveK: number;
  fixed: boolean;
  seed: number;
  /** На экране (IntersectionObserver) — вне экрана контур не пересчитывается. */
  onscreen: boolean;
  w: number;
  h: number;
  /** Точки, разнесённые на ~step px, с нормалями и весом (0 — на краю картинки, не двигается). */
  bx: Float32Array;
  by: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  wt: Float32Array;
}

const SHAPES = new Map<string, Shape>();
const PENDING = new Map<string, Promise<Shape | null>>();
const LIVE = new Set<Live>();
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Подложки, которые текут: панели, кнопки окон (форма как маска), хоткей, оба слоя курсора. Иконки — нет. */
export const isFlowAsset = (id: string): boolean =>
  id.startsWith('ui.panel.') || id.startsWith('ui.button.') || id.startsWith('ui.cursor.') || id === 'ui.keycap';

const key = (id: string, mode: FlowMode) => `${mode}:${id}`;
const staticUrl = (id: string, mode: FlowMode) => (mode === 'mask' ? maskUrl(id) : (stretchUrl(id) ?? assetUrl(id)));

/** Подложки для prepareFlows: сначала то, что видно в море (HUD), потом окна и кнопки. */
export function flowAssetIds(): string[] {
  const ids = assetIds('svg').filter((id) => isFlowAsset(id) && staticUrl(id, id.startsWith('ui.button.') ? 'mask' : 'img'));
  const rank = (id: string) => (/\.(big|hint)\./.test(id) ? 2 : id.startsWith('ui.button.') ? 3 : /\.(tip|box)\./.test(id) ? 1 : 0);
  return ids.sort((a, b) => rank(a) - rank(b));
}

/**
 * Слой подложки, который течёт. className — как у обычного слоя (panel__back / panel__front / keycap__bg / btn__bg).
 * back — задний слой (течёт медленнее и в своём ритме). mode 'mask' — цвет заливки задаёт CSS (кнопки: var(--btn-bg)).
 */
export interface FlowOptions {
  mode?: FlowMode;
  back?: boolean;
  /** Множитель размаха края (маленьким элементам — меньше). */
  ampK?: number;
  /** Множитель длины волны неровностей. */
  waveK?: number;
  /** Размеры в CSS px без масштаба интерфейса (курсор). */
  fixed?: boolean;
}

export function flowLayer(id: string, className: string, opts: FlowOptions = {}): HTMLElement {
  const mode = opts.mode ?? 'img';
  const el = h(`span.flow.${className.split(' ').join('.')}`, {
    dataset: {
      flow: id,
      flowMode: mode,
      flowAmp: String(opts.ampK ?? 1),
      flowWave: String(opts.waveK ?? 1),
      flowFixed: opts.fixed ? '1' : '0',
    },
  });
  if (opts.back) el.classList.add('flow--back');
  const shape = SHAPES.get(key(id, mode));
  if (shape) attach(el, shape, !!opts.back);
  else {
    // Пока контура нет — гладкая неподвижная картинка.
    const url = staticUrl(id, mode);
    if (url) el.append(mode === 'mask' ? maskSpan(url) : h('img.flow__static', { src: url, alt: '', draggable: false }));
  }
  return el;
}

function maskSpan(url: string): HTMLElement {
  const s = h('span.flow__static');
  s.style.maskImage = `url("${url}")`;
  s.style.setProperty('-webkit-mask-image', `url("${url}")`);
  return s;
}

/**
 * Снять контуры всех подложек (по одной, отдавая кадры браузеру) и «оживить» уже созданные слои.
 * Вызывать после старта интерфейса (main.ts, витрина) — запуск игры не задерживает.
 */
export async function prepareFlows(ids: string[]): Promise<void> {
  for (const id of ids) {
    const mode: FlowMode = id.startsWith('ui.button.') ? 'mask' : 'img';
    const shape = await shapeFor(id, mode);
    await new Promise((r) => setTimeout(r, 0));
    if (!shape) continue;
    for (const el of document.querySelectorAll<HTMLElement>(`.flow[data-flow="${CSS.escape(id)}"][data-flow-mode="${mode}"]`)) {
      if (!el.querySelector('.flow__svg')) attach(el, shape, el.classList.contains('flow--back'));
    }
  }
}

function shapeFor(id: string, mode: FlowMode): Promise<Shape | null> {
  const k = key(id, mode);
  const ready = SHAPES.get(k);
  if (ready) return Promise.resolve(ready);
  let p = PENDING.get(k);
  if (!p) {
    p = traceShape(id, mode)
      .then((s) => {
        if (s) SHAPES.set(k, s);
        return s;
      })
      .catch((err) => {
        console.warn(`Течение подложки ${id} не собралось — остаётся неподвижной`, err);
        return null;
      });
    PENDING.set(k, p);
  }
  return p;
}

// ---------- Снятие контура ----------

async function traceShape(id: string, mode: FlowMode): Promise<Shape | null> {
  const url = staticUrl(id, mode);
  if (!url) return null;
  const img = new Image();
  img.src = url;
  await img.decode();
  const design = uiAssetSize(id) ?? { w: img.naturalWidth, h: img.naturalHeight };
  // Разрешение снятия: ~4 px на px макета, не больше traceMax по стороне.
  const k = Math.min(4, TOKENS.flow.traceMax / Math.max(design.w, design.h));
  const W = Math.max(8, Math.round(design.w * k));
  const H = Math.max(8, Math.round(design.h * k));
  const c = document.createElement('canvas');
  c.width = W + 2;
  c.height = H + 2;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 1, 1, W, H); // поле в 1 px вокруг — контур всегда замкнут
  const d = ctx.getImageData(0, 0, W + 2, H + 2).data;
  const alpha = new Float32Array((W + 2) * (H + 2));
  let maxA = 0;
  for (let i = 0; i < alpha.length; i++) {
    const a = (d[i * 4 + 3] ?? 0) / 255;
    alpha[i] = a;
    if (a > maxA) maxA = a;
  }
  if (maxA < 0.01) return null;
  // Цвет и прозрачность заливки — по «сердцевине» (самые непрозрачные пиксели).
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < alpha.length; i++) {
    if ((alpha[i] ?? 0) >= maxA * 0.97) {
      r += d[i * 4] ?? 0;
      g += d[i * 4 + 1] ?? 0;
      b += d[i * 4 + 2] ?? 0;
      n++;
    }
  }
  const loop = marchingSquares(alpha, W + 2, H + 2, maxA * 0.5);
  if (loop.length < 8) return null;
  const u = new Float32Array(loop.length / 2);
  const v = new Float32Array(loop.length / 2);
  for (let i = 0; i < u.length; i++) {
    u[i] = ((loop[i * 2] ?? 0) - 1) / W;
    v[i] = ((loop[i * 2 + 1] ?? 0) - 1) / H;
  }
  const fill = `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
  return { u, v, fill, opacity: maxA };
}

/** Самый длинный замкнутый контур уровня iso (с интерполяцией по краю клетки — гладкий, без ступенек). */
function marchingSquares(a: Float32Array, w: number, h: number, iso: number): number[] {
  // Точки на рёбрах клеток: ключ ребра → координаты; отрезки соединяют рёбра. Сборка петель — по соседству.
  const pos = new Map<number, [number, number]>();
  const adj = new Map<number, number[]>();
  const at = (x: number, y: number) => a[y * w + x] ?? 0;
  const t = (p: number, q: number) => Math.min(1, Math.max(0, (iso - p) / (q - p || 1e-6)));
  // Ключи рёбер: горизонтальное (x, y)→(x+1, y) и вертикальное (x, y)→(x, y+1).
  const hk = (x: number, y: number) => (y * w + x) * 2;
  const vk = (x: number, y: number) => (y * w + x) * 2 + 1;
  const link = (k1: number, k2: number) => {
    const a1 = adj.get(k1) ?? [];
    a1.push(k2);
    adj.set(k1, a1);
    const a2 = adj.get(k2) ?? [];
    a2.push(k1);
    adj.set(k2, a2);
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = at(x, y);
      const tr = at(x + 1, y);
      const br = at(x + 1, y + 1);
      const bl = at(x, y + 1);
      const idx = (tl >= iso ? 8 : 0) | (tr >= iso ? 4 : 0) | (br >= iso ? 2 : 0) | (bl >= iso ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const T = hk(x, y);
      const B = hk(x, y + 1);
      const L = vk(x, y);
      const R = vk(x + 1, y);
      if (!pos.has(T)) pos.set(T, [x + t(tl, tr), y]);
      if (!pos.has(B)) pos.set(B, [x + t(bl, br), y + 1]);
      if (!pos.has(L)) pos.set(L, [x, y + t(tl, bl)]);
      if (!pos.has(R)) pos.set(R, [x + 1, y + t(tr, br)]);
      switch (idx) {
        case 1:
        case 14:
          link(L, B);
          break;
        case 2:
        case 13:
          link(B, R);
          break;
        case 3:
        case 12:
          link(L, R);
          break;
        case 4:
        case 11:
          link(T, R);
          break;
        case 6:
        case 9:
          link(T, B);
          break;
        case 7:
        case 8:
          link(L, T);
          break;
        case 5:
          link(L, T);
          link(R, B);
          break;
        case 10:
          link(T, R);
          link(L, B);
          break;
      }
    }
  }
  const seen = new Set<number>();
  let best: number[] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    let prev = -1;
    let cur = start;
    for (let guard = 0; guard < 4_000_000; guard++) {
      seen.add(cur);
      const p = pos.get(cur);
      if (p) loop.push(p[0], p[1]);
      const next = (adj.get(cur) ?? []).find((k) => k !== prev && !seen.has(k));
      if (next === undefined) break;
      prev = cur;
      cur = next;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

// ---------- Живой морфинг ----------

function attach(el: HTMLElement, shape: Shape, back: boolean): void {
  el.querySelector('.flow__static')?.remove();
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('flow__svg');
  svg.setAttribute('preserveAspectRatio', 'none');
  const path = document.createElementNS(SVG_NS, 'path');
  if (el.dataset.flowMode !== 'mask') {
    path.setAttribute('fill', shape.fill);
    path.setAttribute('fill-opacity', String(shape.opacity));
  }
  svg.append(path);
  el.append(svg);
  const live: Live = {
    el,
    path,
    svg,
    shape,
    back,
    ampK: Number(el.dataset.flowAmp) || 1,
    waveK: Number(el.dataset.flowWave) || 1,
    fixed: el.dataset.flowFixed === '1',
    seed: Math.random() * 1000,
    onscreen: true,
    w: 0,
    h: 0,
    bx: new Float32Array(0),
    by: new Float32Array(0),
    nx: new Float32Array(0),
    ny: new Float32Array(0),
    wt: new Float32Array(0),
  };
  LIVE.add(live);
  resizeObserver().observe(el);
  intersectionObserver().observe(el);
  startLoop();
}

let ro: ResizeObserver | null = null;
function resizeObserver(): ResizeObserver {
  if (!ro)
    ro = new ResizeObserver((entries) => {
      for (const e of entries) for (const l of LIVE) if (l.el === e.target) layout(l, e.contentRect.width, e.contentRect.height);
    });
  return ro;
}

let io: IntersectionObserver | null = null;
function intersectionObserver(): IntersectionObserver {
  if (!io)
    io = new IntersectionObserver((entries) => {
      for (const e of entries) for (const l of LIVE) if (l.el === e.target) l.onscreen = e.isIntersecting;
    });
  return io;
}

/** Слой виден: на экране, не скрыт и не прозрачен (закрытые окна, режимы HUD). */
function visible(l: Live): boolean {
  if (!l.onscreen) return false;
  const el = l.el as HTMLElement & { checkVisibility?: (o: object) => boolean };
  return el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : !!el.offsetParent;
}

/** Разнести точки контура по размеру элемента (шаг ~step px), посчитать нормали и вес у краёв картинки. */
function layout(l: Live, w: number, h: number): void {
  if (w < 1 || h < 1) return;
  l.w = w;
  l.h = h;
  l.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const { u, v } = l.shape;
  const n = u.length;
  const px: number[] = [];
  const py: number[] = [];
  const step = TOKENS.flow.step * (l.fixed ? 0.5 : 1); // мелкий курсор — точки чаще
  for (let i = 0; i < n; i++) {
    const x0 = (u[i] ?? 0) * w;
    const y0 = (v[i] ?? 0) * h;
    const x1 = (u[(i + 1) % n] ?? 0) * w;
    const y1 = (v[(i + 1) % n] ?? 0) * h;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const parts = Math.max(1, Math.round(len / step));
    for (let s = 0; s < parts; s++) {
      // Разреживание: соседние точки ближе step/2 пропускаем.
      const x = x0 + ((x1 - x0) * s) / parts;
      const y = y0 + ((y1 - y0) * s) / parts;
      const lx = px[px.length - 1];
      const ly = py[py.length - 1];
      if (lx !== undefined && ly !== undefined && Math.hypot(x - lx, y - ly) < step * 0.5) continue;
      px.push(x);
      py.push(y);
    }
  }
  const m = px.length;
  l.bx = Float32Array.from(px);
  l.by = Float32Array.from(py);
  l.nx = new Float32Array(m);
  l.ny = new Float32Array(m);
  l.wt = new Float32Array(m);
  const amp = layerAmp(l);
  for (let i = 0; i < m; i++) {
    const ax = px[(i - 2 + m) % m] ?? 0;
    const ay = py[(i - 2 + m) % m] ?? 0;
    const bx = px[(i + 2) % m] ?? 0;
    const by = py[(i + 2) % m] ?? 0;
    const tx = bx - ax;
    const ty = by - ay;
    const tl = Math.hypot(tx, ty) || 1;
    l.nx[i] = ty / tl;
    l.ny[i] = -tx / tl;
    // Прижатые к краю картинки участки не двигаются (плавный переход за 2 амплитуды).
    const x = px[i] ?? 0;
    const y = py[i] ?? 0;
    const edge = Math.min(x, y, w - x, h - y);
    l.wt[i] = Math.max(0, Math.min(1, edge / (amp * 2 + 0.01)));
  }
}

const uiScaleNow = () => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
let scaleCache = 1;
const layerAmp = (l: Live) => TOKENS.flow.amplitude * (l.fixed ? 1 : scaleCache) * l.ampK;
const layerWave = (l: Live) => TOKENS.flow.wavelength * (l.fixed ? 1 : scaleCache) * l.waveK;

let raf = 0;
function startLoop(): void {
  if (raf) return;
  scaleCache = uiScaleNow();
  window.addEventListener('resize', () => {
    scaleCache = uiScaleNow();
  });
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    frame(now / 1000);
  };
  raf = requestAnimationFrame(tick);
}

/** Отрисовать контуры на момент t (секунды) — для проверки морфинга без игрового цикла. */
export function renderFlowAt(t: number): number {
  frame(t);
  return LIVE.size;
}

function frame(t: number): void {
  const cfg = TOKENS.flow;
  // Сначала только чтение (видимость), потом запись путей — без лишних пересчётов раскладки.
  const active: Live[] = [];
  for (const l of LIVE) {
    if (!l.el.isConnected) {
      LIVE.delete(l);
      ro?.unobserve(l.el);
      io?.unobserve(l.el);
      continue;
    }
    if (l.w && l.bx.length && visible(l)) active.push(l);
  }
  for (const l of active) {
    // Время шума: за periodMs рисунок края смещается на одну «волну»; задний слой — медленнее.
    const tt = (t * 1000) / (cfg.periodMs * (l.back ? cfg.backPeriodK : 1)) + l.seed;
    const amp = layerAmp(l);
    const wave = layerWave(l);
    const m = l.bx.length;
    let d = '';
    for (let i = 0; i < m; i++) {
      const x = l.bx[i] ?? 0;
      const y = l.by[i] ?? 0;
      const k = edgeNoise(x / wave + l.seed, y / wave, tt) * amp * (l.wt[i] ?? 0);
      const X = x + (l.nx[i] ?? 0) * k;
      const Y = y + (l.ny[i] ?? 0) * k;
      d += `${i ? 'L' : 'M'}${X.toFixed(2)} ${Y.toFixed(2)}`;
    }
    l.path.setAttribute('d', `${d}Z`);
  }
}

// ---------- Плавный 3D-шум (значения в решётке, сглаживание smoothstep), результат −1..1 ----------

function hash3(x: number, y: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return ((n >>> 0) / 4294967295) * 2 - 1;
}

const sm = (t: number) => t * t * (3 - 2 * t);

/**
 * Шум края: крупная волна + мелкая рябь (вдвое чаще), растянут почти на весь диапазон −1..1 — у шума значений
 * типичный размах мал, без усиления край едва шевелится.
 */
function edgeNoise(x: number, y: number, t: number): number {
  const v = noise3(x, y, t) + 0.5 * noise3(x * 2 + 17.3, y * 2 + 9.1, t * 1.6);
  return Math.max(-1, Math.min(1, v * 1.4));
}

function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = sm(x - xi);
  const fy = sm(y - yi);
  const fz = sm(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}
