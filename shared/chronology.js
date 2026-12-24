// An exact model of Chronology (Seeds 1.9), read from its own Max patch
// (Chronology.amxd, "p euclidean_config" and "p master_clock") on 2026-12-03,
// and a compiler from drum grids to Chronology settings.
//
// How Chronology plays a lane:
//   - Pattern: an even-spacing counter. acc starts at Steps; at each step,
//     if acc >= Steps it is a hit and acc += Fills - Steps, else acc += Fills.
//     So the first step is always a hit (2 of 8 = x...x...).
//   - Shift: the pattern list is rotated right by (Shift - 1): Shift 1 = as
//     is, Shift 3 = every hit two steps later.
//   - Clock: one counter of Main Clock pulses for all four lanes; a lane steps
//     when counter % division == 0. The Reset Interval (and Play) restarts the
//     counter and every lane at step 1, so with Reset "bar" each bar starts
//     fresh on the downbeat.
//   - Steps and Shift are each lane's own knobs (he unmapped both from the
//     macros on 2026-12-22). The programs still think in one Steps per drum
//     (compileDrum); a lane can say otherwise (lanes[l].steps, stepsOf).
//   - Trigger (one per drum): each lane rolls its own dice for each hit
//     ("random 100" in each lane's clock), so a hit two lanes double is lost
//     only when both rolls miss.
//
// A grid is a string, one character per Main Clock pulse from the reset:
// 'x' = hit, anything else = rest. At Main Clock 1/16 a one-bar grid has 16
// characters.

export const LANE_MAX_STEPS = { kick: [8, 8, 8, 8], snare: [8, 8, 8, 8], cymbals: [8, 8, 8, 8], perc: [8, 8, 8, 8] };

// A lane's own step count when its drum's Steps macro says `steps`.
export const laneSteps = (part, lane, steps) => {
  const max = (LANE_MAX_STEPS[part] ?? LANE_MAX_STEPS.kick)[lane - 1];
  return Math.round(1 + ((steps - 1) * (max - 1)) / 7);
};

// Steps of lane l in a drummer's knob state d: its own, else its drum's.
export const stepsOf = (d, part, lane) => d.lanes?.[lane]?.steps ?? laneSteps(part, lane, d.steps);

export function pattern(steps, fills) {
  const out = [];
  let acc = steps;
  for (let i = 0; i < steps; i++) {
    if (acc >= steps) {
      out.push(true);
      acc += fills - steps;
    } else {
      out.push(false);
      acc += fills;
    }
  }
  return out;
}

// The grid a lane plays over `length` pulses after a reset. shift = steps
// to rotate (0-7; Chronology shows shift + 1).
export function laneGrid({ steps, fills, shift, clock }, length = 16) {
  const p = pattern(steps, Math.min(fills, steps));
  const r = shift % steps;
  let s = '';
  for (let t = 0; t < length; t++) {
    const hit = t % clock === 0 && p[(((t / clock) % steps) - r + steps) % steps];
    s += hit ? 'x' : '.';
  }
  return s;
}

const norm = (grid) => grid.replace(/[^x]/gi, (c) => (c.toLowerCase() === 'x' ? 'x' : '.')).toLowerCase();
const misses = (a, b) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if ((a[i] === 'x') !== (b[i] === 'x')) n++;
  return n;
};

// Every grid one lane can play, for a drum at `steps`: Map grid ->
// { clock, fills, shift }, the simplest settings first (no shift, slow clock,
// few fills).
const laneCache = new Map();
function laneOptions(part, lane, steps, length) {
  const key = `${part}|${lane}|${steps}|${length}`;
  if (laneCache.has(key)) return laneCache.get(key);
  const ls = laneSteps(part, lane, steps);
  const opts = new Map();
  for (let shift = 0; shift < 8; shift++) {
    for (let clock = 1; clock <= 16; clock++) {
      for (let fills = 1; fills <= 8; fills++) {
        const g = laneGrid({ steps: ls, fills, shift, clock }, length);
        if (!opts.has(g)) opts.set(g, { clock, fills, shift });
      }
    }
  }
  laneCache.set(key, opts);
  return opts;
}

// Find Steps for a drum, and Clock, Fills and Shift for each lane, so the
// lanes play the wanted grids. lanes: { 1: 'x...x...', 3: '..x.' } (only the
// lanes that matter). prefer: { steps } to keep if it works. Steps is one
// knob per drum; Shift is each lane's own knob on the Chronology.
// Returns { steps, lanes: { l: { clock, fills, shift, grid } }, misses } with
// misses = hits that differ from the wanted grids (0 = exact).
const drumCache = new Map();
export function compileDrum(part, lanes, { prefer = { steps: 8 } } = {}) {
  const wanted = Object.entries(lanes).map(([l, g]) => [Number(l), norm(g)]);
  const key = `${part}|${JSON.stringify(wanted)}|${prefer.steps}`;
  if (drumCache.has(key)) return drumCache.get(key);
  const tries = [prefer.steps];
  for (let steps = 8; steps >= 1; steps--) tries.push(steps);
  let best = null;
  for (const steps of tries) {
    let total = 0;
    const got = {};
    for (const [l, g] of wanted) {
      const opts = laneOptions(part, l, steps, g.length);
      let pick = opts.get(g);
      let grid = g;
      if (!pick) {
        // nearest grid this lane can play
        let bestMiss = Infinity;
        for (const [og, o] of opts) {
          const m = misses(og, g);
          if (m < bestMiss) [bestMiss, pick, grid] = [m, o, og];
        }
        total += bestMiss;
      }
      got[l] = { ...pick, grid };
    }
    if (!best || total < best.misses) best = { steps, lanes: got, misses: total };
    if (total === 0) break;
  }
  drumCache.set(key, best);
  return best;
}
