# Codex handoff • P1-957a76b • internal only

**Lead, before assigning any work** — read this file. Record `ACK P1-957a76b | reviewed by <lead> | <disposition> | <open checks>`
in the internal session plan. Have the scribe add the first ACK for this ID to the next SPRINT update. Do not
paste this file, logs, screenshots or feature names into owner-facing output. A new ID needs a fresh ACK.

## Intake
Base was origin/main 957a76b. Candidate branch `codex/phase-1`. Check whether this handoff ID is already
on origin/main. If so, skip integration. If local only, keep the candidate branch intact. Review its diff before
switching. For a release, use a dedicated feature worktree from the updated origin/main and integrate the reviewed
Codex commit there. Never replace new main work with the old checkout. Run the QA gate, resolve any planning
conflicts deliberately, then use the normal reviewed patch release with a generic title and no teaser. No version
was reserved. The previous main deploy was green. That result does not cover this candidate.

## What to preserve
- Engine and QA — restore waits for a successful write, reports failure inline and keeps auto-save alive.
  Reject unrelated JSON and bound damaged counts. Keep a recovered backup through the first rotation and restore
  it if a quota retry fails. Schema unchanged. A server copy that fails migration must not be overwritten by
  auto-save. Late acknowledgements respect deletion and a newer local revision marker.
- Release clerk — `land --wait 0` polls once. Exit 5 means pending. Wait for the exact PR head after every
  rebase. The workflow/job names are used by the gate. Unmarked old release commits need review. Never skip
  checks, push directly to main, or drop a roadmap conflict. Recheck the current main deploy after merging.
- QA and art — follow docs/QUALITY.md. Quick browser CI, optional extended workflow, and local report comparison.
  Keep screenshots private. Assign only one heavy job at a time on the owner's PC.

## Evidence and outstanding checks
147 distinct local tests in 15 files, including SCALE=1, passed across targeted runs. Client and server builds,
three production browser configurations, a second comparison, quick mode, dev screenshot smoke test and a real
temporary Git rebase conflict passed. GitHub status reads used PR #380 and main. Merge calls were mocked.
Run the full suite on GitHub, then verify the deployed SHA. No physical phone test. Existing Vite bundle warning
remains. No changes to scheduling or repository protection. The client cannot close the last race if another
writer updates main between the final fetch and the merge. Keep releases serial.

## Follow-up for the orchestrator
- PRs #198 and #199 overlap work described in v0.151.0 and v0.131.2. Compare remaining code and tests before
  disposition. #200 overlaps an open Parties 5.0 item. Review against current interfaces before salvaging it.
  Do not merge old versions wholesale. All three were left open.
- Preserve current worktrees. Check actual commit IDs and pending changes before cleanup. Give one role
  ownership of each shared file per wave, especially game.ts, renderer.ts, and the roadmap.
- Next QA priority is simultaneous restores and writes on two devices during an interrupted connection.
  The browser test exercises local recovery. The networking tests use a fake transport.
