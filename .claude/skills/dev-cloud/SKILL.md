---
name: dev-cloud
description: Start the mystery game's cloud development session right now (same job as the nightly scheduled one), so it runs in Anthropic's cloud without using this computer. Use when the owner asks to launch a dev session in the cloud / "lance une session dans le cloud" / "/dev-cloud".
---

# Launch the cloud dev session now

1. Load the tool: `ToolSearch` with `select:RemoteTrigger`.
2. Call `RemoteTrigger` with `{action: "run", trigger_id: "trig_011SZhCWu2J2FPVtcbEg4Hsw"}`
   (scheduled task "Mystery game - nightly dev sessions"; its prompt tells the agent to follow CLAUDE.md and
   docs/SESSION_PROTOCOL.md in NIGHT mode).
3. Tell the owner, in French and without any spoiler, that a session has started, that the update will appear on
   https://kingmoule.github.io/jeu_myst-re/ once it is published (usually within an hour), and that they can follow it
   at https://claude.ai/code/routines/trig_011SZhCWu2J2FPVtcbEg4Hsw
4. If the run fails to start, use `list_runs` / `get_run_log` to diagnose, and explain the problem without spoilers.
   Never paste run titles or logs to the owner: they may describe game content.
