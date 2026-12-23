/**
 * The colour of a ground mark made of something (earth, cloth, mud) after dark. The 3D ground layer is unlit, so such a
 * mark keeps its daylight colour while the land round it sinks, and seems to glow. `night` 0..1 takes it down to the cool
 * dark of the lit ground (0 in classic 2D, where a tint covers the whole view). `warm` 0..1: firelight on it, which holds
 * some of the colour. Signals (rings, telegraphs, embers) keep their light: they are meant to be seen.
 */
export function nightInk(r: number, g: number, b: number, night: number, warm = 0): string {
  const f = (v: number, dark: number, lit: number) => Math.round(v * (1 + (dark + (lit - dark) * warm - 1) * night));
  return `${f(r, 0.2, 0.62)},${f(g, 0.24, 0.48)},${f(b, 0.36, 0.38)}`;
}
