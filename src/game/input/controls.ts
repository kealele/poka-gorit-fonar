import { Emitter } from '@core/events';
import { type Action, KEYMAP, type MoveDir } from './keymap';

export type InputSource = 'keyboard' | 'touch' | 'pointer';

export interface ControlEvents {
  /** Нажата кнопка действия (клавиша, экранная кнопка HUD). */
  action: { action: Action; source: InputSource };
  /** Сменился основной способ ввода — интерфейс показывает/прячет подсказки клавиш и стик. */
  source: { source: InputSource };
}

/**
 * Единый слой ввода: клавиатура, экранный стик и кнопки HUD сводятся к намерениям
 * «куда плыть» (moveVector) и «действие» (events: action). Сцены и UI не слушают клавиши сами.
 * Рисование и заброс идут через pointer events (StrokeCapture / сцена), а не через этот слой.
 */
export class Controls {
  readonly events = new Emitter<ControlEvents>();
  private readonly held = new Set<MoveDir>();
  private stick = { x: 0, y: 0 };
  private lastSource: InputSource = 'pointer';
  private readonly codeToMove = new Map<string, MoveDir>();
  private readonly codeToAction = new Map<string, Action>();

  constructor(private readonly target: Window = window) {
    for (const [dir, codes] of Object.entries(KEYMAP.move)) for (const c of codes) this.codeToMove.set(c, dir as MoveDir);
    for (const [act, codes] of Object.entries(KEYMAP.actions)) for (const c of codes) this.codeToAction.set(c, act as Action);
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
    target.addEventListener('pointerdown', this.onPointer, { capture: true });
  }

  get source(): InputSource {
    return this.lastSource;
  }

  /** Направление движения: x, y в −1..1, длина ≤ 1 (клавиатура и стик складываются). */
  moveVector(): { x: number; y: number } {
    let x = this.stick.x + (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0);
    let y = this.stick.y + (this.held.has('down') ? 1 : 0) - (this.held.has('up') ? 1 : 0);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  /** Экранный стик сообщает отклонение (−1..1). */
  setStick(x: number, y: number): void {
    this.stick = { x, y };
  }

  /** Действие от экранной кнопки или клавиши. */
  trigger(action: Action, source: InputSource): void {
    this.setSource(source);
    this.events.emit('action', { action, source });
  }

  destroy(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
    this.target.removeEventListener('pointerdown', this.onPointer, { capture: true });
  }

  private setSource(s: InputSource): void {
    if (s === this.lastSource) return;
    this.lastSource = s;
    this.events.emit('source', { source: s });
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (isTyping(e)) return;
    const dir = this.codeToMove.get(e.code);
    if (dir) {
      this.held.add(dir);
      this.setSource('keyboard');
      e.preventDefault();
      return;
    }
    const act = this.codeToAction.get(e.code);
    if (act && !e.repeat) {
      e.preventDefault();
      this.trigger(act, 'keyboard');
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const dir = this.codeToMove.get(e.code);
    if (dir) this.held.delete(dir);
  };

  /** Потеря фокуса окна: отпускаем все клавиши, иначе лодка «залипнет» в движении. */
  private readonly onBlur = (): void => {
    this.held.clear();
    this.stick = { x: 0, y: 0 };
  };

  private readonly onPointer = (e: PointerEvent): void => {
    this.setSource(e.pointerType === 'touch' ? 'touch' : 'pointer');
  };
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}
