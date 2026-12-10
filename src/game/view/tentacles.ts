import type * as Phaser from 'phaser';
import type { AnimConfig } from '../anim/config';
import { DEPTH } from './boatView';
import { makeVisual } from './visual';

/**
 * Щупальца (game-concept 5.4, 13 «Фонарь и тьма»): когда «шанс успеть» кончился, вокруг лодки из воды
 * поднимаются щупальца, раскачиваются и смыкаются над ней; затем экран темнеет (режиссёр) и показываются итоги.
 * Картинка — 'world.tentacle' (основание внизу); пока заглушка кодом.
 */
export class Tentacles {
  private list: { img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; base: number; phase: number }[] = [];
  private t = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
  ) {}

  rise(x: number, y: number): void {
    this.clear();
    const c = this.cfg().tentacles;
    for (let i = 0; i < c.count; i++) {
      const a = (i / c.count) * Math.PI * 2 + Math.random() * 0.4;
      const r = c.radius * (0.85 + Math.random() * 0.3);
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      const img = makeVisual(this.scene, 'world.tentacle', px, py)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.light + 1);
      // Наклон к лодке: «смыкаются» над ней.
      const base = a + Math.PI / 2 + Math.PI;
      img.setRotation(base).setScale(c.scale, 0).setAlpha(0.95);
      this.scene.tweens.add({
        targets: img,
        scaleY: c.scale * (0.8 + Math.random() * 0.4),
        duration: c.riseMs,
        delay: i * c.staggerMs,
        ease: 'Back.easeOut',
      });
      this.list.push({ img, base, phase: Math.random() * Math.PI * 2 });
      this.scene.events.emit('fx:splash', px, py, 16);
    }
  }

  update(dtMs: number): void {
    if (!this.list.length) return;
    this.t += dtMs / 1000;
    const sway = this.cfg().tentacles.sway;
    for (const tt of this.list) tt.img.setRotation(tt.base + Math.sin(this.t * 2.2 + tt.phase) * sway);
  }

  clear(): void {
    for (const tt of this.list) {
      this.scene.tweens.killTweensOf(tt.img);
      tt.img.destroy();
    }
    this.list = [];
  }
}
