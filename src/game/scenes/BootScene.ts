import * as Phaser from 'phaser';
import type { PlaceholderSpec } from '../../assets/manifest';
import { assetEntry, assetIds, assetUrl } from '../../assets/registry';
import { drawPlaceholder } from '../view/placeholders';
import { animKey } from '../view/visual';

export const SCENES = { boot: 'boot', sea: 'sea' } as const;

/**
 * Загрузка ассетов из реестра. Картинки без файла (не экспортированы) и с ошибкой загрузки получают
 * заглушку под тем же ID — игра работает, пока художник не дал файл. Спрайт-листы регистрируют анимации.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.boot);
  }

  preload(): void {
    for (const id of [...assetIds('image'), ...assetIds('spritesheet')]) {
      const e = assetEntry(id);
      const url = assetUrl(id);
      if (!e || !url) continue;
      if (e.kind === 'spritesheet') this.load.spritesheet(id, url, { frameWidth: e.frame.width, frameHeight: e.frame.height });
      else this.load.image(id, url);
    }
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => console.warn(`Ассет ${file.key} не загрузился`));
  }

  create(): void {
    for (const id of [...assetIds('image'), ...assetIds('spritesheet')]) {
      const e = assetEntry(id);
      if (!e || (e.kind !== 'image' && e.kind !== 'spritesheet')) continue;
      if (!this.textures.exists(id)) makePlaceholder(this, id, e.placeholder);
      else if (e.kind === 'spritesheet') {
        for (const [name, a] of Object.entries(e.anims)) {
          this.anims.create({
            key: animKey(id, name),
            frames: this.anims.generateFrameNumbers(id, { frames: [...a.frames] }),
            frameRate: a.frameRate,
            repeat: a.repeat ?? -1,
          });
        }
      }
    }
    // Тайл моря повторяется (размер — степень двойки, WebGL1 это требует).
    if (this.textures.exists('world.water')) this.textures.get('world.water').setWrap(Phaser.Textures.WrapMode.REPEAT);
    this.scene.start(SCENES.sea);
  }
}

/** Заглушка: полупрозрачный прямоугольник с крестом и «носом» справа (видно направление). */
function makePlaceholder(scene: Phaser.Scene, id: string, spec?: PlaceholderSpec): void {
  if (spec?.style) {
    drawPlaceholder(scene, id, { ...spec, style: spec.style });
    return;
  }
  const w = spec?.width ?? 128;
  const h = spec?.height ?? 128;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0x223a44, 0.85).fillRect(0, 0, w, h);
  g.lineStyle(3, 0xffffff, 0.8).strokeRect(1.5, 1.5, w - 3, h - 3);
  g.lineStyle(2, 0xffffff, 0.35).lineBetween(0, 0, w, h).lineBetween(w, 0, 0, h);
  g.fillStyle(0xffffff, 0.9).fillTriangle(w - 4, h / 2, w - 24, h / 2 - 14, w - 24, h / 2 + 14);
  g.generateTexture(id, w, h).destroy();
}
