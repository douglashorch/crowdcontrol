// Writes Polymath note grids live, through the PolyWrite device
// (devices/PolyWrite.amxd, built by tools/build_polywrite.py; one copy
// anywhere in the set reaches every Polymath).
//
// Inside Polymath, each sequencer's grid listens on a Max channel named
// "<n>I_to_note_grid" ... "<n>IV_to_note_grid", where <n> is the 3-digit
// number Live gives that Polymath when the set loads (064 BASS, 068 LEAD,
// 075 CINE in V1_7/V1_8; tested 2026-12-03). PolyWrite takes OSC on UDP
// 9120: /to <channel>, then /msg <message>. A grid takes "clear" and
// "setcell <column> <row> 0|1" (both from 1), as from Push's pads, and
// Polymath plays what the grid holds from its next step on.
//
// Go easy on Live: Polymath rebuilds its playback memory after every cell
// that changes, so this writer (1) remembers what each grid holds and only
// touches the cells that differ (no clearing, no gap), and (2) sends in
// small batches a few milliseconds apart instead of one burst.
import dgram from 'node:dgram';
import { readFileSync } from 'node:fs';

const PORT = 9120;
const BATCH = 12; // messages per batch
const GAP_MS = 3; // between batches
const ROMAN = ['I', 'II', 'III', 'IV'];
export const DEFAULT_NUMBERS = { bass: '064', lead: '068', cine: '075' };

const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
const str = (s) => pad(Buffer.from(String(s)));

export function oscMessage(address, args) {
  let tags = ',';
  const parts = [];
  for (const a of args) {
    if (typeof a === 'number') {
      tags += 'i';
      const b = Buffer.alloc(4);
      b.writeInt32BE(Math.round(a));
      parts.push(b);
    } else {
      tags += 's';
      parts.push(str(a));
    }
  }
  return Buffer.concat([str(address), str(tags), ...parts]);
}

// The messages that make one grid hold exactly `cells` ([[column, row], ...]).
// before = the cells it holds now (a Set of "c,r"), or null when unknown:
// then it is cleared first. Returns [] when nothing changes.
export function gridMessages(number, seq, cells, before = null) {
  const channel = `${number}${ROMAN[seq - 1]}_to_note_grid`;
  const want = new Set(cells.map(([c, r]) => `${c},${r}`));
  const cell = (s, v) => ['/msg', ['setcell', ...s.split(',').map(Number), v]];
  if (!before) return [['/to', [channel]], ['/msg', ['clear']], ...[...want].map((s) => cell(s, 1))];
  const off = [...before].filter((s) => !want.has(s));
  const on = [...want].filter((s) => !before.has(s));
  if (!off.length && !on.length) return [];
  return [['/to', [channel]], ...off.map((s) => cell(s, 0)), ...on.map((s) => cell(s, 1))];
}

export function polyWrite({ numbers = DEFAULT_NUMBERS, log = console.log, dryRun = false } = {}) {
  const sock = dgram.createSocket('udp4');
  sock.unref();
  const held = new Map(); // "part.seq" -> Set of "c,r" the grid holds (as we wrote it)
  const queue = [];
  let draining = false;
  const drain = () => {
    for (const [address, args] of queue.splice(0, BATCH)) if (!dryRun) sock.send(oscMessage(address, args), PORT, '127.0.0.1');
    if (queue.length) setTimeout(drain, GAP_MS);
    else draining = false;
  };
  return {
    numbers,
    grid(part, seq, cells) {
      const n = numbers[part];
      if (!n || !(seq >= 1 && seq <= 4)) return log(`[polywrite] no Polymath number for ${part}`);
      const id = `${part}.${seq}`;
      const msgs = gridMessages(n, seq, cells, held.get(id) ?? null);
      held.set(id, new Set(cells.map(([c, r]) => `${c},${r}`)));
      if (!msgs.length) return;
      queue.push(...msgs); // in order: each grid's /to comes before its cells
      if (!draining) {
        draining = true;
        drain();
      }
      log(`[polywrite] ${part} ${ROMAN[seq - 1]}: ${msgs.length - 1} cell changes`);
    },
  };
}

// The phrase bank (tools/poly_bank.py), or null when it was not built.
export function loadBank(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// The Crowd Melody device (devices/Crowd Melody.amxd): a whole grid in one
// OSC message on UDP 9131 (lead), 9132 (cine), 9133 (bass), plus its loop
// length and clock letter. The device ignores them while its Hold is on.
const MELODY_PORT = { lead: 9131, cine: 9132, bass: 9133, acid: 9134, sub: 9135, keys: 9136, amb: 9137, fx: 9138 };
export function crowdMelody({ log = console.log, dryRun = false } = {}) {
  const sock = dgram.createSocket('udp4');
  sock.unref();
  return {
    write({ part = 'lead', masks, steps, clock, gate }) {
      const port = MELODY_PORT[part];
      if (!port || !masks) return;
      const msgs = [['/grid', masks]];
      if (steps) msgs.push(['/steps', [steps]]);
      if (clock) msgs.push(['/clock', [clock]]);
      if (gate) msgs.push(['/gate', [gate]]); // the note length the part wants (pads hold, arps are short)
      if (!dryRun) for (const [a, args] of msgs) sock.send(oscMessage(a, args), port, '127.0.0.1');
      log(`[crowd melody] ${part}: ${masks.filter(Boolean).length} columns with notes${clock ? `, clock ${String.fromCharCode(64 + clock)}` : ''}`);
    },
    // only the clock letter (1 = A): its lane stopped, the grid stays
    clock(part, clock) {
      const port = MELODY_PORT[part];
      if (!port || !(clock >= 1 && clock <= 26)) return;
      if (!dryRun) sock.send(oscMessage('/clock', [clock]), port, '127.0.0.1');
    },
  };
}
