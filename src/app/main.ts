import '../ui/styles.css';
import { CONTENT } from '@content/index';
import { BALANCE } from '@core/balance';
import { validateContent } from '@core/content/validate';
import { type KeyValueStorage, MemoryStorage } from '@core/deps';
import { GameModel } from '@core/model/game';
import { AttemptLog } from '@core/reel/attemptLog';
import { AnimTuning } from '@game/anim/config';
import type { AnimationDirector } from '@game/anim/director';
import { createGame } from '@game/createGame';
import { Controls } from '@game/input/controls';
import { applyAssetVars } from '@ui/assetVars';
import { applyCursor, setCursorHook } from '@ui/cursor';
import { DebugPanel } from '@ui/debug/debugPanel';
import { h } from '@ui/dom';
import { flowAssetIds, prepareFlows } from '@ui/flow';
import { loadFonts } from '@ui/fonts';
import { Hud } from '@ui/screens/hud';
import { portraitBlocked, rotateOverlay } from '@ui/screens/rotateOverlay';
import { applyTokens, fitY, uiScale } from '@ui/tokens';
import * as Phaser from 'phaser';
import { prepareUiRasters } from '../assets/registry';

/**
 * Точка сборки (composition root): создаёт зависимости, модель, ввод, интерфейс и игру и связывает их.
 * Единственное место, где модель встречается с браузером (localStorage, performance.now, visibilitychange).
 */

function safeStorage(): KeyValueStorage {
  try {
    const k = '__pgf_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    console.warn('localStorage недоступен — прогресс не сохранится после закрытия вкладки');
    return new MemoryStorage();
  }
}

function applyUiScale(): void {
  const root = document.documentElement.style;
  root.setProperty('--ui-scale', String(uiScale(window.innerWidth, window.innerHeight)));
  root.setProperty('--fit-y', String(fitY(window.innerWidth, window.innerHeight)));
}

async function main(): Promise<void> {
  applyTokens();
  // «Рваные» SVG из Figma → картинки со сглаживанием (до создания интерфейса), курсор из ассетов.
  await prepareUiRasters();
  applyAssetVars();
  void applyCursor();
  applyUiScale();
  window.addEventListener('resize', applyUiScale);

  // Витрина дизайн-системы: адрес с ?ds (docs/design-system.md). Игра не запускается.
  if (new URLSearchParams(location.search).has('ds')) {
    await loadFonts();
    const { mountShowcase } = await import('@ui/showcase/showcase');
    mountShowcase(document.body);
    void prepareFlows(flowAssetIds());
    document.querySelector('.loading')?.remove();
    return;
  }

  const uiRoot = document.getElementById('ui');
  const gameRoot = document.getElementById('game');
  if (!uiRoot || !gameRoot) throw new Error('В index.html нет #ui или #game');
  const loading = document.querySelector('.loading');

  await loadFonts();

  const storage = safeStorage();
  const model = new GameModel({ clock: { now: () => performance.now() }, random: Math.random, storage }, CONTENT, BALANCE);
  if (model.loadResult.status === 'corrupt') console.warn('Сохранение повреждено, начато заново:', model.loadResult.error);
  const contentErrors = validateContent(CONTENT);
  if (contentErrors.length) console.error('Ошибки в данных контента:', contentErrors);

  const controls = new Controls(window);
  const anim = new AnimTuning(storage);
  const hud = new Hud(model, controls);
  uiRoot.append(hud.el);
  // Оверлей — в body, а не в #ui: у #ui свой слой (z-index), из него не перекрыть экран загрузки.
  document.body.append(rotateOverlay());

  const game = createGame(gameRoot, {
    model,
    controls,
    anim,
    ui: {
      cursorHint: (p, dim) => hud.cursorHint.set(p, dim),
      dockMarker: (x, y, m) => hud.dockPointer.update(x, y, m),
      isBlocking: () => hud.isBlocking(),
      isOnlyHoldOpen: () => hud.isOnlyHoldOpen(),
      closeHold: () => hud.holdPanel.setOpen(false),
    },
  });

  hud.onTap = (x, y) => game.events.emit('ui:tap', x, y);
  hud.onSplash = (x, y) => game.events.emit('ui:splash', x, y);

  // Вываживание: курсор — крючок (над водой), после боя — снова стрелка.
  model.events.on('fish:bite', () => setCursorHook(true));
  for (const e of ['fish:caught', 'fish:escaped', 'night:started', 'night:ended'] as const) model.events.on(e, () => setCursorHook(false));

  let timeScale = 1;
  const director = () => game.registry.get('director') as AnimationDirector | undefined;

  const debugEnabled = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
  const debug = debugEnabled
    ? new DebugPanel({
        model,
        anim,
        attempts: new AttemptLog(storage),
        contentErrors,
        setTimeScale: (s) => {
          timeScale = s;
          director()?.setTimeScale(s);
        },
        getTimeScale: () => timeScale,
        fps: () => game.loop.actualFps,
      })
    : null;
  if (debug) {
    debug.mount(uiRoot);
    controls.events.on('action', ({ action }) => action === 'debug' && debug.toggle());
  }

  // Время модели идёт от игрового цикла (на скрытой вкладке Phaser сам останавливает цикл).
  game.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
    const move = controls.moveVector();
    model.setMove(move.x, move.y);
    model.update(delta * timeScale);
    hud.update();
    debug?.update();
  });

  // Пауза: скрытая вкладка и «поверните телефон» — фонарь не тратится.
  const syncPause = () => {
    if (document.hidden) model.pause('hidden');
    else model.resume('hidden');
    if (portraitBlocked()) model.pause('orientation');
    else model.resume('orientation');
  };
  document.addEventListener('visibilitychange', syncPause);
  matchMedia('(orientation: portrait) and (pointer: coarse)').addEventListener('change', syncPause);
  syncPause();

  game.events.once('scene-ready', () => {
    // Течение подложек: кадры готовятся после старта (по одной подложке за раз), игра не ждёт.
    void prepareFlows(flowAssetIds());
    director()?.setTimeScale(timeScale);
    model.startNight();
    loading?.classList.add('is-done');
    setTimeout(() => loading?.remove(), 600);
  });

  if (import.meta.env.DEV) Object.assign(window, { pgf: { model, game, controls, anim } });
}

main().catch((err) => {
  console.error(err);
  document.body.append(h('pre.fatal-error', {}, String(err?.stack ?? err)));
});
