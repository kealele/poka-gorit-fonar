import { type AssetEntry, type AssetId, MANIFEST } from './manifest';

/**
 * URL всех файлов из assets/, кроме справочных экспортов Figma (figma-screens) и исходников-оригиналов (source)
 * — они в сборку не попадают. Vite подставляет итоговые пути сборки,
 * поэтому имена файлов могут быть любыми (кириллица, пробелы) — в коде везде только ID.
 */
const URLS = import.meta.glob(
  ['/assets/**/*.{png,jpg,jpeg,webp,svg,ttf,otf,woff,woff2,json,mp3,ogg,wav}', '!/assets/figma-screens/**', '!/assets/source/**'],
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
) as Record<string, string>;

/** Тексты SVG интерфейса — чтобы панели из Figma растягивались под содержимое (см. stretchUrl). */
const SVG_RAW = import.meta.glob('/assets/ui/**/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const stretchCache = new Map<string, string | undefined>();

/**
 * Экспорт Figma ставит у feDisplacementMap («рваный» край) width/height="100%". Браузер отсчитывает эти 100% от левого
 * края области фильтра (у панелей, прижатых к краю экрана, он за пределами картинки) — и обрезает панель (small: 53 px из 87).
 * Без них подобласть = вся область фильтра, как рисует Figma.
 */
function fixFigmaSvg(raw: string): string {
  return raw.replace(/(<fe[A-Za-z]+[^>]*?)\s+width="100%"\s+height="100%"/g, '$1');
}

const svgDataUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const opaqueFill = (svg: string): string => svg.replace(/fill-opacity="[^"]*"/g, 'fill-opacity="1"');

// ---------- Растеризация «рваных» SVG со сглаживанием ----------
// Край у панелей Figma делает фильтр feDisplacementMap: браузер рисует его без сглаживания, а у растянутых
// (preserveAspectRatio="none") панелей ещё и считает фильтр в низком разрешении и растягивает — края «пиксельные».
// Поэтому при запуске каждый SVG с фильтром один раз рисуется в картинку с запасом по разрешению (×4 к цели)
// и уменьшается ступенями со сглаживанием. Дальше stretchUrl/maskUrl отдают эту картинку. Не получилось — остаётся вектор.
// ПРАВИЛО (автор, 2026-12-10): в игре ничего не должно быть «пиксельным» — всё гладкое, со сглаживанием.

/** Длинная сторона итоговой картинки: не больше RASTER_MAX px и не больше RASTER_SCALE × размер SVG. */
const RASTER_MAX = 2048;
const RASTER_SCALE = 8;
const RASTER = new Map<string, string>();

function svgSize(svg: string): { w: number; h: number } | null {
  const w = Number(/<svg[^>]*\swidth="([\d.]+)"/.exec(svg)?.[1]);
  const h = Number(/<svg[^>]*\sheight="([\d.]+)"/.exec(svg)?.[1]);
  return w > 0 && h > 0 ? { w, h } : null;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** Предел стороны холста для растеризации (память телефона). */
const CANVAS_MAX = 4096;

/**
 * SVG → PNG (blob URL) размером w×h со сглаживанием: SVG рисуется в `supersample` раз крупнее (не больше CANVAS_MAX),
 * затем уменьшается ступенями по 2× — так края («рваный» фильтр Figma рисует их без сглаживания) получаются гладкими.
 */
export async function rasterizeSvg(svg: string, w: number, h: number, supersample = 4): Promise<string> {
  const img = await loadImage(svgDataUrl(svg));
  const ss = Math.max(1, Math.min(supersample, CANVAS_MAX / Math.max(w, h)));
  let src: HTMLCanvasElement = document.createElement('canvas');
  src.width = Math.round(w * ss);
  src.height = Math.round(h * ss);
  src.getContext('2d')?.drawImage(img, 0, 0, src.width, src.height);
  const tw = Math.max(1, Math.round(w));
  const th = Math.max(1, Math.round(h));
  while (src.width / 2 >= tw * 1.5) {
    const half = document.createElement('canvas');
    half.width = Math.round(src.width / 2);
    half.height = Math.round(src.height / 2);
    const hc = half.getContext('2d');
    if (!hc) break;
    hc.imageSmoothingEnabled = true;
    hc.imageSmoothingQuality = 'high';
    hc.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  const out = document.createElement('canvas');
  out.width = tw;
  out.height = th;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Нет 2D-контекста');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, tw, th);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Не удалось получить PNG');
  return URL.createObjectURL(blob);
}

/**
 * Подготовить картинки всех SVG интерфейса с фильтрами (панели, кнопки, хоткей, курсор). Вызвать один раз при запуске
 * ДО создания интерфейса (main.ts, витрина). Ошибка одного файла не мешает остальным — для него остаётся вектор.
 */
export async function prepareUiRasters(): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const [id, e] of Object.entries(MANIFEST) as [string, AssetEntry][]) {
    const raw = e.kind === 'svg' && e.file ? SVG_RAW[`/assets/${e.file}`] : undefined;
    if (!raw?.includes('<filter')) continue;
    const size = svgSize(raw);
    if (!size) continue;
    const k = Math.min(RASTER_SCALE, RASTER_MAX / Math.max(size.w, size.h));
    const fixed = fixFigmaSvg(raw);
    const job = (key: string, svg: string) =>
      rasterizeSvg(svg, size.w * k, size.h * k)
        .then((url) => void RASTER.set(key, url))
        .catch((err) => console.warn(`Растеризация ${id} не удалась, остаётся SVG`, err));
    jobs.push(job(`img:${id}`, fixed));
    if (id.startsWith('ui.button.')) jobs.push(job(`mask:${id}`, opaqueFill(fixed)));
  }
  await Promise.all(jobs);
  stretchCache.clear();
}

