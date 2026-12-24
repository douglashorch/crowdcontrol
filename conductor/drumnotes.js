// The drums as live notes (2026-12-04): the bridge plays the drum tracks'
// samplers directly, past Chronology, on the port "Crowd Control":
// kick on channel 5, snare 6, cymbals 7, percussion 8 (each drum track's
// "MIDI From" is that port and channel; tested in the open set).
//
// Why: Chronology's Euclid lanes only play evenly spread hits on one clock.
// Notes can do what a drummer does: 32nd rolls, triplets (24ths), drags
// before the backbeat, a fill that takes the whole bar, a bar of silence.
//
// What notes can NOT do in this set (measured 2026-12-04): play softer.
// The samplers ignore how hard a note is hit: under a threshold a note is
// silent (the kick below about 100), above it the hit is at full volume. So
// every note goes out at 127, and "soft" is a softer SOUND (the ghost snare,
// the closed hat), never a softer hit. (Measured on the old samplers; the
// new ones of 2026-12 get the same 127.)
//
// Pure logic. Times are clock pulses from the bar line: 24 per beat, 96 per
// bar, a 16th = 6, a 32nd = 3, a 16th triplet (1/24) = 4.
import { laneGrid, stepsOf } from '../shared/chronology.js';
import { rngFor } from './drummer.js';
import { firstNote, padOf } from '../shared/kit.js';

export const DRUM_CH = { kick: 5, snare: 6, cymbals: 7, perc: 8 };
export const DRUM_CHANNELS = Object.values(DRUM_CH);
// each lane's first note: lane l plays the l-th sampler of its track (shared/kit.js)
export const LANE_NOTE = Object.fromEntries(Object.keys(DRUM_CH).map((p) => [p, [1, 2, 3, 4].map(firstNote)]));
const PARTS = ['kick', 'snare', 'cymbals', 'perc'];
const BAR = 96;
const VEL = 127;

export const hit = (part, lane, at, pitch = 0) => ({ ch: DRUM_CH[part], part, lane, note: LANE_NOTE[part][lane - 1] + padOf(part, lane, pitch), vel: VEL, at, len: 2 });

// Hits every `step` pulses from `from` up to (not including) `to`.
export const run = (part, lane, from, to, step, pitch = 0) => {
  const out = [];
  for (let t = from; t < to; t += step) out.push(hit(part, lane, Math.round(t), pitch));
  return out;
};

// Main Clock '1/16' -> pulses per step (1/24 = 4, 1/32 = 3, 1/12 = 8, ...).
const stepPulses = (main) => BAR / Number(String(main).split('/')[1] ?? 16);

// One bar of a knob state (drummer.js) as notes: what Chronology would play,
// with each drum's Trigger chance and Swing. `silent` = parts left out.
export function knobNotes(knobs, { seed = 1, i = 0, silent = new Set(), from = 0, to = BAR } = {}) {
  const rng = rngFor(seed, i, 77);
  const out = [];
  for (const p of PARTS) {
    const d = knobs[p];
    if (!d || silent.has(p)) continue;
    const pulses = stepPulses(d.main);
    const n = Math.round(BAR / pulses);
    // swing: the off 16ths (and off 8ths of a slower lane) play late, up to half a step
    const late = Math.round((clampSwing(d.swing) / 100) * (pulses / 2));
    for (let l = 1; l <= 4; l++) {
      const L = d.lanes[l];
      if (!L?.on) continue;
      const grid = laneGrid({ steps: stepsOf(d, p, l), fills: L.fills, shift: L.shift, clock: L.clock }, n);
      for (let s = 0; s < n; s++) {
        if (grid[s] !== 'x') continue;
        if (d.trig < 100 && rng() * 100 >= d.trig) continue;
        const at = Math.round(s * pulses) + (s % 2 ? late : 0);
        if (at < from || at >= to) continue;
        out.push(hit(p, l, at, L.pitch ?? 0));
      }
    }
  }
  return out;
}
const clampSwing = (v) => Math.max(0, Math.min(100, Number(v) || 0));

