import type { Point } from '../gesture/types';
import type { SpeedScale } from '../reel/scoring';

/**
 * Схема данных контента. Все сущности — со стабильными строковыми ID (латиница, kebab-case):
 * ID попадает в сохранения, его НЕЛЬЗЯ менять после релиза (только добавлять новые).
 * Данные лежат в src/content/*. Новая рыба/фигура/зона/улучшение — строка данных, без правки сцен.
 * Поля, которые задаёт автор и которые ещё не заданы, — необязательные (не придумывать значения).
 */

/** ID ассета из реестра (src/assets/manifest.ts), например 'fish.herring'. */
export type AssetId = string;

export type RarityId = 'common' | 'uncommon' | 'rare' | 'legendary';

/** Фигура в трюме: строки клеток, '#' — занято, '.' — пусто. Пример: ['##', '#.']. */
export type CellShape = readonly string[];

export interface FishStats {
  zone: string;
  rarity: RarityId;
  hp: number;
  /** Время на вываживание, с: не снял HP — рыба срывается. */
  reelTimeSec: number;
  price: number;
  holdShape: CellShape;
  /** Пул фигур вываживания (ID из figures). */
  figures: readonly string[];
  /** true — временные тестовые числа агента до ответа автора (game-concept 15.1). */
  provisional?: boolean;
}

export interface FishDef {
  id: string;
  /** Номер в коллекции (как в именах файлов иллюстраций). */
  num: number;
  name: string;
  image: AssetId;
  /** Числа баланса — автор (game-concept 15.1). Пока не заданы — undefined. */
  stats?: FishStats;
}

export interface ZoneDef {
  id: string;
  name: string;
  /** Порядок удалённости от деревни: 0 — ближняя. */
  order: number;
  /**
   * Чем открывается: null — доступна сразу; ID улучшения лодки; undefined — ещё не решено автором (15.3).
   */
  unlockedBy?: string | null;
}

/** Фигура вываживания: контур для обводки одним штрихом. */
export interface FigureDef {
  id: string;
  name: string;
  /** Подсказка, как рисовать (для отладки и обучения). */
  hint: string;
  /** Идеальный контур (y вниз, масштаб любой — вписывается в зону рисования). */
  path: readonly Point[];
  closed: boolean;
  /** Норма времени: у каждой фигуры своя шкала скорости. */
  speed: SpeedScale;
  /** Уровень сложности (набор по уровням утверждает автор в п. 3). */
  tier?: number;
  /** true — заглушка из прототипа magic-fishing. */
  placeholder?: boolean;
}

/**
 * Именованное место в море (вторая строка плашки зоны, решение автора 2026-12-09). Названия — автор.
 * Положение: угол от острова (0° — восток, 90° — юг, как на экране) и удалённость в секундах хода от причала.
 */
export interface PlaceDef {
  id: string;
  name: string;
  angleDeg: number;
  radiusSec: number;
}

export type UpgradeKind = 'boat' | 'rod' | 'gear';

/** Эффект уровня улучшения (game-concept, раздел 9). Новый тип эффекта — добавить сюда и в применение эффектов. */
export type UpgradeEffect =
  | { type: 'zoneAccess'; zone: string }
  | { type: 'holdShape'; shape: CellShape }
  | { type: 'boatSpeed'; value: number }
  | { type: 'rodDamage'; value: number }
  | { type: 'luck'; value: number }
  | { type: 'voyageReady' };

export interface UpgradeLevel {
  price: number;
  effects: readonly UpgradeEffect[];
}

export interface UpgradeDef {
  id: string;
  kind: UpgradeKind;
  name: string;
  levels: readonly UpgradeLevel[];
}

/** Находка в море: записка, реликвия, обломок с историей. Тексты — автор. */
export interface FindingDef {
  id: string;
  title: string;
  text: string;
  image?: AssetId;
  zone?: string;
}