/** Размер ассета интерфейса в px макета (SVG — по атрибутам width/height); для растровых — undefined. */
export function uiAssetSize(id: string): { w: number; h: number } | undefined {
  const e = assetEntry(id);
  const raw = e?.file ? SVG_RAW[`/assets/${e.file}`] : undefined;
  return (raw && svgSize(raw)) || undefined;
}

/**
 * URL SVG, который растягивается без сохранения пропорций (preserveAspectRatio="none"): «рваные» панели из Figma
 * подстраиваются под ширину текста (подсказка, плашка зоны, кнопки). Нет SVG — обычный URL.
 */
export function stretchUrl(id: string): string | undefined {
  const raster = RASTER.get(`img:${id}`);
  if (raster) return raster;
  if (stretchCache.has(id)) return stretchCache.get(id);
  const e = assetEntry(id);
  const raw = e?.file ? SVG_RAW[`/assets/${e.file}`] : undefined;
  const svg =
    raw &&
    fixFigmaSvg(raw)
      .replace(/\spreserveAspectRatio="[^"]*"/, '')
      .replace('<svg', '<svg preserveAspectRatio="none"');
  const url = svg ? svgDataUrl(svg) : assetUrl(id);
  stretchCache.set(id, url);
  return url;
}

/**
 * SVG-форма как МАСКА (mask-image): растягивается как stretchUrl, а заливка делается непрозрачной — цвет задаёт CSS
 * (токены). Так кнопки всех вариантов берут «рваный» край из Figma, а цвет — из дизайн-системы. Нет SVG — undefined.
 */
export function maskUrl(id: string): string | undefined {
  const raster = RASTER.get(`mask:${id}`);
  if (raster) return raster;
  const e = assetEntry(id);
  const raw = e?.file ? SVG_RAW[`/assets/${e.file}`] : undefined;
  if (!raw) return undefined;
  const svg = opaqueFill(fixFigmaSvg(raw))
    .replace(/\spreserveAspectRatio="[^"]*"/, '')
    .replace('<svg', '<svg preserveAspectRatio="none"');
  return svgDataUrl(svg);
}

export function assetEntry(id: string): AssetEntry | undefined {
  return (MANIFEST as Record<string, AssetEntry>)[id];
}

export function isAssetId(id: string): id is AssetId {
  return id in MANIFEST;
}

/** URL файла ассета или undefined, если файла пока нет (file: null) или он не найден. */
export function assetUrl(id: string): string | undefined {
  const e = assetEntry(id);
  if (!e?.file) return undefined;
  return URLS[`/assets/${e.file}`];
}

/** Ассеты без файла: заглушки (не экспортировано) и битые пути (ошибка). Для отладочной панели и тестов. */
export function missingAssets(): { id: string; reason: 'not-exported' | 'file-not-found' }[] {
  const out: { id: string; reason: 'not-exported' | 'file-not-found' }[] = [];
  for (const [id, e] of Object.entries(MANIFEST) as [string, AssetEntry][]) {
    if (!e.file) out.push({ id, reason: 'not-exported' });
    else if (!URLS[`/assets/${e.file}`]) out.push({ id, reason: 'file-not-found' });
  }
  return out;
}

export function assetIds(kind?: AssetEntry['kind']): string[] {
  return (Object.entries(MANIFEST) as [string, AssetEntry][]).filter(([, e]) => !kind || e.kind === kind).map(([id]) => id);
}

/**
 * Варианты картинки объекта: ID вида `${base}.1`, `${base}.2`… по порядку (например world.rock.1…6). Нет вариантов —
 * сам base. Сцена берёт вариант по номеру из мира (Hazard.variant % число вариантов) — одинаково при каждом запуске.
 * Добавить вариант = добавить строку в реестр, код сцен не меняется.
 */
export function assetVariants(base: string): string[] {
  const out: string[] = [];
  for (let i = 1; isAssetId(`${base}.${i}`); i++) out.push(`${base}.${i}`);
  return out.length ? out : [base];
}
