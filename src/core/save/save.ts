import type { KeyValueStorage } from '../deps';

/**
 * Сохранение прогресса (game-concept.md, раздел 14): localStorage, с версией формата, валидацией и миграцией.
 *
 * Как менять формат:
 *  1. Увеличить SAVE_VERSION, описать новый SaveData.
 *  2. Добавить в MIGRATIONS функцию «из версии N-1 в N» (старые сейвы игроков поднимаются по цепочке).
 *  3. Обновить sanitize() и тесты (tests/save.test.ts).
 * Битый или чужой сейв не роняет игру: копия кладётся в `${key}.corrupt`, игра начинается с нового прогресса.
 */
export const SAVE_VERSION = 2;
export const SAVE_KEY = 'poka-gorit-fonar.save';

export interface SaveData {
  version: typeof SAVE_VERSION;
  money: number;
  /** Уровни купленных улучшений: ID → уровень (1..N). */
  upgrades: Record<string, number>;
  /** Собранные находки (коллекция), ID. */
  findings: string[];
  /** Взятые поручения, ID (п. 4). */
  orders: string[];
  /** Улов в трюме: лежит до продажи в деревне (решение автора 2026-12-09), теряется, если погиб во тьме. v2. */
  hold: SavedHold;
}

/** Рыба в трюме в сохранении (то же, что HoldItem без uid). Проверяется ещё раз при загрузке в Hold. */
export interface SavedHoldItem {
  fishId: string;
  price: number;
  x: number;
  y: number;
  rot: 0 | 1 | 2 | 3;
}

export interface SavedHold {
  items: SavedHoldItem[];
}

/** Что сейв знает о контенте — чтобы отбросить ID, которых больше нет. */
export interface SaveContentRefs {
  upgradeLevels: (id: string) => number | undefined;
  hasFinding: (id: string) => boolean;
  hasOrder: (id: string) => boolean;
}

export function newSave(): SaveData {
  return { version: SAVE_VERSION, money: 0, upgrades: {}, findings: [], orders: [], hold: { items: [] } };
}

/** Миграции: ключ — версия, ИЗ которой поднимаем. Пример будущей: 1: (s) => ({ ...s, version: 2, settings: {} }). */
type Migration = (old: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Record<number, Migration> = {
  /** v1 → v2 (п. 3, 2026-12-09): добавлен трюм. */
  1: (s) => ({ ...s, version: 2, hold: { items: [] } }),
};

export type LoadResult =
  | { status: 'new'; data: SaveData }
  | { status: 'loaded'; data: SaveData; migratedFrom?: number }
  | { status: 'corrupt'; data: SaveData; error: string };

export function loadSave(storage: KeyValueStorage, refs: SaveContentRefs, key = SAVE_KEY): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { status: 'new', data: newSave() };
  }
  if (raw === null) return { status: 'new', data: newSave() };
  try {
    let obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') throw new Error('не объект');
    const from = obj.version;
    if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) throw new Error(`неизвестная версия ${String(from)}`);
    if (from > SAVE_VERSION) throw new Error(`сейв из более новой версии игры (${from})`);
    for (let v = from; v < SAVE_VERSION; v++) {
      const m = MIGRATIONS[v];
      if (!m) throw new Error(`нет миграции из версии ${v}`);
      obj = m(obj);
    }
    const data = sanitize(obj, refs);
    return from < SAVE_VERSION ? { status: 'loaded', data, migratedFrom: from } : { status: 'loaded', data };
  } catch (e) {
    try {
      storage.setItem(`${key}.corrupt`, raw);
    } catch {
      /* не критично */
    }
    return { status: 'corrupt', data: newSave(), error: e instanceof Error ? e.message : String(e) };
  }
}

export function writeSave(storage: KeyValueStorage, data: SaveData, key = SAVE_KEY): boolean {
  try {
    storage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false; // переполнение или запрет хранилища — игра продолжается
  }
}

/** Пересобрать сейв из известных полей: мусор и устаревшие ID отбрасываются, числа приводятся к допустимым. */
export function sanitize(obj: Record<string, unknown>, refs: SaveContentRefs): SaveData {
  const money = typeof obj.money === 'number' && Number.isFinite(obj.money) ? Math.max(0, Math.floor(obj.money)) : 0;
  const upgrades: Record<string, number> = {};
  if (obj.upgrades && typeof obj.upgrades === 'object') {
    for (const [id, lvl] of Object.entries(obj.upgrades as Record<string, unknown>)) {
      const max = refs.upgradeLevels(id);
      if (max === undefined || typeof lvl !== 'number' || !Number.isInteger(lvl) || lvl < 1) continue;
      upgrades[id] = Math.min(lvl, max);
    }
  }
  const ids = (v: unknown, ok: (id: string) => boolean): string[] =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ok(x)))] : [];
  return {
    version: SAVE_VERSION,
    money,
    upgrades,
    findings: ids(obj.findings, refs.hasFinding),
    orders: ids(obj.orders, refs.hasOrder),
    hold: { items: holdItems(obj.hold) },
  };
}

function holdItems(v: unknown): SavedHoldItem[] {
  const items = v && typeof v === 'object' ? (v as { items?: unknown }).items : undefined;
  if (!Array.isArray(items)) return [];
  const out: SavedHoldItem[] = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    if (typeof o.fishId !== 'string') continue;
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.trunc(x) : 0);
    const rot = num(o.rot);
    out.push({
      fishId: o.fishId,
      price: Math.max(0, num(o.price)),
      x: num(o.x),
      y: num(o.y),
      rot: (rot >= 0 && rot <= 3 ? rot : 0) as SavedHoldItem['rot'],
    });
  }
  return out;
}
