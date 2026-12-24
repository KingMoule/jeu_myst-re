# Quality checks

Use a clean worktree. Keep screenshots, raw errors and details of the game out of owner-facing messages.
On the owner's PC every command below goes through `scripts/slot.sh` (`docs/AGENT_RULES.md`). Never use the home server
for QA.

## Browser checks

Build first with `npm run build`. The checks exercise the files in `dist` on loopback with fresh Chromium
contexts and a fake clipboard. They do not rebuild or open the owner's browser profile.

| Command | Scope |
| --- | --- |
| `node scripts/qa.mjs --quick` | Production smoke test, fallback view, keyboard routes, dialog cancellation and restore failure/retry. Runs in the build job before publishing. |
| `node scripts/qa.mjs` | Also WebGL desktop, touch emulation at 360 px and rotation between 320×568 and 812×375. See PLAYTEST_P6.md. |
| `node scripts/qa.mjs --stress` | Also 100 open/close cycles on the phone, with Chromium CPU throttled 4×. |
| `node scripts/qa.mjs --baseline reports/before.json` | As above, also shows percentage change in startup and mean frame interval by configuration. |
| `npm run shot` | Dev-server views and staging for manual review. A page or console error exits nonzero. |

If Chromium is missing: an installed Chrome or Edge is used. In the cloud, `npx playwright-core install --only-shell
chromium`; on the owner's PC a download needs their yes.
For a comparison, run the baseline build first, copy `reports/quality.json` to `reports/before.json`,
build the candidate, then run with `--baseline`. Keep hardware and browser version fixed. Each run overwrites
quality.json. Positive time deltas are slower. The 20-frame sample is a diagnostic, not a performance budget.
Repeat measurements before attributing changes to a patch. The local PNGs in reports/ are ignored by Git.

The gate checks for startup failures, uncaught errors, a stalled clock, an undersized canvas, a blank centre,
wrong renderer, overflow and an obstructed restore button. The fallback test rejects an unrelated code, injects
one storage refusal, verifies the error and continued auto-save, then retries and checks the restored name after
reload. It suppresses only the one expected console error. The HUD test checks stable controls across repeated
updates, icon bounds and keyboard activation. Touch emulation also checks tap, hold and swipe, a long player name
and a notification above an open sheet. Inspect individual screenshots for clipping, other
overlaps, style and readability. Phone emulation does not measure real phone performance.

The full browser run also opens the ferryman’s box in each configuration. `scripts/ferryqa.mjs` follows the
visible hints with Enter or taps, checks the three restorations, minimum control size, recall and silent mode,
then closes during the encore and reopens it. Each case uses a fresh browser context with no replay marks.
For a listening pass, compare the three completed airs and the encore with Sound and Music on, then mute either.

## Long tests and automation

For a local performance pass, keep the machine quiet, run one command at a time and compare several runs
on the same host. No adjustment to local limits. Run these in a fresh PowerShell session.

```powershell
$env:HM_TEST_WORKERS = '1'
$env:POP2_BENCH = '1'
node node_modules/vitest/vitest.mjs run tests/pop2scale.test.ts
node --expose-gc node_modules/vite-node/vite-node.mjs scripts/retention.ts
```

The isolated memory probe warms both market indexes and drops the market. Three false values mean all
three samples were collected. Investigate repeated retention with heap snapshots. GC timing varies.
In the browser stress report compare DOM nodes, listeners and heap bytes after warm-up. Look for steady
growth over several runs. The game remains active during sampling, so absolute counts can vary.
The retained field counts detached box launchers still reachable via weak references after collection.
The stress check tolerates up to two recent controls. A growing chain indicates a focus or handler leak.
Never capture the previous active element inside a callback retained by its replacement.

On GitHub use **Extended quality checks** (manual dispatch, read-only, no deploy). It runs the scale suite with
`SCALE=1`, storage and release tests, and the three browser cases. The artifact contains the metrics JSON only.
The regular Test & deploy build still runs the full suite on GitHub. The quick browser check runs before upload.

Local equivalent for the long tests in PowerShell, in a fresh shell:
```powershell
$env:HM_TEST_WORKERS = '1'
$env:SCALE = '1'
node node_modules/vitest/vitest.mjs run tests/scale3.test.ts tests/savediet.test.ts tests/savespace.test.ts tests/release.test.js
```
The scale suite covers a crowded live update, an offline day and the size of a 30-day state. Compare to the
budgets in tests/scale3.test.ts. For a pure optimization, compare `npx --no-install vite-node scripts/simhash.ts` on base and
candidate using the same runtime. Use `--expect <hash>` to fail on drift.

## Release checks

The release script expects the **Test & deploy** workflow and its **build** job. Keep those names in sync
with tests/release.test.js. Re-prepare only a release marked by this script. Hand back older prepared commits
for inspection. A changed base means new checks. Exit 5 means repeat `land` or `deploy`, never skip CI.
An ambiguous roadmap change needs a human or orchestrator decision. Never discard either branch's open tasks.
Only the GitHub repository's merge policy can enforce a fresh base for merges outside this script.
