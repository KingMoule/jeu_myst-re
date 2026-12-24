---
name: dev
description: Run one development iteration of the mystery game right here (pick a roadmap item, implement, test in the browser, PR, merge, deploy). Use when the owner asks for a dev session / "boucle de développement" / "/dev" in this repo. Optional argument = a theme or priority hint.
---

# A local development session

You lead it: `docs/OWNER.md`, then `docs/WORKFLOW.md` from "Session start" to "Release". Read them from origin/main when the
folder you were opened in is behind (`git fetch origin`, then `git show origin/main:docs/WORKFLOW.md`). An argument from the owner
("plus de contenu", "corrige les bugs") is a priority hint.

## What the owner sees
They are watching this session, and the game is a mystery to them. Nothing on screen may reveal its content: no feature,
mechanic, number, zone, item or monster name in chat, in the task list, in questions. Step names like "Choisir la prochaine
amélioration", "Implémenter", "Tester", "Publier". Speak French. The final message: the update is live, its version, the URL
(https://kingmoule.github.io/jeu_myst-re/), and what they must do (usually nothing).

## What a local session is best at
It has a real browser and a real graphics card: motion, frame times, the feel of the interface. Take that kind of polish
first when there is a choice.

- See it running: `npx --no-install vite --port <free>` from the worktree (`.claude/launch.json` serves the folder the session was
  opened in, which is not your branch), or `npm run shot`. `window.__game` in the page's
  console fast-forwards or stages a scene. Look at the console for errors.
- Before you try a fresh character in a browser, block saving (`Storage.prototype.setItem = () => {}`): a test must never
  overwrite a real save.
- Close what you opened: the preview, the browser tab, every process of yours.
