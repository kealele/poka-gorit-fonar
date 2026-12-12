import { DEPTHS } from '@content/depths';
import type { GameEvents } from '@core/gameEvents';
import type { GameModel } from '@core/model/game';
import type { AttemptLog } from '@core/reel/attemptLog';
import { DepthMap } from '@core/world/depths';
import type { AnimTuning } from '@game/anim/config';
import { missingAssets } from '../../assets/registry';
import { h } from '../dom';

/** Что панель умеет делать с игрой — передаётся из app/main.ts. */
export interface DebugHooks {
  model: GameModel;
  anim: AnimTuning;
  attempts: AttemptLog;
  contentErrors: readonly string[];
  /** Замедление времени: 1 — норма, 0.1 — в 10 раз медленнее (модель и анимации). */
  setTimeScale(s: number): void;
  getTimeScale(): number;
  fps(): number;
}

/**
 * Отладочная панель (dev-сборка или ?debug в адресе; открыть — клавиша ` / F2 или кнопка «⚙» на телефоне).
 * Быстрый старт ночи, деньги, перемотка фонаря, замедление времени, пробники анимаций с живой настройкой
 * параметров, недостающие ассеты, ошибки контента, лог событий модели и лог попыток рисования.
 */
export class DebugPanel {
  readonly el: HTMLElement;
  private readonly toggleBtn: HTMLElement;
  private readonly log = h('ol.debug__log');
  private readonly fpsEl = h('span.debug__fps');
  private readonly lanternEl = h('span');
  private open = false;

  constructor(private readonly hooks: DebugHooks) {
    const { model } = hooks;
    const btn = (label: string, onclick: () => void) => h('button.debug__btn', { type: 'button', onclick }, label);
    const section = (title: string, ...children: (Node | string)[]) => h('section.debug__section', {}, h('h3', {}, title), ...children);

    const lanternRange = h('input', {
      type: 'range',
      min: '0',
      max: '100',
      value: '100',
      oninput: (e: Event) => model.lantern.setFraction(Number((e.target as HTMLInputElement).value) / 100),
    });

    const speeds = [1, 0.5, 0.25, 0.1];
    const speedRow = h(
      'div.debug__row',
      {},
      ...speeds.map((s) =>
        btn(`×${s}`, () => {
          hooks.setTimeScale(s);
          for (const b of speedRow.querySelectorAll('button')) b.classList.toggle('is-on', b.textContent === `×${s}`);
        }),
      ),
    );

    const probe = <K extends keyof GameEvents>(label: string, type: K, payload: GameEvents[K]) =>
      btn(label, () => model.events.emit(type, payload));

    // Подводные сцены по кругу: лодка встаёт чуть ниже середины сцены, чтобы не закрывать её.
    const sights = new DepthMap(model.world, DEPTHS).scenes;
    let sight = 0;
    const missing = missingAssets();
    this.el = h(
      'aside.debug',
      { ariaLabel: 'Отладка' },
      h(
        'header.debug__head',
        {},
        h('strong', {}, 'Отладка'),
        this.fpsEl,
        btn('×', () => this.setOpen(false)),
      ),
      section(
        'Ночь и фонарь',
        h(
          'div.debug__row',
          {},
          btn('Начать ночь', () => model.startNight()),
          btn('Погасить', () => model.lantern.setFraction(0.002)),
          btn('Свет 10%', () => model.lantern.setFraction(0.1)),
        ),
        h('label.debug__field', {}, 'Свет ', this.lanternEl, lanternRange),
      ),
      section(
        'Море',
        h(
          'div.debug__row',
          {},
          btn('Все зоны открыты: вкл/выкл', () => {
            model.debugUnlockAll = !model.debugUnlockAll;
          }),
          ...model.world.rings.map((r) => btn(`→ ${r.zone.name}`, () => model.sea.debugTeleport(r.zone.id))),
          btn('→ Следующая подводная сцена', () => {
            const s = sights[sight++ % sights.length];
            if (!s) return;
            model.debugUnlockAll = true;
            model.sea.debugPlace(s.x, s.y + 150);
          }),
        ),
        h(
          'div.debug__row',
          {},
          btn('Поклёвка сейчас', () => model.sea.debugBite()),
          btn('Поймать', () => model.sea.debugCatch()),
          btn('Очистить трюм', () => model.hold.clear()),
        ),
      ),
      section(
        'Деньги и прогресс',
        h(
          'div.debug__row',
          {},
          btn('+100', () => model.addMoney(100)),
          btn('+1000', () => model.addMoney(1000)),
          btn('Сбросить прогресс', () => confirm('Сбросить сохранение?') && model.resetProgress()),
        ),
      ),
      section(
        'Время (замедление для проверки анимаций)',
        speedRow,
        h(
          'div.debug__row',
          {},
          btn('Пауза / продолжить', () => (model.paused ? model.resume('debug') : model.pause('debug'))),
        ),
      ),
      section(
        'Анимации: пробники событий',
        h(
          'div.debug__row',
          {},
          probe('Удар слабый', 'fish:hit', { damage: 1, strength: 0.15, hpFraction: 0.8 }),
          probe('Удар средний', 'fish:hit', { damage: 1, strength: 0.5, hpFraction: 0.5 }),
          probe('Удар сильный', 'fish:hit', { damage: 1, strength: 1, hpFraction: 0.2 }),
          probe('Промах', 'reel:stroke', { grade: 'miss', accuracy: 0.3, result: 0, figureId: 'circle' }),
        ),
        this.animEditor(),
      ),
      section(
        `Ассеты: нет файла — ${missing.length}`,
        h(
          'ul.debug__list',
          {},
          ...missing.map((m) => h('li', {}, `${m.id} — ${m.reason === 'not-exported' ? 'не экспортирован (заглушка)' : 'ФАЙЛ НЕ НАЙДЕН'}`)),
        ),
      ),
      section(
        `Контент: ошибок — ${hooks.contentErrors.length}`,
        h('ul.debug__list', {}, ...hooks.contentErrors.map((e) => h('li.is-error', {}, e))),
      ),
      section(
        'Лог попыток рисования',
        h(
          'div.debug__row',
          {},
          h('span', {}, `записей: ${hooks.attempts.all.length}`),
          btn('Скачать JSON', () => download('attempts.json', hooks.attempts.all)),
          btn('Очистить', () => hooks.attempts.clear()),
        ),
      ),
      section('События модели (последние)', this.log),
    );
    this.toggleBtn = h('button.debug-toggle', { type: 'button', title: 'Отладка', onclick: () => this.setOpen(!this.open) }, '⚙');

    model.events.onAny((type, payload) => {
      this.log.prepend(h('li', {}, `${new Date().toLocaleTimeString()}  ${String(type)}  ${JSON.stringify(payload)}`));
      while (this.log.childElementCount > 40) this.log.lastElementChild?.remove();
    });
  }

