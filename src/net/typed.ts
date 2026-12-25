// What the player has typed and not sent, on a page that opens another build by itself (newbuild.ts): a box typed in a
// moment ago holds the reload, focused or not; what still stands in the chat box or in an open report then crosses the
// reload in the tab's own store and is put back once. An invite key pasted in one of them is never written there.
import { KINDS, type ReportKind } from '../ui/report';

export const TYPED_STORE = 'hollowmarch.server.typed';
/** The chat box's own length (ui.ts #chatin), and what the server takes of a report (report.ts). */
const CHAT_MAX = 160;
const REPORT_MAX = 4000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export interface Typed {
  chat?: string;
  report?: { kind: ReportKind; text: string };
}

/** The text without any invite key in it. */
const keyless = (s: string) => s.replace(/hm1_[\w-]*/g, '');
const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? keyless(v).slice(0, max) : '');

function clean(v: unknown): Typed {
  const { chat, report } = (v && typeof v === 'object' ? v : {}) as { chat?: unknown; report?: { kind?: unknown; text?: unknown } | null };
  const line = words(chat, CHAT_MAX);
  const text = words(report?.text, REPORT_MAX);
  const kind = KINDS.find((k) => k.id === report?.kind)?.id ?? 'bug';
  return { ...(line ? { chat: line } : {}), ...(text ? { report: { kind, text } } : {}) };
}

/** Keeps what is typed for the next page of this tab. Nothing typed: what an earlier page left there stays. */
export function keepTyped(store: Store | null, typed: Typed) {
  const t = clean(typed);
  if (!t.chat && !t.report) return;
  try {
    store?.setItem(TYPED_STORE, JSON.stringify(t));
  } catch {
    // no store: the text is lost with the page, as it always was
  }
}

/** What an earlier page of this tab kept, once. */
export function takeTyped(store: Store | null): Typed {
  try {
    const v = store?.getItem(TYPED_STORE);
    if (!v) return {};
    store!.removeItem(TYPED_STORE);
    return clean(JSON.parse(v));
  } catch {
    return {};
  }
}

/** What stands on the page now: the chat box's line, the open report. */
export function readTyped(doc: Pick<Document, 'querySelector'>): Typed {
  const at = (sel: string) => doc.querySelector<HTMLInputElement>(sel)?.value;
  const text = at('#rtext');
  return { chat: at('#chatin'), ...(text ? { report: { kind: at('input[name="rkind"]:checked') as ReportKind, text } } : {}) };
}

/** The boxes typed in lately. */
export class TypedBoxes {
  private readonly at = new Map<HTMLInputElement, number>();

  /** Something was typed in `el`, at `now` (ms). */
  input(el: HTMLInputElement | null, now: number) {
    if (el?.matches?.('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, [contenteditable]')) this.at.set(el, now);
  }
  /** Whether a box that is still there, and not empty, was typed in less than `ms` ago. */
  typing(now: number, ms: number): boolean {
    let yes = false;
    for (const [el, t] of this.at) {
      if (!el.isConnected || now - t >= ms) this.at.delete(el);
      else yes ||= !!(el.value ?? el.textContent);
    }
    return yes;
  }
}

/** The tab's own store; null where it is blocked. */
export function tabStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
