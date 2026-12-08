import type * as Phaser from 'phaser';
import { assetEntry } from '../../assets/registry';

/**
 * Создать изображение объекта по ID ассета. Если в реестре это спрайт-лист — вернётся анимированный спрайт
 * (проигрывается 'idle'). Так статичную картинку можно заменить покадровой анимацией без правки сцен.
 * Нет файла — используется заглушка, созданная в BootScene (та же текстура по тому же ID).
 */
export function makeVisual(scene: Phaser.Scene, id: string, x: number, y: number): Phaser.GameObjects.Sprite | Phaser.GameObjects.Image {
  const e = assetEntry(id);
  if (e?.kind === 'spritesheet' && e.file && scene.anims.exists(animKey(id, 'idle'))) {
    const s = scene.add.sprite(x, y, id);
    s.play(animKey(id, 'idle'));
    return s;
  }
  return scene.add.image(x, y, id);
}

export const animKey = (assetId: string, anim: string): string => `${assetId}:${anim}`;
