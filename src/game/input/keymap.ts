/**
 * Раскладка клавиш (game-concept.md, 5.5). Используется KeyboardEvent.code — физическая клавиша,
 * поэтому управление работает и в русской раскладке (WASD = ЦФЫВ). Поменять клавишу — только здесь.
 */
export const KEYMAP = {
  move: {
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
  },
  actions: {
    /** Указатель на причал. */
    dock: ['KeyG'],
    /** Квесты. */
    quests: ['KeyQ'],
    /** Трюм. */
    hold: ['KeyB'],
    /** Пауза (п. 3.1). Escape сначала закрывает открытое окно (находка, трюм), потом ставит паузу. */
    pause: ['Escape', 'KeyP'],
    /** Отладочная панель (только в dev-сборке или с ?debug в адресе). */
    debug: ['Backquote', 'F2'],
  },
} as const;

export type MoveDir = keyof typeof KEYMAP.move;
export type Action = keyof typeof KEYMAP.actions;
