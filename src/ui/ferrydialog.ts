import type { Game } from '../game/game';
import { playBox, STEP_MS } from '../audio/ferrybox';
import { AIRS, BEATS, HOME_SCALE, columns, hint, homeward, pinned, remember, remembered, score, turn } from './ferrybox';
import { ferryScene } from './ferryscene';
import { newsStore } from './news';
import type { UI } from './ui';
import './ferrybox.css';

const zero = [0, 0, 0];
const rows = ['top', 'middle', 'bottom'];
const all = (1 << AIRS.length) - 1;

export class FerryBox {
  private store = newsStore();
  private mask = remembered(this.store);
  private kept = !!this.store;
  private index = 0;
  private offsets = AIRS.map((a, i) => this.mask & (1 << i) ? [...zero] : [...a.start]);

  open(ui: UI, game: Game) {
    if (document.querySelector('.ferry-box')) return;
    const html = `<header><h2 class="title" id="fb-title">The ferryman’s box</h2><button data-close aria-label="Close box">×</button></header>
      ${ferryScene()}
      <div class="fb-tabs">${AIRS.map((a, i) => `<button data-air="${i}" aria-label="${a.name}"></button>`).join('')}</div>
      <h3></h3>
      <p>Turn the rolls until the pins in each column add up to the number above it. Light all eight lamps to read the carving.</p>
      <div class="fb-track fb-target"></div>
      ${rows.map((name, i) => `<div class="fb-track" data-row="${i}">
        <button data-step="-1" aria-label="Turn ${name} roll left">‹</button><div class="fb-pins" role="img"></div>
        <button data-step="1" aria-label="Turn ${name} roll right">›</button></div>`).join('')}
      <div class="fb-actions"><button class="primary" data-play>Play</button><button data-hint>Hint</button><button data-reset>Reset</button></div>
      <div class="fb-status" role="status"></div>
      <button data-home hidden>Play your crossing</button>
      <div class="fb-tune" hidden></div>
      <div class="fb-foot"></div>`;
    let stop = () => {};
    const hidden = () => { if (document.hidden) stop(); };
    ui.modal(html, (m, close) => {
      m.classList.add('ferry-box');
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.setAttribute('aria-labelledby', 'fb-title');
      const get = (s: string) => m.querySelector<HTMLElement>(s)!;
      const status = get('.fb-status');
      const play = get('[data-play]');
      const encore = get('[data-home]');
      const tune = get('.fb-tune');
      const tabs = m.querySelectorAll<HTMLButtonElement>('[data-air]');
      const lights = m.querySelectorAll('.fb-lamp');
      const tracks = m.querySelectorAll<HTMLElement>('[data-row]');
      const boat = m.querySelector<SVGGElement>('.fb-boat')!;
      const target = get('.fb-target');
      const audible = () => game.s.settings.music !== false && game.s.settings.sound !== false;
      let cancel: (() => void) | null = null;
      let timer: number | undefined;
      let active: HTMLElement | null = null;
      stop = () => {
        clearTimeout(timer);
        cancel?.();
        cancel = null;
        active = null;
        play.textContent = 'Play';
        encore.textContent = 'Play your crossing';
        boat.style.transform = '';
        target.querySelector('.now')?.classList.remove('now');
        tune.querySelector('.now')?.classList.remove('now');
      };
      function perform(button: HTMLElement, beats: number[][]) {
        const wasPlaying = button === active;
        stop();
        if (wasPlaying) return;
        active = button;
        button.textContent = 'Stop';
        cancel = audible() ? playBox(beats) : null;
        if (!cancel) get('.fb-foot').textContent = 'Silent playback · Check Sound, Music and volume in Settings.';
        let beat = 0;
        const tick = () => {
          target.querySelector('.now')?.classList.remove('now');
          tune.querySelector('.now')?.classList.remove('now');
          if (beat === beats.length) {
            timer = window.setTimeout(stop, 660);
            return;
          }
          target.children[beat].classList.add('now');
          if (button === encore) tune.children[beat].classList.add('now');
          boat.style.transform = `translateX(${11 + 16 * beat}px)`;
          beat++;
          timer = window.setTimeout(tick, STEP_MS);
        };
        tick();
      }
      const render = () => {
        stop();
        const air = AIRS[this.index];
        const d = this.offsets[this.index];
        const goal = columns(air, zero);
        const current = columns(air, d);
        const matched = goal.map((n, i) => n === current[i]);
        const count = matched.filter(Boolean).length;
        const bit = 1 << this.index;
        if (count === BEATS && !(this.mask & bit)) {
          this.mask |= bit;
          this.kept = remember(this.store, this.mask);
        }
        tabs.forEach((tab, i) => {
          const done = !!(this.mask & (1 << i));
          tab.textContent = `Air ${i + 1}${done ? ' ✓' : ''}`;
          tab.setAttribute('aria-label', AIRS[i].name + (done ? ', restored' : ''));
          tab.setAttribute('aria-pressed', String(i === this.index));
        });
        get('h3').textContent = air.name;
        tune.hidden = true;
        get('[data-hint]').textContent = this.mask & bit ? 'Recall' : 'Hint';
        m.classList.toggle('fb-family', this.index === 2 && count === BEATS);
        target.innerHTML = goal.map((n, i) =>
          `<span role="img" class="${matched[i] ? 'lit' : ''}" aria-label="Beat ${i + 1}, ${current[i]} of ${n} pins">${n}</span>`).join('');
        lights.forEach((lamp, i) => lamp.classList.toggle('lit', matched[i]));
        tracks.forEach((track, row) => {
          const pins = track.querySelector('.fb-pins')!;
          const filled = goal.map((_, i) => pinned(air.rolls[row], i, d[row]));
          pins.innerHTML = filled.map(pin => `<i class="${pin ? 'pin' : ''}"></i>`).join('');
          pins.setAttribute('aria-label', rows[row] + ' roll, pins on beats ' + filled.flatMap((pin, i) => pin ? [i + 1] : []).join(', '));
        });
        status.classList.toggle('restored', count === BEATS);
        status.textContent = count === BEATS ? air.inscription : `${count} of 8 lamps lit. ${matched.map((ok, i) =>
          ok ? '' : `Beat ${i + 1} needs ${Math.abs(goal[i] - current[i])} ${goal[i] > current[i] ? 'more' : 'fewer'}.`).filter(Boolean)[0]}`;
        encore.hidden = this.mask !== all;
        get('.fb-foot').textContent = (this.kept ? 'Restored airs stay in this browser.' : 'Restored airs last this session.') +
          (this.mask === all ? '' : ' Restore all three for a tune of your own.');
      };
      tabs.forEach((tab, i) => tab.onclick = () => { this.index = i; render(); });
      tracks.forEach((track, row) => track.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
        button.onclick = () => {
          const d = this.offsets[this.index];
          d[row] = turn(d[row], Number(button.dataset.step));
          render();
        };
      }));
      get('[data-reset]').onclick = () => { this.offsets[this.index] = [...AIRS[this.index].start]; render(); };
      get('[data-hint]').onclick = () => {
        if (this.mask & (1 << this.index)) this.offsets[this.index] = [...zero];
        render();
        if (!status.classList.contains('restored')) status.textContent = hint(this.offsets[this.index]);
      };
      play.onclick = () => {
        if (active !== play) render();
        perform(play, score(AIRS[this.index], this.offsets[this.index]));
      };
      encore.onclick = () => {
        const song = homeward(game.p);
        tune.hidden = false;
        // The highest note of each chord is the melody. Keep a readable score
        // after playback, including when sound or motion is switched off.
        const names = ['A', 'C', 'D', 'F', 'G', 'A′'];
        tune.innerHTML = song.beats.map(chord => {
          const degree = HOME_SCALE.indexOf(Math.max(...chord));
          return `<span style="padding-top:${(5 - degree) * 4}px">${names[degree]}</span>`;
        }).join('');
        status.textContent = song.sources.length ? 'Your tune draws on ' + song.sources.join(', ') + '.' :
          'The empty boat sings alone. Gather something and it will carry a new note home.';
        perform(encore, song.beats);
      };
      get('[data-close]').onclick = close;
      m.onkeydown = e => {
        if (e.key === 'Escape') close();
        if (e.key !== 'Tab') return;
        const buttons = m.querySelectorAll<HTMLButtonElement>('button:not([hidden])');
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener('visibilitychange', hidden);
      render();
      tabs[this.index].focus({ preventScroll: true });
    }, () => {
      stop();
      document.removeEventListener('visibilitychange', hidden);
      document.querySelector<HTMLElement>('[data-ferry]')?.focus({ preventScroll: true });
    });
  }
}
