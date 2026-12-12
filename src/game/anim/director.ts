import type { Emitter } from '@core/events';
import type { GameEvents } from '@core/gameEvents';
import type { StrokeGrade } from '@core/reel/scoring';
import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import type { CameraRig } from './cameraRig';
import { type AnimConfig, pick } from './config';

/** dot — капля для брызг; ring — круг на воде; soft — мягкое пятно (свечение, тень, карта следа), без жёсткого края. */
export const FX_TEXTURES = { dot: 'fx.dot', ring: 'fx.ring', soft: 'fx.soft' } as const;
/** Размер мягкого пятна, px (масштаб пятна радиуса r = 2r / FX_SOFT_SIZE). */
export const FX_SOFT_SIZE = 128;
/**
 * Радиус кольца в текстуре, px. Текстура 512×512 — с запасом: круги на воде показываются крупнее, чем нарисованы,
 * и при меньшей текстуре края «пиксельные». Масштаб кольца радиуса r в мире = r / FX_RING_RADIUS.
 */
export const FX_RING_RADIUS = 256;

/** Текстуры эффектов рисуются кодом (не ассеты): точка для брызг и кольцо для кругов на воде. */
export function ensureFxTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(FX_TEXTURES.dot)) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff, 1).fillCircle(8, 8, 8);
    g.generateTexture(FX_TEXTURES.dot, 16, 16).destroy();
  }
  if (!scene.textures.exists(FX_TEXTURES.soft)) {
    const tex = scene.textures.createCanvas(FX_TEXTURES.soft, FX_SOFT_SIZE, FX_SOFT_SIZE);
    if (tex) {
      const ctx = tex.getContext();
      const c = FX_SOFT_SIZE / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c);
      // Колокол: плавно гаснет к краю, без излома (иначе на склонах вала и у свечения видна «ступенька»).
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const a = Math.exp(-u * u * 3.2) * (1 - u * u);
        g.addColorStop(u, `rgba(255,255,255,${a.toFixed(4)})`);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FX_SOFT_SIZE, FX_SOFT_SIZE);
      tex.refresh();
    }
  }
  if (!scene.textures.exists(FX_TEXTURES.ring)) {
    const g = scene.make.graphics({}, false);
    // Пропорции прежнего кольца 128 px (линия 4, радиус 60), увеличенные в 4 раза.
    g.lineStyle(16, 0xffffff, 1).strokeCircle(FX_RING_RADIUS, FX_RING_RADIUS, FX_RING_RADIUS - 16);
    g.generateTexture(FX_TEXTURES.ring, FX_RING_RADIUS * 2, FX_RING_RADIUS * 2).destroy();
  }
}

/**
 * Режиссёр анимаций: подписывается на события модели и запускает эффекты (камера, частицы, твины).
 * Правила игры анимаций не ждут: эффекты только «показывают» уже случившееся.
 * Новая анимация = обработчик события здесь + параметры в config.ts (скилл add-animation).
 * timeScale — замедление для отладки (влияет на твины, частицы и эффекты камеры).
 */
