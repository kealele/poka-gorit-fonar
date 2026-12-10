import { assetIds, assetUrl, maskUrl, stretchUrl, uiAssetSize } from '../assets/registry';
import { h } from './dom';
import { TOKENS } from './tokens';

/**
 * «Течение» небрежных подложек (решение автора 2026-12-10): «рваный» край панелей, кнопок, хоткеев и плашки зоны
 * медленно, едва заметно течёт.
 *
 * Как устроено (без «пиксельности» — правило автора):
 *  1. Из гладкой картинки подложки (растр SVG или PNG автора) один раз делается FLOW_FRAMES кадров: каждый пиксель
 *     сдвигается плавным полем шума на ~1.5 px макета, выборка — билинейная с учётом прозрачности (края остаются гладкими).
 *     Поле шума от кадра к кадру «проворачивается» по кругу — цикл замкнут.
 *  2. Слой подложки — FLOW_FRAMES картинок друг на друге со сложением (mix-blend-mode: plus-lighter): в каждый момент
 *     видны два соседних кадра, их прозрачности в сумме = 1. Середина остаётся сплошной, края плавно перетекают.
 *     Анимируется только opacity (CSS, styles.css «Течение подложек») — дёшево, на видеокарте.
 *  3. Пока кадры готовятся (после первого кадра игры), слой показывает обычную картинку без анимации.
 *
 * Новый ассет-подложка подхватывается сам, если его ID попадает в isFlowAsset.
 */
export const FLOW_FRAMES = 3;

type FlowMode = 'img' | 'mask';
interface Frames {
  urls: string[];
}

const READY = new Map<string, Frames>();
const PENDING = new Map<string, Promise<Frames | null>>();

/** Подложки, которые текут: панели, кнопки окон (маска), хоткей. Иконки и курсор — нет. */
export const isFlowAsset = (id: string): boolean => id.startsWith('ui.panel.') || id.startsWith('ui.button.') || id === 'ui.keycap';

/** Подложки для prepareFlows: сначала то, что видно в море (HUD), потом окна и кнопки. */
export function flowAssetIds(): string[] {
  const ids = assetIds('svg').filter((id) => isFlowAsset(id) && staticUrl(id, id.startsWith('ui.button.') ? 'mask' : 'img'));
  const rank = (id: string) => (/\.(big|hint)\./.test(id) ? 2 : id.startsWith('ui.button.') ? 3 : /\.(tip|box)\./.test(id) ? 1 : 0);
  return ids.sort((a, b) => rank(a) - rank(b));
}

const key = (id: string, mode: FlowMode) => `${mode}:${id}`;
const staticUrl = (id: string, mode: FlowMode) => (mode === 'mask' ? maskUrl(id) : (stretchUrl(id) ?? assetUrl(id)));

/**
 * Слой подложки, который течёт. className — как у обычного слоя (panel__back / panel__front / keycap__bg / btn__bg).
 * back — задний слой (течёт медленнее). Для mode 'mask' кадры — маски, цвет задаёт CSS (кнопки).
 */
export function flowLayer(id: string, className: string, opts: { mode?: FlowMode; back?: boolean } = {}): HTMLElement {
  const mode = opts.mode ?? 'img';
  const url = staticUrl(id, mode);
  const el = h(`span.flow.${className.split(' ').join('.')}`, { dataset: { flow: id, flowMode: mode } });
  if (opts.back) el.classList.add('flow--back');
  // Своя фаза у каждого элемента — подложки на экране не «дышат» хором.
  el.style.setProperty('--flow-phase', `${-Math.round(Math.random() * TOKENS.flow.periodMs * 2)}ms`);
  for (let i = 0; i < FLOW_FRAMES; i++) {
    const f = mode === 'mask' ? h('span.flow__f') : h('img.flow__f', { alt: '', draggable: false });
    f.style.setProperty('--i', String(i));
    el.append(f);
  }
  const frames = READY.get(key(id, mode));
  if (frames) setFrames(el, frames, mode);
  else {
    el.classList.add('is-static');
    if (url) setFrames(el, { urls: [url] }, mode);
  }
  return el;
}

function setFrames(el: Element, frames: Frames, mode: FlowMode): void {
  const parts = el.querySelectorAll<HTMLElement>('.flow__f');
  parts.forEach((p, i) => {
    const u = frames.urls[i] ?? frames.urls[0];
    if (!u) return;
    if (mode === 'mask') {
      p.style.maskImage = `url("${u}")`;
      p.style.setProperty('-webkit-mask-image', `url("${u}")`);
    } else (p as HTMLImageElement).src = u;
  });
}

/**
 * Подготовить кадры всех подложек (по одной, отдавая кадры браузеру между ними) и «оживить» уже созданные слои.
 * Вызывать после старта интерфейса (main.ts, витрина) — запуск игры не задерживает.
 */
export async function prepareFlows(ids: string[]): Promise<void> {
  for (const id of ids) {
    for (const mode of ['img', 'mask'] as const) {
      if (mode === 'mask' && !id.startsWith('ui.button.')) continue;
      if (mode === 'img' && id.startsWith('ui.button.')) continue;
      const frames = await framesFor(id, mode);
      await new Promise((r) => setTimeout(r, 0));
      if (!frames) continue;
      for (const el of document.querySelectorAll(`.flow[data-flow="${CSS.escape(id)}"][data-flow-mode="${mode}"]`)) {
        setFrames(el, frames, mode);
        el.classList.remove('is-static');
      }
    }
  }
}

