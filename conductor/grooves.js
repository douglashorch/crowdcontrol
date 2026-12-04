// The drums: grooves written as grids and played on the four Chronology
// devices. shared/chronology.js turns each drum's grids into Chronology
// settings (Steps, Shift, and each lane's Clock and Fills) that play exactly
// those grids; test/grooves.test.js checks every one on the exact model.
//
// One grid character = one sixteenth, 'x' = hit; every bar starts fresh
// (Reset Interval "bar"). A Chronology lane can only play one evenly spaced
// rhythm, so a groove is built from such layers: the 2-bar breakbeat kick is
// lane 1 (x.........x.....) with lane 2 (..x.....) on one bar and lane 3
// (.......x) on the next. Each lane has its own Shift, so each layer sits
// where it should.
//
// Trigger chance (one knob per drum, each lane rolls its own dice) shapes
// intensity: the hats and percussion breathe at low energy and lock in at the
// peak, rise bar by bar into a drop, and thin out in a breakdown. The kick
// never gambles. In breaks the snare gambles too: dense ghost notes that come
// out different every bar, with the backbeat doubled on two lanes so it is
// lost only when both dice miss.
//
// What each lane is (read from the VRAC+ pads, docs/chronology.md):
//   kick    1 main kick (his)   2 punchy kick   3 long low boom   4 impact kick
//   snare   1 hard snare + the roll   2 dark snare (ghosts)   3 body/tom   4 clap
//   cymbals 1 hat, closed (sound 1) to open (sound 4)   2 tight hats
//           3 long hats/ride   4 crash
//   perc    1 short perc   2 claps   3 short perc   4 snappy clap
import { DRUM_PARTS } from '../shared/live.js';
import { compileDrum, laneGrid, laneSteps } from '../shared/chronology.js';

export const STYLES = ['techno', 'breaks', 'house', 'progressive'];

