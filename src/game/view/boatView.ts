import type { Boat } from '@core/boat/boat';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry } from '../../assets/registry';
import { type AnimConfig, pick } from '../anim/config';
import { FX_TEXTURES } from '../anim/director';
import { makeVisual } from './visual';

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
 * крен в поворотах, тень, след за кормой и брызги у носа по скорости, сжатие и брызги при упоре.
 * Картинка — 'world.boat' из реестра (вид строго сверху, нос — по facing).
 */
export class BoatView {
  readonly sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly wake: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly spray: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly baseScale: number;
  private readonly facing: number;
  private readonly length: number;
  private t = 0;
  private wakeAcc = 0;
  private sprayAcc = 0;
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
    this.shadow = scene.add.image(0, 0, FX_TEXTURES.dot).setTint(0x000000).setAlpha(0.35).setDepth(DEPTH.shadow);
    const foam = hex(TOKENS.color.foam);
    this.wake = scene.add.particles(0, 0, FX_TEXTURES.dot, {
      emitting: false,
      lifespan: { min: 1000, max: 1700 },
      scale: { start: 0.6, end: 2.4 },
      alpha: { start: 0.22, end: 0 },
      speed: { min: 4, max: 22 },
      tint: foam,
    });
    this.wake.setDepth(DEPTH.wake);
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

  /** Точка за кормой / у носа в мире. */
  private along(boat: Boat, k: number, side = 0): { x: number; y: number } {
    const cx = Math.cos(boat.heading);
    const sy = Math.sin(boat.heading);
    return { x: boat.x + cx * this.length * k - sy * side, y: boat.y + sy * this.length * k + cx * side };
  }

  update(boat: Boat, dtMs: number, timeScale: number): void {
    const c = this.cfg().boat;
    const dt = (dtMs * timeScale) / 1000;
    this.t += dt;
    const bob = Math.sin(this.t * Math.PI * 2 * c.bobHz);
    const bob2 = Math.sin(this.t * Math.PI * 2 * c.bobHz * 0.77 + 1.3);
    const roll = Math.min(0.25, Math.abs(boat.turnSpeed) * c.rollFromTurn);
    const sq = this.squash;
    const s = this.baseScale;
    this.sprite.setPosition(boat.x, boat.y);
    this.sprite.setRotation(boat.heading - this.facing + bob2 * 0.02);
    this.sprite.setScale(s * (1 + c.bobAmp * bob - sq * 0.5), s * (1 - c.bobAmp * 0.6 * bob2 - roll + sq));
    // Тень сдвинута «под» лодку и вытянута по корпусу.
    const shadowScale = this.length / 16;
    this.shadow.setPosition(boat.x + 6, boat.y + 10).setRotation(boat.heading);
    this.shadow.setScale(shadowScale * 0.55 * (1 - c.bobAmp * bob), shadowScale * 0.24);

    // След и брызги — по скорости.
    const v = boat.speedFraction;
    this.wakeAcc += c.wakeRate * v * dt;
    while (this.wakeAcc >= 1) {
      this.wakeAcc -= 1;
      const p = this.along(boat, -0.48, (Math.random() - 0.5) * this.length * 0.18);
      this.wake.setParticleLifespan({ min: c.wakeLifeMs * 0.6, max: c.wakeLifeMs });
      this.wake.emitParticleAt(p.x, p.y, 1);
    }
    this.sprayAcc += c.sprayRate * Math.max(0, v - 0.25) * dt;
    while (this.sprayAcc >= 1) {
      this.sprayAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const p = this.along(boat, 0.42, side * this.length * 0.12);
      const deg = Phaser.Math.RadToDeg(boat.heading + side * (Math.PI / 2 + 0.5));
      this.spray.setEmitterAngle({ min: deg - 18, max: deg + 18 });
      this.spray.setParticleLifespan({ min: c.sprayLifeMs * 0.5, max: c.sprayLifeMs });
      this.spray.emitParticleAt(p.x, p.y, 1);
    }
    this.wake.timeScale = timeScale;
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
    this.wake.destroy();
    this.spray.destroy();
  }
}
