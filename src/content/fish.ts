import type { CellShape, FishDef, FishStats, RarityId } from '@core/content/types';
import { FIGURES } from './figures';

/**
 * 30 рыб (game-concept.md, раздел 11). Иллюстрации — assets/fish/, ID ассета `fish.<id>` в реестре (src/assets/manifest.ts).
 * ID не менять — они попадают в сохранения. Добавить рыбу — скилл `add-content`.
 *
 * ЧИСЛА ВРЕМЕННЫЕ (решение автора 2026-12-09, game-concept 15.1): зона, редкость, HP, время, цена, фигура в трюме
 * и пул фигур — тестовые значения агента, помечены `provisional: true`. Автор заменит своими.
 * Как они получены: зона — по номеру (01–10 Мелководье, 11–20 Большая вода, 21–30 Туман), редкость — внутри зоны,
 * числа — из таблиц TEMP ниже (зона × редкость). Чтобы задать свои — впишите числа прямо в stats рыбы.
 */
type ZoneId = 'shallows' | 'big-water' | 'fog';

const TEMP = {
  hp: { shallows: 60, 'big-water': 110, fog: 170 } satisfies Record<ZoneId, number>,
  reelSec: { shallows: 16, 'big-water': 20, fog: 24 } satisfies Record<ZoneId, number>,
  price: { shallows: 10, 'big-water': 35, fog: 90 } satisfies Record<ZoneId, number>,
  hpMul: { common: 1, uncommon: 1.25, rare: 1.55, legendary: 2 } satisfies Record<RarityId, number>,
  reelAdd: { common: 0, uncommon: 2, rare: 4, legendary: 8 } satisfies Record<RarityId, number>,
  priceMul: { common: 1, uncommon: 1.8, rare: 3.5, legendary: 8 } satisfies Record<RarityId, number>,
  /**
   * Пул фигур (решение автора 2026-12-10, для демонстрации — показать как можно больше фигур): всем рыбам — все фигуры
   * уровня 1, редким и легендарным — ещё фигуры уровня 2. Берутся из уровней в figures.ts, чтобы не расходиться.
   */
  figures: FIGURES.filter((f) => f.tier === 1).map((f) => f.id),
  extraFigures: FIGURES.filter((f) => f.tier === 2).map((f) => f.id),
};

/** Фигуры в трюме (клетки): '#' — занято. */
const SHAPE = {
  small: ['##'],
  long: ['###'],
  round: ['##', '##'],
  big: ['###', '###'],
  huge: ['####', '####'],
  eel: ['####'],
  ray: ['.#.', '###', '.#.'],
} satisfies Record<string, CellShape>;

function temp(zone: ZoneId, rarity: RarityId, holdShape: CellShape): FishStats {
  const rare = rarity === 'rare' || rarity === 'legendary';
  return {
    zone,
    rarity,
    hp: Math.round(TEMP.hp[zone] * TEMP.hpMul[rarity]),
    reelTimeSec: TEMP.reelSec[zone] + TEMP.reelAdd[rarity],
    price: Math.round(TEMP.price[zone] * TEMP.priceMul[rarity]),
    holdShape,
    figures: rare ? [...TEMP.figures, ...TEMP.extraFigures] : TEMP.figures,
    provisional: true,
  };
}

const fish = (num: number, id: string, name: string, stats?: FishStats): FishDef =>
  stats ? { id, num, name, image: `fish.${id}`, stats } : { id, num, name, image: `fish.${id}` };

const S = 'shallows' as const;
const B = 'big-water' as const;
const F = 'fog' as const;

export const FISH: readonly FishDef[] = [
  fish(1, 'herring', 'Сельдь', temp(S, 'common', SHAPE.small)),
  fish(2, 'river-perch', 'Речной окунь', temp(S, 'common', SHAPE.small)),
  fish(3, 'mirror-carp', 'Зеркальный карп', temp(S, 'uncommon', SHAPE.round)),
  fish(4, 'pike', 'Щука', temp(S, 'uncommon', SHAPE.long)),
  fish(5, 'brook-trout', 'Ручьевая форель', temp(S, 'uncommon', SHAPE.long)),
  fish(6, 'flounder', 'Камбала', temp(S, 'common', SHAPE.round)),
  fish(7, 'catfish', 'Сом', temp(S, 'rare', SHAPE.big)),
  fish(8, 'sturgeon', 'Осётр', temp(S, 'legendary', SHAPE.huge)),
  fish(9, 'mackerel', 'Скумбрия', temp(S, 'common', SHAPE.small)),
  fish(10, 'sunfish', 'Рыба-луна', temp(S, 'rare', SHAPE.round)),
  fish(11, 'weed-pipefish', 'Игла-водоросль', temp(B, 'common', SHAPE.long)),
  fish(12, 'armorfish', 'Панцирник', temp(B, 'uncommon', SHAPE.big)),
  fish(13, 'glass-catfish', 'Стеклянный сомик', temp(B, 'common', SHAPE.small)),
  fish(14, 'mooneye', 'Луноглаз', temp(B, 'common', SHAPE.round)),
  fish(15, 'tide-ribbon', 'Ремень прилива', temp(B, 'uncommon', SHAPE.eel)),
  fish(16, 'ink-ray', 'Чернильный скат', temp(B, 'rare', SHAPE.ray)),
  fish(17, 'stoneback', 'Камнеспин', temp(B, 'uncommon', SHAPE.round)),
  fish(18, 'tripod-fish', 'Рыба-тренога', temp(B, 'rare', SHAPE.long)),
  fish(19, 'blind-loach', 'Слепой вьюн', temp(B, 'common', SHAPE.long)),
  fish(20, 'sunken-pile-saw', 'Пила затонувших свай', temp(B, 'legendary', SHAPE.huge)),
  fish(21, 'toothed-earring', 'Зубчатая серьга', temp(F, 'common', SHAPE.small)),
  fish(22, 'swallower', 'Глотатель', temp(F, 'uncommon', SHAPE.big)),
  fish(23, 'widows-lantern', 'Фонарь вдовы', temp(F, 'rare', SHAPE.round)),
  fish(24, 'silver-axe', 'Серебряный топор', temp(F, 'uncommon', SHAPE.round)),
  fish(25, 'needle-shepherd', 'Игольный пастух', temp(F, 'common', SHAPE.long)),
  fish(26, 'gill-choir', 'Хор жабр', temp(F, 'common', SHAPE.round)),
  fish(27, 'bone-bell', 'Костяной колокол', temp(F, 'rare', SHAPE.big)),
  fish(28, 'mourner', 'Плакальщик', temp(F, 'uncommon', SHAPE.long)),
  fish(29, 'seam-fish', 'Рыба-шов', temp(F, 'common', SHAPE.eel)),
  fish(30, 'last-catch', 'Последний улов', temp(F, 'legendary', SHAPE.huge)),
];
