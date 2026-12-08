/**
 * Каталог событий модели (game-concept.md, раздел 13). Звук, анимации и интерфейс подписываются на них.
 * События, помеченные «п. 3/4», объявлены заранее как контракт; модель начнёт их отправлять,
 * когда появится соответствующая механика. Новое событие — добавить сюда с описанием payload.
 */
import type { StrokeGrade } from './reel/scoring';

export interface GameEvents {
  // --- Прогресс ---
  /** Изменились деньги. delta > 0 — заработал. */
  'money:changed': { money: number; delta: number };
  /** Записано сохранение. */
  'save:written': { version: number };

  // --- Ночь и фонарь ---
  /** Лодка вышла от причала, фонарь зажёгся. */
  'night:started': { durationMs: number };
  /** Ночь закончилась: вернулся к причалу или погиб во тьме (п. 3). */
  'night:ended': { reason: 'returned' | 'lost' };
  /** Фонарь погас: свет кончился (дальше — щупальца, п. 3). */
  'lantern:out': Record<string, never>;

  // --- Пауза ---
  'game:paused': { reason: 'hidden' | 'orientation' | 'menu' | 'debug' };
  'game:resumed': Record<string, never>;

  // --- Заброс (п. 3) ---
  /** Поплавок полетел в точку на воде. inSplash — попал во всплеск. */
  'cast:thrown': { x: number; y: number; inSplash: boolean };
  /** Поплавок приводнился. */
  'cast:landed': { x: number; y: number };
  /** Поклёвка → зум к воде, начало вываживания. */
  'fish:bite': { fishId: string };

  // --- Вываживание (п. 3) ---
  /** На воде появилась фигура для обводки. */
  'reel:figure': { figureId: string };
  /** Штрих оценён: цвет штриха по результату или промах ниже порога. */
  'reel:stroke': { grade: StrokeGrade; accuracy: number; result: number };
  /** Удар по рыбе. strength 0..1 — сила для импакта; hpFraction — сколько HP осталось (для анимации без HUD). */
  'fish:hit': { damage: number; strength: number; hpFraction: number };
  /** Рыба поймана (HP = 0). */
  'fish:caught': { fishId: string };
  /** Рыба сорвалась (кончился таймер вываживания). */
  'fish:escaped': { fishId: string };

  // --- Трюм (п. 3) ---
  'hold:placed': { uid: number; fishId: string };
  'hold:rotated': { uid: number };
  'hold:removed': { uid: number; fishId: string; reason: 'released' | 'discarded' | 'sold' | 'delivered' | 'lost' };

  // --- Находки (п. 3) ---
  'finding:picked': { findingId: string };
}

export type GameEventType = keyof GameEvents;
