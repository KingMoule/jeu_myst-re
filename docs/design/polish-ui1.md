# Polish UI 1: a batch of small interface fixes (polish lane, 2026-12-20)

Owner: ui-ux-designer. Branch `feat/polish-ui1`. Files: `src/ui/*`, `tests/*` only (no `src/game`, `src/data`, `src/net`,
`server/`; no save-shape change). Both views and the phone layout keep working; English text; emoji unchanged.

Sources: ROADMAP S2.4 follow-up (party frame on the home server), ROADMAP "Polish" (finger-size realm-table name links,
XP per hour in the skill tooltip, time left on Urgent orders in the Contract Board header), baseline shots of v0.196.0
(`npm run shot -- --views town,mobile,classic,ui`): `ui-character.png` (a gold "Goal complete" toast drawn straight over
the panel's slot labels, hard to read), `ui-m-realm.png` (name links in ~22 px rows), `ui-station-contracts.png` (no
cue for which notice you can fill now; "(1 guests"), `ui-m-profile.png` ("1 deaths"), `mobile.png` (the season line
under the minimap breaks as "2d / 17h left").

Not in this batch: the Questbook's 'zone' marker (already shipped in v0.195.0: `questbook.ts` `hudArea`).

## Items
1. Party frame on the home server: "X now leads the party" / "X was removed" only once the realm shows it.
2. Toasts readable over panels and bright ground: a soft dark band behind the text.
3. Finger-sized name rows in the realm tables on touch.
4. Contract Board clarity: the notices you can fill now have a primary Deliver button; a notice about to come down
   turns amber; the header sums up urgent notices and their time left.
