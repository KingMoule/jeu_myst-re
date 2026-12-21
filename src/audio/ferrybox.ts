import { luteHz, renderPluck } from './lute';
import { sfx } from './sfx';

export const STEP_MS = 360;
export const RATE = 22050;
const STEP = RATE * STEP_MS / 1000;
const TAIL = 0.96;

// A single short buffer per performance. Restarting or closing stops even the tail.
export function windBox(beats: number[][]) {
  const out = new Float32Array((beats.length - 1) * STEP + Math.floor(RATE * TAIL));
  const pins = new Map<number, Float32Array>();
  beats.forEach((chord, beat) => {
    for (const pitch of chord) {
      let pin = pins.get(pitch);
      if (!pin) {
        pin = renderPluck(luteHz(pitch), RATE, TAIL);
        pins.set(pitch, pin);
      }
      const gain = pitch < 0 ? 0.095 : 0.072;
      for (let j = 0; j < pin.length; j++) out[beat * STEP + j] += pin[j] * gain;
    }
  });
  return out;
}

export function playBox(beats: number[][]) {
  const out = sfx.output;
  if (!out || !sfx.volume) return null;
  const { ctx, master } = out;
  const samples = windBox(beats);
  const buffer = ctx.createBuffer(1, samples.length, RATE);
  buffer.getChannelData(0).set(samples);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(master);
  source.onended = () => source.disconnect();
  source.start();
  return () => source.stop();
}
