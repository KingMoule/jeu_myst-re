# Codex handoff • P5-e01077f • internal only

**Lead, before planning or assigning work** — read this file. Record
`ACK P5-e01077f | reviewed by <lead> | <disposition> | <open checks>` in the internal plan.
Add the first ACK to SPRINT. Keep all art details, filenames, screenshots and logs private.

## Intake
- Owner decision, Dec 22: stay on the Web, computers only, one URL. No installer work. Keep
  reports spoiler-free. Claude owns FPS work. Reconcile renderer.ts and three/world3d.ts with
  feat/fps before its release. Preserve both changes and rerun visual QA on the combined build.
  Smooth camera movement, visual quality and interactive bot density are evaluation priorities.
- P8 landed at 5bcb8b7 in #393. This phase integrates main through #404. Keep the pinned clock
  fix in tests/chatbuy.test.ts from main. The first run on #395 straddled the 0.85 day phase.
  Verify the handoff ID and deployment on origin/main. Run `node scripts/studio.mjs` and use STUDIO.md.
- Read ART_DIRECTION.md before changing town art. Keep the seven native cuts, shared shop painter,
  low-contrast solo inlay, light ramp and motion preference. Technical artist owns rendering. QA owns
  the cross-view pass. Keep UI informed of the roof label reserve. No state, balance or server changes.

## Evidence
- Run 51083707626 passed s35-keeper but qa_l3 lacked a qualifying random notice. It now stages
  one with postNeed after the 400 ticks. Refusal, resource and removal checks are unchanged.
  Local retest with related suites passed (24 checks) and both TypeScript checks passed.
- PR #395 run 51077503367 failed s35-keeper at the staged lay after 400 live updates. The original
  passed locally. An isolated depleted-stock probe reproduced the same assertion, though CI did
  not log the inventory. Stage the blocks immediately before that action. All 1200 updates,
  keeper checks, ledger checks and assertions remain. No simulation or production change for this fix.
- Local Chromium views at 1280×720, 360 and 320 px. Verified day, night and classic. A fixed camera
  and crowd on e01077f gave 72 draws at noon and 73 at night with or without the patch. The added
  geometry cost about 1.1% in these frames. The median CPU render call was 4.2 to 4.3 ms at noon
  and 3.6 to 3.3 ms at night (60 samples each after warm-up). The reduced-motion probe counted four
  wing effects when enabled and zero when suppressed.
- Separate 4× CPU busy samples were 39 and 29 fps across two different builds, lighting conditions and
  randomized crowds. Do not infer a speedup or slowdown from those. Check GPU cost on real hardware.
- QA follow-up P5-R2.1: local optional timing measured 3.02 ms and 3.18 ms with other Node work active
  (3 ms limit). Gameplay and benchmark files unchanged. Keep the threshold and the timing history.
  Further run measured 3.84 ms. On a clean detached e01077f without this patch it also missed at
  3.49 ms. The other 18 checks passed. These are separate runs, not an estimate of a patch delta.
  A further attempt measured 3.27 ms. Owner accepted the GitHub gate for this one pre-existing
  optional issue. Keep measuring under low load before opening any engine work.

## Open
- Follow-up for server QA, separate from graphics. On 3cc44b9, local r2livebench.ts --minutes 2
  at --folk 320, 1280, 2560 and 5120 (one run each, no sockets), peak save stalls were 53, 156,
  253 and 651 ms. The last run had 5140 total, 2062 online, 589 live, tick p95 5.02 ms and
  four-view encoding p95 61.40 ms. Restart printed DIFFERENT despite equal displayed totals
  and zero logged errors. The first three printed the same. No conclusion about data loss.
  Reproduce under controlled load, compare exact pre-close, stored and reopened state by ID
  before raising caps. Test interaction latency separately. No FPS or production changes here.
- Laptop and desktop checks at 1080p and 1440p, a listening pass, unprompted discovery and interrupted
  restore across computers remain open. Keep the P1–P4 and P6 safeguards. Avoid overlapping worktrees.
  Release serially and verify the merged revision.