  mount(root: HTMLElement): void {
    root.append(this.el, this.toggleBtn);
    this.setOpen(false);
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  /** Вызывать каждый кадр (дёшево, пока закрыта). */
  update(): void {
    if (!this.open) return;
    this.fpsEl.textContent = `${Math.round(this.hooks.fps())} fps · ×${this.hooks.getTimeScale()}`;
    this.lanternEl.textContent = `${Math.round(this.hooks.model.lantern.fraction * 100)}% (${Math.ceil(this.hooks.model.lantern.leftMs / 1000)} с)`;
  }

  private setOpen(v: boolean): void {
    this.open = v;
    this.el.classList.toggle('is-open', v);
  }

  /** Числовые параметры анимаций — правятся вживую, сохраняются в браузере. */
  private animEditor(): HTMLElement {
    const { anim } = this.hooks;
    const rows: HTMLElement[] = [];
    const walk = (obj: Record<string, unknown>, path: string[]) => {
      for (const [k, v] of Object.entries(obj)) {
        const p = [...path, k];
        if (typeof v === 'number') rows.push(this.numberField(p.join('.'), v, (n) => anim.set(p.join('.'), n)));
        else if (Array.isArray(v)) {
          v.forEach((x, i) => {
            if (typeof x === 'number')
              rows.push(this.numberField(`${p.join('.')}[${i ? 'сильно' : 'слабо'}]`, x, (n) => anim.set(`${p.join('.')}.${i}`, n)));
          });
        } else if (v && typeof v === 'object') walk(v as Record<string, unknown>, p);
      }
    };
    walk(anim.config as unknown as Record<string, unknown>, []);
    return h(
      'details.debug__anim',
      {},
      h('summary', {}, 'Параметры анимаций'),
      h(
        'div.debug__row',
        {},
        h(
          'button.debug__btn',
          { type: 'button', onclick: () => navigator.clipboard?.writeText(JSON.stringify(anim.toJSON(), null, 2)) },
          'Скопировать JSON',
        ),
        h(
          'button.debug__btn',
          {
            type: 'button',
            onclick: () => {
              anim.reset();
              location.reload();
            },
          },
          'Сбросить',
        ),
      ),
      h('div.debug__grid', {}, ...rows),
    );
  }

  private numberField(label: string, value: number, onChange: (n: number) => void): HTMLElement {
    return h(
      'label.debug__field',
      {},
      h('span', {}, label),
      h('input', {
        type: 'number',
        step: 'any',
        value: String(value),
        onchange: (e: Event) => {
          const n = Number((e.target as HTMLInputElement).value);
          if (Number.isFinite(n)) onChange(n);
        },
      }),
    );
  }
}

function download(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
