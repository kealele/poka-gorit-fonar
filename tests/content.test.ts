import { describe, expect, it } from 'vitest';
import { MANIFEST } from '../src/assets/manifest';
import { CONTENT } from '../src/content';
import { validateContent } from '../src/core/content/validate';
import { testContent } from './helpers';

describe('Данные контента', () => {
  it('контент игры без ошибок', () => {
    expect(validateContent(CONTENT)).toEqual([]);
  });

  it('30 рыб с номерами 1..30, у каждой иллюстрация в реестре ассетов', () => {
    expect(CONTENT.fish.map((f) => f.num)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (const f of CONTENT.fish) expect(MANIFEST, f.id).toHaveProperty([f.image]);
  });

  it('три зоны по удалённости; Мелководье доступно сразу', () => {
    expect(CONTENT.zones.map((z) => z.name)).toEqual(['Мелководье', 'Большая вода', 'Туман']);
    expect(CONTENT.zones[0]!.unlockedBy).toBeNull();
  });

  it('валидатор ловит ошибки: ID, дубли, битые ссылки, формы', () => {
    const errors = validateContent(
      testContent({
        fish: [
          { id: 'Bad_Id', num: 1, name: 'x', image: 'fish.x' },
          {
            id: 'a',
            num: 1,
            name: 'a',
            image: 'fish.a',
            stats: { zone: 'nowhere', rarity: 'common', hp: 0, reelTimeSec: 10, price: 1, holdShape: ['#x'], figures: ['nope'] },
          },
        ],
        orders: [{ id: 'o', kind: 'deliverFish', title: '', text: '', reward: 1, fish: [{ fishId: 'ghost', count: 1 }] }],
        holds: {},
      }),
    );
    const text = errors.join('\n');
    for (const part of [
      'Bad_Id',
      'повторяющийся номер 1',
      'неизвестная зона',
      'неизвестная фигура',
      'hp и время',
      'holdShape',
      'ghost',
      'нет стартовой формы',
    ]) {
      expect(text).toContain(part);
    }
  });
});
