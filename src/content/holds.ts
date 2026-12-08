import type { CellShape } from '@core/content/types';

/**
 * Формы трюма (game-concept.md, раздел 8): сетка в форме лодки, '#' — клетка, '.' — нет клетки.
 * 'start' — снята с макета Figma «Награда» (6 × 8, срезанные углы у носа и кормы). Подтвердить у автора в п. 3.
 * Улучшения лодки меняют форму через эффект { type: 'holdShape', shape }.
 */
export const HOLDS: Readonly<Record<string, CellShape>> = {
  start: [
    '..##..', //
    '.####.',
    '######',
    '######',
    '######',
    '######',
    '######',
    '.####.',
  ],
};
