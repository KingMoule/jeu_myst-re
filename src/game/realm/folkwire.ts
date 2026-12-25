// R2-live (docs/design/r2-live.md §5): who stands about a player, for their page (`fk`). Told: the adventurers whose
// bodies are live within view, and the other players (n below 0: `p:<n>`); a row in full when they come into it, then
// only what changed.
import { levelForXp } from '../../data/skills';
import { charOf, type Actor } from '../actor';
import type { Game } from '../game';
import { holdsRope, raising } from '../raising';
import type { SeasonRaise } from '../seasonsave';
import type { AgentState } from '../state';
import type { Doing, FolkAdd, FolkMsg, FolkUpd } from './folkkit';
import { NEAR_R, Q, VIEW_LEAVE, VIEW_R } from './wire';
import { wornCode } from './worn';

/** A player's figure (renderer.ts `drawPlayer`): the cloth all of them have, on an older page the chest piece's tier. */
const CLOTH = '#2e5a8b';
export const TUNICS = ['#7c5f34', '#a6682e', '#7f7f86', '#3964bc', '#c2bde6'];
const HAIR = '#6b4423';
const SKIN = '#f1c6a5';

/** What was last sent of one body. `call`: the last `diff` that saw them in view. */
interface Sent {
  x: number;
  y: number;
  hp: number;
  doing: Doing;
  to: number;
  call: number;
  /** What they held and wore: told anew, the row in full, when it changes in view. */
  arm: string | 0;
  rarity: number;
  worn: number;
  /** A player's level (an adventurer's is in the realm's list). */
  level: number;
}

/** One view's bodies: what it last sent of each. Asked inside `withActor` (the viewer acts). */
export class FolkEncoder {
  private readonly sent = new Map<number, Sent>();
  private readonly near: AgentState[] = [];
  private calls = 0;
  /** The raising that is on (raising.ts), as of this `diff`. */
  private raise: SeasonRaise | null = null;

  constructor(readonly g: Game) {}

  /** What changed since the last send; `all`: everyone in view again (a snapshot forgets what was sent: `whole`). */
  diff(all: boolean, whole = false): FolkMsg | null {
    const sim = this.g.sim;
    const folk = sim.folk;
    if (whole) this.sent.clear();
    const call = ++this.calls;
    const odd = (call & 1) === 1;
    const p = this.g.p;
    const a: FolkAdd[] = [];
    const u: FolkUpd[] = [];
    const d: number[] = [];
    this.near.length = 0;
    this.raise = raising(this.g);
    if (folk) sim.grid.near(p.x, p.y, VIEW_LEAVE * Math.SQRT2, this.near);
    for (const ag of this.near) {
      if (!ag.online || !folk!.live(ag)) continue;
      const n = Number(ag.id.slice(1));
      const known = this.sent.get(n);
      const r = known ? VIEW_LEAVE : VIEW_R;
      const dx = Math.abs(ag.x - p.x);
      const dy = Math.abs(ag.y - p.y);
      if (dx > r || dy > r) continue;
      const x = Math.round(ag.x * Q);
      const y = Math.round(ag.y * Q);
      const rt = sim.runtimeOf(ag);
      const hp = Math.max(0, Math.min(100, Math.round((ag.hp / rt.stats.maxHp) * 100)));
      let doing: Doing = 0;
      let to = 0;
      if (rt.target && !rt.target.dead) {
        doing = 2;
        to = rt.target.id;
      } else if (rt.node && !rt.path.length) {
        doing = 3;
        to = rt.node.y * this.g.world.mapW + rt.node.x;
      } else if (rt.path.length) doing = 1;
      else {
        const body = folk!.body(ag);
        if (body && body.phase === 'work' && !body.apart && (body.act === 'craft' || body.act === 'trade')) doing = 4;
      }
      const w = ag.gear.weapon;
      const arm = w ? w.base : 0;
      const rarity = w ? w.rarity : 0;
      const worn = wornCode(ag.gear);
      if (!known || known.worn !== worn || known.arm !== arm || known.rarity !== rarity) {
        const level = sim.combatLevel(ag);
        a.push([n, ag.name, x, y, hp, level, doing, to, ag.look.tunic, ag.look.hair, ag.look.skin, arm, rarity, ag.gear.head ? 1 : 0, worn]);
        this.sent.set(n, { x, y, hp, doing, to, call, arm, rarity, worn, level });
        continue;
      }
      known.call = call;
      if (!all) {
        if (known.x === x && known.y === y && known.hp === hp && known.doing === doing && known.to === to) continue;
        // farther off: every other call (what was sent is kept, so the change goes with the next one)
        if ((dx > NEAR_R || dy > NEAR_R) && !odd) continue;
      }
      known.x = x;
      known.y = y;
      known.hp = hp;
      known.doing = doing;
      known.to = to;
      u.push([n, x, y, hp, doing, to]);
    }
    // (few: a realm has sixteen seats)
    if (!this.g.delve) for (const o of this.g.roster) if (o !== this.g.actor && !o.rt.delve && o.ref.startsWith('p:')) this.player(o, call, all, a, u);
    for (const [n, s] of this.sent)
      if (s.call !== call) {
        d.push(n);
        this.sent.delete(n);
      }
    if (!all && !a.length && !u.length && !d.length) return null;
    const out: FolkMsg = {};
    if (a.length) out.a = a;
    if (u.length) out.u = u;
    if (d.length) out.d = d;
    if (all) out.all = 1;
    return out;
  }

