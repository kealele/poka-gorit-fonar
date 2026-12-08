import type * as Phaser from 'phaser';
import { worldScale } from '../display';

/**
 * Камера сцены: итоговый зум = масштаб экрана × зум режима (например, к воде при поклёвке) × «толчок» удара.
 * Анимации меняют modeZoom и punch твинами — масштаб экрана при этом не теряется при повороте/ресайзе.
 */
export class CameraRig {
  modeZoom = 1;
  punch = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly cam: Phaser.Cameras.Scene2D.Camera = scene.cameras.main,
  ) {}

  /** Вызывать каждый кадр (scene.update). */
  apply(): void {
    this.cam.setZoom(worldScale(this.scene) * this.modeZoom * (1 + this.punch));
  }
}
