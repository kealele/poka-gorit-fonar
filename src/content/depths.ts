import type { DepthScatterDef, DepthSceneDef, DepthsDef } from '@core/content/types';

/**
 * Что лежит под водой (game-concept 5.1, решения автора 2026-12-12): рисунок автора «подводный мир» целиком —
 * 'world.depths' в реестре, здесь — какие его куски показывать и где они в море. Рисует шейдер воды (seaShaders.ts).
 *  - scenes — крупные сцены, каждая в море ОДНА и всегда на своём месте;
 *  - scatter — мелочь (рифы, камни, статуи, косяк рыб): повторяется, изредка, расставляется автоматически.
 * art — кусок рисунка [лево, верх, право, низ], px рисунка 2000×1125 (файл в игре может быть другого размера).
 * Место сцены: angleDeg — угол от острова (0° — восток, 90° — юг), radiusSec — удалённость в секундах хода от причала.
 */
const scene = (id: string, art: DepthSceneDef['art'], angleDeg: number, radiusSec: number, power = 1): DepthSceneDef => ({
  id,
  art,
  angleDeg,
  radiusSec,
  power,
});
const bit = (id: string, art: DepthScatterDef['art'], swim?: DepthScatterDef['swim']): DepthScatterDef => ({
  id,
  art,
  ...(swim ? { swim } : {}),
});

export const DEPTHS: DepthsDef = {
  artSize: [2000, 1125],
  // Лицо Медузы ≈ 230 px рисунка → ≈ 3 длины лодки (решение автора: «огромные»).
  scale: 3,
  // Цвет пустой воды на рисунке: печатает scripts/make-depths.py — заменил картинку, перепиши.
  base: [0.069, 0.259, 0.328],
  scenes: [
    // Мелководье — ≈ 20–25 с хода между соседними сценами.
    scene('whale-bones', [440, 885, 835, 1112], 72, 14),
    scene('medusa', [0, 135, 775, 545], 106, 30.5),
    scene('colonnade', [0, 0, 600, 235], 165, 22),
    scene('sleeper', [1090, 885, 1435, 1125], 18, 23),
    scene('amphitheatre', [1360, 262, 2000, 475], 282, 22),
    // Большая вода.
    scene('temple', [1120, 0, 1960, 330], 80, 63.5),
    scene('maelstrom', [1390, 625, 2000, 1125], 300, 66.5, 1.25),
    // Туман.
    scene('rift', [0, 555, 500, 1010], 150, 111, 1.9),
  ],
  scatter: {
    // Клетка сетки, px мира, и шанс, что в ней что-то лежит: ≈ одна мелочь на 20–30 с хода в поле зрения.
    cell: 3000,
    chance: 0.55,
    seed: 4100,
    // Свободная вода вокруг крупных сцен и берега, px.
    gap: 500,
    items: [
      bit('reef-a', [150, 545, 405, 668]),
      bit('reef-b', [540, 552, 715, 650]),
      bit('reef-c', [365, 635, 515, 740]),
      bit('reef-d', [735, 725, 945, 820]),
      bit('reef-e', [1235, 435, 1415, 535]),
      bit('reef-f', [965, 605, 1115, 765]),
      bit('ridge', [690, 335, 985, 560]),
      bit('statue', [745, 60, 985, 290]),
      bit('shoal', [1452, 582, 1692, 716], { dirDeg: 165, distance: 900, seconds: 26 }),
    ],
  },
};