5. XP per hour in the skill tooltips (skills panel and the health frame's XP bar), with the time to the next level.
6. Copy and wrap: "1 guest", "1 death", the season line never breaks inside its time.

## Build plan

### Skeleton (committed)
- `src/ui/text.ts` (done, tested in `tests/uitext.test.ts`): `plural(n, one, many?)` -> `"1 guest"`, `"1,204 kills"`;
  `keepTogether(s)` -> spaces become U+00A0; `urgentSummary(open, now)` -> `''` | `"1 urgent · ends in 2h 22m"` |
  `"3 urgent · first ends in 12m 5s"`.
- `src/ui/style.css`: token `--amber: #e8a86a` and class `.warn { color: var(--amber); }`.
- `src/ui/skillrow.ts`: `class XpRate { sample(xp, t); perHour(skill, t) }`, `xpRateLine(perHour, left, fmt)` (stubs).
- `src/ui/partyapi.ts`: `type PendingKind`, `type PendingView`, `class PendingConfirm { expect; check; size }` (stubs).
- `it.todo` blocks at the end of `tests/skillrow.test.ts` and `tests/partyui.test.ts`.

### §1 Party confirmations wait for the realm (`partyapi.ts`, `partyui.ts`, `tests/partyui.test.ts`)
Problem: `src/ui/partyui.ts` ~265 and ~272 call `report(api.setLeader(ref), '<name> now leads the party.')`. On the
home server `act()` goes through `g.remoteOp` and answers `PARTY_SENT` (`ok: true`) at once (src/game/ops.ts ~116), so
the toast claims a change the server has not made (and may refuse; the realm view toasts refusals itself).

`PendingConfirm` (partyapi.ts), fill the stubs:
- private `waits: { kind: PendingKind; ref: Ref; text: string; at: number }[]`.
- `expect(kind, ref, text, nowS)`: remove any wait with the same `kind` and `ref`, then push `{ kind, ref, text, at: nowS }`.
- `check(view, nowS)`: walk the waits; a wait is *confirmed* when
  `kind === 'lead'`: `view !== null && view.leader === ref`;
  `kind === 'kick'`: `view === null || !view.members.some((m) => m.ref === ref)`.
  Confirmed waits: their `text` goes into the returned array (in wait order) and they are removed. Unconfirmed waits
  with `nowS - at > timeoutS` are removed without returning their text. Others stay.
- `size`: `waits.length`.

Wiring (partyui.ts):
- `Kit` gets `pending: PendingConfirm`; `kit()` creates `new PendingConfirm()` next to `api`.
- In `mountPartyUI`, destructure `pending` too, and add next to `nameOf`:
  `const confirm = (r: PartyResult, kind: PendingKind, ref: string, text: string) => { if (g.remoteOp && r.ok) { pending.expect(kind, ref, text, performance.now() / 1000); for (const f of redraw) f(); } else report(r, text); };`
- The `[data-lead]` handler becomes `confirm(api.setLeader(ref), 'lead', ref, \`${nameOf(ref)} now leads the party.\`)`
  and `[data-kick]` `confirm(api.kick(ref), 'kick', ref, \`${nameOf(ref)} was removed from the party.\`)` (compute the
  name before the call, as now). Solo (`g.remoteOp` null) behaves exactly as today.
- In `refresh()`, first line after `const v = api.view();` (before the `if (!v)` return):
  `for (const t of pending.check(v, performance.now() / 1000)) say(t, PARTY_CHAT_COLOR);`
- Import `PendingConfirm`, `type PendingKind` from './partyapi'.

Tests (fill the four `it.todo` in tests/partyui.test.ts, pure, no Game needed; views built as literals
`{ leader: 'player', members: [{ ref: 'player' }, { ref: 'a1' }] }`):
- lead: expect at t=0, check with old leader -> `[]`, size 1; check with `leader: 'a1'` -> `['A now leads the party.']`,
  size 0; a second check -> `[]`.
- kick: confirmed when `a1` is no longer in members; a separate wait confirmed by `check(null, …)`.
- same kind+ref twice -> size 1 and the newest text is returned.
- timeout: `new PendingConfirm(10)`, expect at t=0, check at t=10.5 with an unchanged view -> `[]` and size 0.

Acceptance: the four tests pass; `npx vitest run tests/partyui.test.ts tests/party*.test.ts tests/s24-party-ops.test.ts`
green; solo party frame unchanged (a leader change still toasts at once).

### §2 Toast band (`style.css`)
Problem: `.toast` (style.css ~281) is gold serif text with only a text-shadow; over an open panel (ui-character.png)
or snow it reads poorly.
Change the `.toast` rule (keep everything already there) by adding:
`padding: 3px 34px; border-radius: 3px; background: linear-gradient(90deg, rgba(12, 9, 6, 0) 0%, rgba(12, 9, 6, 0.66) 20%, rgba(12, 9, 6, 0.66) 80%, rgba(12, 9, 6, 0) 100%);`
In the phone block (style.css ~436 `.toast { font-size: 15px; ... }`) add `padding: 3px 22px;`.
Acceptance: shot `custom.png` / `custom-mobile.png` (staging below): toast text sits on a dark band fading at both
ends, no hard box edge, fully legible over the Contract Board panel; the keyframe animation is untouched.

### §3 Finger-sized realm name rows on touch (`style.css`)
Problem: `ui-m-realm.png`: the Online table's name links (`.alink`, ui.ts ~1117) sit in ~22 px rows; on a phone a tap
hits the wrong adventurer. Add inside the existing `@media (pointer: coarse) { ... }` block (style.css ~376), after
the `tr.click td` line:
```
  /* names you tap in the realm tables (Online, Leaderboards, Guilds): a finger-high row */
  #realm tr:has(.alink) > td { padding-top: 10px; padding-bottom: 10px; }
  #realm td .alink { text-underline-offset: 3px; }
```
Acceptance: `ui-m-realm.png` rows with a name are >= 36 px apart, the header row unchanged, nothing clipped
sideways; desktop `ui-realm.png` unchanged.

### §4 Contract Board clarity (`ui.ts` only; with §5 and §6b in the same ticket)
In `renderContracts()` (ui.ts ~1536):
- Row button: `<button data-ct="${c.id}" ${ok ? 'class="primary"' : 'disabled'}>Deliver</button>`.
- Row expiry: if `left < 300` render `<span class="warn">expires in ${fmtDuration(left)}</span>`, else the current
  `<span class="dim">expires in …</span>`.
- The existing inline-styled Urgent tag and "to <why>" span keep their look (do not restyle them).
- Header: the `stationShell` title becomes
  `` `Contract Board <span class="sub">${C.byPlayer} delivered by you · ${C.fulfilled} in all${urg ? ` · <span class="warn">${urg}</span>` : ''}</span>` ``
  with `const urg = urgentSummary(C.open, g.now);` (import from './text').
In `grandHtml()` (ui.ts ~1408): the line button becomes `class="primary"` when `have > 0`:
`<button data-gd="${l.mat}" ${have > 0 ? 'class="primary"' : 'disabled'}>Deliver</button>`.
Acceptance: staged shot (below) shows gold-bordered primary Deliver buttons on fillable notices, disabled ones as
before, the header's amber "N urgent · … ends in …"; phone sheet header wraps under the title cleanly.

### §5 XP per hour in the skill tooltips (`skillrow.ts` + test; wiring in `ui.ts`)
`XpRate` (skillrow.ts), fill the stubs:
- private `samples: { t: number; xp: Record<string, number> }[]`.
- `sample(xp, t)`: let `last` = last sample. If `last` and `t < last.t`: clear. Else if `last` and `t - last.t > gapS`:
  clear. Else if `last` and `t - last.t < stepS`: return (keep). Push `{ t, xp: { ...xp } }`. Then drop from the
  front while `samples.length > 1 && t - samples[0].t > windowS`.
- `perHour(skill, t)`: `0` if fewer than 2 samples, or `t - last.t > gapS` (stale), or `span = last.t - first.t < 60`.
  `gain = (last.xp[skill] ?? 0) - (first.xp[skill] ?? 0)`; `0` unless `gain > 0`; else `gain / span * 3600`.
- `xpRateLine(perHour, left, fmt)`: `''` unless `Number.isFinite(perHour) && perHour > 0`. With `left > 0`:
  `` `${fmt(perHour)} xp/h lately · next level in about ${fmtDuration((left / perHour) * 3600)}` ``; else
  `` `${fmt(perHour)} xp/h lately` ``. Import `fmtDuration` from '../core/util'.
Tests (fill the five `it.todo` in tests/skillrow.test.ts, pure): feed `{ logging: 0 }` at t=0, `{ logging: 100 }` at
t=30 -> perHour 0 (span 30 < 60); `{ logging: 200 }` at t=60 -> 12000; a sample 5 s after the last is ignored (stepS
10); after 700 s of steady samples the first kept sample is within 600 s; a jump of 120 s or `t` going back clears
(perHour 0 right after); a skill that did not move -> 0; `perHour('logging', last + 61)` -> 0 (stale);
`xpRateLine(12000, 6000, fmt)` -> `'12000 xp/h lately · next level in about 30m 0s'` with the test file's `fmt`;
`xpRateLine(0, 10, fmt)` -> `''`; `xpRateLine(500, 0, fmt)` -> `'500 xp/h lately'`.
Wiring (ui.ts):
- Import `XpRate, xpRateLine` from './skillrow' (extend the existing import at ~18). Field next to `lastSkill`:
  `/** Recent XP per hour for the tooltips (skillrow.ts). */ private xpRate = new XpRate();`
- In `update(dt)` inside `if (this.hudTimer <= 0) { ... }` before `this.updateHud();`:
  `this.xpRate.sample(this.g.p.xp, this.g.now);`
- `xpTip()` (~598): after the `next` div add `const rate = xpRateLine(this.xpRate.perHour(id, this.g.now), lp.need - lp.cur, fmt);`
  and insert `${rate ? `<div class="dim">${rate}</div>` : ''}` right after `${next}`.
- Skills panel tooltip (~1086): after `<div>${skillXpLine(lq, fmtNum)}</div>` insert
  `${rate ? `<div class="good">${rate}</div>` : ''}` with `const rate = xpRateLine(this.xpRate.perHour(s.id, g.now), lq.need - lq.cur, fmtNum);`
  computed inside the tip callback.
Acceptance: tests pass; hovering Logging after chopping for a minute shows "N xp/h lately · next level in about …"
(manual or `--eval` check below); nothing shows for idle skills.

### §6 Copy and wrap
a. `src/ui/profile.ts` ~153: `${p.kills.toLocaleString()} kills · ${p.deaths} deaths` ->
   `${plural(p.kills, 'kill')} · ${plural(p.deaths, 'death')}` (import `plural` from './text').
b. `src/ui/ui.ts` ~1428 (in the §4 ticket): `(${last.guests} guests` -> `(${plural(last.guests, 'guest')}`.
c. `src/ui/seasons.ts` ~14: wrap both durations: `${keepTogether(fmtDuration(fest.end - g.now))}` and
   `${keepTogether(`${fmtDuration(end - g.now)} left`)}` (import `keepTogether` from './text'). Nothing else changes.
Acceptance: `mobile.png` season line reads "🌱 The Sapwake ·" / "2d 17h left" (break before the time, never inside);
`ui-m-profile.png` says "1 death" for one death.

### Verification (all items)
`npm run build`; `npx vitest run tests/uitext.test.ts tests/skillrow.test.ts tests/partyui.test.ts tests/party4.test.ts tests/s24-party-ops.test.ts tests/qa_1034b.test.ts tests/profiles.test.ts tests/seasons.test.ts`;
then one shot run (brief in the PLAN report: `--views town,mobile,classic,ui` with the Contract Board staging eval).
