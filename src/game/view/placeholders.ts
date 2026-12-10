import type * as Phaser from 'phaser';
import type { PlaceholderSpec, PlaceholderStyle } from '../../assets/manifest';

/**
 * Заглушки объектов моря, нарисованные кодом, пока автор не экспортировал картинки (решение 2026-12-09).
 * Цвета — приглушённые, в палитре ночного моря из макетов. Текстура создаётся под тем же ID, что и ассет:
 * когда появится файл, он просто займёт её место (сцены не меняются).
 */
/** Phaser типизирует точки как Vector2, но принимает любые {x, y}. */
const V = (pts: { x: number; y: number }[]): Phaser.Math.Vector2[] => pts as unknown as Phaser.Math.Vector2[];

type Drawer = (g: Phaser.GameObjects.Graphics, w: number, h: number) => void;

const WOOD = 0x3b2b1f;
const WOOD_DARK = 0x1c130d;
const WOOD_LIGHT = 0x6b5038;
const LAMP = 0xffb347;

const DRAWERS: Record<PlaceholderStyle, Drawer> = {
  boat(g, w, h) {
    // Нос вправо. Корпус — сужение к носу, плоская корма слева.
    const hull = [
      { x: 6, y: h * 0.22 },
      { x: w * 0.62, y: h * 0.1 },
      { x: w * 0.86, y: h * 0.24 },
      { x: w - 4, y: h / 2 },
      { x: w * 0.86, y: h * 0.76 },
      { x: w * 0.62, y: h * 0.9 },
      { x: 6, y: h * 0.78 },
    ];
    g.fillStyle(WOOD_DARK, 1).fillPoints(V(hull), true);
    const inner = hull.map((p) => ({ x: p.x + (w / 2 - p.x) * 0.1, y: p.y + (h / 2 - p.y) * 0.16 }));
    g.fillStyle(WOOD, 1).fillPoints(V(inner), true);
    g.lineStyle(2, WOOD_LIGHT, 0.55);
    for (let i = 1; i < 4; i++) g.lineBetween(w * 0.08, (h * i) / 4, w * 0.78, (h * i) / 4);
    g.lineStyle(3, WOOD_DARK, 1).strokePoints(V(inner), true);
    // Скамьи, ящик, мачта.
    g.fillStyle(WOOD_DARK, 0.9)
      .fillRect(w * 0.3, h * 0.2, 10, h * 0.6)
      .fillRect(w * 0.55, h * 0.22, 10, h * 0.56);
    g.fillStyle(0x4a3a2a, 1).fillRect(w * 0.1, h * 0.32, w * 0.14, h * 0.36);
    g.fillStyle(WOOD_DARK, 1).fillCircle(w * 0.45, h / 2, 9);
    // Фонарь у носа: тёплое пятно.
    g.fillStyle(LAMP, 0.25).fillCircle(w * 0.72, h * 0.62, 18);
    g.fillStyle(LAMP, 1).fillCircle(w * 0.72, h * 0.62, 7);
  },
  dock(g, w, h) {
    g.fillStyle(WOOD_DARK, 1).fillRect(w * 0.12, 0, w * 0.76, h);
    g.lineStyle(3, WOOD_DARK, 1);
    for (let y = 6; y < h; y += 22) {
      g.fillStyle(y % 44 ? WOOD : 0x45342a, 1).fillRect(w * 0.14, y, w * 0.72, 18);
    }
    // Руны.
    g.lineStyle(3, 0x9fd3e0, 0.45);
    for (let i = 0; i < 5; i++) {
      const y = h * 0.2 + i * h * 0.13;
      g.lineBetween(w * 0.46, y, w * 0.54, y + 14).lineBetween(w * 0.54, y, w * 0.46, y + 14);
    }
    // Сваи.
    g.fillStyle(0x15100b, 1);
    for (const [x, y] of [
      [0.08, 0.1],
      [0.92, 0.1],
      [0.08, 0.55],
      [0.92, 0.55],
      [0.08, 0.95],
      [0.92, 0.95],
    ])
      g.fillCircle(w * (x ?? 0), h * (y ?? 0), 13);
    g.fillStyle(LAMP, 0.3).fillCircle(w * 0.9, h * 0.93, 22);
    g.fillStyle(LAMP, 1).fillCircle(w * 0.9, h * 0.93, 8);
  },
  island(g, w, h) {
    const cx = w / 2;
    const cy = h / 2;
    const blob = (r: number, k: number) =>
      Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        const rr = r * (1 + k * (Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 7 + 2) * 0.3 + Math.sin(a * 13) * 0.2));
        return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr };
      });
    g.fillStyle(0x9fd3e0, 0.08).fillPoints(V(blob(w * 0.47, 0.05)), true);
    g.fillStyle(0x3d3d33, 1).fillPoints(V(blob(w * 0.43, 0.05)), true);
    g.fillStyle(0x1d2a25, 1).fillPoints(V(blob(w * 0.4, 0.06)), true);
    g.fillStyle(0x15201c, 1).fillPoints(V(blob(w * 0.28, 0.1)), true);
    // Деревня: домики и огни (к югу — причал).
    const houses = [
      [0.42, 0.62],
      [0.5, 0.66],
      [0.58, 0.61],
      [0.46, 0.55],
      [0.55, 0.54],
      [0.37, 0.57],
      [0.63, 0.67],
      [0.5, 0.48],
    ];
    for (const [x, y] of houses) {
      g.fillStyle(0x0d0907, 1).fillRect(w * (x ?? 0) - 26, h * (y ?? 0) - 20, 52, 40);
      g.fillStyle(0x2a1d14, 1).fillRect(w * (x ?? 0) - 22, h * (y ?? 0) - 16, 44, 32);
      g.fillStyle(LAMP, 0.18).fillCircle(w * (x ?? 0) + 10, h * (y ?? 0) + 6, 26);
      g.fillStyle(LAMP, 0.95).fillRect(w * (x ?? 0) + 6, h * (y ?? 0) + 2, 8, 8);
    }
  },
  rock(g, w, h) {
    const cx = w / 2;
    const cy = h / 2;
    const pts = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * Math.PI * 2;
      const r = w * 0.42 * (0.78 + 0.22 * Math.abs(Math.sin(i * 2.3)));
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
    g.fillStyle(0x10171a, 1).fillPoints(V(pts), true);
    g.fillStyle(0x27343a, 1).fillPoints(V(pts.map((p) => ({ x: p.x + (cx - p.x) * 0.15 - 6, y: p.y + (cy - p.y) * 0.15 - 8 }))), true);
    g.fillStyle(0x3d4d52, 1).fillPoints(V(pts.map((p) => ({ x: p.x + (cx - p.x) * 0.5 - 14, y: p.y + (cy - p.y) * 0.5 - 16 }))), true);
  },
  wreck(g, w, h) {
    const plank = (x: number, y: number, len: number, ang: number) => {
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      g.lineStyle(26, WOOD_DARK, 1).lineBetween(x, y, x + dx, y + dy);
      g.lineStyle(18, 0x3a2b1f, 1).lineBetween(x, y, x + dx, y + dy);
    };
    plank(w * 0.15, h * 0.3, w * 0.7, 0.25);
    plank(w * 0.2, h * 0.65, w * 0.55, -0.35);
    plank(w * 0.5, h * 0.12, w * 0.4, 1.4);
    g.fillStyle(0x15100b, 1).fillCircle(w * 0.62, h * 0.55, 18);
  },
  float(g, w, h) {
    const r = Math.min(w, h) / 2 - 2;
    g.fillStyle(0xffffff, 1).fillCircle(w / 2, h / 2, r);
    g.fillStyle(0xd8342c, 1)
      .slice(w / 2, h / 2, r, Math.PI, 0, false)
      .fillPath();
    g.lineStyle(2, 0x111111, 1).strokeCircle(w / 2, h / 2, r);
  },
  finding(g, w, h) {
    // Бутылка с запиской, нос вправо.
    g.fillStyle(0x6fa58c, 0.85).fillRoundedRect(w * 0.12, h * 0.3, w * 0.56, h * 0.4, 10);
    g.fillStyle(0x6fa58c, 0.85).fillRect(w * 0.66, h * 0.42, w * 0.2, h * 0.16);
    g.fillStyle(0x7a5a3a, 1).fillRect(w * 0.84, h * 0.4, w * 0.08, h * 0.2);
    g.fillStyle(0xe8dcc0, 1).fillRect(w * 0.22, h * 0.4, w * 0.36, h * 0.2);
    g.fillStyle(0xffffff, 0.6).fillRect(w * 0.16, h * 0.33, w * 0.4, 3);
  },
  tentacle(g, w, h) {
    // Вертикальное щупальце: основание внизу, сужается кверху.
    const pts: { x: number; y: number }[] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = h - t * h;
      const half = (w * 0.45 * (1 - t) ** 0.8 + 3) * 1;
      const sway = Math.sin(t * 5) * w * 0.12 * t;
      pts.push({ x: w / 2 + sway - half, y });
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const y = h - t * h;
      const half = w * 0.45 * (1 - t) ** 0.8 + 3;
      const sway = Math.sin(t * 5) * w * 0.12 * t;
      pts.push({ x: w / 2 + sway + half, y });
    }
    g.fillStyle(0x140f18, 1).fillPoints(V(pts), true);
    g.fillStyle(0x3a2f45, 0.9);
    for (let i = 2; i < steps - 3; i += 2) {
      const t = i / steps;
      g.fillCircle(w / 2 + Math.sin(t * 5) * w * 0.12 * t + w * 0.12 * (1 - t), h - t * h, 5 * (1 - t) + 2);
    }
  },
};

/**
 * Во сколько раз текстура заглушки крупнее своего размера в спецификации: при зуме к воде и на экранах высокой
 * плотности она показывается в 2–3 раза крупнее — без запаса края «пиксельные». Размер в мире от этого не меняется:
 * сцены масштабируют картинку по worldSize (или заданному размеру), а не по размеру текстуры.
 */
const PLACEHOLDER_RES = 3;
const PLACEHOLDER_MAX = 2048;

export function drawPlaceholder(scene: Phaser.Scene, id: string, spec: PlaceholderSpec & { style: PlaceholderStyle }): void {
  const k = Math.min(PLACEHOLDER_RES, PLACEHOLDER_MAX / Math.max(spec.width, spec.height));
  const g = scene.make.graphics({}, false).setScale(k);
  DRAWERS[spec.style](g, spec.width, spec.height);
  g.generateTexture(id, Math.round(spec.width * k), Math.round(spec.height * k)).destroy();
}
