---
paths:
  - "src/render/**"
  - "src/ui/**"
  - "scripts/shot*"
---
## Graphics (owner request, 2026-12-14: a polished, modern 3D look that keeps the game's general look)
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
- Cloud sessions cannot look at the screen: keep visual changes small and safe there; bigger visual work is best done
  in a local `/dev` session (browser preview). Ideas are in the roadmap's Graphics section.
