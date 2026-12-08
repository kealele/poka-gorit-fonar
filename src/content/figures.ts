import type { FigureDef } from '@core/content/types';
import { circle, polyline } from '@core/gesture/shapes';

/**
 * Фигуры вываживания (game-concept.md, раздел 7). Пока — заглушки из прототипа magic-fishing
 * (`CAST_SIGILS`, шкалы скорости подобраны по живым логам автора 2026-12-02).
 * Набор фигур по уровням сложности предлагает агент и утверждает автор в п. 3. Добавить фигуру — скилл `add-reel-figure`.
 */
export const FIGURES: readonly FigureDef[] = [
  {
    id: 'circle',
    name: 'Круг',
    hint: 'Замкнутый круг, начать где угодно',
    path: circle(),
    closed: true,
    speed: { fastMs: 530, slowMs: 1250 },
    placeholder: true,
  },
  {
    id: 'check',
    name: 'Галочка',
    hint: 'Короткий штрих вниз, длинный вверх',
    path: polyline([
      [0, 0.55],
      [0.35, 1],
      [1, 0],
    ]),
    closed: false,
    speed: { fastMs: 250, slowMs: 750 },
    placeholder: true,
  },
  {
    id: 'zigzag',
    name: 'Зигзаг',
    hint: 'Буква Z',
    path: polyline([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]),
    closed: false,
    speed: { fastMs: 500, slowMs: 1300 },
    placeholder: true,
  },
];
