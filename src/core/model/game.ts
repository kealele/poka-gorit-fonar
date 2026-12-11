import type { BALANCE as BalanceValue } from '../balance';
import type { BoatInput } from '../boat/boat';
import type { GameContent } from '../content/types';
import type { GameDeps } from '../deps';
import { Emitter } from '../events';
import type { GameEvents } from '../gameEvents';
import { Hold, type Placement } from '../hold/hold';
import { Lantern } from '../lantern/lantern';
import { type LoadResult, loadSave, type SaveData, writeSave } from '../save/save';
import { Sea, type SeaHost } from '../sea/sea';
import type { Rng } from '../util/rng';
import { World } from '../world/world';

/** Самый длинный шаг времени за кадр: после зависания вкладки правила не «перескакивают» секунды. */
export const MAX_STEP_MS = 250;

export type PauseReason = 'hidden' | 'orientation' | 'menu' | 'debug';

/**
 * Модель игры — единственный источник правды о состоянии. Без Phaser и DOM: сцены и UI только
 * читают состояние, передают намерения игрока и подписываются на события (model.events).
 * Время двигает игровой цикл через update(dt); на паузе (скрытая вкладка, меню) время стоит.
 *
 * Состав: прогресс (деньги, улучшения, находки, трюм — сохраняются), фонарь, мир моря и ночь в море (sea).
 * Деревня — п. 4.
 */
export class GameModel implements SeaHost {
  readonly events = new Emitter<GameEvents>();
  readonly lantern: Lantern;
  readonly hold: Hold;
  readonly world: World;
  readonly sea: Sea;
  readonly loadResult: LoadResult;
  readonly rng: Rng;
  private save: SaveData;
  private readonly pauses = new Set<PauseReason>();
  private move: BoatInput = { x: 0, y: 0 };
  /** Отладка: все зоны открыты без улучшений (не сохраняется). */
  debugUnlockAll = false;

  constructor(
    private readonly deps: GameDeps,
    readonly content: GameContent,
    readonly balance: typeof BalanceValue,
  ) {
    this.rng = deps.random;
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
    this.hold.load(this.save.hold);
    this.hold.onChange(() => {
      this.save.hold = { items: this.hold.items.map(({ fishId, price, x, y, rot }) => ({ fishId, price, x, y, rot })) };
      this.persist();
    });
    this.world = new World(balance, content.zones, content.findings, content.places, content.island, content.hazardShapes);
    this.sea = new Sea(this);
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

  /** Желаемое направление лодки (клавиатура/стик), длина 0..1. Читается на каждом шаге. */
  setMove(x: number, y: number): void {
    this.move = { x, y };
  }

  /** Шаг игрового времени. dtMs — реальное время кадра; на паузе игнорируется. */
  update(dtMs: number): void {
    if (this.paused || !(dtMs > 0)) return;
    const dt = Math.min(dtMs, MAX_STEP_MS);
    if (this.lantern.update(dt)) this.sea.onLanternOut();
    this.sea.update(dt, this.move);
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

  /** Выход в море: фонарь зажигается заново, лодка у причала. */
  startNight(): void {
    this.lantern.light(this.balance.lantern.durationSec * 1000);
    this.sea.start();
    this.events.emit('night:started', { durationMs: this.lantern.totalMs });
  }

  // ---------- Улучшения (эффекты; покупка — п. 4) ----------

  /** Открыта ли зона: null — сразу; ID улучшения — куплен хотя бы 1 уровень; не решено автором — закрыта. */
  isZoneUnlocked(zoneId: string): boolean {
    if (this.debugUnlockAll) return true;
    const z = this.content.zones.find((zz) => zz.id === zoneId);
    if (!z) return false;
    if (z.unlockedBy === null) return true;
    if (typeof z.unlockedBy === 'string' && (this.save.upgrades[z.unlockedBy] ?? 0) >= 1) return true;
    // Доступ дают и эффекты улучшений { type: 'zoneAccess' }.
    return this.upgradeEffects().some((e) => e.type === 'zoneAccess' && e.zone === zoneId);
  }

  /** Урон удочки: базовый или из последнего купленного уровня с эффектом rodDamage. */
  rodDamage(): number {
    let dmg: number = this.balance.rod.baseDamage;
    for (const e of this.upgradeEffects()) if (e.type === 'rodDamage') dmg = e.value;
    return dmg;
  }

  private upgradeEffects() {
    return this.content.upgrades.flatMap((u) => u.levels.slice(0, this.save.upgrades[u.id] ?? 0).flatMap((l) => l.effects));
  }

  // ---------- Трюм (действия игрока) ----------

  /** Переложить рыбу (перетаскивание). false — туда нельзя, рыба осталась на месте. */
  moveFish(uid: number, p: Placement): boolean {
    if (!this.hold.move(uid, p)) return false;
    this.events.emit('hold:moved', { uid });
    return true;
  }

  /** Повернуть на 90° на месте (не влезает — в ближайшее место). */
  rotateFish(uid: number): boolean {
    if (!this.hold.rotate(uid)) return false;
    this.events.emit('hold:rotated', { uid });
    return true;
  }

  /** Выбросить рыбу из трюма за борт. */
  discardFish(uid: number): boolean {
    const it = this.hold.remove(uid);
    if (!it) return false;
    this.events.emit('hold:removed', { uid, fishId: it.fishId, reason: 'discarded' });
    return true;
  }

  // ---------- Находки ----------

  hasFinding(id: string): boolean {
    return this.save.findings.includes(id);
  }

  addFinding(id: string): void {
    if (this.hasFinding(id)) return;
    this.save.findings.push(id);
    this.persist();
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
    this.save = { ...this.save, money: 0, upgrades: {}, findings: [], orders: [], hold: { items: [] } };
    this.hold.clear();
    this.persist();
    if (before !== 0) this.events.emit('money:changed', { money: 0, delta: -before });
  }
}
