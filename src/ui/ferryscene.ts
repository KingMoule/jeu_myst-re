// Marquetry inside the lid, on a 160 × 36 pixel grid. The eight lights mirror
// the matched beats in order. The little boat follows the comb during playback.
export function ferryScene() {
  const pines = [0, 6, 10, 18, 26, 33, 40, 45, 118, 125, 130, 146, 154, 159]
    .map((x, i) => `<path transform="translate(${x} ${(i * 7) % 6})" d="M0 6l-3 6h2l-4 5h3l-5 6H7l-5-6h3l-4-5h2Z"/>`).join('');
  return `<svg class="fb-scene" viewBox="0 0 160 36" aria-hidden="true" shape-rendering="crispEdges">
    <defs>
      <linearGradient id="fb-dusk" x2="0" y2="1">
        <stop stop-color="#172238"/><stop offset=".65" stop-color="#ae7770"/><stop offset="1" stop-color="#ffbe76"/>
      </linearGradient>
      <radialGradient id="fb-amber"><stop stop-color="#ffb136" stop-opacity=".85"/><stop offset="1" stop-color="#e46112" stop-opacity="0"/></radialGradient>
    </defs>
    <path fill="url(#fb-dusk)" d="M0 0h160v25H0z"/>
    <circle cx="100" cy="12" r="7" fill="#ffe4a1"/>
    <path fill="#ffdfaa" d="M26 6h1v1h-1zM59 3h1v1h-1zM75 7h1v1h-1zM128 4h1v1h-1zM67 12h1v1h-1zM44 9h1v1h-1z"/>
    <path fill="#664c5a" d="M0 18l23-7 15 4 12-4 25 9 12-3 15 1 16-6 22 4 20-8v17H0Z"/>
    <path fill="#31384b" d="M0 17l32-3 29 5 10 2 24-1 16-2 14-5 35 8v4H0Z"/>
    <g fill="#162936">${pines}</g>
    <path fill="#132738" d="M0 22h160v14H0z"/>
    <path fill="#365461" d="M0 24h72v1H0zM91 23h69v1H91zM54 27h42v1H54zM106 26h29v1h-29zM26 30h32v1H26zM73 33h19v1H73zM118 32h34v1h-34z"/>
    <path fill="#d58a5f" d="M92 23h16v1H92zM96 25h10v1H96zM91 28h12v1H91zM98 31h7v1h-7zM95 34h5v1h-5z"/>
    <path fill="#392128" d="M126 13h18v10h-18zM125 24h25v2h-25zM129 25h2v4h-2zM144 25h2v4h-2z"/>
    <path fill="#101b2b" d="M123 14l12-10 12 10zM140 5h2v6h-2z"/>
    <path fill="#f3ab5f" d="M123 13h24v1h-24zM130 16h3v4h-3zM137 16h4v7h-4zM139 27h4v1h-4zM136 30h5v1h-5z"/>
    ${Array.from({ length: 8 }, (_, i) => `<g class="fb-lamp" transform="translate(${24 + 16 * i} 20)">
      <path fill="#1c1320" d="M-1 0h2v6h-2z"/><circle r="6" fill="url(#fb-amber)"/>
      <path d="M-1-2h2v3h-2zM-1 7h2v1h-2z"/></g>`).join('')}
    <g class="fb-boat"><path fill="#080f1a" d="M4 28h18l-4 4H8zM12 24h2v5h-2zM10 26h6v1h-6z"/>
    <path fill="#ffcb76" d="M5 29h16v1H5zM15 25h1v1h-1zM9 33h8v1H9z"/>
    <path class="fb-wrens" fill="#ffea99" d="M5 25l2 1v-1h2v1h1v1H9v1H6zM15 27l2-1v2h-2zM18 27l2-1v2h-2zM21 27l2-1v2h-2z"/></g>
  </svg>`;
}
