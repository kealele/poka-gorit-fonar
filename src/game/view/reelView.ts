import { fitPath } from '@core/gesture/contour';
import type { Point, Rect } from '@core/gesture/types';
import type { GameModel } from '@core/model/game';
import type { StrokeGrade } from '@core/reel/scoring';
import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import { type AnimConfig, pick } from '../anim/config';
import { DEPTH } from './boatView';
import { buildLine, drawBlob, drawRough, type RoughLine, type RoughStyle } from './roughLine';

const GRADE_COLOR: Record<StrokeGrade, string> = {
  green: TOKENS.color.strokeGreen,
  yellow: TOKENS.color.strokeYellow,
  red: TOKENS.color.strokeRed,
  miss: TOKENS.color.neutral,
};

/**
 * Вываживание (game-concept 7, 13 «Отрисовка», «Импакт», «Итог боя»):
 *  - линии — как в Figma: плоская лента с рваным краем, край течёт как у подложек интерфейса (roughLine.ts);
 *  - фигура проявляется вдоль пути (брызги на «пишущем» конце), контур — белый полупрозрачный;
 *    рваное белое пятно — подсказка, откуда удобно начать, медленно «дышит»;
 *  - штрих игрока рисуется сразу, без задержки; после отпускания контур тает, штрих окрашивается по результату,
 *    держится и тает; следующая фигура проявляется чуть позже (Figma «Результат»);
 *  - рыба под водой НЕ видна (силуэт убран — решение автора 2026-12-11, reel.fishAlpha 0), но движется: чем меньше
 *    HP, тем слабее бьётся; к концу времени тянет к краю и уходит — за ней следуют леска и всплески;
 *  - удар: рывок рыбы, всплеск, тряска/вспышка (режиссёр); промах читается иначе — круги, штрих сереет;
 *  - поимка — рыба выпрыгивает из воды; срыв — уходит в глубину.
 * Координаты — мировые; контур вписан в прямоугольник в центре кадра вываживания.
 */
