import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../src/core/deps';
import { loadSave, MIGRATIONS, newSave, SAVE_KEY, SAVE_VERSION, type SaveContentRefs, writeSave } from '../src/core/save/save';

const refs: SaveContentRefs = {
  upgradeLevels: (id) => ({ hull: 3 })[id],
  hasFinding: (id) => id === 'note-1',
  hasOrder: (id) => id === 'order-1',
};

describe('Сохранение', () => {
  it('нет сейва — новый прогресс', () => {
    expect(loadSave(new MemoryStorage(), refs)).toEqual({ status: 'new', data: newSave() });
  });

  it('запись и чтение без потерь', () => {
    const s = new MemoryStorage();
    const data = { ...newSave(), money: 2157, upgrades: { hull: 2 }, findings: ['note-1'], orders: ['order-1'] };
    expect(writeSave(s, data)).toBe(true);
    expect(loadSave(s, refs)).toEqual({ status: 'loaded', data });
  });

  it('валидация: мусор, отрицательные деньги, неизвестные ID и уровни выше максимума отбрасываются', () => {
    const s = new MemoryStorage();
    s.setItem(
      SAVE_KEY,
      JSON.stringify({
        version: SAVE_VERSION,
        money: -50.7,
        upgrades: { hull: 9, ghost: 1, bad: 'x' },
        findings: ['note-1', 'note-1', 42, 'gone'],
        junk: true,
      }),
    );
    const r = loadSave(s, refs);
    expect(r.status).toBe('loaded');
    expect(r.data).toEqual({ version: SAVE_VERSION, money: 0, upgrades: { hull: 3 }, findings: ['note-1'], orders: [] });
  });

  it('битый JSON или версия из будущего — новый прогресс, копия в .corrupt, игра не падает', () => {
    for (const raw of ['{oops', JSON.stringify({ version: 999 }), JSON.stringify({ version: 'one' }), 'null']) {
      const s = new MemoryStorage();
      s.setItem(SAVE_KEY, raw);
      const r = loadSave(s, refs);
      expect(r.status).toBe('corrupt');
      expect(r.data).toEqual(newSave());
      expect(s.getItem(`${SAVE_KEY}.corrupt`)).toBe(raw);
    }
  });

  it('хранилище бросает исключение (переполнено / запрещено) — запись возвращает false', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    expect(writeSave(broken, newSave())).toBe(false);
  });

  it('формат версии 1 — первый, миграций пока нет; у каждой будущей версии N должна быть миграция из N-1', () => {
    expect(SAVE_VERSION).toBe(1);
    for (let v = 1; v < SAVE_VERSION; v++) expect(MIGRATIONS[v], `нет миграции ${v} → ${v + 1}`).toBeTypeOf('function');
    expect(Object.keys(MIGRATIONS)).toEqual([]);
  });
});