function framesFor(id: string, mode: FlowMode): Promise<Frames | null> {
  const k = key(id, mode);
  const ready = READY.get(k);
  if (ready) return Promise.resolve(ready);
  let p = PENDING.get(k);
  if (!p) {
    p = buildFrames(id, mode)
      .then((f) => {
        if (f) READY.set(k, f);
        return f;
      })
      .catch((err) => {
        console.warn(`Течение подложки ${id} не собралось — остаётся неподвижной`, err);
        return null;
      });
    PENDING.set(k, p);
  }
  return p;
}

async function buildFrames(id: string, mode: FlowMode): Promise<Frames | null> {
  const url = staticUrl(id, mode);
  if (!url) return null;
  const img = new Image();
  img.src = url;
  await img.decode();
  const design = uiAssetSize(id) ?? { w: img.naturalWidth, h: img.naturalHeight };
  const cfg = TOKENS.flow;
  const long = Math.max(design.w, design.h);
  const side = Math.min(cfg.maxSide, Math.max(long * cfg.minScale, Math.min(Math.max(img.naturalWidth, img.naturalHeight), cfg.maxSide)));
  const s = side / long; // px кадра на px макета
  const fw = Math.max(1, Math.round(design.w * s));
  const fh = Math.max(1, Math.round(design.h * s));
  const c = document.createElement('canvas');
  c.width = fw;
  c.height = fh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, fw, fh);
  const src = ctx.getImageData(0, 0, fw, fh);
  const urls: string[] = [];
  const noise = makeNoise(fw, fh, cfg.wavelength * s, hash(id));
  for (let f = 0; f < FLOW_FRAMES; f++) {
    const a = (f / FLOW_FRAMES) * Math.PI * 2;
    const out = warp(src, noise, cfg.amplitude * s, Math.cos(a) * 0.45, Math.sin(a) * 0.45);
    ctx.putImageData(out, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (!blob) return null;
    urls.push(URL.createObjectURL(blob));
    await new Promise((r) => setTimeout(r, 0)); // отдать кадр браузеру — игра не подтормаживает
  }
  return { urls };
}

// ---------- Плавное поле шума и сдвиг картинки ----------

interface Noise {
  cell: number;
  gw: number;
  gh: number;
  gx: Float32Array;
  gy: Float32Array;
}

function makeNoise(w: number, h: number, cell: number, seed: number): Noise {
  const c = Math.max(4, cell);
  const gw = Math.ceil(w / c) + 4;
  const gh = Math.ceil(h / c) + 4;
  const rnd = mulberry32(seed);
  const gx = new Float32Array(gw * gh);
  const gy = new Float32Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    gx[i] = rnd() * 2 - 1;
    gy[i] = rnd() * 2 - 1;
  }
  return { cell: c, gw, gh, gx, gy };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Сдвиг каждого пикселя полем шума (смещение поля ox, oy — в клетках) с билинейной выборкой по прозрачности. */
function warp(src: ImageData, n: Noise, amp: number, ox: number, oy: number): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    const ny = y / n.cell + 1.5 + oy;
    const j0 = Math.floor(ny);
    const ty = smooth(ny - j0);
    for (let x = 0; x < w; x++) {
      const nx = x / n.cell + 1.5 + ox;
      const i0 = Math.floor(nx);
      const tx = smooth(nx - i0);
      const k00 = j0 * n.gw + i0;
      const k10 = k00 + 1;
      const k01 = k00 + n.gw;
      const k11 = k01 + 1;
      const vx =
        ((n.gx[k00] ?? 0) * (1 - tx) + (n.gx[k10] ?? 0) * tx) * (1 - ty) + ((n.gx[k01] ?? 0) * (1 - tx) + (n.gx[k11] ?? 0) * tx) * ty;
      const vy =
        ((n.gy[k00] ?? 0) * (1 - tx) + (n.gy[k10] ?? 0) * tx) * (1 - ty) + ((n.gy[k01] ?? 0) * (1 - tx) + (n.gy[k11] ?? 0) * tx) * ty;
      // Билинейная выборка источника в (x + vx·amp, y + vy·amp) с учётом прозрачности (без тёмной каймы).
      const sx = Math.min(w - 1.001, Math.max(0, x + vx * amp));
      const sy = Math.min(h - 1.001, Math.max(0, y + vy * amp));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const p00 = (y0 * w + x0) * 4;
      const p10 = p00 + 4;
      const p01 = p00 + w * 4;
      const p11 = p01 + 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const a00 = (s[p00 + 3] ?? 0) * w00;
      const a10 = (s[p10 + 3] ?? 0) * w10;
      const a01 = (s[p01 + 3] ?? 0) * w01;
      const a11 = (s[p11 + 3] ?? 0) * w11;
      const a = a00 + a10 + a01 + a11;
      const o = (y * w + x) * 4;
      if (a > 0.001) {
        for (let ch = 0; ch < 3; ch++)
          d[o + ch] = ((s[p00 + ch] ?? 0) * a00 + (s[p10 + ch] ?? 0) * a10 + (s[p01 + ch] ?? 0) * a01 + (s[p11 + ch] ?? 0) * a11) / a;
      }
      d[o + 3] = a;
    }
  }
  return out;
}

function hash(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return x >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
