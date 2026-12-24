#!/usr/bin/env node
// Set a drum lane's mute or Fills from the command line, through the running
// bridge (npm run bridge). Uses the same mappings as the Beatstep.
//
//   node tools/drums.mjs cymbals 1 on        unmute cymbals lane 1
//   node tools/drums.mjs snare 2 off         mute snare lane 2
//   node tools/drums.mjs kick 1 fills 64     set kick lane 1 Fills macro to 64
//
// Parts: kick, snare, cymbals, perc. Lanes 1-4. PANEL_PORT as for the bridge.
import { DRUM_PARTS, muteCC, fillsCC } from '../shared/drums.js';

const [part, laneArg, what, value] = process.argv.slice(2);
const lane = Number(laneArg);
const body = { part, lane };
if (what === 'on' || what === 'off') body.mute = what === 'off';
else if (what === 'fills') body.fills = Number(value);

const ok = body.mute !== undefined ? muteCC(part, lane, body.mute) : fillsCC(part, lane, body.fills);
if (!ok) {
  console.error(`Usage: node tools/drums.mjs <${DRUM_PARTS.join('|')}> <1-4> <on|off|fills 0-127>`);
  process.exit(1);
}

const port = Number(process.env.PANEL_PORT ?? 4747);
try {
  const res = await fetch(`http://127.0.0.1:${port}/drum`, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`bridge answered ${res.status}`);
  console.log(`Sent: ${part} lane ${lane} ${what}${what === 'fills' ? ' ' + body.fills : ''} (ch 12 CC ${ok.cc} = ${ok.value})`);
} catch (err) {
  console.error(`Could not reach the bridge on port ${port} (${err.message}). Start it with: npm run bridge`);
  process.exit(1);
}
