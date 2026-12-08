/**
 * Типизированная шина событий. Модель сообщает, ЧТО произошло; звук, анимации и интерфейс подписываются.
 * Модель никогда не ждёт подписчиков (анимации не блокируют правила и таймеры).
 */
export type Listener<T> = (payload: T) => void;
export type AnyListener<Events> = (type: keyof Events, payload: unknown) => void;

export class Emitter<Events extends object> {
  private readonly map = new Map<keyof Events, Set<Listener<never>>>();
  private readonly any = new Set<AnyListener<Events>>();

  on<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    let set = this.map.get(type);
    if (!set) {
      set = new Set();
      this.map.set(type, set);
    }
    set.add(fn as Listener<never>);
    return () => this.off(type, fn);
  }

  once<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off<K extends keyof Events>(type: K, fn: Listener<Events[K]>): void {
    this.map.get(type)?.delete(fn as Listener<never>);
  }

  /** Подписка на все события (отладочный лог, аналитика). */
  onAny(fn: AnyListener<Events>): () => void {
    this.any.add(fn);
    return () => this.any.delete(fn);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    // Копии: подписчик может отписаться прямо в обработчике.
    const set = this.map.get(type);
    if (set) for (const fn of [...set]) (fn as Listener<Events[K]>)(payload);
    for (const fn of [...this.any]) fn(type, payload);
  }
}
