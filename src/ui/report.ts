/**
 * Report a bug or give feedback (owner request, 2026-12-15): a short form that opens a prefilled GitHub issue on the
 * game's repository, with the play data (game/telemetry.ts) attached as an encoded block the developer decodes with
 * `scripts/report.ts`. The player only presses "Submit" on GitHub; nothing is sent without that.
 * On the home server (server mode, src/net/server.ts) the report goes to the server instead, which files it.
 */
import type { Game } from '../game/game';
import { buildReport, encodeReport } from '../game/telemetry';

export const REPO_ISSUES = 'https://github.com/KingMoule/jeu_myst-re/issues/new';
/** Longest prefilled URL GitHub reliably opens; a bigger report goes through the clipboard instead. */
export const URL_MAX = 7600;
export const REPORT_LABEL = 'player-report';

/** Server mode: reports go to the home server (set by main.ts); null on GitHub Pages. */
let serverSend: ((data: string) => Promise<boolean>) | null = null;
export function sendReportsTo(fn: ((data: string) => Promise<boolean>) | null) {
  serverSend = fn;
}

export const KINDS = [
  { id: 'bug', label: 'Something is broken (a bug)', tag: 'Bug' },
  { id: 'balance', label: 'Something feels too strong, too weak, too slow or too fast', tag: 'Balance' },
  { id: 'idea', label: 'An idea, a wish or anything else', tag: 'Feedback' },
] as const;
export type ReportKind = (typeof KINDS)[number]['id'];

/** The issue's title: its kind and the first words of the text. */
export function reportTitle(kind: ReportKind, text: string): string {
  const tag = KINDS.find((k) => k.id === kind)?.tag ?? 'Feedback';
  const first = Array.from(text.trim().split('\n')[0].replace(/\s+/g, ' ')); // by code points: never cuts an emoji in two
  return `[${tag}] ${first.length > 70 ? first.slice(0, 67).join('') + '…' : first.join('') || 'Report from the game'}`;
}

/** The issue's body: the player's words, then the version and the encoded play data (or where to paste it). */
export function reportBody(text: string, version: string, data: string | null): string {
  const block = data ? data : '(The game data was copied: paste it here with Ctrl+V / long press → Paste.)';
  return `${text.trim() || '(no description)'}

---
Game version ${version} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC

<details><summary>Game data (for the developer)</summary>

${block}

</details>`;
}

export function issueUrl(title: string, body: string): string {
  return `${REPO_ISSUES}?labels=${REPORT_LABEL}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

type Modal = (html: string, bind?: (el: HTMLElement, close: () => void) => void) => () => void;

export function reportModal(modal: Modal, g: Game, version: string, kind: ReportKind = 'bug', typed = '') {
  modal(
    `<h2 class="title">Report a bug or give feedback</h2>
    <p class="dim">Tell what happened (or what you would like). Your game data goes with it, so it can be fixed or tuned.</p>
    <div class="report-kinds">${KINDS.map((k) => `<label class="row" style="gap:6px;margin:3px 0"><input type="radio" name="rkind" value="${k.id}" ${k.id === kind ? 'checked' : ''}> ${k.label}</label>`).join('')}</div>
    <textarea id="rtext" rows="6" style="width:100%;margin-top:8px;box-sizing:border-box" placeholder="What happened? What were you doing? What did you expect?"></textarea>
    <p class="dim fs-xs">${serverSend ? 'It is sent to the developer with your game data.' : 'It opens a page on GitHub with everything filled in: press <b>Submit new issue</b> there to send it. You can also paste a screenshot on that page.'}</p>
    <p class="dim fs-xs" id="rnote" style="min-height:1.2em"></p>
    <div class="row"><button id="rcopy">Copy game data</button><span class="spacer"></span><button data-cancel>Cancel</button><button class="primary" id="rsend">${serverSend ? 'Send' : 'Open the report'}</button></div>`,
    (m, close) => {
      const text = m.querySelector('#rtext') as HTMLTextAreaElement;
      const note = m.querySelector('#rnote') as HTMLElement;
      const pick = () => ((m.querySelector('input[name="rkind"]:checked') as HTMLInputElement | null)?.value ?? 'bug') as ReportKind;
      text.value = typed;
      text.focus();
      (m.querySelector('[data-cancel]') as HTMLElement).onclick = close;
      const data = () => encodeReport(buildReport(g, version, { kind: pick(), screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, ua: navigator.userAgent.slice(0, 160), view: g.s.settings.classic2d ? '2d' : '3d' }));
      (m.querySelector('#rcopy') as HTMLElement).onclick = async () => {
        const d = await data();
        const ok = await navigator.clipboard?.writeText(d).then(() => true, () => false);
        note.textContent = ok ? 'Game data copied.' : 'Could not copy here.';
      };
      const send = m.querySelector('#rsend') as HTMLButtonElement;
      send.onclick = async () => {
        if (serverSend) {
          // the player's words go inside the encoded data: the filed issue shows no game text in clear
          send.disabled = true;
          const extra = { kind: pick(), note: text.value.trim().slice(0, 4000), screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, ua: navigator.userAgent.slice(0, 160), view: g.s.settings.classic2d ? '2d' : '3d' };
          const sent = await serverSend(await encodeReport(buildReport(g, version, extra)));
          send.disabled = false;
          if (!sent) return void (note.textContent = 'Could not send it right now. Try again in a minute.');
          close();
          g.toast('Thank you! Your report was sent.', '#9fe0ff');
          return;
        }
        // open the tab now, inside the click (popup blockers refuse a window opened after an await), fill it later
        const win = window.open('', '_blank');
        if (win) win.opener = null;
        const kindNow = pick();
        const d = await data();
        const title = reportTitle(kindNow, text.value);
        let url = issueUrl(title, reportBody(text.value, version, d));
        if (url.length > URL_MAX) {
          // too long for a link: the data rides the clipboard and the page says where to paste it
          const ok = await navigator.clipboard?.writeText(d).then(() => true, () => false);
          const note2 = ok ? null : '(The game data was too large to attach: use "Copy game data" and paste it in a comment.)';
          let words = Array.from(text.value);
          url = issueUrl(title, reportBody(words.join(''), version, note2));
          // a very long text (or accents/emoji, which encode long) is cut so the link still opens
          while (url.length > URL_MAX && words.length > 50) (words = words.slice(0, Math.floor(words.length * 0.8))), (url = issueUrl(title, reportBody(words.join('') + '…', version, note2)));
        }
        if (!win) {
          // the browser blocked the new tab: keep the form, put the data on the clipboard, say so
          await navigator.clipboard?.writeText(d).then(() => true, () => false);
          note.textContent = 'Your browser blocked the new page. Allow pop-ups for this site and press the button again.';
          return;
        }
        win.location.href = url;
        close();
        g.toast('Thank you! Press "Submit new issue" on the page that opened.', '#9fe0ff');
      };
    },
  );
}
