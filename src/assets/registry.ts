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
