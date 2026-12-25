---
paths:
  - "src/render/**"
  - "src/ui/**"
  - "scripts/shot*"
---
# Changing what is drawn

The goal is a polished, modern 3D look that keeps the game's own character: refine, never restyle wholesale.
- The game renders in 3D by default (`render/three/world3d.ts`, WebGL under the 2D canvas). Classic 2D stays available
  (`settings.classic2d`, `?2d` in the URL) and is the automatic fallback without WebGL: **both must keep working**.
- Anything standing in the world must be drawn with `Renderer.drawSprite`: in 3D every sprite canvas becomes an instanced
  voxel model automatically (`three/voxel.ts`). Raw `ctx` drawing of standing things floats as a flat overlay in 3D.
- Ground marks (rings, telegraphs, stair props) go through `Renderer.onGround` (or the 3D decal ctx for modules), so
  feet and walls cover them. Names, bars, text and effects stay 2D overlays placed with `worldToScreen(x, y, h)`.
- Light of the day: `render/daylight.ts` (cosmetic day/night on the wall clock). Pin it with
  `window.__renderer.dayOverride = 0.8` (night) when testing; `npm run shot` has a `night` view.
- New stations get a 3D house wearing their 2D facade; anything that is not a house needs a case in
  `three/buildings3d.ts`. Buildings fade while the player is behind them.
- Hot paths: nothing allocated per frame, repeated meshes instanced, canvases cached. Frame cost before and after:
  `npm run prof -- --scene busy --cpu 4 --secs 6 --warm 4 --top 20`. FPS is never paid for with the look, nor the reverse.
- The starting town: read `docs/ART_DIRECTION.md` first (native cuts, shared shop painter, inlay contrast, light ramp).
- Judge on pictures: `npm run look` before and after (`docs/LOOKBENCH.md`), `npm run shot` for whole scenes. Check 3D, classic
  2D, at desktop sizes (no phone: `docs/OWNER.md`); a page error is a defect. What a still cannot prove, say so in your report.
- Menus, HUD and any letters: `docs/design/menus-cut.md` is the law ("The Cut"), `tests/cutlaws.test.ts` holds it. A new window is laid from the kit
  (`src/ui/kit/`, `src/ui/cut/`), with a silhouette of its own if it is opened every day.
