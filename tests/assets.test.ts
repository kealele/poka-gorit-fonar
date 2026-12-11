import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type AssetEntry, MANIFEST } from '../src/assets/manifest';
import { CONTENT } from '../src/content';

/** Размер PNG / WebP из заголовка файла (без зависимостей). */
function imageSize(file: string): { width: number; height: number } | null {
  const b = readFileSync(file);
  if (b.toString('ascii', 1, 4) === 'PNG') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
  }
  return null;
}

/** Лимит текстуры, который гарантированно поддерживают телефоны (WebGL MAX_TEXTURE_SIZE ≥ 4096). */
const MAX_TEXTURE = 4096;

describe('Реестр ассетов', () => {
  const entries = Object.entries(MANIFEST) as [string, AssetEntry][];

  it('ID в формате «группа.имя»', () => {
    for (const [id] of entries) expect(id).toMatch(/^[a-z]+(\.[a-z0-9-]+)+$/);
  });

  it.each(entries.filter(([, e]) => e.file).map(([id, e]) => [id, e.file] as const))('%s: файл существует (%s)', (_id, file) => {
    expect(existsSync(join('assets', file!))).toBe(true);
  });

  it.each(entries.filter(([, e]) => (e.kind === 'image' || e.kind === 'spritesheet') && e.file).map(([id, e]) => [id, e.file] as const))(
    '%s: картинка не больше %s px по стороне (лимит текстур телефонов)',
    (_id, file) => {
      const size = imageSize(join('assets', file!));
      expect(size).not.toBeNull();
      expect(Math.max(size!.width, size!.height)).toBeLessThanOrEqual(MAX_TEXTURE);
    },
  );

  it('варианты скал: world.rock.1…N подряд; картинки квадратные — скала поворачивается вокруг своего центра', () => {
    const rocks = entries.filter(([id]) => id.startsWith('world.rock.')).map(([id]) => id);
    expect(rocks.length).toBeGreaterThanOrEqual(1);
    expect(rocks).toEqual(rocks.map((_, i) => `world.rock.${i + 1}`));
    for (const id of rocks) {
      const size = imageSize(join('assets', (MANIFEST as Record<string, AssetEntry>)[id]!.file!));
      expect(size?.width).toBe(size?.height);
    }
  });

  it.each(['rock', 'wreck'] as const)(
    '%s: форм столкновения столько же, сколько картинок-вариантов (номер формы = номер картинки)',
    (kind) => {
      const images = entries.filter(([id]) => id.startsWith(`world.${kind}.`));
      const shapes = CONTENT.hazardShapes?.[kind] ?? [];
      expect(shapes.length).toBe(images.length);
      for (const shape of shapes) {
        expect(shape.length).toBeGreaterThan(0);
        for (const [x, y, r] of shape) expect(Math.hypot(x, y) + r).toBeLessThanOrEqual(0.75);
      }
    },
  );

  it('справочные экспорты Figma и исходники-оригиналы не используются игрой', () => {
    for (const [, e] of entries) if (e.file) expect(e.file).not.toMatch(/^(figma-screens|source)\//);
  });
});