export type OrderKind = 'deliverFish' | 'retrieveItem';

/** Поручение жителя (п. 4). Тексты — автор. */
export interface OrderDef {
  id: string;
  kind: OrderKind;
  title: string;
  text: string;
  /** deliverFish: какие рыбы и сколько. */
  fish?: readonly { fishId: string; count: number }[];
  /** retrieveItem: какая находка (устройство — открытый вопрос 15.4). */
  findingId?: string;
  reward: number;
}

/**
 * Остров с деревней: берег и сход к воде, снятые с картинки острова (scripts/make-island-shape.py).
 * Координаты: центр картинки — (0, 0), длинная сторона картинки = 1 (в мире × BALANCE.world.islandSize).
 */
export interface IslandDef {
  /** Контур берега — граница столкновений лодки (замкнутый многоугольник). */
  shore: readonly (readonly [number, number])[];
  /** Нижний край схода к воде: к нему примыкает пирс причала (пирс идёт отсюда на юг). */
  landing: readonly [number, number];
}

/**
 * Форма препятствия для столкновений — круги [x, y, r], вписанные в силуэт картинки (scripts/make-hazard-shapes.py):
 * доли стороны квадратной картинки, центр картинки — (0, 0).
 */
export type HazardShape = readonly (readonly [number, number, number])[];
/** Формы препятствий по видам (rock, wreck): по одной на вариант картинки, в порядке реестра. */
export type HazardShapes = Readonly<Partial<Record<'rock' | 'wreck', readonly HazardShape[]>>>;

/** Кусок рисунка подводного мира: [лево, верх, право, низ], px рисунка (DepthsDef.artSize). */
export type DepthArt = readonly [number, number, number, number];

/** Крупная подводная сцена: в море одна, место — как у PlaceDef (угол от острова, секунды хода от причала). */
export interface DepthSceneDef {
  id: string;
  art: DepthArt;
  angleDeg: number;
  radiusSec: number;
  /** Насколько ярче остальных показать (тусклые места рисунка); по умолчанию 1. */
  power?: number;
}

/** Подводная мелочь: повторяется в разных местах моря. */
export interface DepthScatterDef {
  id: string;
  art: DepthArt;
  /** Плывёт (косяк рыб): куда (градусы, 0 — вправо, 90 — вниз), сколько px мира и за сколько секунд; потом снова. */
  swim?: { dirDeg: number; distance: number; seconds: number };
}

/** Подводный мир, который проглядывает сквозь воду (src/content/depths.ts, расстановка — core/world/depths.ts). */
export interface DepthsDef {
  /** Размер рисунка, в px которого заданы куски (не размер файла). */
  artSize: readonly [number, number];
  /** Сколько px мира в одном px рисунка. */
  scale: number;
  /** Цвет пустой воды на рисунке, 0..1: от него считается, что светлее и что темнее воды. */
  base: readonly [number, number, number];
  scenes: readonly DepthSceneDef[];
  scatter: { cell: number; chance: number; seed: number; gap: number; items: readonly DepthScatterDef[] };
}

export interface GameContent {
  fish: readonly FishDef[];
  zones: readonly ZoneDef[];
  figures: readonly FigureDef[];
  upgrades: readonly UpgradeDef[];
  findings: readonly FindingDef[];
  orders: readonly OrderDef[];
  /** Именованные места в море. */
  places: readonly PlaceDef[];
  /** Остров: берег и сход (с картинки). */
  island: IslandDef;
  /** Форма скал и обломков для столкновений (по вариантам картинок). Нет — препятствие — круг. */
  hazardShapes?: HazardShapes;
  /** Что проглядывает под водой. Нет — вода пустая. */
  depths?: DepthsDef;
  /** Формы трюма: 'start' — стартовая; улучшения лодки ссылаются на свои формы через эффект holdShape. */
  holds: Readonly<Record<string, CellShape>>;
}
