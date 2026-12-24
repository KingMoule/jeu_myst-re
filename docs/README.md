# Where each instruction lives

One rule, one place; other files point to it. Before you add a rule, find the file whose readers need it.

| What | Where | Who loads it |
|---|---|---|
| Facts and rules every task needs | `AGENTS.md` (imported by `CLAUDE.md`) | every session, every role and critic |
| Git, the owner's PC, tests, reports | `docs/AGENT_RULES.md` | every agent, when it starts |
| Rules for one part of the code | `.claude/rules/<area>.md`, with `paths:` | whoever works on those files |
| What one kind of agent does | `.claude/agents/<name>.md` | that agent |
| What the owner wants, what is on hold | `docs/OWNER.md` | the lead, when planning |
| How a session is led, and released | `docs/WORKFLOW.md` | the lead |
| What only a cloud session does | `docs/SESSION_PROTOCOL.md` | cloud leads |
| Who owns what, the critics panel | `docs/TEAM.md` | the lead |
| Checks in a browser, long tests | `docs/QUALITY.md`; the look: `docs/LOOKBENCH.md`, `docs/ART_DIRECTION.md` | who runs them |
| File and decision checks for parallel roles | `docs/STUDIO.md`, `docs/studio/*.json` | the lead, when several roles work side by side |
| An exact procedure | a script in `scripts/`, its usage at the top | who runs it |
| What to build next | `docs/ROADMAP.md` (open items); one feature: `docs/design/<slug>.md` | the lead, the owning role |
| Tonight's plan | `docs/SPRINT.md` | the lead |
| What happened and why | `docs/DEVLOG.md`, `docs/CRITICS.md` | searched, not read |
| Between Claude and Codex | `docs/CODEX_HANDOFF.md` (Codex writes), `docs/CODEX_TASKS.md` (we write) | both leads |

How to write one:
- The rule as it is today, and the reason when it is not obvious. History (dates, versions, what it was before) goes to
  the DEVLOG; the owner's words keep their date, because that is how a contradiction is settled.
- Something that went wrong becomes a rule in the file above, a test, or a script. A lesson left on the board is lost.
- A rule a script or a test can enforce is not written twice: name the script.
- `tests/instructions.test.js` checks that named files and commands exist, that every agent points to the common rules, and
  that what every agent loads stays small.
