/**
 * Фонарь (game-concept.md, 5.3): горит всё время в море с момента выхода, включая заброс и вываживание.
 * Чистая логика: время приходит снаружи через update(dt). Свет погас → модель шлёт 'lantern:out'.
 * Сужение света, мерцание и полоса в HUD читают fraction (1 → только зажёгся, 0 → погас).
 */
export class Lantern {
  private _lit = false;
  private elapsed = 0;

  constructor(private durationMs: number) {}

  get lit(): boolean {
    return this._lit;
  }
  get totalMs(): number {
    return this.durationMs;
  }
  get leftMs(): number {
    return Math.max(0, this.durationMs - this.elapsed);
  }
  /** Сколько света осталось: 1 — полный, 0 — погас. */
  get fraction(): number {
    return this.durationMs > 0 ? this.leftMs / this.durationMs : 0;
  }

  /** Зажечь заново (выход в море). */
  light(durationMs = this.durationMs): void {
    this.durationMs = durationMs;
    this.elapsed = 0;
    this._lit = true;
  }

  extinguish(): void {
    this._lit = false;
  }

  /** Продвинуть время. Возвращает true, если фонарь погас именно на этом шаге. */
  update(dtMs: number): boolean {
    if (!this._lit || dtMs <= 0) return false;
    this.elapsed = Math.min(this.durationMs, this.elapsed + dtMs);
    if (this.elapsed >= this.durationMs) {
      this._lit = false;
      return true;
    }
    return false;
  }

  /** Отладка: выставить остаток света (0..1). */
  setFraction(f: number): void {
    this.elapsed = this.durationMs * (1 - Math.min(1, Math.max(0, f)));
  }
}
