import type { GameModel } from '@core/model/game';
import type * as Phaser from 'phaser';
import type { AnimTuning } from './anim/config';
import type { Controls } from './input/controls';

/** Обратная связь сцены → DOM-интерфейс (подсказка у курсора и т. п.). */
export interface SceneUiBridge {
  /** Подсказка у курсора над водой («[ПКМ] Заброс»). null — скрыть. Координаты — CSS-пиксели окна. dim — сюда нельзя. */
  cursorHint(pos: { x: number; y: number } | null, dim?: boolean): void;
  /** Точка причала на экране (CSS-пиксели окна, может быть за краем) и расстояние, м — для указателя (G). */
  dockMarker(x: number, y: number, meters: number): void;
  /** Открыто окно поверх моря (трюм, улов, итоги) — заброс и рисование мышью по воде не начинаются. */
  isBlocking(): boolean;
  /** Открыт только трюм: клик по воде его закрывает (ЛКМ, тап — просто закрыть, ПКМ — закрыть и забросить). */
  isOnlyHoldOpen(): boolean;
  closeHold(): void;
}

/** Всё, что сцены получают снаружи: модель, ввод, параметры анимаций, мост к UI. */
export interface GameServices {
  model: GameModel;
  controls: Controls;
  anim: AnimTuning;
  ui: SceneUiBridge;
}

const KEY = 'services';

export function setServices(game: Phaser.Game, s: GameServices): void {
  game.registry.set(KEY, s);
}

export function services(scene: Phaser.Scene): GameServices {
  const s = scene.game.registry.get(KEY) as GameServices | undefined;
  if (!s) throw new Error('GameServices не переданы в игру');
  return s;
}
