import { TEXTS } from '@content/texts';
import type { GameModel } from '@core/model/game';
import { button, setButtonLabel } from '../components/button';
import { ModalWindow } from '../components/window';
import { h } from '../dom';

/**
 * Пауза (п. 3.1, решение автора 2026-12-10; в Figma нет — собрана из компонентов дизайн-системы):
 * «Продолжить», «Во весь экран» (если браузер умеет), «Начать заново» (с подтверждением), памятка по управлению
 * для ПК или телефона. Время модели стоит (model.pause('menu')) — фонарь не тратится.
 */
export class PauseWindow {
  readonly window: ModalWindow;
  private readonly fullscreenBtn: HTMLButtonElement | null;
  private readonly resetBtn: HTMLButtonElement;
  private readonly controlsList: HTMLElement;
  private confirmReset = false;

  constructor(private readonly model: GameModel) {
    this.window = new ModalWindow({ className: 'pause', scrim: true });
    const resume = button({ label: TEXTS.pause.resume, variant: 'green', key: TEXTS.keys.pause, onPress: () => this.setOpen(false) });
    this.fullscreenBtn = document.fullscreenEnabled
      ? button({ label: TEXTS.pause.fullscreenOn, variant: 'gray', onPress: () => this.toggleFullscreen() })
      : null;
    this.resetBtn = button({ label: TEXTS.pause.reset, variant: 'danger', onPress: () => this.reset() });
    this.controlsList = h('dl.pause__controls.type-caption');
    this.window.body.append(
      h('div.pause__title.type-title', {}, TEXTS.pause.title),
      h('div.pause__buttons', {}, resume, ...(this.fullscreenBtn ? [this.fullscreenBtn] : []), this.resetBtn),
      h('div.pause__controls-title.type-label.text-muted', {}, TEXTS.pause.controlsTitle),
      this.controlsList,
    );
    document.addEventListener('fullscreenchange', () => this.syncFullscreen());
  }

  get el(): HTMLElement {
    return this.window.el;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  setOpen(v: boolean): void {
    if (v === this.window.isOpen) return;
    if (v) {
      this.model.pause('menu');
      this.confirmReset = false;
      this.syncReset();
      this.syncFullscreen();
      this.renderControls();
      this.window.open();
    } else {
      this.window.close();
      this.model.resume('menu');
    }
  }

  toggle(): void {
    this.setOpen(!this.window.isOpen);
  }

  private renderControls(): void {
    const touch = matchMedia('(pointer: coarse)').matches;
    const rows = touch ? TEXTS.pause.controlsTouch : TEXTS.pause.controlsPc;
    this.controlsList.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }

  private syncFullscreen(): void {
    if (this.fullscreenBtn)
      setButtonLabel(this.fullscreenBtn, document.fullscreenElement ? TEXTS.pause.fullscreenOff : TEXTS.pause.fullscreenOn);
  }

  private reset(): void {
    if (!this.confirmReset) {
      this.confirmReset = true;
      this.syncReset();
      return;
    }
    this.model.resetProgress();
    this.setOpen(false);
    this.model.startNight();
  }

  private syncReset(): void {
    setButtonLabel(this.resetBtn, this.confirmReset ? TEXTS.pause.resetConfirm : TEXTS.pause.reset);
    this.resetBtn.classList.toggle('is-confirm', this.confirmReset);
  }
}
