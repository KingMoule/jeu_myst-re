// The river cut inside the lid, on a 160 × 36 grid: dusk is the ink, all that stands before it soot. The eight lamps
// mirror the matched beats in order. The little boat follows the comb during playback. (Its inks: ferrybox.css.)
export function ferryScene() {
  const pines = [0, 6, 10, 18, 26, 33, 40, 45, 118, 125, 130, 146, 154, 159]
    .map((x, i) => `<path transform="translate(${x} ${(i * 7) % 6})" d="M0 5l-4 8h2l-4 6h4l-1 6h6l-1-6h4l-4-6h2Z"/>`).join('');
  return `<svg class="fb-scene" viewBox="0 0 160 36" aria-hidden="true">
    <path class="fb-ink" d="M0 0h160v25H0z"/>
    <path class="fb-moon" d="M93 12l2-5 5-2 5 2 2 5-2 5-5 2-5-2Z"/>
    <path class="fb-key" d="M8 5l31-1.4L8 6.6ZM52 8l28-1.2L52 9.4ZM108 5l34-1.5L108 6.4ZM56 14l20-.9L56 15.2Z"/>
    <path class="fb-key" d="M0 19l23-6 15 5 12-4 25 8 12-3 15 2 16-6 22 4 20-7v14H0Z"/>
    <g class="fb-key">${pines}</g>
    <path class="fb-key" d="M0 24h160v12H0z"/>
    <path class="fb-ink" d="M0 25.4l72-.8L4 26.6ZM91 25l69-.4L95 26.4ZM54 28.6l42-1L56 29.8ZM106 28.4l29-.8L108 29.4ZM26 32l32-1L28 33.2ZM118 33l34-1L120 34.2Z"/>
    <path class="fb-moon" d="M92 27l16-.8L93 28.2ZM96 30.2l10-.6L97 31.4ZM94 33.4l12-.7L95 34.4Z"/>
    <path class="fb-key" d="M122 15l13-11.5 13 11.5h-3v10h-19V15ZM140 4h2.5v7h-2.5z"/>
    <path class="fb-moon" d="M130 16h3v4h-3zM137 16h4v8h-4z"/>
    ${Array.from({ length: 8 }, (_, i) => `<g class="fb-lamp" transform="translate(${24 + 16 * i} 20)">
      <path class="fb-post" d="M-1-6h2V9h-2z"/><path class="fb-key" d="M-3.2-5.8h6.4V3h-6.4z"/><path d="M-2-4.6h4L1.7 1.6h-3.4z"/></g>`).join('')}
    <g class="fb-boat"><path class="fb-key" d="M2 26h22l-5 8H7zM12 21h2v7h-2z"/>
    <path class="fb-chalk" d="M4 28h18l-1 2H5zM12.4 21.5h1.2V27h-1.2z"/>
    <path class="fb-wrens fb-chalk" d="M5 25l2 1v-1h2v1h1v1H9v1H6zM15 27l2-1v2h-2zM18 27l2-1v2h-2zM21 27l2-1v2h-2z"/></g>
  </svg>`;
}
