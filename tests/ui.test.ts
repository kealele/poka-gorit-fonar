import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../src/core/deps';
import { ANIM_DEFAULTS, AnimTuning, pick } from '../src/game/anim/config';
import { formatMoney } from '../src/ui/format';
import { hex, TOKENS, uiScale } from '../src/ui/tokens';

describe('Формат денег (как в Figma)', () => {
  it('«$2 157»: знак $ и пробел между тысячами', () => {
    expect(formatMoney(2157)).toBe('$2 157');
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(1234567)).toBe('$1 234 567');
  });
});

describe('Токены', () => {
  it('hex(): #RRGGBB → число для Phaser, ошибка на не-hex', () => {
    expect(hex('#FFC400')).toBe(0xffc400);
    expect(() => hex('red')).toThrow();
  });

  it('все цвета токенов Phaser-совместимы или rgba', () => {
    for (const v of Object.values(TOKENS.color)) expect(v).toMatch(/^(#[0-9A-F]{6}|rgba\(.+\))$/i);
  });

  it('масштаб интерфейса: 1 на макете 1920×900, не мельче 0.6 на телефоне, не крупнее 1.5', () => {
    expect(uiScale(1920, 900)).toBe(1);
    expect(uiScale(812, 375)).toBe(0.6);
    expect(uiScale(5120, 2880)).toBe(1.5);
  });
});

describe('Параметры анимаций', () => {
  it('pick(): значение диапазона по силе 0..1 с ограничением', () => {
    expect(pick([10, 20], 0)).toBe(10);
    expect(pick([10, 20], 0.5)).toBe(15);
    expect(pick([10, 20], 5)).toBe(20);
  });

  it('переопределения сохраняются, мусор игнорируется, сброс возвращает значения по умолчанию', () => {
    const s = new MemoryStorage();
    const a = new AnimTuning(s);
    a.set('impact.shakeMs.1', 999);
    expect(new AnimTuning(s).config.impact.shakeMs[1]).toBe(999);
    expect(() => a.set('impact.nope', 1)).toThrow();
    s.setItem('poka-gorit-fonar.anim-overrides', JSON.stringify({ impact: { shakeMs: 'bad', zoomPunchMs: 5 }, alien: 1 }));
    const b = new AnimTuning(s);
    expect(b.config.impact.shakeMs).toEqual(ANIM_DEFAULTS.impact.shakeMs);
    expect(b.config.impact.zoomPunchMs).toBe(5);
    b.reset();
    expect(b.config).toEqual(ANIM_DEFAULTS);
  });
});