export class AnimationDirector {
  private readonly offs: (() => void)[] = [];
  private timeScale = 1;
  /** Цвет последнего штриха (для тряски удара). */
  private lastGrade: StrokeGrade | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    events: Emitter<GameEvents>,
    private readonly rig: CameraRig,
    private readonly cfg: () => AnimConfig,
    /** Где «фокус» действия (место заброса / рыба) в мировых координатах. */
    private readonly focus: () => { x: number; y: number },
  ) {
    ensureFxTextures(scene);
    this.offs.push(
      events.on('fish:hit', (e) => {
        this.impact(e.strength, this.lastGrade);
        this.lastGrade = null;
      }),
      // reel:stroke приходит раньше fish:hit — запоминаем цвет штриха для тряски.
      events.on('reel:stroke', (e) => {
        this.lastGrade = e.grade;
        if (e.grade === 'miss') this.miss();
      }),
      // Промах: рыба набирается сил — вода у неё вскипает (без тряски и вспышки, чтобы не путать с ударом).
      events.on('fish:recovered', () => {
        const f = this.focus();
        this.splash(f.x, f.y, 0.7);
      }),
      // Крючок лёгкий: несколько капель; волны вокруг лески рисует CastView.
      events.on('cast:landed', (e) => this.drops(e.x, e.y, this.cfg().cast.landDrops)),
      events.on('fish:bite', () => this.zoomToWater()),
      events.on('fish:caught', () => this.zoomBack()),
      events.on('fish:escaped', () => this.zoomBack()),
      events.on('night:started', () => this.scene.cameras.main.fadeIn(this.ms(this.cfg().night.fadeInMs))),
      // Отпустил рыбу — она уходит в воду там, где шёл бой.
      events.on('loot:released', () => {
        const f = this.focus();
        this.splash(f.x, f.y, this.cfg().splash.releaseStrength);
      }),
      // Вернулся к причалу — ночь мягко гаснет под окном итогов (тьма — своя анимация, darkness:taken).
      events.on('night:ended', (e) => {
        if (e.reason === 'returned') this.scene.cameras.main.fade(this.ms(this.cfg().night.returnFadeMs), 0, 0, 0);
      }),
      // Щупальца поднимаются (сцена), затем экран темнеет.
      events.on('darkness:taken', () =>
        this.scene.time.delayedCall(this.cfg().night.lostFadeDelayMs, () =>
          this.scene.cameras.main.fade(this.ms(this.cfg().night.lanternOutFadeMs), 0, 0, 0),
        ),
      ),
    );
  }

  get currentTimeScale(): number {
    return this.timeScale;
  }

  setTimeScale(s: number): void {
    this.timeScale = s;
    this.scene.tweens.timeScale = s;
    this.scene.time.timeScale = s;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }

  /** Длительность эффекта камеры с учётом замедления (эффекты камеры не подчиняются timeScale сцены). */
  private ms(v: number): number {
    return v / Math.max(0.01, this.timeScale);
  }

  /**
   * Удар по рыбе: сила 0..1 определяет тряску, вспышку, толчок зума и всплеск. Тряска ещё и по цвету штриха:
   * зелёный — полная, жёлтый — слабее, красный — без тряски (impact.shakeByGrade).
   */
  impact(strength: number, grade: StrokeGrade | null = null): void {
    const c = this.cfg().impact;
    const cam = this.rig.cam;
    const k = grade && grade !== 'miss' ? c.shakeByGrade[grade] : 1;
    if (k > 0) cam.shake(this.ms(pick(c.shakeMs, strength)), pick(c.shakeIntensity, strength) * k);
    const a = pick(c.flashAlpha, strength);
    cam.flash(this.ms(pick(c.flashMs, strength)), 255 * a, 255 * a, 255 * a);
    this.scene.tweens.add({
      targets: this.rig,
      punch: { from: pick(c.zoomPunch, strength), to: 0 },
      duration: c.zoomPunchMs,
      ease: c.zoomPunchEase,
    });
    const f = this.focus();
    this.burst(f.x, f.y, Math.round(pick(c.splashParticles, strength)), c.splashSpeed);
  }

  /** Промах: круги расходятся, без тряски и вспышки. */
  miss(): void {
    const c = this.cfg().miss;
    const f = this.focus();
    this.rings(f.x, f.y, c.rings, c.ringMs, c.ringScale, c.ringEase, 0.5);
  }

  /** Всплеск на воде. */
  splash(x: number, y: number, strength = 0.5): void {
    const c = this.cfg().splash;
    this.burst(x, y, Math.round(c.particles * (0.5 + strength)), c.speed);
    this.rings(x, y, c.rings, c.ringMs, c.ringScale, 'Sine.easeOut', 0.7);
  }

  /** Только капли, без кругов (крючок, поклёвка). */
  drops(x: number, y: number, n: number): void {
    this.burst(x, y, n, this.cfg().splash.speed);
  }

  zoomToWater(): void {
    const c = this.cfg().biteZoom;
    this.scene.tweens.add({ targets: this.rig, modeZoom: c.zoom, duration: c.inMs, ease: c.ease });
  }

  zoomBack(): void {
    const c = this.cfg().biteZoom;
    this.scene.tweens.add({ targets: this.rig, modeZoom: 1, duration: c.outMs, ease: c.ease });
  }

  private burst(x: number, y: number, count: number, speed: readonly [number, number]): void {
    const c = this.cfg().splash;
    const emitter = this.scene.add.particles(x, y, FX_TEXTURES.dot, {
      speed: { min: speed[0], max: speed[1] },
      angle: { min: 200, max: 340 },
      lifespan: c.lifespanMs,
      gravityY: c.gravityY,
      scale: { start: 0.5, end: 0.1 },
      alpha: { start: 0.9, end: 0 },
      tint: hex(TOKENS.color.contour),
      emitting: false,
    });
    emitter.timeScale = this.timeScale;
    emitter.setDepth(50);
    emitter.explode(count);
    this.scene.time.delayedCall(c.lifespanMs + 100, () => emitter.destroy());
  }

  rings(x: number, y: number, n: number, ms: number, scale: number, ease: string, alpha: number): void {
    for (let i = 0; i < n; i++) {
      const k = 64 / FX_RING_RADIUS;
      const ring = this.scene.add
        .image(x, y, FX_TEXTURES.ring)
        .setScale(0.15 * k)
        .setAlpha(alpha)
        .setDepth(49);
      ring.setTint(hex(TOKENS.color.contour));
      this.scene.tweens.add({
        targets: ring,
        scale: scale * (1 - i * 0.25) * 0.5 * k,
        alpha: 0,
        duration: ms,
        delay: i * (ms / 3),
        ease,
        onComplete: () => ring.destroy(),
      });
    }
  }
}
