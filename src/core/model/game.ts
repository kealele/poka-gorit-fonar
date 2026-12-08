import type { BALANCE as BalanceValue } from '../balance';
import type { GameContent } from '../content/types';
import type { GameDeps } from '../deps';
import { Emitter } from '../events';
import type { GameEvents } from '../gameEvents';
import { Hold } from '../hold/hold';
import { Lantern } from '../lantern/lantern';
import { type LoadResult, loadSave, type SaveData, writeSave } from '../save/save';

/** Самый длинный шаг времени за кадр: после зависания вкладки правила не «перескакивают» секунды. */
export const MAX_STEP_MS = 250;

export type PauseReason = 'hidden' | 'orientation' | 'menu' | 'debug';

/**
 * Модель игры — единственный источник правды о состоянии. Без Phaser и DOM: сцены и UI только
 * читают состояние, передают намерения игрока и подписываются на события (model.events).
 * Время двигает игровой цикл через update(dt); на паузе (скрытая вкладка, меню) время стоит.
 *
 * В каркасе (п. 2): деньги, фонарь, трюм, сохранение, пауза. Механики моря и деревни — п. 3–4.
 */
export class GameModel {
  readonly events = new Emitter<GameEvents>();
  readonly lantern: Lantern;
  readonly hold: Hold;
  readonly loadResult: LoadResult;
  private save: SaveData;
  private readonly pauses = new Set<PauseReason>();

  constructor(
    private readonly deps: GameDeps,
    readonly content: GameContent,
    readonly balance: typeof BalanceValue,
  ) {
    const upgrades = new Map(content.upgrades.map((u) => [u.id, u.levels.length]));
    const findings = new Set(content.findings.map((f) => f.id));
    const orders = new Set(content.orders.map((o) => o.id));
    this.loadResult = loadSave(deps.storage, {
      upgradeLevels: (id) => upgrades.get(id),
      hasFinding: (id) => findings.has(id),
      hasOrder: (id) => orders.has(id),
    });
    this.save = this.loadResult.data;
    this.lantern = new Lantern(balance.lantern.durationSec * 1000);
    const fishById = new Map(content.fish.map((f) => [f.id, f]));
    const startLayout = content.holds.start;
    if (!startLayout) throw new Error('В контенте нет стартовой формы трюма');
    this.hold = new Hold(startLayout, (id) => fishById.get(id)?.stats?.holdShape);
  }

  // ---------- Состояние ----------

  get money(): number {
    return this.save.money;
  }
  get paused(): boolean {
    return this.pauses.size > 0;
  }
  /** Снимок сохраняемого прогресса (только чтение). */
  get progress(): Readonly<SaveData> {
    return this.save;
  }

  // ---------- Время ----------

  /** Шаг игрового времени. dtMs — реальное время кадра; на паузе игнорируется. */
  update(dtMs: number): void {
    if (this.paused || !(dtMs > 0)) return;
    const dt = Math.min(dtMs, MAX_STEP_MS);
    if (this.lantern.update(dt)) this.events.emit('lantern:out', {});
  }

  pause(reason: PauseReason): void {
    const was = this.paused;
    this.pauses.add(reason);
    if (!was) this.events.emit('game:paused', { reason });
  }

  resume(reason: PauseReason): void {
    if (!this.pauses.delete(reason) || this.paused) return;
    this.events.emit('game:resumed', {});
  }

  // ---------- Ночь ----------

  /** Выход в море: фонарь зажигается заново. */
  startNight(): void {
    this.lantern.light(this.balance.lantern.durationSec * 1000);
    this.events.emit('night:started', { durationMs: this.lantern.totalMs });
  }

  // ---------- Деньги ----------

  /** Изменить деньги (продажа, покупка, награда). Ниже нуля не уходит. Сохраняется сразу. */
  addMoney(delta: number): void {
    const before = this.save.money;
    this.save.money = Math.max(0, Math.floor(before + delta));
    if (this.save.money === before) return;
    this.events.emit('money:changed', { money: this.save.money, delta: this.save.money - before });
    this.persist();
  }

  // ---------- Сохранение ----------

  persist(): void {
    if (writeSave(this.deps.storage, this.save)) this.events.emit('save:written', { version: this.save.version });
  }

  /** Отладка: начать прогресс с нуля. */
  resetProgress(): void {
    const before = this.save.money;
    this.save = { ...this.save, money: 0, upgrades: {}, findings: [], orders: [] };
    this.hold.clear();
    this.persist();
    if (before !== 0) this.events.emit('money:changed', { money: 0, delta: -before });
  }
}
