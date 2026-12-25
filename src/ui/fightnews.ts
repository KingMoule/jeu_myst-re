// News that can wait (a beast's page, an article's line, a goal done, a level) does not speak over a fight: it is kept, and said when the blows stop.

/** Seconds without a blow taken before the fight is over: the same rest the hero's wounds ask before they close (game.ts). */
export const FIGHT_REST = 6;
/** Below this share of their health the hero is told so (cut/hud.css `#pframe.low`). */
export const LOW_HEALTH = 0.35;
/** So many kept lines are said one by one; more of them are one line that counts them. */
export const KEPT_LINES = 2;
/** Seconds between two kept lines: each is up for three (ui.ts `toast`), and over an open window there is room for one alone. */
export const KEPT_GAP = 2.5;

/** `page`: the article it opens; without one it is an announcement. */
export interface News { text: string; color: string; page?: string }

/** Whether the hero is in a fight: they strike at a foe, or were struck a moment ago. */
export const inFight = (now: number, struckAt: number, striking: boolean): boolean => striking || now - struckAt <= FIGHT_REST;

/** A page's news in one line: what is new. What it means stands on the page, which `(L)` or a click opens. */
export function oneLine(text: string): string {
  const end = text.indexOf('. ');
  return (end < 0 ? text.replace(/\.$/, '') : text.slice(0, end)) + ' (L)';
}

/**
 * The announcements that have nothing to do with the blows: what is done, earned, sent, or begins elsewhere. A line not named
 * here is said at once: a refusal, a warning or a camp's fall may matter now.
 */
const WAITS = [
  /^(\d+ goals|Goal|Quest|Guild quest|Grand contract) complete\b/, /^(Contract|Gear order) fulfilled\b/, /^(Order|Need) filled\b/,
  /^Charter (task done|sealed)\b/, / level \d+!$/, /^New technique: /, / new flourish: /i, / now regards you as /,
  / sent you \d/, /^Sold: /, / offers to lend you /, /^Your loan from /, / challenges you to /,
  /^A Rift opened /, /^World boss: .* stirs /, / is held again\.$/, / begins$/, / Festival: /, /: offering complete$/, /: the .* soon$/,
];
export const canWait = (text: string): boolean => WAITS.some((re) => re.test(text));

/** The same skill's levels are one news: the last. */
const levelOf = (text: string) => / level \d+!$/.test(text) && text.replace(/\d+!$/, '');

export class FightNews {
  private kept: News[] = [];
  private next = -Infinity;
  constructor(private say: (n: News) => void) {}
  /** Said now, or kept while the fight lasts. */
  tell(n: News, fighting: boolean): void {
    if (!fighting && !this.kept.length) return this.say(n);
    const lv = levelOf(n.text);
    if (lv) this.kept = this.kept.filter((o) => levelOf(o.text) !== lv);
    this.kept.push(n);
  }
  /** Called with the HUD: the fight is over, so what was kept is said, one line after the other: the screen holds four at most. */
  tick(fighting: boolean, now: number): void {
    if (fighting || !this.kept.length || now < this.next) return;
    const pages = this.kept.filter((n) => n.page);
    if (pages.length > KEPT_LINES) {
      this.kept = this.kept.filter((n) => !n.page);
      this.kept.push({ ...pages[pages.length - 1], text: `📜 ${pages.length} pages of your notes have news (L)` });
    }
    this.next = now + KEPT_GAP;
    this.say(this.kept.shift()!);
  }
}
