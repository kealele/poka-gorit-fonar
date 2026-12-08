import type { FishDef } from '@core/content/types';

/**
 * 30 рыб (game-concept.md, раздел 11). Иллюстрации — assets/fish/, ID ассета `fish.<id>` в реестре (src/assets/manifest.ts).
 * Числа (зона, редкость, HP, время вываживания, цена, фигура в трюме, пул фигур) задаёт автор — открытый вопрос 15.1.
 * Пока не заданы: поле stats отсутствует. ID не менять — они попадают в сохранения.
 * Добавить рыбу — скилл `add-content`.
 */
const fish = (num: number, id: string, name: string): FishDef => ({ id, num, name, image: `fish.${id}` });

export const FISH: readonly FishDef[] = [
  fish(1, 'herring', 'Сельдь'),
  fish(2, 'river-perch', 'Речной окунь'),
  fish(3, 'mirror-carp', 'Зеркальный карп'),
  fish(4, 'pike', 'Щука'),
  fish(5, 'brook-trout', 'Ручьевая форель'),
  fish(6, 'flounder', 'Камбала'),
  fish(7, 'catfish', 'Сом'),
  fish(8, 'sturgeon', 'Осётр'),
  fish(9, 'mackerel', 'Скумбрия'),
  fish(10, 'sunfish', 'Рыба-луна'),
  fish(11, 'weed-pipefish', 'Игла-водоросль'),
  fish(12, 'armorfish', 'Панцирник'),
  fish(13, 'glass-catfish', 'Стеклянный сомик'),
  fish(14, 'mooneye', 'Луноглаз'),
  fish(15, 'tide-ribbon', 'Ремень прилива'),
  fish(16, 'ink-ray', 'Чернильный скат'),
  fish(17, 'stoneback', 'Камнеспин'),
  fish(18, 'tripod-fish', 'Рыба-тренога'),
  fish(19, 'blind-loach', 'Слепой вьюн'),
  fish(20, 'sunken-pile-saw', 'Пила затонувших свай'),
  fish(21, 'toothed-earring', 'Зубчатая серьга'),
  fish(22, 'swallower', 'Глотатель'),
  fish(23, 'widows-lantern', 'Фонарь вдовы'),
  fish(24, 'silver-axe', 'Серебряный топор'),
  fish(25, 'needle-shepherd', 'Игольный пастух'),
  fish(26, 'gill-choir', 'Хор жабр'),
  fish(27, 'bone-bell', 'Костяной колокол'),
  fish(28, 'mourner', 'Плакальщик'),
  fish(29, 'seam-fish', 'Рыба-шов'),
  fish(30, 'last-catch', 'Последний улов'),
];
