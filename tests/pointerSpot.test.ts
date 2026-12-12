import { describe, expect, it } from 'vitest';
import { type Box, POINTER, pointerSpot, type Spot, type SpotInput } from '../src/ui/pointerSpot';

/** Экраны с панелями HUD, как они стоят в игре: ПК 1600×900 и телефон 812×375. */
const b = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const SCREENS = {
  ПК: {
    W: 1600,
    H: 900,
    u: 1600 / 1920,
    panels: [b(0, 26, 192, 122), b(1453, 39, 1600, 107), b(0, 716, 88, 796), b(0, 802, 88, 882), b(1476, 772, 1592, 888)],
    lantern: b(499, 0, 1101, 166),
    text: { w: 50, h: 44 },
  },
  телефон: {
    W: 812,
    H: 375,
    u: 0.6,
    panels: [b(0, 19, 138, 88), b(706, 28, 812, 77), b(0, 242, 64, 300), b(0, 304, 64, 362), b(723, 283, 806, 366)],
    lantern: b(189, 0, 623, 119),
    text: { w: 36, h: 32 },
  },
};
const overlap = (p: Box, q: Box) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;

describe('Указатель на причал: внутри экрана, подпись ближе к центру', () => {
  for (const [name, s] of Object.entries(SCREENS)) {
    const input = (x: number, y: number, more: Partial<SpotInput> = {}): SpotInput => ({
      ...s,
      x,
      y,
      inset: b(0, 0, 0, 0),
      hint: null,
      ...more,
    });
    const at = (deg: number, more: Partial<SpotInput> = {}, prev?: Spot) => {
      const a = (deg * Math.PI) / 180;
      return pointerSpot(input(s.W / 2 + Math.cos(a) * 6000, s.H / 2 + Math.sin(a) * 6000, more), prev);
    };
    const r = POINTER.arrow * s.u;
    const margin = POINTER.margin * Math.min(s.W, s.H);
    const boxes = (p: Spot) => {
      const tx = p.x + p.tx;
      const ty = p.y + p.ty;
      return {
        arrow: b(p.x - r, p.y - r, p.x + r, p.y + r),
        text: b(tx - s.text.w / 2, ty - s.text.h / 2, tx + s.text.w / 2, ty + s.text.h / 2),
      };
    };

    it(`${name}: с любой стороны — с отступом от краёв, смотрит на причал, ничего не перекрыто`, () => {
      const ring = b(s.W / 2 - POINTER.ring * s.u, 0, s.W / 2 + POINTER.ring * s.u, s.lantern.bottom);
      const bar = b(s.lantern.left, 0, s.lantern.right, POINTER.bar * s.u);
      for (let deg = 0; deg < 360; deg += 1) {
        const p = at(deg);
        expect(Math.min(p.x, p.y, s.W - p.x, s.H - p.y)).toBeGreaterThanOrEqual(margin - 0.01);
        const { arrow, text } = boxes(p);
        for (const q of [...s.panels, ring, bar]) {
          expect(overlap(arrow, q), `стрелка ${deg}°`).toBe(false);
          expect(overlap(text, q), `подпись ${deg}°`).toBe(false);
        }
        // Подпись ближе к центру, чем стрелка (кроме «сбоку» под фонарём).
        if (!p.key.endsWith('>'))
          expect(Math.hypot(p.x + p.tx - s.W / 2, p.y + p.ty - s.H / 2)).toBeLessThan(Math.hypot(p.x - s.W / 2, p.y - s.H / 2));
        expect(Math.cos(((p.angle - deg) * Math.PI) / 180)).toBeCloseTo(1);
      }
      // Сбоку и снизу ничего не мешает — ровно на отступе.
      expect(at(0).x).toBeCloseTo(s.W - margin, 0);
      expect(at(180).x).toBeCloseTo(margin, 0);
    });

    it(`${name}: причал прямо сверху — указатель под фонарём, подпись не на лодке`, () => {
      const p = at(270);
      expect(p.x).toBeCloseTo(s.W / 2);
      expect(p.y - r).toBeGreaterThan(s.lantern.bottom);
      expect(p.angle).toBeCloseTo(-90);
      // ПК: подпись под стрелкой; телефон: до лодки тесно — сбоку.
      if (name === 'ПК') {
        expect(p.tx).toBeCloseTo(0);
        expect(boxes(p).text.bottom).toBeLessThan(s.H / 2 - (POINTER.boat * s.H) / 900);
      } else expect(p.ty).toBe(0);
    });

    it(`${name}: на границе фонаря не мечется — место меняется один раз туда и позже обратно`, () => {
      const under = (deg: number, prev?: Spot) => at(deg, {}, prev).key.startsWith('ring');
      let deg = 270;
      while (under(deg)) deg += 0.25;
      expect(under(deg)).toBe(false);
      expect(under(deg, at(270))).toBe(true);
    });

    it(`${name}: причал чуть ниже фонаря — стрелка над ним, не на фонаре`, () => {
      const p = pointerSpot(input(s.W / 2, s.lantern.bottom + 40 * s.u));
      expect(p.angle).toBe(90);
      expect(p.y - r).toBeGreaterThan(s.lantern.bottom);
    });

    it(`${name}: снизу — над подсказкой; вырез телефона учтён; причал на экране — метка над ним`, () => {
      const hint = b(s.W / 2 - 140, s.H - 50, s.W / 2 + 140, s.H);
      expect(at(90, { hint }).y + r).toBeLessThanOrEqual(hint.top);
      expect(at(180, { inset: b(44, 0, 44, 0) }).x).toBeCloseTo(44 + margin, 0);
      const on = pointerSpot(input(s.W / 2 + 60, s.H - 60));
      expect(on).toMatchObject({ key: 'on', x: s.W / 2 + 60, angle: 90 });
      expect(on.y).toBeLessThan(s.H - 60);
    });
  }
});