// Per style: the kit (each drum's four lanes), which lanes you hear at each
// energy 0-5, sounds the style needs, swing, its fill, percMoves (the turns
// of a percussion lane's Shift knob that keep it in a good place; each lane
// turns on its own), and chance: Trigger % for the hats and percussion at
// each energy 0-5.
export const STYLE = {
  techno: {
    kit: {
      kick: { 1: 'x...x...x...x...', 2: '..............x.', 3: '..x...x...x...x.', 4: 'x...............' },
      snare: { 1: '....x.......x...', 2: '.......x......x.', 3: '..........x.....', 4: '....x.......x...' },
      cymbals: { 1: '..x...x...x...x.', 2: 'xxxxxxxxxxxxxxxx', 3: 'x.x.x.x.x.x.x.x.', 4: 'x...............' },
      perc: { 1: 'x..x..x..x..x..x', 2: '....x.......x...', 3: '......x.......x.', 4: '...x.......x....' },
    },
    layers: [
      ['cymbals.2'],
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    // complexity -> extra lanes (from energy 3)
    extras: { 2: ['snare.2'], 3: ['kick.3'], 4: ['perc.4', 'snare.3'] },
    sounds: { 'cymbals.1': 2 },
    swing: { cymbals: [0, 12], perc: [0, 10] },
    percMoves: [0, 3, 4, 6, 7],
    chance: { cymbals: [70, 75, 80, 90, 95, 100], perc: [60, 65, 70, 80, 90, 100] },
    fill: {
      grids: { snare: { 2: '.x.x..x..x.x..x.', 3: '...x..x..x.....x', 4: '....x.......x...' }, perc: { 4: '.x.x..x..x.x..x.' } },
      on: ['snare.2', 'snare.3', 'perc.4'],
      off: ['cymbals.1', 'snare.1'],
    },
  },
  breaks: {
    kit: {
      kick: { 1: 'x.........x.....', 2: '..x.............', 3: '.......x........', 4: 'x...............' },
      snare: { 1: '....x.......x...', 2: '.......x......x.', 3: '..........x.....', 4: '....x.......x...' },
      cymbals: { 1: '......x.......x.', 2: 'x.x.x.x.x.x.x.x.', 3: 'xxxxxxxxxxxxxxxx', 4: 'x...............' },
      perc: { 1: '...x.....x.....x', 2: '....x.......x...', 3: 'x.....x.....x...', 4: '.x.......x......' },
    },
    layers: [
      ['cymbals.2'],
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.2', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    extras: { 3: ['perc.4'] },
    sounds: { 'cymbals.1': 1 },
    percMoves: [0, 2, 4, 6],
    chance: { cymbals: [70, 75, 80, 85, 90, 95], perc: [55, 60, 65, 70, 80, 90] },
    // from energy 3 and complexity 2: the snare gambles. Lane 2 plays dense
    // ghosts, the clap (lane 4) doubles the hard snare on 2 and 4, and the
    // snare's Trigger drops to 85 %: the ghosts change every bar, a backbeat
    // hit is lost only when both lanes miss (about 2 in 100).
    ghosts: { grid: '.x.x..x..x.x..x.', trig: 85 },    swing: { snare: [18, 22], cymbals: [28, 34], perc: [24, 30] },
    // two-bar kick: lane 2 on the first bar, lane 3 on the second
    twoBar: { first: 'kick.2', second: 'kick.3' },
    fill: {
      grids: { snare: { 1: '.x..x..x.x..x..x', 4: '....x.......x...' } },
      on: ['snare.1', 'kick.2'],
      off: ['snare.2', 'snare.3', 'cymbals.1'],
    },
  },
  house: {
    kit: {
      kick: { 1: 'x...x...x...x...', 2: '..............x.', 4: 'x...............' },
      snare: { 1: '....x.......x...', 2: '.......x......x.', 3: '..........x.....', 4: '....x.......x...' },
      cymbals: { 1: '..x...x...x...x.', 2: 'xxxxxxxxxxxxxxxx', 3: 'x...x...x...x...', 4: 'x...............' },
      perc: { 1: 'xxxxxxxxxxxxxxxx', 2: '....x.......x...', 3: '..x...x...x...x.', 4: '...x.....x.....x' },
    },
    layers: [
      ['cymbals.1'],
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.2', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3', 'perc.4'],
    ],
    extras: { 3: ['kick.2'] },
    sounds: { 'cymbals.1': 3 },
    percMoves: [0, 1],
    chance: { cymbals: [75, 80, 85, 90, 95, 100], perc: [65, 70, 75, 85, 90, 100] },
    swing: { cymbals: [22, 26], perc: [22, 26], snare: [10, 14] },
    fill: {
      grids: { snare: { 4: 'x...x...x...x.x.' } },
      on: ['snare.4', 'perc.4'],
      off: ['snare.2', 'cymbals.1'],
    },
  },
  progressive: {
    kit: {
      kick: { 1: 'x...x...x...x...', 3: '..x...x...x...x.', 4: 'x...............' },
      snare: { 2: '......x.......x.', 3: '...x.......x....', 4: '....x.......x...' },
      cymbals: { 1: '..x...x...x...x.', 2: 'xxxxxxxxxxxxxxxx', 3: 'x.x.x.x.x.x.x.x.', 4: 'x...............' },
      perc: { 1: 'x.xx.xx.x.xx.xx.', 2: '....x.......x...', 3: '..x...x...x...x.', 4: '......x.......x.' },
    },
    layers: [
      ['cymbals.2'],
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    extras: { 2: ['snare.3'], 3: ['kick.3'], 4: ['perc.4'] },
    sounds: { 'cymbals.1': 2 },
    swing: {},
    percMoves: [0, 1, 2, 3, 4, 5, 6, 7],
    chance: { cymbals: [65, 70, 75, 85, 90, 95], perc: [55, 60, 65, 70, 75, 85] },
    fill: {
      grids: { snare: { 3: '..x.x.x.x.x.x.x.', 4: '....x.......x...' } },
      on: ['snare.3'],
      off: ['snare.2', 'cymbals.1'],
    },
  },
};

// The style for the chapter after `drops` drops, when nobody chose one:
// mostly techno, breaks in the middle of the night, then house and progressive.
const ARC = ['techno', 'techno', 'techno', 'breaks', 'breaks', 'techno', 'house', 'progressive'];
export const autoStyle = (drops) => ARC[drops % ARC.length];

// The roll on snare lane 1, bar by bar into the drop (index = bars left):
// quarters, eighths, sixteenths, thirty-seconds, its sound rising each bar.
const ROLL = [null, { grid: 'x'.repeat(32), main: '1/32', sound: 0 }, { grid: 'x'.repeat(16), sound: 1 }, { grid: 'x.'.repeat(8), sound: 2 }, { grid: 'x...'.repeat(4), sound: 3 }];
// The drop bar: four on the floor with the impact kick, and the crash.
const DROP_KICK = { 1: 'x...x...x...x...', 4: 'x...............' };

// The drum moves vary() can pick from, by what the drums are doing.
export const DRUM_MOVES = {
  full: ['swap cymbals', 'swap perc', 'rotate perc', 'swap snare', 'add perc.4', 'add snare.2', 'drop cymbals.1', 'add cymbals.3'],
  tops: ['swap cymbals', 'swap perc', 'rotate perc', 'add perc.3', 'add perc.4', 'drop cymbals.2'],
  none: [],
};

// Lanes whose sound may be swapped: kick and the backbeat keep theirs.
const SWAPPABLE = { cymbals: [2, 3], perc: [1, 2, 3, 4], snare: [2, 3] };

// Apply a lasting drum move ("swap cymbals", "rotate perc") to the
// performer's state. Returns a note, or null if the move does not last.
export function persistMove(s, move, rng) {
  const [verb, part] = move.split(' ');
  if (verb === 'rotate') {
    // one percussion lane turns its own Shift knob
    const l = Math.floor(rng() * 4) % 4;
    s.percTurns[l] = (s.percTurns[l] + 1 + Math.floor(rng() * 3)) % 8;
    return `perc ${l + 1} moved (move ${s.percTurns[l]})`;
  }
  if (verb === 'swap') {
    const lanes = SWAPPABLE[part];
    const lane = lanes[Math.floor(rng() * lanes.length) % lanes.length];
    const now = s.sounds[part][lane - 1];
    const next = (now + 1 + Math.floor(rng() * 3)) % 4;
    s.sounds[part][lane - 1] = next;
    return `${part} ${lane} sound ${now + 1} -> ${next + 1}`;
  }
  return null;
}


// Trigger % per drum for one bar.
function triggers(st, g, { dropBar, roll, fill, crash, ghosts }) {
  const t = { kick: 100, snare: 100, cymbals: 100, perc: 100 };
  if (dropBar) return t; // the drop lands at full strength
  const extra = Math.max(0, g.C - 2) * 5; // more complexity, more gamble in the percussion
  t.cymbals = st.chance.cymbals[g.energy];
  t.perc = Math.max(50, st.chance.perc[g.energy] - extra);
  if (g.drums === 'tops') {
    // a breakdown thins out
    t.cymbals -= 10;
    t.perc -= 15;
  }
  if (roll) {
    // into the drop: the hats and percussion fill in bar by bar
    const rise = [100, 100, 90, 80, 70][g.rollBars];
    t.cymbals = Math.max(t.cymbals, rise);
    t.perc = Math.max(t.perc, rise);
  }
  if (crash) t.cymbals = 100; // a section's crash always lands
  if (fill) for (const p of Object.keys(st.fill.grids)) t[p] = 100; // a fill always reads
  if (ghosts) t.snare = st.ghosts.trig;
  return t;
}

// One bar of drums. g: { style, drums ('full'|'tops'|'none'), section, k,
// energy, C, rollBars (bars left before a drop, 99 if none), fill, spice,
// sounds, percTurns (each percussion lane's move, an index into percMoves) }.
// Returns { out, notes, grids } (grids: what each heard lane plays when every
// die lands, for the tests).
export function drumTarget(g) {
  const out = {};
  const notes = [];
  const style = STYLES.includes(g.style) ? g.style : 'techno';
  const st = STYLE[style];
  const { C, energy } = g;
  const dropBar = g.section === 'drop' && g.k === 0;
  const roll = g.drums !== 'none' && g.rollBars <= 4 ? ROLL[g.rollBars] : null;
  const fill = g.fill && !roll && !dropBar && g.drums !== 'none';
  const ghosts = !!st.ghosts && g.drums === 'full' && energy >= 3 && C >= 2 && !fill && !roll && !dropBar && hasBackbeat(st, energy);

  // --- what you hear ---
  const hear = new Set();
  if (g.drums !== 'none') {
    for (const lane of st.layers[energy]) hear.add(lane);
    if (energy >= 3) for (const [c, lanes] of Object.entries(st.extras)) if (C >= Number(c)) for (const lane of lanes) hear.add(lane);
    if (st.twoBar && energy >= 3) {
      const [on, offLane] = g.k % 2 === 0 ? [st.twoBar.first, st.twoBar.second] : [st.twoBar.second, st.twoBar.first];
      hear.add(on);
      hear.delete(offLane);
    }
    const sp = g.spice;
    if (sp && /^(add|drop) /.test(sp)) {
      const [verb, lane] = sp.split(' ');
      if (verb === 'add') hear.add(lane);
      else hear.delete(lane);
    }
    if (g.drums === 'tops') for (const lane of [...hear]) if (/^(kick|snare)/.test(lane)) hear.delete(lane);
    if (g.k === 0 && energy >= 3 && g.drums === 'full') hear.add('cymbals.4'); // crash on a busy section's first bar
    if (ghosts) {
      hear.add('snare.2');
      hear.add('snare.4');
      notes.push('ghost snares');
    }
    if (fill) {
      for (const lane of st.fill.on) if (g.drums === 'full' || !/^(kick|snare)/.test(lane)) hear.add(lane);
      for (const lane of st.fill.off) hear.delete(lane);
      notes.push('fill');
    }
    if (dropBar) {
      // one hard bar: kick, impact kick, crash, open hat; no snare, no percussion
      for (const lane of [...hear]) if (/^(snare|perc|kick)/.test(lane)) hear.delete(lane);
      for (const lane of ['kick.1', 'kick.4', 'cymbals.1', 'cymbals.4']) hear.add(lane);
      notes.push('drop: kick, impact, crash');
    }
  }
  // snare lane 1 is the hard backbeat where a style's layers name it, and
  // the roll before a drop
  if (roll) {
    hear.add('snare.1');
    if (g.rollBars <= 2) ['snare.2', 'snare.3', 'snare.4'].forEach((l) => hear.delete(l));
    if (g.rollBars === 1) for (const lane of [...hear]) if (/^(kick|perc)/.test(lane) || lane === 'cymbals.1') hear.delete(lane);
    notes.push(`roll ${5 - g.rollBars}/4`);
  }

  // --- grids per drum, then Chronology settings ---
  const grids = {};
  for (const p of DRUM_PARTS) {
    let lanes = { ...st.kit[p] };
    let main = '1/16';
    if (fill && st.fill.grids[p]) lanes = { ...lanes, ...st.fill.grids[p] };
    if (ghosts && p === 'snare') lanes = { ...lanes, 2: st.ghosts.grid };
    if (dropBar && p === 'kick') lanes = { ...DROP_KICK };
    if (roll && p === 'snare') {
      lanes = { ...lanes, 1: roll.grid };
      if (roll.main) {
        main = roll.main;
        // at 1/32 the other snare lanes would play twice as fast: they are silent then
        lanes = { 1: roll.grid };
      }
    }
    // compile only the lanes you hear when the bar is special, else the whole kit (steadier knobs)
    const special = (fill && st.fill.grids[p]) || (dropBar && p === 'kick') || (roll && p === 'snare') || (ghosts && p === 'snare');
    const want = special ? Object.fromEntries(Object.entries(lanes).filter(([l]) => hear.has(`${p}.${l}`))) : lanes;
    const steady = compileDrum(p, st.kit[p]);
    const c = Object.keys(want).length ? compileDrum(p, want) : steady;
    out[`steps.${p}`] = c.steps;
    for (let l = 1; l <= 4; l++) {
      const lane = c.lanes[l] ?? steady.lanes[l];
      // a percussion lane moves by a turn of its own Shift knob (not on special bars)
      const turn = p === 'perc' && !special && lane ? st.percMoves[(g.percTurns?.[l - 1] ?? 0) % st.percMoves.length] : 0;
      out[`clock.${p}.${l}`] = lane ? lane.clock : 1;
      out[`fills.${p}.${l}`] = lane ? lane.fills : 1;
      out[`shift.${p}.${l}`] = lane ? (lane.shift + turn) % 8 : 0;
      const grid = turn ? laneGrid({ steps: laneSteps(p, l, c.steps), fills: lane.fills, shift: out[`shift.${p}.${l}`], clock: lane.clock }) : lanes[l];
      if (lane && hear.has(`${p}.${l}`)) grids[`${p}.${l}`] = grid;
      out[`pitch.${p}.${l}`] = st.sounds[`${p}.${l}`] ?? g.sounds[p][l - 1];
      out[`mute.${p}.${l}`] = false;
    }
    out[`main.${p}`] = main;
    out[`reset.${p}`] = 'bar';
    const sw = st.swing[p];
    out[`swing.${p}`] = sw ? sw[C >= 2 ? 1 : 0] : 0;
  }
  if (roll) out['pitch.snare.1'] = roll.sound;
  const crash = hear.has('cymbals.4');
  for (const [p, pct] of Object.entries(triggers(st, g, { dropBar, roll, fill, crash, ghosts }))) out[`trig.${p}`] = pct;
  // breaks: the percussion goes into odd time as complexity grows
  if (style === 'breaks' && g.drums !== 'none') {
    if (C >= 2) out['reset.perc'] = 5; // restarts every 5 beats: 5/4 over the 4/4
    if (C >= 3) Object.assign(out, { 'main.perc': '1/12', 'reset.perc': 7 }); // triplets, every 7 beats
    if (C >= 4) out['main.perc'] = '1/20'; // quintuplets
    if (C >= 2) for (const l of [1, 2, 3, 4]) delete grids[`perc.${l}`]; // no longer bar grids
  }

  for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) out[`hub.${p}.${l}`] = hear.has(`${p}.${l}`);
  return { out, notes, grids };
}

// Does the style's snare play 2 and 4 on lane 1 at this energy (so the clap
// can double it)?
function hasBackbeat(st, energy) {
  return st.layers[energy].includes('snare.1') && st.kit.snare[1] === '....x.......x...' && st.kit.snare[4] === '....x.......x...';
}