// --- fills -------------------------------------------------------------------
//
// A fill takes over the bar from pulse `from` to the bar line: the groove
// stops there and the fill plays alone, so it is heard. Every shape ends on
// the fastest notes; the crash and the groove answer on the next downbeat.

const FILL_SHAPES = {
  // snare 16ths, then 32nds on the last beat, rim shots on the 8ths under it
  ramp: (from) => [...run('snare', 1, from, 72, 6), ...run('snare', 1, 72, BAR, 3), ...run('snare', 3, from, BAR, 12)],
  // 16th triplets (24ths), then 32nds: the "gallop", two toms under the end
  triplets: (from) => [...run('snare', 1, from, 72, 4), ...run('snare', 3, from, 72, 12), ...run('snare', 1, 72, BAR, 3), hit('kick', 3, 72, 1), hit('kick', 3, 84, 3)],
  // long kick and clap stabs in 3-3-2, a rim after each, then a 32nd roll over ghosts
  stabs: (from) => [
    ...[0, 18, 36].flatMap((t) => (from + t < 72 ? [hit('kick', 2, from + t, 1), hit('snare', 2, from + t, 1), hit('snare', 3, from + t + 6)] : [])),
    ...run('snare', 1, 72, BAR, 3),
    ...run('snare', 4, 72, BAR, 6, 1),
  ],
  // a hole, then everything: one beat of silence, 32nds to the line
  stutter: (from) => [...run('snare', 1, from, Math.min(from + 12, 60), 3), ...run('snare', 1, 72, BAR, 3), ...run('snare', 3, 72, BAR, 6), ...run('kick', 3, 72, BAR, 12, 2)],
  // down the drums: snare, then the toms from high to low, 32nds on the snare at the end
  tumble: (from) => {
    const out = [];
    for (let t = from, k = 0; t < 78; t += 6, k++) out.push(k % 4 === 0 ? hit('snare', 1, t) : hit('kick', 3, t, (k % 4) - 1 + (t >= 48 ? 1 : 0)));
    return [...out, ...run('snare', 1, 78, BAR, 3)];
  },
  // --- shapes made for one genre (movestyle.js picks them; his ask 2026-12-12) ---
  // techno: the rumble rolls in 16ths, the low toms take over in 32nds, claps on the last two 8ths
  kickroll: (from) => [...run('kick', 4, from, 72, 6), ...run('kick', 3, 72, BAR, 3, 2), hit('snare', 2, 72, 1), hit('snare', 2, 84, 1)],
  // techno, house: claps in 8ths, then 16ths, the open hat on the offbeats
  claps: (from) => [...run('snare', 2, from, 72, 12, 1), ...run('snare', 2, 72, BAR, 6), ...[12, 36, 60, 84].filter((t) => t >= from).map((t) => hit('cymbals', 2, t, 2))],
  // minimal, dub: the closed hat rolls (16ths, 32nds), rim shots in 3-3-2 under it
  hatroll: (from) => [...run('cymbals', 1, from, 72, 6, 2), ...run('cymbals', 1, 72, BAR, 3, 2), ...[0, 18, 36].map((t) => hit('snare', 3, Math.min(from + t, 90)))],
  // melodic: rim shots in triplets, a clave on the 8ths; it ends on 16ths, never 32nds
  rims: (from) => [...run('snare', 3, from, 72, 8), ...run('snare', 3, 72, BAR, 6), ...run('perc', 3, from, BAR, 12, 1)],
  // rolling, organic, progressive: toms in 16ths, high to low, a clap before the line
  toms: (from) => {
    const n = (BAR - from) / 6;
    return [...run('kick', 3, from, BAR, 6).map((e, k) => hit('kick', 3, e.at, Math.min(3, Math.floor((k * 4) / n)))), hit('snare', 2, 90, 1)];
  },
  // house: the snare in 16ths, the open hat on the "and", two claps close together at the end
  housefill: (from) => [...run('snare', 1, from, 84, 6), ...[60, 84].filter((t) => t >= from).map((t) => hit('cymbals', 2, t, 2)), hit('snare', 2, 84, 1), hit('snare', 2, 90, 1)],
  // breaks: a chopped break: kick and snare trade places off the beat, ghosts in 32nds at the end
  chop: (from) => {
    const k = [0, 18, 30, 60];
    const sn = [12, 24, 42, 54, 66];
    return [...k.filter((t) => t >= from).map((t) => hit('kick', 1, t)), ...sn.filter((t) => t >= from).map((t) => hit('snare', 1, t, 1)), ...run('snare', 4, 72, BAR, 3, 2), hit('kick', 2, 84, 1)];
  },
  // electro, florida: the clave in a machine-gun 16th run, toms on the 8ths, a snare roll
  machine: (from) => [...run('perc', 3, from, BAR, 6), ...run('kick', 3, from, 72, 12, 1), ...run('snare', 1, 72, BAR, 6)],
};
export const FILL_NAMES = ['ramp', 'triplets', 'stabs', 'stutter', 'tumble']; // the shapes a number picks from (the genre shapes are picked by name)

