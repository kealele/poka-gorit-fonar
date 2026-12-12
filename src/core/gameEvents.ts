/**
 * Каталог событий модели (game-concept.md, раздел 13). Звук, анимации и интерфейс подписываются на них.
 * Модель не ждёт подписчиков: события только сообщают, что уже случилось. Новое событие — добавить сюда с описанием payload.
 * Непрерывные величины (позиция лодки, остаток света, HP рыбы) читаются из состояния модели каждый кадр, не событиями.
 */
import type { StrokeGrade } from './reel/scoring';

export type NightEndReason = 'returned' | 'lost';
export type ContactKind = 'island' | 'dock' | 'hazard' | 'edge' | 'locked';

export interface GameEvents {
  // --- Прогресс ---
  /** Изменились деньги. delta > 0 — заработал. */
  'money:changed': { money: number; delta: number };
  /** Записано сохранение. */
  'save:written': { version: number };

  // --- Ночь и фонарь ---
  /** Лодка вышла от причала, фонарь зажёгся. */
  'night:started': { durationMs: number };
  /** Лодка отошла от причала — с этого момента возвращение заканчивает ночь. */
  'night:departed': Record<string, never>;
  /** Ночь закончилась: вернулся к причалу или погиб во тьме. fishCount/value — что в трюме на конец ночи (до потери). */
  'night:ended': { reason: NightEndReason; fishCount: number; value: number };
  /** Фонарь погас: свет кончился. Начался «шанс успеть» к причалу (graceMs). */
  'lantern:out': { graceMs: number };
  /** «Шанс успеть» кончился — щупальца (дальше night:ended lost). */
  'darkness:taken': Record<string, never>;

  // --- Пауза ---
  'game:paused': { reason: 'hidden' | 'orientation' | 'menu' | 'debug' };
  'game:resumed': Record<string, never>;

  // --- Лодка и мир ---
  /** Лодка упёрлась в препятствие или границу. strength 0..1 — сила для анимации. */
  'boat:bump': { x: number; y: number; nx: number; ny: number; strength: number; kind: ContactKind };
  /** Лодка вошла в другую зону. */
  'zone:entered': { zoneId: string };
  /** Лодка упирается в закрытую зону (подсказка «Лодка не выдержит…»). Один раз за подход. */
  'zone:blocked': { zoneId: string };
  /** Появился / исчез всплеск (рыбное место). */
  'splash:spawned': { id: number; x: number; y: number };
  'splash:gone': { id: number; reason: 'expired' | 'fished' };

  // --- Заброс ---
  /** Крючок полетел в точку на воде. inSplash — попал во всплеск. flightMs — когда приводнится. */
  'cast:thrown': { x: number; y: number; inSplash: boolean; flightMs: number };
  /** Крючок упал в воду. */
  'cast:landed': { x: number; y: number; inSplash: boolean };
  /** Заброс отменён (лодка тронулась — леска смотана, или свет погас). */
  'cast:cancelled': Record<string, never>;
  /** В открытой воде не клюнуло — вода у лески затихла (можно сматывать). */
  'cast:empty': Record<string, never>;
  /** Поклёвка → зум к воде, начало вываживания. */
  'fish:bite': { fishId: string; x: number; y: number; hpMax: number; timeMs: number };

  // --- Вываживание ---
  /** На воде появилась фигура для обводки. */
  'reel:figure': { figureId: string };
  /** Штрих оценён: цвет по результату или промах ниже порога. result 0..1 (0 при промахе). */
  'reel:stroke': { grade: StrokeGrade; accuracy: number; result: number; figureId: string };
  /** Удар по рыбе. strength 0..1 — сила для импакта; hpFraction — сколько HP осталось (для анимации без HUD). */
  'fish:hit': { damage: number; strength: number; hpFraction: number };
  /** Промах: рыба отдохнула и восстановила силы (HP на одну фигуру). */
  'fish:recovered': { heal: number; hpFraction: number };
  /** Рыба поймана (HP = 0) → окно улова. */
  'fish:caught': { fishId: string; price: number };
  /** Рыба сорвалась (кончился таймер вываживания или погас свет). */
  'fish:escaped': { fishId: string };

  // --- Улов и трюм ---
  /** «Забрать»: placed — легла сама; иначе рыба «в руке» (нет места). */
  'loot:taken': { fishId: string; placed: boolean };
  /** «Отпустить» (из окна улова или из руки). */
  'loot:released': { fishId: string };
  'hold:placed': { uid: number; fishId: string };
  'hold:moved': { uid: number };
  'hold:rotated': { uid: number };
  'hold:removed': { uid: number; fishId: string; reason: 'released' | 'discarded' | 'sold' | 'delivered' | 'lost' };

  // --- Находки ---
  'finding:picked': { findingId: string; x: number; y: number };
}

export type GameEventType = keyof GameEvents;
