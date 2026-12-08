import { TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';

/**
 * Экран и масштаб. Холст всегда на весь экран, в физических пикселях (до maxDpr) — штрихи и края чёткие на телефоне.
 * Мир масштабируется по высоте макета (900): на любом экране видна примерно та же высота моря, ширина — сколько влезет.
 */
export const DISPLAY = {
  /** Предел плотности пикселей холста: выше — дорого для GPU телефона без заметной разницы. */
  maxDpr: 2,
};

export const currentDpr = (): number => Math.min(window.devicePixelRatio || 1, DISPLAY.maxDpr);

/** Подогнать холст под окно: размер в физических пикселях, CSS-размер — как у окна. */
export function fitToWindow(game: Phaser.Game, width = window.innerWidth, height = window.innerHeight): void {
  const dpr = currentDpr();
  game.scale.setZoom(1 / dpr);
  game.scale.resize(Math.round(width * dpr), Math.round(height * dpr));
}

/** Сколько пикселей холста приходится на 1 px макета 1920×900 (по высоте). */
export const worldScale = (scene: Phaser.Scene): number => scene.scale.height / TOKENS.layout.designHeight;