// size 'small' = the last 2 beats, 'big' = the last 3, 'huge' = the whole bar.
// shape: a name, or a number to pick one (a new one every press).
export function fillNotes(size = 'small', shape = 0) {
  const from = { small: 48, big: 24, huge: 0 }[size] ?? 48;
  const name = typeof shape === 'string' ? shape : FILL_NAMES[Math.abs(shape) % FILL_NAMES.length];
  const notes = (FILL_SHAPES[name] ?? FILL_SHAPES.ramp)(from).filter((e) => e.at >= from && e.at < BAR);
  return { from, name, notes };
}

// --- the pieces Build, Drop and Breakdown are made of ------------------------

// A snare roll for bar k of a rise that is `len` bars long: quarters, then
// 8ths, then 16ths, and the last bar 16ths into 32nds. `gap` = pulses of
// silence at the end of the last bar (the breath before the drop).
// `voice` = the drum that rises (movestyle.js: a clap in house, the low kick
// in hard techno, the closed hat in minimal); `under` = a second sound on the
// 8ths of the last bar; `fast` = false ends on 16ths (melodic: no 32nds).
export function riseNotes(k, len, { gap = 0, voice = ['snare', 1], early = null, under = ['snare', 3], fast = true } = {}) {
  const left = len - 1 - k; // bars after this one
  if (left <= 0) return [...run(...voice, 0, 48, 6), ...run(...voice, 48, BAR - gap, fast ? 3 : 6), ...(under ? run(...under, 48, BAR - gap, 12) : [])];
  const step = left >= 3 ? 24 : left === 2 ? 12 : 6;
  const [part, lane, sound = 0] = left >= 2 ? early ?? (voice[0] === 'snare' && voice[1] === 1 ? ['snare', 4, 3] : voice) : voice;
  return run(part, lane, 0, BAR, step, sound);
}

// The downbeat of a drop: the longest 808, a full second (the groove's own kick and the crash play with it).
export const impactNotes = () => [hit('kick', 2, 0, 3)];

// Small things a break drummer adds (live notes only): a 32nd drag on the
// ghost snare into a backbeat, a 32nd flick on the closed hat at the bar's end.
export function ornaments({ seed = 1, i = 0, level = 2, b = 0 } = {}) {
  if (level < 2) return [];
  const rng = rngFor(seed, i, 91);
  const out = [];
  if (rng() < 0.3 + 0.1 * level) out.push(hit('snare', 4, rng() < 0.5 ? 21 : 69));
  if (b % 4 === 3 || rng() < 0.15) out.push(hit('cymbals', 1, 90, 2), hit('cymbals', 1, 93, 2));
  if (level >= 3 && rng() < 0.25) out.push(hit('kick', 2, 57)); // a quick double into the "and" of 3
  return out;
}
