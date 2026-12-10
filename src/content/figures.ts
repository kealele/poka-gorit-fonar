import type { FigureDef } from '@core/content/types';
import { arcPath, circle, lemniscate, pentagram, polyline, sineWave, spline } from '@core/gesture/shapes';

/**
 * Фигуры вываживания (game-concept.md, раздел 7): контур, который игрок обводит одним штрихом.
 * Набор по уровням сложности одобрен автором 2026-12-09 (вид — по странице-превью):
 *  уровень 1 — дуга, галочка, круг, буква C, S-кривая и прямоугольник (из Figma), зигзаг, треугольник, волна, молния;
 *  уровень 2 — восьмёрка, звезда. (Решение автора 2026-12-10; спираль убрана 2026-12-09.)
 * Шкалы скорости: круг, галочка, зигзаг — откалиброваны по логам автора в magic-fishing (2026-12-02); остальные —
 * стартовые оценки по длине контура, калибровать по логу попыток (скилл `add-reel-figure`).
 * Координаты: y вниз, размер любой — фигура вписывается в зону рисования.
 */
export const FIGURES: readonly FigureDef[] = [
  // ---------- Уровень 1 ----------
  {
    id: 'arc',
    name: 'Дуга',
    hint: 'Полукруг аркой',
    path: arcPath(Math.PI, Math.PI * 2),
    closed: false,
    speed: { fastMs: 300, slowMs: 800 },
    tier: 1,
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
    tier: 1,
  },
  {
    id: 'circle',
    name: 'Круг',
    hint: 'Замкнутый круг, начать где угодно',
    path: circle(),
    closed: true,
    speed: { fastMs: 530, slowMs: 1250 },
    tier: 1,
  },
  {
    id: 'letter-c',
    name: 'Буква C',
    hint: 'Незамкнутый круг, открыт вправо',
    path: arcPath(-Math.PI * 0.25, Math.PI * 1.25).reverse(),
    closed: false,
    speed: { fastMs: 400, slowMs: 1000 },
    tier: 1,
  },
  {
    id: 's-curve',
    name: 'S-кривая',
    hint: 'Как в макете: петля влево, через середину вправо и вниз',
    path: spline([
      [0.55, 0.0],
      [0.15, 0.12],
      [0.02, 0.45],
      [0.25, 0.68],
      [0.6, 0.62],
      [0.95, 0.55],
      [1.0, 0.8],
      [0.88, 1.0],
    ]),
    closed: false,
    speed: { fastMs: 550, slowMs: 1300 },
    tier: 1,
  },
  {
    id: 'rectangle',
    name: 'Прямоугольник',
    hint: 'Замкнутый прямоугольник',
    path: polyline(
      [
        [0, 0],
        [1.6, 0],
        [1.6, 1],
        [0, 1],
      ],
      true,
    ),
    closed: true,
    speed: { fastMs: 750, slowMs: 1700 },
    tier: 1,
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
    tier: 1,
  },
  {
    id: 'triangle',
    name: 'Треугольник',
    hint: 'Замкнутый треугольник',
    path: polyline(
      [
        [0.5, 0],
        [1, 0.9],
        [0, 0.9],
      ],
      true,
    ),
    closed: true,
    speed: { fastMs: 600, slowMs: 1400 },
    tier: 1,
  },
  {
    id: 'wave',
    name: 'Волна',
    hint: 'Полторы волны слева направо',
    path: sineWave(1.5, 0.2),
    closed: false,
    speed: { fastMs: 550, slowMs: 1350 },
    tier: 1,
  },
  {
    id: 'lightning',
    name: 'Молния',
    hint: 'Ломаная сверху вниз',
    path: polyline([
      [0.65, 0],
      [0.15, 0.5],
      [0.7, 0.42],
      [0.3, 1],
    ]),
    closed: false,
    speed: { fastMs: 450, slowMs: 1150 },
    tier: 1,
  },
  // ---------- Уровень 2 ----------
  {
    id: 'figure-eight',
    name: 'Восьмёрка',
    hint: 'Знак бесконечности одним росчерком',
    path: lemniscate(),
    closed: true,
    speed: { fastMs: 850, slowMs: 1900 },
    tier: 2,
  },
  {
    id: 'star',
    name: 'Звезда',
    hint: 'Пятиконечная звезда одним росчерком',
    path: pentagram(),
    closed: true,
    speed: { fastMs: 950, slowMs: 2100 },
    tier: 2,
  },
];
