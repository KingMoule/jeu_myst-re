/**
 * Festival flourishes: small seasonal accents drawn around the player (cosmetic only, see game/seasons.ts).
 * (sx, sy) is the player's feet on screen, s the tile size in pixels, t the renderer clock in seconds.
 * `solid`: the 3D view, where the name stands lower over the head.
 */
export function drawFlourish(ctx: CanvasRenderingContext2D, id: string, sx: number, sy: number, s: number, t: number, moving: boolean, solid = false) {
  const px = Math.max(1, Math.round(s / 14));
  const dot = (x: number, y: number, c: string, k = 1) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x - (px * k) / 2), Math.round(y - (px * k) / 2), px * k, px * k);
  };
  ctx.save();
  if (id === 'sapwake') {
    // Garland Crown: a slowly turning ring of leaves and sap beads above the head; in 3D it is worn round the hair,
    // clear of the name, and the head hides its far side
    const cy = sy - s * (solid ? 0.68 : 1.08);
    for (let i = 0; i < 8; i++) {
      const a = t * 0.9 + (i / 8) * Math.PI * 2;
      const x = sx + Math.cos(a) * s * 0.26;
      const y = cy + Math.sin(a) * s * 0.07;
      const front = Math.sin(a) > 0;
      if (solid && !front && Math.abs(Math.cos(a)) < 0.8) continue;
      ctx.globalAlpha = front ? 1 : 0.55;
      dot(x, y, i % 2 ? '#e8c24a' : front ? '#8fdc6a' : '#5a9a40', i % 2 ? 1 : 1.5);
    }
  } else if (id === 'cinderwane') {
    // Kiln Embers: motes rising from the shoulders and fading
    for (let i = 0; i < 6; i++) {
      const ph = (t * 0.6 + i / 6) % 1;
      const x = sx + Math.sin(i * 2.4 + t * 2) * s * 0.3;
      const y = sy - s * 0.45 - ph * s * 0.8;
      ctx.globalAlpha = 1 - ph;
      dot(x, y, ph < 0.4 ? '#ffd27a' : '#ff8a4a');
    }
  } else if (id === 'greyrun') {
    // Reed Lantern: floats at the shoulder, sways more while walking
    const sway = Math.sin(t * (moving ? 6 : 2)) * s * (moving ? 0.06 : 0.03);
    const lx = sx + s * 0.42 + sway;
    const ly = sy - s * 0.95 + Math.sin(t * 1.7) * s * 0.03;
    ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 5);
    ctx.fillStyle = '#ffe2a0';
    ctx.beginPath();
    ctx.arc(lx, ly, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    dot(lx, ly - px * 2.5, '#8a6a3a');
    ctx.fillStyle = '#a8c4d8';
    ctx.fillRect(Math.round(lx - px * 1.5), Math.round(ly - px * 1.5), px * 3, px * 3);
    dot(lx, ly, '#ffe8a8');
  } else if (id === 'stillwhite') {
    // Frost Halo: flakes slowly circling at mid-height
    for (let i = 0; i < 5; i++) {
      const a = -t * 0.7 + (i / 5) * Math.PI * 2;
      const x = sx + Math.cos(a) * s * 0.38;
      const y = sy - s * 0.55 + Math.sin(a) * s * 0.12 + Math.sin(t * 2 + i) * s * 0.04;
      ctx.globalAlpha = Math.sin(a) > 0 ? 0.95 : 0.5;
      dot(x, y, '#ffffff');
      dot(x - px, y, '#cfe8ff', 0.7);
      dot(x + px, y, '#cfe8ff', 0.7);
      dot(x, y - px, '#cfe8ff', 0.7);
      dot(x, y + px, '#cfe8ff', 0.7);
    }
  }
  ctx.restore();
}
