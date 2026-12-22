# Studio decisions and parallel review

Internal only. Run these commands at the root of the feature worktree after the session guard. They use
Node and local Git, read files and print a digest. They never send a message, run ticket text, edit a
branch, approve a change or run a test. Existing player-report, red-main and review priorities still apply.

## Intake

Run `node scripts/studio.mjs`. Per owner the three counts mean active decisions, decisions with linked
check files and decisions with open follow-ups. The first five follow-ups are shown alphabetically by ID.
Use the files in `docs/studio/` for the full list. Counts measure documented coverage. Comparing teams by
these counts would mistake the scope of the register for quality. Start with an open check where possible.

## Before parallel work

Keep a small JSON array in `reports/wave.json` (ignored by Git, one per branch). The scribe can transcribe
the existing plan. Use a unique ID per ticket and the name of its accountable role in `.claude/agents`.
Use exact paths with /, including tests. Split work so that each file has one ticket. For sequential waves
use separate arrays at planning time and one combined list at review, consolidating repeated files under
the integration owner. Include the documentation ticket before review.

```json
[
  {
    "id": "reading", "owner": "ui-ux-designer",
    "files": ["src/ui/lore.ts", "tests/gathering2.test.ts"],
    "decides": ["collection-progress"],
    "outcome": "Resume an interrupted collection check without losing the next goal.",
    "verify": "Repeat both views and check progress is unchanged.",
    "impact": 2, "confidence": 2, "effort": 1
  }
]
```

Run `node scripts/studio.mjs plan reports/wave.json`. Give each worker just its applicable rules and
verification target. Reuse the original plan and evidence instead of copying whole transcripts. Short text
fields accept one line of at most 180 characters. Resolve collisions before dispatch. Files match ignoring
case and Unicode composition. Optional `decides` names topics the role intends to decide, including new
ones. Two owners of the same topic need a ruling even if they touch separate files. The tool cannot infer
semantic contradictions from prose.

The lead supplies three 1–3 judgments. Impact runs from minor friction to a blocked player. Confidence
runs from hypothesis through a reproducible observation to independent confirmation. Effort runs from
one contained change through a coordinated change to work across systems. Impact × confidence / effort
helps compare discretionary ideas. Probe low-confidence ideas with a short player task first. The lead
can override the order. Record the reason in the plan. A repeated gap or an untested player outcome goes
to a specialist for review before expanding scope.

## Before release preparation

Fetch origin/main per WORKFLOW. Review the actual diff and the evidence. Add these fields to each ticket,
using observed facts only. For the example, after independently checking the corresponding test:

```json
{
  "ack": ["discovery-v1"],
  "verdict": "pass",
  "observed": "tests/gathering2.test.ts passed with the state unchanged after ten pairs of views."
}
```

Run `node scripts/studio.mjs review reports/wave.json`. It compares the merge base with the worktree,
including staged and untracked non-ignored files, deletions and both ends of renames. A ticket must have
at least one change and each change must have an owner. Check new files are actually staged before
release. Acknowledge every matching active ID after checking its rule and open items. Checks are listed
once. Read their evidence yourself. Use `verdict` of `pass` for first-pass success, `fail` for failure or
`retry` for eventual success with a `followUp` ticket reference. Retry evidence stays separate in the
per-owner digest. Send only exceptions to the lead. An exit code of 1 signals a problem. A clean report
cannot prove that a claimed test ran or replace QA, GitHub checks or the final deployment check.

## Durable decisions

The lead supplies the ruling. The scribe copies the structure of `docs/studio/focus-v1.json` into a new
`docs/studio/<id>.json`. Keep one stable topic per decision, a reason, responsible role, observed result,
source, affected files and check files. Use `open` for a concrete remaining observation, required when
`checks` is empty. Use lowercase slugs for IDs and topics. For a change including a newly resolved gap,
keep the old file and add a complete new record with the same topic and `replaces` set to the previous
active ID. Resolve concurrent successors with the lead before merging. Preserve historical results.
Use the register for recurring decisions, never routine transcripts, credentials or player data.

`tests/studio.test.js` checks the live register in normal CI, including broken file references, duplicate
roots, competing successors and cycles. The branch review also flags edits to existing records. No Git
history or role prompts are read by the register test beyond checking that the named files exist.
