/** Original 16px action tiles. One path per pigment, built only when the bar mounts.
 * The hotkey and quantity occupy the opposite corners outside the drawing. */
type Layer = [color: string, path: string];
const glint = '#fff7ce';
const brass = '#e8af54';
const copper = '#92502a';
const art: Record<string, Layer[]> = {
  // A heated edge crossing a burst of sparks.
  rend: [
    ['#ac3522', 'M1 5h3v1h2V2h1v2h1v2h2v2h2v1h3v1h-4v2h1v2h-2v-1H8v-2H5V8H3V7H1z'],
    ['#ff802b', 'M2 3h1v1H2zM4 7h3V5h1v3h3v1H9v3H8v-2H6V8H4zM13 12h1v1h-1z'],
    [copper, 'M1 13h2v-2h2v-1h1v2H5v1H4v2H1z'],
    ['#ffd55d', 'M5 10V9h1V8h1V7h1V6h1V5h1V4h1V3h1V2h3v3h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H7z'],
    [glint, 'M6 9h1V8h1V7h1V6h1V5h1V4h1V3h2v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H6z'],
    [brass, 'M3 8h2v1h1v1h1v1h1v2H6v-1H5v-1H4v-1H3zM1 14h2v1H1z'],
  ],
  // Three tapering arcs, backlit along the outer edge.
  sweep: [
    ['#3657ac', 'M1 8h1V6h2V4h3V3h5v1h2v2h1v4h-1V8h-2V7H8v1H6v1H5v1H3v2H2v2H1z'],
    ['#55b8ef', 'M1 9h1V7h1V6h2V5h2V4h5v1h2v2h-2V6H7v1H5v1H4v1H3v1H2v2H1zM5 13v-2h2V9h4v1H9v1H7v1H6v1z'],
    ['#b6faff', 'M2 7h1V5h2V4h2V3h5v1H7v1H5v1H4v1H3v1H2zM8 14v-1h2v-1h2v1h-1v1z'],
    [glint, 'M11 1h1v2h2v1h-2v2h-1V4H9V3h2zM4 10h1v1H4z'],
  ],
  // A heart protected by two small leaves.
  wind: [
    ['#197667', 'M2 5h1V4h4v1h2V4h4v1h1v4h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4v-1H3V9H2z'],
    ['#50c882', 'M3 5h4v1h2V5h4v3h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5V9H4V8H3z'],
    ['#bafa98', 'M4 6h2v1H5v1H4zM10 6h2v1h-2zM1 10h2v2h2v2H3v-1H2v-1H1zM15 10h-2v2h-2v2h2v-1h1v-1h1z'],
    [glint, 'M7 7h2v1h1v2H9v1H7v-1H6V8h1zM7 1h2v2H7z'],
  ],
  // Faceted amethyst with a white central flare.
  trance: [
    ['#7043ad', 'M7 1h2v2h2v2h2v2h2v2h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1V7h2V5h2V3h2z'],
    ['#af78f8', 'M7 2h2v2h1v2h2v1h2v2h-4v2H9v2H7V9H3V7h2V6h1V4h1zM2 12h1v1H2zM13 3h1v1h-1z'],
    ['#edd0ff', 'M7 3h1v4H5V6h1V5h1zM8 9h3v1h-1v1H9v1H8zM3 3h1v1H3zM12 12h1v1h-1z'],
    [glint, 'M7 5h2v2h3v2H9v2H7V9H4V7h3z'],
  ],
  eat: [
    ['#c69c70', 'M1 12h2v-1h1v-1h2v2H5v1H4v2H2v-1H1z'],
    [glint, 'M1 12h2v-1h1v-1h1v2H3v1H1zM3 14h1v1H3z'],
    ['#983e24', 'M4 8h1V6h1V4h2V3h5v1h1v1h1v4h-1v2h-2v1h-2v1H6v-1H5v-1H4z'],
    ['#e07b35', 'M5 8h1V6h1V5h1V4h5v1h1v3h-1v1h-2v1H9v1H6V9H5z'],
    ['#ffcf73', 'M6 7h1V5h2V4h3v1H9v1H8v2H6zM11 8h2v1h-2zM6 10h1v1H6z'],
    [copper, 'M9 6h1v2H9zM11 5h1v2h-1z'],
  ],
  drink: [
    [copper, 'M6 1h4v3H6z'],
    [brass, 'M6 1h4v1H6zM5 4h6v1H5z'],
    ['#93b0c0', 'M6 5h4v2h2v1h1v1h1v4h-1v1h-2v1H5v-1H3v-1H2V9h1V8h1V7h2z'],
    ['#49354a', 'M7 5h2v3h2v1h2v4h-2v1H5v-1H3V9h2V8h2z'],
    ['#bc2647', 'M3 10h4V9h6v4h-2v1H5v-1H3z'],
    ['#ff6672', 'M3 10h4V9h5v1H8v2H7v1H5v-1H3z'],
    [glint, 'M5 3h6v1H5zM4 8h2v1H5v2H4zM10 11h1v1h-1z'],
  ],
};

export function actionIcon(id: string, fallback: string): string {
  const layers = art[id];
  if (!layers) return fallback;
  return '<svg viewBox="0 0 16 16" width="32" height="32" shape-rendering="crispEdges" aria-hidden="true">' +
    layers.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('') + '</svg>';
}
