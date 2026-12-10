import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { Emitter } from '../src/core/events';
import { Lantern } from '../src/core/lantern/lantern';
import { GameModel, MAX_STEP_MS } from '../src/core/model/game';
import { SAVE_KEY } from '../src/core/save/save';
import { testContent, testDeps } from './helpers';

describe('Шина событий', () => {
  it('on / once / off / onAny, отписка внутри обработчика безопасна', () => {
    const e = new Emitter<{ a: number; b: string }>();
    const got: string[] = [];
    const off = e.on('a', (n) => got.push(`a${n}`));
    e.once('a', (n) => got.push(`once${n}`));
    e.onAny((t) => got.push(`any:${String(t)}`));
    e.emit('a', 1);
    e.emit('a', 2);
    off();
    e.emit('a', 3);
    e.emit('b', 'x');
    expect(got).toEqual(['a1', 'once1', 'any:a', 'a2', 'any:a', 'any:a', 'any:b']);
  });
});

describe('Фонарь', () => {
  it('горит заданное время, гаснет один раз, fraction 1 → 0', () => {
    const l = new Lantern(1000);
    expect(l.lit).toBe(false);
    l.light();
    expect(l.fraction).toBe(1);
    expect(l.update(400)).toBe(false);
    expect(l.fraction).toBeCloseTo(0.6);
    expect(l.update(600)).toBe(true);
    expect(l.lit).toBe(false);
    expect(l.update(100)).toBe(false);
    expect(l.fraction).toBe(0);
  });

  it('стартовое время — 4 минуты (решение автора 2026-12-08)', () => {
    expect(BALANCE.lantern.durationSec).toBe(240);
  });
});

describe('Модель игры', () => {
  const make = (deps = testDeps()) => new GameModel(deps, testContent(), BALANCE);

  it('ночь: фонарь зажигается, свет кончается → событие lantern:out', () => {
    const m = make();
    const events: string[] = [];
    m.events.onAny((t) => events.push(String(t)));
    m.startNight();
    for (let t = 0; t < BALANCE.lantern.durationSec * 1000; t += 100) m.update(100);
    expect(events.filter((e) => e.startsWith('night:') || e.startsWith('lantern:'))).toEqual(['night:started', 'lantern:out']);
    expect(m.lantern.lit).toBe(false);
  });

  it('на паузе (скрытая вкладка, поворот телефона) время стоит; пауза по нескольким причинам', () => {
    const m = make();
    const events: string[] = [];
    m.events.onAny((t) => events.push(String(t)));
    m.startNight();
    m.pause('hidden');
    m.pause('orientation');
    m.update(10_000);
    expect(m.lantern.fraction).toBe(1);
    m.resume('hidden');
    expect(m.paused).toBe(true);
    m.resume('orientation');
    m.update(100);
    expect(m.lantern.fraction).toBeLessThan(1);
    expect(events.filter((e) => !e.startsWith('splash:'))).toEqual(['night:started', 'game:paused', 'game:resumed']);
  });

  it('длинный кадр (зависание) не «перескакивает» больше MAX_STEP_MS', () => {
    const m = make();
    m.startNight();
    m.update(60_000);
    expect(m.lantern.leftMs).toBe(BALANCE.lantern.durationSec * 1000 - MAX_STEP_MS);
  });

  it('деньги: событие с дельтой, не ниже нуля, сохраняются сразу и читаются при следующем запуске', () => {
    const deps = testDeps();
    const m = make(deps);
    const got: unknown[] = [];
    m.events.on('money:changed', (e) => got.push(e));
    m.addMoney(150);
    m.addMoney(-500);
    expect(got).toEqual([
      { money: 150, delta: 150 },
      { money: 0, delta: -150 },
    ]);
    m.addMoney(2157);
    expect(JSON.parse(deps.storage.getItem(SAVE_KEY)!).money).toBe(2157);
    expect(make(deps).money).toBe(2157);
  });
});
