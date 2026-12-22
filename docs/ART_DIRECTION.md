# Art direction • town and street light

For the technical artist, world builder and UI reviewer. Keep this guide and all captures internal.

## Read the scene in three passes

1. At phone width the person, path and interaction point should read before decoration. Reserve the
   roof centre above the eave for the label. Leave the centre of the road quiet under feet.
2. At ordinary zoom the roof colour and a distinct cut in brass identify each trade. Use shape as well
   as hue. No text or font icons in the art. Retain the palette of each settlement.
3. Close up, show what the building is made of. Wood has a warm lit edge and a deep join. Stone has
   cool block joints. Pick a small human detail such as cut logs or the grate, then leave breathing room.

## Material and light

| Material | Dark | Mid | Light | Use |
| --- | --- | --- | --- | --- |
| Timber | #3a231d | #73452d | #bd8951 | lintels, braces, door boards |
| Dressed stone | #292732 | #595462 | #a59e99 | harder edges on the forge and vault |
| Hammered brass | #69462e | #bd7734 | #ffe4a0 | narrow bevels and small roof caps |
| Cut sign | #282331 | #efae4b | #fff0ad | seven-pixel motif on an eleven-pixel plate |
| Lantern glass | #a45c30 | #ffd27a | #fff4cf | reserve the hottest colour for a tiny core |

The roof colour remains the local hue. Shift its linear intensity from 0.64 at the eave to 1.30 at the
ridge. Keep dark joints visible at noon. Use the wall clock's existing dusk value, with a stable offset
from the address. Both views use the same smooth ramp. Keep real-time light changes small at full dark.
Panes stay divided when lit. The brightest points sit inside them, with a weaker pool beneath the door.
Preserve the cool night environment around those small warm areas.

## Drawing rules

- One tile spans 16 art pixels. Keep the source in towncraft.ts. A cut is seven rows of seven bits,
  leftmost bit first. Render the same runs to the classic cache and along the actual 3D roof plane.
  Never paint an upright sign as a screen overlay. Test the shortest roof before widening a sign.
- A station with a site override keeps its regional look. The inlay belongs to the fixed solo crossing.
  Use integer local coordinates with the world-centred offset. Keep the existing road grain visible.
  Worn stone must never glow, pulse or suggest an actionable target.
- Bake the front once, use the existing atlas and batch trim with solid geometry. Share panes and halos.
  Check the player fade in both directions. Avoid a mesh, texture, point light or timer per ornament.
- Tiny light effects may use the existing overlay before labels. Make motion continuous across frames,
  anchor it to the source, fade it in, stop below readable scale and respect reduced motion. Never use
  gameplay RNG, change a save or rely on sound to make the effect intelligible.

## Acceptance

Run tests/towncraft.test.ts, tests/drawcalls.test.ts, tests/stationlabel.test.ts, tests/props.test.ts and
tests/nightlights.test.ts. Repeat the production checks in QUALITY.md. For art review use the following
commands from the worktree in PowerShell. Keep output under reports/.

```
npm run shot -- --views town,night,wild,classic,mobile --phone 360 --out reports/art-wide
npm run shot -- --views town,night,classic,mobile --phone 320 --eval 'window.__renderer.dayOverride=0.24' --out reports/art-small
npm run prof -- --scene busy --cpu 4 --secs 6 --warm 4 --top 20
```

Check the four corners of the plate, mullions, silhouette, street-level contrast, label spacing and the
road underfoot. Check day at 0.24 and night at 0.8. Compare the same camera, crowd, quality level and
time when investigating speed. The busy profile randomizes the crowd. Separate CPU render submission
from total frame time. A single pair of live runs cannot establish a change in GPU performance.