  /** Another player: whoever has a body in the realm, one whose connection was just lost too (they can still be hurt). */
  private player(o: Actor, call: number, all: boolean, a: FolkAdd[], u: FolkUpd[]) {
    const g = this.g;
    const p = g.p;
    const c = charOf(g, o);
    const n = -Number(o.ref.slice(2));
    const known = this.sent.get(n);
    const r = known ? VIEW_LEAVE : VIEW_R;
    if (Math.abs(c.x - p.x) > r || Math.abs(c.y - p.y) > r) return;
    const x = Math.round(c.x * Q);
    const y = Math.round(c.y * Q);
    const hp = Math.max(0, Math.min(100, Math.round((c.hp / o.rt.stats.maxHp) * 100)));
    const act = o.rt.action;
    let doing: Doing = 0;
    let to = 0;
    if (o.rt.moving) doing = 1;
    else if (act?.type === 'attack' && !act.monster.dead) {
      doing = 2;
      to = act.monster.id;
    } else if (act?.type === 'gather') {
      doing = 3;
      to = act.node.y * g.world.mapW + act.node.x;
    } else if (act?.type === 'craft') doing = 4;
    else if (this.raise && !act && holdsRope(g, this.raise, o.ref, c.x, c.y)) doing = 5;
    const { weapon, head, chest } = c.equip;
    const level = levelForXp(c.xp.combat);
    const arm = weapon ? weapon.base : 0;
    const rarity = weapon ? weapon.rarity : 0;
    const worn = wornCode(c.equip);
    if (known && known.worn === worn && known.level === level && known.arm === arm && known.rarity === rarity) {
      known.call = call;
      if (!all && known.x === x && known.y === y && known.hp === hp && known.doing === doing && known.to === to) return;
      Object.assign(known, { x, y, hp, doing, to });
      u.push([n, x, y, hp, doing, to]);
      return;
    }
    // (the tunic by the chest piece's tier is for older pages, which do not read `worn`)
    const tunic = chest ? (TUNICS[chest.tier] ?? CLOTH) : CLOTH;
    a.push([n, c.name, x, y, hp, level, doing, to, tunic, HAIR, SKIN, arm, rarity, head ? 1 : 0, worn]);
    this.sent.set(n, { x, y, hp, doing, to, call, arm, rarity, worn, level });
  }
}
