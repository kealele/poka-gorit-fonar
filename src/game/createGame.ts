import { TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { currentDpr, fitToWindow } from './display';
import { BootScene } from './scenes/BootScene';
import { SeaScene } from './scenes/SeaScene';
import { type GameServices, setServices } from './services';

/** Создать игру Phaser в элементе parent. Холст на весь экран в физических пикселях (см. display.ts). */
export function createGame(parent: HTMLElement, svc: GameServices): Phaser.Game {
  const dpr = currentDpr();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: TOKENS.color.sea,
    banner: false,
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.NONE,
      width: Math.round(window.innerWidth * dpr),
      height: Math.round(window.innerHeight * dpr),
      zoom: 1 / dpr,
    },
    render: { antialias: true, powerPreference: 'high-performance' },
    input: { activePointers: 3 },
    scene: [BootScene, SeaScene],
    callbacks: { preBoot: (g) => setServices(g, svc) },
  });
  const onResize = () => fitToWindow(game);
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
  });
  return game;
}
