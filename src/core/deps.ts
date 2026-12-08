import type { Rng } from './util/rng';

/**
 * Внешний мир для модели: время, случайность, хранилище. Модель не знает про браузер —
 * в игре сюда передаются performance.now / Math.random / localStorage, в тестах — детерминированные заглушки.
 */
export interface Clock {
  /** Монотонное время, мс. */
  now(): number;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GameDeps {
  clock: Clock;
  random: Rng;
  storage: KeyValueStorage;
}

/** Хранилище в памяти: тесты и запасной вариант, если localStorage недоступен (приватный режим, iframe). */
export class MemoryStorage implements KeyValueStorage {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

/** Часы, которые двигаются вручную (тесты). */
export class ManualClock implements Clock {
  constructor(private t = 0) {}
  now(): number {
    return this.t;
  }
  advance(ms: number): void {
    this.t += ms;
  }
}
