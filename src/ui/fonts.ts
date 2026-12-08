import { assetEntry, assetIds, assetUrl } from '../assets/registry';

/** Подключить все шрифты из реестра (FontFace) и дождаться загрузки — до первого кадра с текстом. */
export async function loadFonts(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  for (const id of assetIds('font')) {
    const e = assetEntry(id);
    const url = assetUrl(id);
    if (e?.kind !== 'font' || !url) continue;
    const face = new FontFace(e.family, `url("${url}")`, {
      weight: e.weight ?? 'normal',
      stretch: e.stretch ?? 'normal',
      display: 'block',
    });
    document.fonts.add(face);
    jobs.push(face.load().catch((err) => console.warn(`Шрифт ${id} не загрузился`, err)));
  }
  await Promise.all(jobs);
}
