import { fitPath } from '@core/gesture/contour';
import type { Point, Rect } from '@core/gesture/types';
import type { GameModel } from '@core/model/game';
import type { StrokeGrade } from '@core/reel/scoring';
import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import { type AnimConfig, pick } from '../anim/config';
import { DEPTH } from './boatView';

const GRADE_COLOR: Record<StrokeGrade, string> = {
  green: TOKENS.color.strokeGreen,
  yellow: TOKENS.color.strokeYellow,
  red: TOKENS.color.strokeRed,
  miss: TOKENS.color.neutral,
};

/**
 * Вываживание (game-concept 7, 13 «Отрисовка», «Импакт», «Итог боя»):
 *  - фигура появляется на воде — контур «рисуется водой» (светлая линия с бликами и брызгами на «пишущем» конце),
 *    белая точка — подсказка, откуда удобно начать;
 *  - штрих игрока рисуется сразу, без задержки; после отпускания окрашивается по результату и тает;
 *  - под водой — тёмный силуэт рыбы: чем меньше HP, тем слабее бьётся; к концу времени тянет к краю и уходит;
 *  - удар: рывок силуэта, всплеск, тряска/вспышка (режиссёр); промах читается иначе — круги, штрих сереет;
 *  - поимка — рыба выпрыгивает из воды; срыв — силуэт уходит в глубину.
 * Координаты — мировые; контур вписан в прямоугольник в центре кадра вываживания.
 */