export class ReelView {
  private readonly contourL: LineLayer;
  private readonly strokeL: LineLayer;
  private readonly dotL: LineLayer;
  private readonly writer: Phaser.GameObjects.Particles.ParticleEmitter;
  private fish: Phaser.GameObjects.Image | null = null;
  private fishBase = { x: 0, y: 0, scale: 1 };
  private center = { x: 0, y: 0 };
  /** Центр боя в мире (камера смотрит сюда). */
  active = false;
  contour: Point[] = [];
  private reveal = 1;
  private contourLine: RoughLine | null = null;
  private strokeLine: RoughLine | null = null;
  private strokeColor: string = TOKENS.color.strokeDrawing;
  /** Точка старта: видна ли и её масштаб (появление). */
  private dot: { x: number; y: number; scale: number } | null = null;
  private seed = 0;
  private pendingFigure: Phaser.Time.TimerEvent | null = null;
  private t = 0;
  private jerk = 0;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly model: GameModel,
    private readonly cfg: () => AnimConfig,
  ) {
    this.contourL = new LineLayer(scene, DEPTH.reel);
    this.strokeL = new LineLayer(scene, DEPTH.reel + 1);
    this.dotL = new LineLayer(scene, DEPTH.reel + 2);
    this.writer = scene.add.particles(0, 0, 'fx.dot', {
      emitting: false,
      lifespan: { min: 250, max: 520 },
      speed: { min: 20, max: 90 },
      scale: { start: 0.35, end: 0.05 },
      alpha: { start: 0.9, end: 0 },
      tint: hex(TOKENS.color.figure),
    });
    this.writer.setDepth(DEPTH.reel + 0.5);
    const ev = model.events;
    this.offs.push(
      ev.on('fish:bite', (e) => this.begin(e.fishId, e.x, e.y)),
      ev.on('reel:figure', () => this.queueFigure()),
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

  /** Новая фигура: сразу (начало боя) или чуть позже, пока тает контур прошлой и держится цветной штрих. */
  private queueFigure(): void {
    this.pendingFigure?.remove();
    this.pendingFigure = null;
    if (!this.contourLine) {
      this.showFigure();
      return;
    }
    // Пока следующая фигура не видна, штрих не начинается (contour пуст — захват ввода ждёт).
    this.contour = [];
    this.pendingFigure = this.scene.time.delayedCall(this.cfg().reel.nextFigureDelayMs, () => {
      this.pendingFigure = null;
      this.showFigure();
    });
  }

  private showFigure(): void {
    const f = this.model.sea.fight;
    if (!f) return;
    const c = this.cfg().reel;
    this.contour = fitPath(f.figure.path, this.figureRect(), 0.04);
    this.contourLine = buildLine(this.contour, 2.5, true);
    this.seed = (this.seed + 7.31) % 1000;
    this.reveal = 0;
    this.scene.tweens.killTweensOf(this.contourL);
    this.contourL.alpha = 1;
    const revealMs = Math.min(c.revealMaxMs, Math.max(c.revealMinMs, (this.contourLine.length / c.revealPxPerSec) * 1000));
    this.scene.tweens.add({ targets: this, reveal: 1, duration: revealMs, ease: c.revealEase });
    const p0 = this.contour[0];
    if (p0) {
      const dot = { x: p0.x, y: p0.y, scale: 0 };
      this.dot = dot;
      this.scene.tweens.add({ targets: dot, scale: 1, duration: 320, delay: Math.min(revealMs * 0.6, 400), ease: 'Cubic.easeOut' });
    }
  }

  /** Штрих игрока во время рисования — рисуется сразу (вызывается из захвата ввода). */
  setLive(points: readonly Point[]): void {
    this.scene.tweens.killTweensOf(this.strokeL);
    this.strokeL.alpha = 1;
    this.strokeColor = TOKENS.color.strokeDrawing;
    this.strokeLine = points.length ? buildLine(points, 2.5, false) : null;
    if (points.length) this.dot = null;
  }

  private colorStroke(grade: StrokeGrade): void {
    const c = this.cfg().reel;
    this.strokeColor = GRADE_COLOR[grade];
    this.scene.tweens.killTweensOf(this.strokeL);
    this.strokeL.alpha = grade === 'miss' ? 0.5 : 1;
    this.scene.tweens.add({ targets: this.strokeL, alpha: 0, delay: c.strokeHoldMs, duration: c.strokeFadeMs, ease: 'Quad.easeIn' });
    // Как в Figma «Результат»: контур тает, остаётся штрих в цвете результата.
    this.fadeContour(c.contourFadeMs);
    if (grade === 'miss') this.scene.events.emit('fx:ring', this.center.x, this.center.y, 0.6);
  }

  private fadeContour(ms: number): void {
    this.dot = null;
    this.scene.tweens.killTweensOf(this.contourL);
    this.scene.tweens.add({
      targets: this.contourL,
      alpha: 0,
      duration: ms,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.contourLine = null;
      },
    });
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
    this.pendingFigure?.remove();
    this.pendingFigure = null;
    this.contour = [];
    this.fadeContour(250);
  }

  private clear(): void {
    this.clearFigure();
    this.strokeLine = null;
    this.fish?.destroy();
    this.fish = null;
    this.active = false;
  }

  update(dtMs: number): void {
    this.t += dtMs / 1000;
    this.drawLines();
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

  /** Линии каждый кадр: край течёт (время шума — в периодах течения подложек интерфейса). */
  private drawLines(): void {
    const c = this.cfg().reel;
    const tt = (this.t * 1000) / TOKENS.flow.periodMs;
    const style = (width: number, seed: number): RoughStyle => ({ width, amp: c.roughAmp, wave: c.roughWave, seed });
    // Контур фигуры: проявляется вдоль пути, на «пишущем» конце брызги.
    const cl = this.contourL;
    cl.begin(TOKENS.color.figure, c.contourAlpha, c.lineSoft);
    const line = this.contourLine;
    if (line && cl.alpha > 0) {
      drawRough(cl.g, line, style(c.contourWidth, this.seed), tt, this.reveal);
      if (this.reveal < 1 && Math.random() < 0.7) {
        const head = line.length * this.reveal;
        let i = 0;
        while (i < line.n - 1 && (line.s[i + 1] ?? 0) <= head) i++;
        this.writer.emitParticleAt(line.x[i] ?? 0, line.y[i] ?? 0, 1);
      }
    }
    // Штрих игрока.
    const sl = this.strokeL;
    sl.begin(this.strokeColor, 1, c.lineSoft);
    if (this.strokeLine && sl.alpha > 0) drawRough(sl.g, this.strokeLine, style(c.strokeWidth, this.seed + 211), tt);
    // Точка старта — рваное пятно, медленно «дышит».
    const dl = this.dotL;
    dl.begin(TOKENS.color.strokeDrawing, 1, c.lineSoft);
    const d = this.dot;
    if (d && d.scale > 0.01) {
      const breath = 1 + c.startDotBreath * Math.sin((this.t * 1000 * Math.PI * 2) / c.startDotBreathMs);
      const r = c.startDotRadius * d.scale * breath;
      drawBlob(dl.g, d.x, d.y, r, style(r * 2, this.seed + 97), tt);
    }
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.pendingFigure?.remove();
    this.contourL.destroy();
    this.strokeL.destroy();
    this.dotL.destroy();
    this.writer.destroy();
    this.fish?.destroy();
  }
}

/**
 * Слой линии: Graphics рисует ленту белым и непрозрачно, а фильтры слоя дают мягкий край (Blur — заодно без
 * «ступенек») и окрашивают ВСЮ линию целиком (ColorMatrix: цвет + прозрачность). Поэтому у полупрозрачного контура
 * на стыках, изломах и самопересечениях (восьмёрка, звезда) нет тёмных пятен. Без WebGL — просто заливка цветом.
 */
class LineLayer {
  readonly g: Phaser.GameObjects.Graphics;
  /** Прозрачность всей линии (твины: появление, таяние). */
  alpha = 1;
  private readonly cm: Phaser.Filters.ColorMatrix | null;
  private readonly blur: Phaser.Filters.Blur | null;
  private key = '';

  constructor(scene: Phaser.Scene, depth: number) {
    this.g = scene.add.graphics().setDepth(depth);
    const f = this.g.enableFilters().filters?.internal;
    this.blur = f?.addBlur(0, 1, 1, 1) ?? null;
    this.cm = f?.addColorMatrix() ?? null;
  }

  /** Очистить и задать цвет, прозрачность и мягкость края на этот кадр. */
  begin(color: string, alpha: number, soft: number): void {
    const g = this.g;
    if (this.blur) {
      this.blur.active = soft > 0;
      this.blur.x = soft;
      this.blur.y = soft;
    }
    g.clear();
    const a = Math.max(0, Math.min(1, alpha * this.alpha));
    g.setVisible(a > 0.001);
    const rgb = hex(color);
    // Стиль заливки — команда Graphics: после clear() задаётся заново каждый кадр.
    if (!this.cm) {
      g.fillStyle(rgb, a);
      return;
    }
    g.fillStyle(0xffffff, 1);
    const key = `${color}|${a.toFixed(3)}`;
    if (key === this.key) return;
    this.key = key;
    // Цвет — постоянный (сдвиг матрицы — в шкале 0..255), прозрачность — от формы (мягкий край) × alpha слоя.
    const r = (rgb >> 16) & 255;
    const gg = (rgb >> 8) & 255;
    const bb = rgb & 255;
    this.cm.colorMatrix.set([0, 0, 0, 0, r, 0, 0, 0, 0, gg, 0, 0, 0, 0, bb, 0, 0, 0, a, 0]);
  }

  destroy(): void {
    this.g.destroy();
  }
}
