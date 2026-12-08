import { describe, expect, it } from 'vitest';
import { HOLDS } from '../src/content/holds';
import { distinctRotations, Hold, parseShape, rotateCells, shapeBounds } from '../src/core/hold/hold';
import { RECT_6x4, shapeLookup } from './helpers';

// Перенесено из magic-fishing (tests/inventory.test.ts) + тесты маски «трюм в форме лодки».
const hold = () => new Hold(RECT_6x4, shapeLookup);
const fish = (fishId: string, price = 10) => ({ fishId, price });

describe('Фигуры', () => {
  it('поворот на 90° меняет ширину и высоту, у прямоугольника 2 разных поворота', () => {
    const pike = parseShape(['####']);
    expect(shapeBounds(rotateCells(pike, 1))).toEqual({ width: 1, height: 4 });
    expect(distinctRotations(pike)).toEqual([0, 1]);
    expect(distinctRotations(parseShape(['##', '##']))).toEqual([0]);
    expect(distinctRotations(parseShape(['##', '#.']))).toEqual([0, 1, 2, 3]);
  });
});

describe('Трюм (прямоугольная сетка, как в прототипе)', () => {
  it('рыба кладётся в первое свободное место, рыбы не пересекаются', () => {
    const g = hold();
    const a = g.add(fish('mooncat'))!;
    expect(a).toMatchObject({ x: 0, y: 0, rot: 0 });
    const b = g.add(fish('runeperch'))!;
    expect(b).toMatchObject({ x: 4, y: 0 });
    expect(g.itemAt(0, 1)?.uid).toBe(a.uid);
    expect(g.itemAt(5, 1)?.uid).toBe(b.uid);
    expect(g.usedCells).toBe(12);
  });

  it('если без поворота не влезает — пробует с поворотом', () => {
    const g = hold();
    g.add(fish('mooncat'), { x: 0, y: 0, rot: 0 });
    g.add(fish('mooncat'), { x: 0, y: 2, rot: 0 });
    g.add(fish('sparkfin'), { x: 4, y: 0, rot: 1 });
    expect(g.add(fish('witchpike'))).toMatchObject({ x: 5, y: 0, rot: 1 });
  });

  it('нет места — add возвращает null, трюм не меняется', () => {
    const g = hold();
    for (let i = 0; i < 3; i++) expect(g.add(fish('mooncat'))).not.toBeNull();
    expect(g.findSpot('mooncat')).toBeNull();
    expect(g.add(fish('mooncat'))).toBeNull();
    expect(g.items).toHaveLength(3);
    expect(g.add(fish('sparkfin'))).toBeNull();
  });

  it('перекладка: нельзя за край и поверх другой рыбы, можно на своё же место со сдвигом', () => {
    const g = hold();
    const cat = g.add(fish('mooncat'))!;
    const perch = g.add(fish('runeperch'))!;
    expect(g.move(perch.uid, { x: 5, y: 0, rot: 0 })).toBe(false);
    expect(g.move(perch.uid, { x: 2, y: 0, rot: 0 })).toBe(false);
    expect(g.move(cat.uid, { x: 1, y: 2, rot: 0 })).toBe(true);
    expect(g.move(perch.uid, { x: 0, y: 0, rot: 0 })).toBe(true);
  });

  it('поворот на месте, а если не влезает — в ближайшее место', () => {
    const g = hold();
    const pike = g.add(fish('witchpike'), { x: 0, y: 3, rot: 0 })!;
    expect(g.rotate(pike.uid)).toBe(true);
    expect(g.get(pike.uid)).toMatchObject({ rot: 1, x: 0, y: 0 });
  });

  it('продажа всего: clear возвращает всех и считает цену', () => {
    const g = hold();
    g.add(fish('sparkfin', 12));
    g.add(fish('witchpike', 90));
    expect(g.totalValue).toBe(102);
    expect(g.clear().reduce((s, f) => s + f.price, 0)).toBe(102);
    expect(g.items).toHaveLength(0);
  });

  it('сохранение и загрузка: места, повороты и цены восстанавливаются, мусор отбрасывается', () => {
    const g = hold();
    g.add(fish('mooncat', 300));
    g.add(fish('witchpike', 50), { x: 5, y: 0, rot: 1 });
    const state = JSON.parse(JSON.stringify(g.toJSON()));
    state.items.push({ fishId: 'nope', x: 0, y: 0, rot: 0, price: 1, uid: 99 });
    state.items.push({ fishId: 'sparkfin', x: 0, y: 0, rot: 0, price: 7, uid: 100 });
    const h = hold();
    expect(h.load(state)).toEqual([]);
    expect(h.items).toHaveLength(3);
    expect(h.items[1]).toMatchObject({ fishId: 'witchpike', x: 5, y: 0, rot: 1, price: 50 });
    expect(h.items[2]).toMatchObject({ fishId: 'sparkfin', x: 0, y: 2 });
    expect(h.totalValue).toBe(357);
  });

  it('изменения оповещают подписчиков', () => {
    const g = hold();
    let n = 0;
    g.onChange(() => n++);
    const a = g.add(fish('sparkfin'))!;
    g.rotate(a.uid);
    g.remove(a.uid);
    expect(n).toBe(3);
  });
});

describe('Трюм в форме лодки (маска)', () => {
  const boat = () => new Hold(HOLDS.start!, shapeLookup);

  it('стартовая форма с макета «Награда»: 6×8, 40 клеток, срезанные углы', () => {
    const g = boat();
    expect([g.cols, g.rows, g.totalCells]).toEqual([6, 8, 40]);
    expect(g.isCell(0, 0)).toBe(false);
    expect(g.isCell(2, 0)).toBe(true);
    expect(g.isCell(0, 7)).toBe(false);
  });

  it('рыба не ложится на клетки вне маски, первое место учитывает срезанные углы', () => {
    const g = boat();
    expect(g.canPlace('witchpike', { x: 0, y: 0, rot: 0 })).toBe(false);
    expect(g.canPlace('witchpike', { x: 1, y: 1, rot: 0 })).toBe(true);
    expect(g.add(fish('witchpike'))).toMatchObject({ x: 1, y: 1, rot: 0 });
    expect(g.add(fish('sparkfin'))).toMatchObject({ x: 2, y: 0, rot: 0 });
  });

  it('смена формы (улучшение лодки): рыбы остаются или переезжают, лишние возвращаются', () => {
    const g = new Hold(RECT_6x4, shapeLookup);
    g.add(fish('mooncat'), { x: 0, y: 0, rot: 0 });
    g.add(fish('mooncat'), { x: 0, y: 2, rot: 0 });
    const lost = g.setLayout(['####', '####']);
    expect(lost).toEqual([{ fishId: 'mooncat', price: 10 }]);
    expect(g.items).toHaveLength(1);
  });
});