export class ReelView {
  private readonly contourG: Phaser.GameObjects.Graphics;
  private readonly strokeG: Phaser.GameObjects.Graphics;
  private readonly startDot: Phaser.GameObjects.Arc;
  private readonly writer: Phaser.GameObjects.Particles.ParticleEmitter;
  private fish: Phaser.GameObjects.Image | null = null;
  private fishBase = { x: 0, y: 0, scale: 1 };
  private center = { x: 0, y: 0 };
  /** Центр боя в мире (камера смотрит сюда). */
  active = false;
  contour: Point[] = [];
  private reveal = 1;
  private live: readonly Point[] = [];
  private t = 0;
  private jerk = 0;
  private readonly strokeGlow: Phaser.Filters.Glow | null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly model: GameModel,
    private readonly cfg: () => AnimConfig,
  ) {
    this.contourG = scene.add.graphics().setDepth(DEPTH.reel);
    this.strokeG = scene.add.graphics().setDepth(DEPTH.reel + 1);
    // Свечение — фильтром (WebGL): линии рисуются сплошными, без «полос» на стыках полупрозрачных сегментов.
    const gc = cfg().reel;
    this.contourG.enableFilters().filters?.internal.addGlow(hex(TOKENS.color.contour), gc.glowStrength, 0, 1, false, 0.1, gc.glowDistance);
    this.strokeGlow =
      this.strokeG
        .enableFilters()
        .filters?.internal.addGlow(hex(TOKENS.color.strokeDrawing), gc.glowStrength * 0.7, 0, 1, false, 0.1, gc.glowDistance) ?? null;
    this.startDot = scene.add
      .circle(0, 0, 9, 0xffffff, 1)
      .setDepth(DEPTH.reel + 2)
      .setVisible(false);
    this.writer = scene.add.particles(0, 0, 'fx.dot', {
      emitting: false,
      lifespan: { min: 250, max: 520 },
      speed: { min: 20, max: 90 },
      scale: { start: 0.35, end: 0.05 },
      alpha: { start: 0.9, end: 0 },
      tint: hex(TOKENS.color.contour),
    });
    this.writer.setDepth(DEPTH.reel + 0.5);
    const ev = model.events;
    this.offs.push(
      ev.on('fish:bite', (e) => this.begin(e.fishId, e.x, e.y)),
      ev.on('reel:figure', () => this.showFigure()),
      ev.on('reel:stroke', (e) => this.colorStroke(e.grade)),
      ev.on('fish:hit', (e) => this.hit(e.strength)),
      ev.on('fish:caught', () => this.caught()),
      ev.on('fish:escaped', () => this.escaped()),
      ev.on('night:started', () => this.clear()),
      ev.on('night:ended', () => this.clear()),
    );
  }

  /** Центр кадра боя: между лодкой и поплавком, ближе к поплавку (лодка видна у верхнего края, как в макете). */
  get focus(): { x: number; y: number } {
    return this.center;
  }

  /** Где сейчас рыба (для лески и импакта). */
  get fishPos(): { x: number; y: number } | null {
    return this.fish ? { x: this.fish.x, y: this.fish.y } : null;
  }

  private begin(fishId: string, x: number, y: number): void {
    const b = this.model.sea.boat;
    const c = this.cfg().reel;
    this.center = { x: b.x + (x - b.x) * c.focusK, y: b.y + (y - b.y) * c.focusK + c.focusDown };
    this.active = true;
    this.fish?.destroy();
    const fish = this.model.content.fish.find((f) => f.id === fishId);
    const key = fish?.image ?? '';
    if (this.scene.textures.exists(key)) {
      const img = this.scene.add
        .image(x, y, key)
        .setDepth(DEPTH.spots + 0.5)
        .setTint(hex(TOKENS.color.darkness))
        .setAlpha(0);
      const size = c.fishSize * (fish?.stats?.rarity === 'legendary' ? 1.35 : fish?.stats?.rarity === 'rare' ? 1.15 : 1);
      const s = size / Math.max(img.width, img.height);
      img.setScale(s * 0.6);
      this.fishBase = { x: this.center.x, y: this.center.y + c.fishBelow, scale: s };
      this.scene.tweens.add({
        targets: img,
        alpha: c.fishAlpha,
        scale: s,
        x: this.fishBase.x,
        y: this.fishBase.y,
        duration: 700,
        ease: 'Sine.easeOut',
      });
      this.fish = img;
    }
  }

  /** Прямоугольник фигуры: в центре кадра, под размер экрана после зума к воде. */
  figureRect(): Rect {
    const c = this.cfg();
    // Зум к воде может ещё идти — берём итоговый кадр: высота = 900 / зум режима, ширина — по пропорции экрана.
    const viewH = 900 / c.biteZoom.zoom;
    const viewW = viewH * (this.scene.scale.width / this.scene.scale.height);
    const h = viewH * c.reel.figureHeightK;
    const w = Math.min(viewW * c.reel.figureWidthK, h * 2.2);
    return { x: this.center.x - w / 2, y: this.center.y - h / 2, width: w, height: h };
  }

  private showFigure(): void {
    const f = this.model.sea.fight;
    if (!f) return;
    this.contour = fitPath(f.figure.path, this.figureRect(), 0.04);
    this.live = [];
    this.reveal = 0;
    this.scene.tweens.killTweensOf(this.contourG);
    this.contourG.setAlpha(1);
    this.scene.tweens.add({ targets: this, reveal: 1, duration: this.cfg().reel.revealMs, ease: 'Sine.easeInOut' });
    const p0 = this.contour[0];
    if (p0) {
      this.startDot.setPosition(p0.x, p0.y).setVisible(true).setScale(0);
      this.scene.tweens.add({
        targets: this.startDot,
        scale: 1,
        duration: 260,
        delay: this.cfg().reel.revealMs * 0.6,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Штрих игрока во время рисования — рисуется сразу (вызывается из захвата ввода). */
  setLive(points: readonly Point[]): void {
    this.live = points;
    this.scene.tweens.killTweensOf(this.strokeG);
    this.strokeG.setAlpha(1);
    this.drawStroke(TOKENS.color.strokeDrawing);
    this.startDot.setVisible(false);
  }

  private drawStroke(color: string): void {
    const g = this.strokeG;
    g.clear();
    const pts = this.live;
    if (pts.length < 2) return;
    const w = this.cfg().reel.strokeWidth;
    if (this.strokeGlow) this.strokeGlow.color = hex(color);
    g.lineStyle(w, hex(color), 1);
    this.path(g, pts);
  }

  private path(g: Phaser.GameObjects.Graphics, pts: readonly Point[]): void {
    g.beginPath();
    g.moveTo(pts[0]?.x ?? 0, pts[0]?.y ?? 0);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]?.x ?? 0, pts[i]?.y ?? 0);
    g.strokePath();
  }

  private colorStroke(grade: StrokeGrade): void {
    this.drawStroke(GRADE_COLOR[grade]);
    const c = this.cfg().reel;
    this.scene.tweens.killTweensOf(this.strokeG);
    this.strokeG.setAlpha(grade === 'miss' ? 0.5 : 1);
    this.scene.tweens.add({ targets: this.strokeG, alpha: 0, delay: c.strokeHoldMs, duration: c.strokeFadeMs, ease: 'Quad.easeIn' });
    if (grade === 'miss') this.scene.events.emit('fx:ring', this.center.x, this.center.y, 0.6);
  }

  private hit(strength: number): void {
    const c = this.cfg().reel;
    this.jerk = pick(c.fishJerk, strength);
    this.scene.tweens.add({ targets: this, jerk: 0, duration: c.fishJerkMs, ease: 'Quad.easeOut' });
    const p = this.fishPos ?? this.center;
    this.scene.events.emit('fx:splash', p.x, p.y, Math.round(8 + 20 * strength));
  }

  private caught(): void {
    const f = this.fish;
    this.clearFigure();
    this.active = false;
    if (!f) return;
    const c = this.cfg().reel;
    this.fish = null;
    // Рыба выходит из воды: становится видна, подпрыгивает, переворачивается — и уходит под окно улова.
    f.clearTint().setDepth(DEPTH.reel + 3);
    this.scene.events.emit('fx:splash', f.x, f.y, 34);
    const s = f.scaleX;
    this.scene.tweens.chain({
      targets: f,
      tweens: [
        { alpha: 1, scale: s * 1.25, y: f.y - c.leapPx, rotation: -0.5, duration: c.leapMs * 0.55, ease: 'Quad.easeOut' },
        { scale: s * 1.1, y: f.y - c.leapPx * 0.6, rotation: 0.25, alpha: 0, duration: c.leapMs * 0.45, ease: 'Quad.easeIn' },
      ],
      onComplete: () => f.destroy(),
    });
  }

  private escaped(): void {
    const f = this.fish;
    this.clearFigure();
    this.active = false;
    if (!f) return;
    this.fish = null;
    const b = this.model.sea.boat;
    const ax = f.x + (f.x - b.x) * 0.8;
    const ay = f.y + (f.y - b.y) * 0.8;
    this.scene.tweens.add({
      targets: f,
      x: ax,
      y: ay,
      alpha: 0,
      scale: f.scaleX * 0.7,
      duration: 900,
      ease: 'Quad.easeIn',
      onComplete: () => f.destroy(),
    });
  }

  private clearFigure(): void {
    this.contour = [];
    this.live = [];
    this.startDot.setVisible(false);
    this.scene.tweens.add({ targets: this.contourG, alpha: 0, duration: 250, onComplete: () => this.contourG.clear() });
  }

  private clear(): void {
    this.clearFigure();
    this.strokeG.clear();
    this.fish?.destroy();
    this.fish = null;
    this.active = false;
  }

  update(dtMs: number): void {
    this.t += dtMs / 1000;
    this.drawContour();
    const f = this.fish;
    const fight = this.model.sea.fight;
    if (!f || !fight) return;
    const c = this.cfg().reel;
    const hp = fight.hpFraction;
    const time = fight.timeFraction;
    // Бьётся тем сильнее, чем больше HP; к концу времени тянет прочь от лодки, последние секунды уходит.
    const amp = c.thrashAmp * (0.25 + 0.75 * hp);
    const leaveK = fight.leftMs < c.leaveLastMs ? 1 - fight.leftMs / c.leaveLastMs : 0;
    const b = this.model.sea.boat;
    const away = { x: this.fishBase.x - b.x, y: this.fishBase.y - b.y };
    const al = Math.hypot(away.x, away.y) || 1;
    const pull = c.pullPx * (1 - time) + c.leavePx * leaveK;
    const wobX = Math.sin(this.t * (2 + 3 * hp)) * amp + Math.sin(this.t * 7.3) * amp * 0.3;
    const wobY = Math.cos(this.t * (1.6 + 2.4 * hp)) * amp * 0.6;
    f.setPosition(this.fishBase.x + (away.x / al) * pull + wobX + this.jerk * 18, this.fishBase.y + (away.y / al) * pull + wobY);
    f.setRotation(Math.sin(this.t * (3 + 4 * hp)) * 0.12 * (0.3 + hp) + this.jerk * 0.3);
    f.setScale(this.fishBase.scale * (1 + this.jerk * 0.12), this.fishBase.scale * (1 - this.jerk * 0.08));
    f.setAlpha(c.fishAlpha * (1 - leaveK * 0.7));
  }

  /** Контур «водой»: широкое мягкое свечение + светлая линия с бегущими бликами; проявляется вдоль пути. */
  private drawContour(): void {
    const g = this.contourG;
    const pts = this.contour;
    if (pts.length < 2) return;
    const c = this.cfg().reel;
    const n = Math.max(2, Math.floor(pts.length * this.reveal));
    const shown = pts.slice(0, n);
    g.clear();
    const col = hex(TOKENS.color.contour);
    // «Рисуется водой»: линия чуть колышется и мерцает (только вид — оценка идёт по точному контуру).
    const wob = c.contourWobble;
    const wavy = shown.map((p, i) => ({
      x: p.x + Math.sin(this.t * 2.1 + i * 0.17) * wob,
      y: p.y + Math.cos(this.t * 1.7 + i * 0.13) * wob,
    }));
    g.setAlpha(0.75 + 0.2 * Math.sin(this.t * 3.1));
    g.lineStyle(c.contourWidth, col, 1);
    this.path(g, wavy);
    // Бегущие блики «воды» вдоль контура.
    for (let k = 0; k < 3; k++) {
      const idx = Math.floor((((this.t * 0.35 + k / 3) % 1) * (shown.length - 1)) | 0);
      const p = wavy[idx];
      if (p) g.fillStyle(0xffffff, 1).fillCircle(p.x, p.y, c.contourWidth * 0.5);
    }
    // Брызги на «пишущем» конце, пока контур проявляется.
    if (this.reveal < 1) {
      const head = shown[shown.length - 1];
      if (head && Math.random() < 0.7) this.writer.emitParticleAt(head.x, head.y, 1);
    }
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.contourG.destroy();
    this.strokeG.destroy();
    this.startDot.destroy();
    this.writer.destroy();
    this.fish?.destroy();
  }
}
