import type { Boat } from '@core/boat/boat';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry } from '../../assets/registry';
import { type AnimConfig, pick } from '../anim/config';
import { FX_SOFT_SIZE, FX_TEXTURES } from '../anim/director';
import { makeVisual } from './visual';
import { WakeView } from './wakeView';

export const DEPTH = {
  water: 0,
  specks: 4,
  hazards: 10,
  island: 12,
  dock: 13,
  findings: 14,
  spots: 15,
  wake: 18,
  line: 19,
  shadow: 19.5,
  boat: 20,
  fx: 50,
  light: 80,
  reel: 90,
} as const;

/**
 * Лодка на воде (game-concept 13, «Лодка»): поворот носом по курсу (из модели), покачивание на волнах,
 * крен в поворотах, тень, след на воде (WakeView) и брызги у носа по скорости, сжатие и брызги при упоре.
 * Картинка — 'world.boat' из реестра (вид строго сверху, нос — по facing).
 */
export class BoatView {
  readonly sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly wake: WakeView;
  private readonly spray: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly baseScale: number;
  private readonly facing: number;
  private readonly length: number;
  private t = 0;
  /** Сжатие от упора 0..1 (твин). */
  squash = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
  ) {
    const e = assetEntry('world.boat');
    this.facing = ((e?.kind === 'image' ? e.facing : 0) ?? 0) * (Math.PI / 180);
    this.sprite = makeVisual(scene, 'world.boat', 0, 0).setDepth(DEPTH.boat);
    const size = e?.kind === 'image' && e.worldSize ? e.worldSize : this.sprite.width;
    this.baseScale = size / Math.max(this.sprite.width, this.sprite.height);
    this.length = size;
    // Тень — мягкое пятно (без жёсткого края), вытянутое по корпусу.
    this.shadow = scene.add.image(0, 0, FX_TEXTURES.soft).setTint(0x000000).setAlpha(0.55).setDepth(DEPTH.shadow);
    const foam = hex(TOKENS.color.foam);
    this.wake = new WakeView(scene, cfg, size);
    this.spray = scene.add.particles(0, 0, FX_TEXTURES.dot, {
      emitting: false,
      lifespan: { min: 280, max: 520 },
      scale: { start: 0.45, end: 0.1 },
      alpha: { start: 0.8, end: 0 },
      speed: { min: 60, max: 140 },
      tint: foam,
    });
    this.spray.setDepth(DEPTH.wake + 0.5);
  }

  update(boat: Boat, dtMs: number, timeScale: number): void {
    const c = this.cfg().boat;
    const dt = (dtMs * timeScale) / 1000;
    this.t += dt;
    // Покачивания и качки на зыби нет (решение автора 2026-12-11: картинка искажалась). Форма лодки меняется только
    // при упоре (squash) и, если включён, при крене в повороте (rollFromTurn, по умолчанию 0).
    const roll = Math.min(0.25, Math.abs(boat.turnSpeed) * c.rollFromTurn);
    const sq = this.squash;
    const s = this.baseScale;
    this.sprite.setPosition(boat.x, boat.y);
    this.sprite.setRotation(boat.heading - this.facing);
    this.sprite.setScale(s * (1 - sq * 0.5), s * (1 - roll + sq));
    // Тень сдвинута «под» лодку и вытянута по корпусу.
    const shadowScale = (this.length * 2) / FX_SOFT_SIZE;
    this.shadow.setPosition(boat.x + 6, boat.y + 10).setRotation(boat.heading);
    this.shadow.setScale(shadowScale * 0.62, shadowScale * 0.36);

    // След — разводы за кормой и каёмка воды у корпуса, как в Don't Starve (WakeView). Брызг при ходе нет.
    this.wake.update(boat, dtMs, timeScale);
    this.spray.timeScale = timeScale;
  }

  /** Упор в препятствие: сжатие и брызги в точке удара. */
  bump(x: number, y: number, nx: number, ny: number, strength: number): void {
    const c = this.cfg().boat;
    this.scene.tweens.killTweensOf(this);
    this.squash = pick(c.bumpSquash, strength);
    this.scene.tweens.add({ targets: this, squash: 0, duration: c.bumpMs, ease: 'Back.easeOut' });
    // Брызги летят от препятствия (вдоль нормали к лодке) и в стороны.
    const deg = Phaser.Math.RadToDeg(Math.atan2(ny, nx));
    this.spray.setEmitterAngle({ min: deg - 70, max: deg + 70 });
    this.spray.setParticleLifespan({ min: 300, max: 700 });
    this.spray.emitParticleAt(x, y, Math.round(6 + 18 * strength));
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.spray.destroy();
    this.wake.destroy();
  }
}
