#!/usr/bin/env node
// Play a Polymath control on Bass / Lead / Cine through the running bridge
// (npm run bridge). The controls are listed in shared/synths.js.
//
//   node tools/synth.mjs lead seq2 on       sequencer II of the lead plays
//   node tools/synth.mjs bass octave -1     bass down one octave
//   node tools/synth.mjs cine clock R       cine steps on Hub letter R
import { SYNTH_PARTS, SYNTH_CHANNEL, synthCC } from '../shared/synths.js';

const [part, control, raw] = process.argv.slice(2);
const value = /^-?\d+(\.\d+)?$/.test(raw ?? '') ? Number(raw) : raw;
const ok = synthCC(part, control, value);
if (!ok) {
  console.error(`Usage: node tools/synth.mjs <${SYNTH_PARTS.join('|')}> <seq1-4|shift1-4|clock|octave|vary|density|octjump|ratchet> <value>`);
  process.exit(1);
}

const port = Number(process.env.PANEL_PORT ?? 4747);
try {
  const res = await fetch(`http://127.0.0.1:${port}/synth`, { method: 'POST', body: JSON.stringify({ part, control, value }) });
  if (!res.ok) throw new Error(`bridge answered ${res.status}`);
  console.log(`Sent: ${part} ${control} ${raw} (ch ${SYNTH_CHANNEL} CC ${ok.cc} = ${ok.value})`);
} catch (err) {
  console.error(`Could not reach the bridge on port ${port} (${err.message}). Start it with: npm run bridge`);
  process.exit(1);
}
