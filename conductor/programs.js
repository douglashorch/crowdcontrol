// The drum programs: one per button on the Drummer page. Each is one genre's
// drum language, written for Chronology's Euclid lanes (drummer.js plays it,
// shared/chronology.js turns the grids into knob values).
//
// Sources (2026-12-03 research, docs/drum-research/): the breaks are the real
// breaks re-built from transcriptions (Amen, Think, Funky Drummer via Ethan
// Hein's sheet and Pocket Operations), the drum & bass from Native
// Instruments, MusicRadar, Attack Magazine, EDMProd and Unison, and his own
// Selfie presets (Clock /3 lanes, Fills-8 lanes thinned by Trigger).
//
// A grid is one bar of sixteenths: 'x' = hit. at(0, 10) = hits on steps 1
// and 11. What each lane is: shared/kit.js (the names on his 16 samplers).
//   kick    1 main kick    2 long kick (808)   3 toms       4 rumble
//   snare   1 snare        2 clap              3 rim shot   4 ghost snare
//   cymbals 1 closed hat   2 open hat          3 ride       4 crash
//   perc    1 shaker       2 hand drum         3 clave      4 noise
// The hand drum and the clave carry the polyrhythms: prefer 3, 5 or 7
// against the 4 on them (his words, 2026-12-04).
//
// One knob turns the start of all 16 lanes together in his set (the macro
// "Shift Kick"), so the rhythms of a bar must share one Shift, or a lane
// falls silent (mainclock.js). Rhythms that go together: OFF8, BB, at(6, 14),
// at(7, 15), at(14) and '..x..x.x..x..x.x' (all at Shift 7). 'x..x..x.x..x..x.'
// goes with almost nothing. FOUR, E8, S16, THREE, FIVE, SEVEN and SIX go
// with everything.
//
// Program fields:
//   floor    'four' = the kick plays every beat, always, at 100 %
//   backbeat the snare steps (0-15) that play in every plain bar
//   cores    loops of 1-4 bars; a cycle of 32 bars plays core A, sometimes B
//   layers   the lanes you hear at level 0-4 (MORE / LESS move the level)
//   chance   Trigger % per drum at level 0-4 (the kick never gambles)
//   moves    variations the cycle brings in, one per 8-bar block
//   fills    small (bar 4 of 4), big (bar 8 of 8), the turns (bar 32)

const at = (...steps) => {
  const g = Array(16).fill('.');
  for (const s of steps) g[s] = 'x';
  return g.join('');
};
const FOUR = 'x...x...x...x...';
const OFF8 = '..x...x...x...x.'; // the offbeat eighths
const E8 = 'x.x.x.x.x.x.x.x.';
const S16 = 'xxxxxxxxxxxxxxxx';
const BB = '....x.......x...'; // the backbeat: 2 and 4
const THREE = 'x..x..x..x..x..x'; // a Clock /3 lane: 3 against 4 (his Selfie presets)
// The percussion lanes are made for polyrhythms (his design, 2026-12-04):
const FIVE = 'x....x....x....x'; // a hit every 5 sixteenths: 5 against 4
const SEVEN = 'x......x......x.'; // a hit every 7 sixteenths
const SIX = 'x.....x.....x...'; // a hit every 6 sixteenths (dotted quarters)

// A bar of every drum: { kick: {lane: grid}, snare: ..., cymbals: ..., perc: ... }
const kickOut = { drop: ['kick.1', 'kick.2', 'kick.3', 'kick.4'] };

export const PROGRAMS = [
  // ---------------------------------------------------------------- techno
  {
    id: 'berlin',
    name: 'Berlin warehouse techno',
    short: 'BERLIN',
    genre: 'techno',
    melody: { bass: 3 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'Dark and straight (no swing): the four, a rumble on steps 7 and 15 between the kicks, the clap on 2 and 4, an open hat on every offbeat over closed 16ths, a noise stab on beat 3 and a clave in 3 against the four. Later the clap goes to every beat and the snare breaks up (Phase Fatale style).',
    swing: {},
    chance: { cymbals: [70, 78, 85, 92, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.3', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE, 4: at(8) } },
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB, 3: at(11) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE, 4: at(8) }, add: ['snare.3'] },
      ],
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 1: BB, 2: FOUR, 3: at(9), 4: at(7, 15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE, 4: at(13) } },
      ],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
      { id: 'broken snare', grids: { snare: { 1: BB, 3: at(9), 4: at(7, 15) } }, add: ['snare.1', 'snare.3', 'snare.4'] },
      { id: 'rumble on every offbeat', grids: { kick: { 4: OFF8 } }, add: ['kick.4'] },
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 4: at(15) } }, add: ['snare.4'] },
      big: { grids: { kick: { 3: OFF8 }, snare: { 2: BB } }, add: ['kick.3'] },
      kickdrop: { ...kickOut, grids: { snare: { 4: at(14) } }, add: ['snare.4'] },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'minimal',
    name: 'Minimal / hypnotic techno',
    short: 'MINIMAL',
    genre: 'techno',
    melody: { bass: 1 },
    floor: 'four',
    backbeat: null,
    about: 'Few sounds and a lot of swing: closed hats on the offbeats, a hand drum in 5 and a clave in 3 that drift against the four for 16 bars, a ghost snare just before every new bar. A low rumble and one open hat come in last. Changes are small, one thing at a time.',
    // the hand drum in 5 (x..x. in 16ths) and the clave in 3 run over the bar
    // lines for 16 bars, then come home (drift.js; clock = 32nds)
    drift: { part: 'perc', bars: 16, lanes: { 2: { steps: 5, clock: 2, fills: 2, shift: 0 }, 3: { steps: 8, clock: 6, fills: 8, shift: 0 } } },
    swing: { cymbals: 26, perc: 30, snare: 20 },
    chance: { cymbals: [60, 66, 72, 80, 88], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.3'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.2', 'perc.3'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.4', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: at(12), 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 2: SEVEN, 3: THREE } },
      ],
    ],
    moves: [
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'rim answers', grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'] },
      { id: 'closed hats in 16ths', grids: { cymbals: { 1: S16 } }, add: ['cymbals.1'] },
      { id: 'clap only', drop: ['snare.4'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(13) } }, add: ['perc.3'] },
      big: { grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'], drop: ['cymbals.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'rolling',
    name: 'Rolling techno',
    short: 'ROLLING',
    genre: 'techno',
    melody: { bass: 3 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'A pendulum: toms gallop on every 16th the kick leaves free, a rumble rolls in just before beats 2 and 4, open hats on the offbeats over closed 16ths, claps on 2 and 4 with a ghost snare before the line.',
    swing: { cymbals: 12, perc: 14, snare: 8 },
    chance: { cymbals: [72, 80, 86, 92, 98], perc: [50, 58, 66, 76, 86] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.2'],
      ['kick.1', 'kick.3', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.3', 'kick.4', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.3', 'kick.4', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 3: '.xxx.xxx.xxx.xxx', 4: at(3, 11) }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 3: '.xxx.xxx.xxx.xxx', 4: at(3, 11) }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: FIVE } },
      ],
    ],
    moves: [
      { id: 'toms turn', grids: { kick: { 3: 'xxx.xxx.xxx.xxx.', 4: at(14) } }, add: ['kick.3'] },
      { id: 'rumble out', drop: ['kick.4'] },
      { id: 'hand drum in 7', grids: { perc: { 2: SEVEN } }, add: ['perc.2'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
    ],
    fills: {
      small: { grids: { snare: { 4: at(14) } }, add: ['snare.4'] },
      big: { grids: { kick: { 3: S16 }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut, grids: { snare: { 4: at(14) } }, add: ['snare.4'] },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'hardgroove',
    name: 'Hardgroove',
    short: 'HARDGROOVE',
    genre: 'techno',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Constant motoring percussion with a funk swing: toms galloping in threes between the kicks, a hand drum in 3-3-2, a shaker in 16ths, an open hat on every offbeat and the clap on 2 and 4. It never lets up; a kick repeat ends every 8 bars.',
    swing: { cymbals: 18, perc: 22, snare: 14 },
    chance: { cymbals: [80, 86, 92, 96, 100], perc: [70, 78, 86, 92, 100] },
    layers: [
      ['kick.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.2'],
      ['kick.1', 'kick.3', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 3: '.xxx.xxx.xxx.xxx' }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE, 4: at(10) } },
        { kick: { 1: FOUR, 3: '.xxx.xxx.xxx.xxx' }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE, 4: at(14) } },
      ],
    ],
    moves: [
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'toms turn', grids: { kick: { 3: 'xxx.xxx.xxx.xxx.' }, perc: { 2: THREE, 3: FIVE } }, add: ['kick.3'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
    ],
    fills: {
      small: { grids: { snare: { 4: at(15) } }, add: ['snare.4'] },
      big: { grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      strip: { drop: ['kick.3', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.4'] },
    },
    turns: ['strip'],
  },
  {
    id: 'peak',
    name: 'Hard techno',
    short: 'HARD TECHNO',
    genre: 'techno',
    melody: { bass: 3, tone: -2 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'Fast, straight and loud: the four with a rumble on every offbeat (it rolls through the 16ths in some blocks), the clap on 2 and 4 with the snare under it at the peak, an open hat on every offbeat, closed 16ths, noise stabs in 5 and a clave in 3. A 32nd-hat burst ends every 8 bars.',
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [40, 46, 52, 58, 64] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: OFF8 }, snare: { 1: BB, 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 3: THREE, 4: '.....x....x....x' } },
      ],
    ],
    moves: [
      { id: 'rumble rolls', grids: { kick: { 4: '.xxx.xxx.xxx.xxx' } }, add: ['kick.4'] },
      { id: 'rumble out', drop: ['kick.4'] },
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
      { id: 'noise moves', grids: { perc: { 4: at(3, 8, 13) } } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { main: { cymbals: '1/32' }, grids: { cymbals: { 1: S16 + S16, 2: BB + BB, 3: FOUR + FOUR } }, trig: { cymbals: 100 } },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.4', 'perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop', 'roll'],
  },
  // ---------------------------------------------------------------- house
  {
    id: 'classic',
    name: 'Classic house',
    short: 'CLASSIC',
    genre: 'house',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Chicago and New York: the four, a clap on 2 and 4, an open hat on every offbeat over closed 16ths, a shaker, a hand drum in 3-3-2 and a clave that answers. A ride on the kick at the peak.',
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.2', 'cymbals.1', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.2', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.3', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: THREE } },
      ],
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(6, 14) } },
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(7, 15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(6, 14) } },
      ],
    ],
    moves: [
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum tresillo', grids: { perc: { 2: '..x..x.x..x..x.x' } }, add: ['perc.2'] },
      { id: 'ghost pickups', grids: { snare: { 4: at(7, 15) } }, add: ['snare.4'] },
      { id: 'clave answers', grids: { perc: { 3: at(6, 14) } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'deep',
    name: 'Deep house',
    short: 'DEEP',
    genre: 'house',
    melody: { cine: 3, cineStyle: 'pad', bass: 2, chordBars: 4 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'Warm and swung: the four, a soft clap on 2 and 4, a closed hat on the offbeats, a swung 16th shaker and a hand drum that leans late. Few hits, lots of room; layers come one at a time.',
    swing: { cymbals: 14, perc: 18, snare: 8 },
    chance: { cymbals: [65, 72, 80, 88, 95], perc: [50, 58, 66, 75, 85] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(10) } },
      ],
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(10) } },
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(7, 15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(14) } },
      ],
    ],
    moves: [
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'the hat opens', grids: { cymbals: { 2: OFF8 } }, add: ['cymbals.2'] },
      { id: 'ghost snares', grids: { snare: { 4: at(7, 15) } }, add: ['snare.4'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(15) } }, add: ['perc.3'] },
      big: { grids: { kick: { 3: at(6, 14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'techhouse',
    name: 'Tech house',
    short: 'TECH HOUSE',
    genre: 'house',
    melody: { cine: 0, bass: 3, chordBars: 0 },
    floor: 'four',
    backbeat: [4, 12],
    sounds: { 'kick.2': 0 },
    about: 'Tight and bouncy: the four with a short skip kick before the line, a clap on 2 and 4, open hats on the offbeats over closed 16ths, rim shots on the and of 2 and 4 and a clave in 3 that rolls across the bar.',
    swing: { cymbals: 10, perc: 16 },
    chance: { cymbals: [75, 82, 88, 94, 100], perc: [60, 68, 76, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.2', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 2: at(14) }, snare: { 2: BB, 3: at(6, 14), 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 2: at(10) }, snare: { 2: BB, 3: at(6, 14), 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: FIVE } },
      ],
    ],
    moves: [
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
      { id: 'skip kick moves', grids: { kick: { 2: at(7) } }, add: ['kick.2'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'garage',
    name: 'Garage house',
    short: 'GARAGE',
    genre: 'house',
    floor: 'four',
    backbeat: [4, 12],
    sounds: { 'kick.2': 0 },
    about: 'Shuffled and skippy (speed garage): the four with a short skip kick on the and of 3, a clap on 2 and 4, heavily swung closed 16ths and an open hat on the offbeats, a swung hand drum and rim shots. The shuffle is the point.',
    swing: { cymbals: 28, perc: 28, snare: 14 },
    chance: { cymbals: [70, 78, 86, 94, 100], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2'],
      ['kick.1', 'kick.2', 'snare.2', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 2: at(10) }, snare: { 2: BB, 3: at(6, 14), 4: at(7, 15) }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 2: at(10) }, snare: { 2: BB, 3: at(6, 14), 4: at(7, 15) }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE } },
        { kick: { 1: FOUR, 2: at(6, 14) }, snare: { 2: BB, 3: at(6, 14), 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
    ],
    moves: [
      { id: 'skip kick late', grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      { id: 'clave in 3', grids: { perc: { 3: THREE } }, add: ['perc.3'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'ghosts out', drop: ['snare.4'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'hardhouse',
    name: 'Hard house',
    short: 'HARD HOUSE',
    genre: 'house',
    melody: { cine: 1, bass: 3 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'Loud, simple and straight: the four and nothing else in the low end, an open hat on every offbeat, claps and snare on 2 and 4, closed 16ths, a clave in 3 at the peak. The bass stabs carry the bounce, so the drums stay clean; the drops come in on snare rolls.',
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 1: BB, 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE } },
      ],
    ],
    moves: [
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'open hats only', drop: ['cymbals.1'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['cymbals.1', 'perc.2', 'perc.3', 'perc.4'] },
      break: { ...kickOut, drop: ['kick.1', 'snare.1', 'snare.4', 'snare.2', 'cymbals.2', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.2'], grids: { snare: { 1: S16 } }, add: ['snare.1'] },
    },
    turns: ['roll', 'break'],
  },
  {
    id: 'progressive',
    name: 'Progressive house',
    short: 'PROGRESSIVE',
    genre: 'house',
    melody: { lead: 1, cine: 2, cineStyle: 'pad', bass: 3, chordBars: 4 },
    floor: 'four',
    backbeat: [4, 12],
    about: 'Smooth and slow-building: closed 16th hats, open hats on the offbeats, a 16th shaker, a soft clap on 2 and 4 and a clave every third beat, so it lines up only every 3 bars. A hand drum and a ride come last. One layer comes or goes at a time.',
    swing: { cymbals: 8, perc: 12 },
    chance: { cymbals: [70, 78, 85, 92, 98], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(0, 12) } },
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(8) } },
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(4) } },
      ],
      [
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(7, 15) } },
        { kick: { 1: FOUR }, snare: { 2: BB, 3: at(6, 14) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(14) }, add: ['snare.3'] },
      ],
    ],
    moves: [
      { id: 'toms', grids: { kick: { 3: at(6, 14) } }, add: ['kick.3'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(15) } }, add: ['perc.3'] },
      big: { grids: { kick: { 3: at(6, 14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },

  // ---------------------------------------------------------------- breaks
  {
    id: 'nuskool',
    name: 'Nu-skool breaks',
    short: 'NU-SKOOL',
    genre: 'breaks',
    melody: { bass: 3 },
    floor: null,
    backbeat: [4, 12],
    about: 'The UK breaks backbone: main kick on 1 and the "and" of 3, a long kick that walks, a hard snare on 2 and 4, ghost snares and a rim shot in the Amen slots, broken closed hats with one open hat, a hand drum in 3 and a clave in 5 against the beat (in 7 on some bars). The kick moves bar to bar; the snare never does.',
    swing: { cymbals: 22, perc: 26, snare: 12 },
    chance: { cymbals: [85, 90, 94, 97, 100], perc: [50, 58, 66, 76, 86] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(14), 3: E8 }, perc: { 1: S16, 2: THREE, 3: FIVE } },
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 3: at(9), 4: at(15) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(6), 3: E8 }, perc: { 1: S16, 2: THREE, 3: FIVE } },
      ],
      [
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(14), 3: E8 }, perc: { 1: S16, 2: THREE, 3: FIVE } },
        { kick: { 1: at(0, 10), 2: at(3) }, snare: { 1: BB, 3: at(9), 4: at(15) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(6), 3: E8 }, perc: { 1: S16, 2: THREE, 3: SEVEN } },
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(14), 3: E8 }, perc: { 1: S16, 2: THREE, 3: FIVE } },
        { kick: { 1: at(0, 10), 2: at(13) }, snare: { 1: BB, 3: at(9), 4: at(15) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: at(6), 3: E8 }, perc: { 1: S16, 2: THREE, 3: FIVE } },
      ],
    ],
    moves: [
      { id: 'tom on the 6', grids: { kick: { 3: at(5) } }, add: ['kick.3'] },
      { id: 'ghosts in 5', grids: { snare: { 4: '.....x....x....x' } }, add: ['snare.4'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hats in 16ths', grids: { cymbals: { 1: S16 } } },
    ],
    fills: {
      // the Amen turnaround: the second snare waits an eighth
      small: { grids: { kick: { 1: at(0, 10) }, snare: { 1: at(4, 14), 3: at(9), 4: at(7) } } },
      big: { grids: { kick: { 3: at(14) }, snare: { 1: E8, 4: at(15) } }, add: ['kick.3', 'snare.4'], drop: ['cymbals.1', 'perc.1'] },
      roll: { ...kickOut, grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.1', 'kick.2', 'kick.3', 'snare.4', 'snare.3', 'perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'amen',
    name: 'The Amen break',
    short: 'AMEN',
    genre: 'breaks',
    melody: { cine: 2, cineStyle: 'pad', bass: 1 },
    floor: null,
    backbeat: [4, 12],
    about: 'A breakbeat on the drums of the Amen, played straight so that it holds: the main kick on 1 and before beat 4, a short 808 for the double kick, the snare on 2 and 4 in every bar, the ride on every eighth and one ghost snare. Bar 4 turns around with a later double kick. Shaker, closed hats, a rim shot and a hand drum in 3 come in on top.',
    // his words 2026-12-22 on the chopped version: "choppy ... not very groovy ... all over the place"
    swing: {},
    sounds: { 'kick.2': 0 },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.3', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(2, 10) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: S16, 3: E8 }, perc: { 1: S16, 2: THREE } },
        { kick: { 1: at(0, 10), 2: at(2, 10) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: S16, 3: E8 }, perc: { 1: S16, 2: THREE } },
        { kick: { 1: at(0, 10), 2: at(2, 10) }, snare: { 1: BB, 3: at(9), 4: at(7) }, cymbals: { 1: S16, 3: E8 }, perc: { 1: S16, 2: THREE } },
        { kick: { 1: at(0, 10), 2: at(11) }, snare: { 1: BB, 3: at(9), 4: at(15) }, cymbals: { 1: S16, 3: E8 }, perc: { 1: S16, 2: THREE } },
      ],
    ],
    moves: [
      { id: 'shaker (Think)', grids: { perc: { 1: S16 } }, add: ['perc.1'] },
      { id: 'closed hats in 16ths', add: ['cymbals.1'] },
      { id: 'hand drum in 3', add: ['perc.2'] },
    ],
    fills: {
      big: { grids: { kick: { 3: at(14) }, snare: { 4: at(15) }, cymbals: { 2: at(14) } }, add: ['kick.3', 'snare.4', 'cymbals.2'] },
      roll: { ...kickOut, grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.1', 'kick.2', 'kick.3', 'snare.4', 'snare.3', 'perc.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'bigbeat',
    name: 'Big beat',
    short: 'BIG BEAT',
    genre: 'breaks',
    melody: { lead: 1, cine: 0, bass: 2, chordBars: 0 },
    floor: null,
    backbeat: [4, 12],
    sounds: { 'kick.2': 2 },
    about: 'Heavy and simple: a funk-break kick split between the main and the long kick, snare and clap together on 2 and 4, closed eighth hats and an open hat on the one. The second bar adds a kick at its end. A hand drum in 6, then in 3, against the beat.',
    swing: { cymbals: 14, perc: 16 },
    chance: { cymbals: [90, 94, 97, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: at(0), 2: at(2, 10) }, snare: { 1: BB, 2: BB, 4: at(7) }, cymbals: { 1: E8, 2: at(0, 14), 3: FOUR }, perc: { 2: SIX } },
        { kick: { 1: at(0, 14), 2: at(2, 10) }, snare: { 1: BB, 2: BB, 4: at(9) }, cymbals: { 1: E8, 2: at(14), 3: FOUR }, perc: { 2: THREE } },
      ],
    ],
    moves: [
      { id: 'double kick', grids: { kick: { 1: at(0, 11) } } },
      { id: 'hats in 16ths', grids: { cymbals: { 1: S16 } } },
      { id: 'ghost snares', add: ['snare.4'] },
    ],
    fills: {
      small: { grids: { kick: { 3: at(14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      big: { grids: { snare: { 1: E8, 2: BB } }, add: ['snare.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'florida',
    name: 'Florida breaks',
    short: 'FLORIDA',
    genre: 'breaks',
    melody: { cine: 0, bass: 3, chordBars: 0 },
    floor: null,
    backbeat: [4, 12],
    sounds: { 'kick.2': 3 },
    about: 'Miami bass under breaks: a full-length 808 on the "and" of 2, a clap and snare on 2 and 4, and the closed hat on every 16th but the beat. Rim shots answer, a hand drum plays the "and" of 2 and 4. Every 4 bars it breaks down to kick and clap and builds back.',
    swing: { cymbals: 8, perc: 10 },
    chance: { cymbals: [88, 92, 96, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.4'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.4', 'perc.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0), 2: at(6) }, snare: { 1: BB, 2: BB, 3: at(10) }, cymbals: { 1: '.xxx.xxx.xxx.xxx', 3: FOUR }, perc: { 1: E8, 2: at(7, 15), 3: THREE } },
        { kick: { 1: at(0, 10), 2: at(6) }, snare: { 1: BB, 2: BB, 3: at(14) }, cymbals: { 1: '.xxx.xxx.xxx.xxx', 3: FOUR }, perc: { 1: E8, 2: at(7, 15), 3: THREE } },
      ],
    ],
    moves: [
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
      { id: 'open hat at the end', grids: { cymbals: { 2: at(14) } }, add: ['cymbals.2'] },
      { id: 'electro kick', grids: { kick: { 1: at(0, 10) } } },
    ],
    fills: {
      small: { drop: ['cymbals.1', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3', 'snare.3'] },
      big: { grids: { kick: { 3: at(14) }, snare: { 1: BB, 3: OFF8 } }, add: ['kick.3', 'snare.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'broken',
    name: 'Broken UK techno',
    short: 'BROKEN',
    genre: 'breaks',
    melody: { cine: 2, cineStyle: 'pad', bass: 2, tone: -1 },
    floor: null,
    backbeat: [4],
    about: 'Techno played as a break: kick on 1 and the "and" of 3, a rim shot one 16th before beat 3, a 16th shaker, a clave in 3 against the beat, closed hats on the offbeats and an open hat on each clap. The second bar leaves beat 4 empty.',
    swing: { cymbals: 10, perc: 12, snare: 6 },
    chance: { cymbals: [80, 86, 92, 96, 100], perc: [60, 70, 78, 88, 96] },
    layers: [
      ['kick.1', 'snare.2', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.3', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.3', 'cymbals.1', 'perc.1', 'cymbals.4'],
      ['kick.1', 'snare.2', 'snare.3', 'cymbals.2', 'cymbals.1', 'cymbals.4', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.2', 'snare.3', 'cymbals.2', 'cymbals.1', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10) }, snare: { 2: BB, 3: at(7) }, cymbals: { 1: OFF8, 2: BB, 3: E8 }, perc: { 1: S16, 2: THREE } },
        { kick: { 1: at(0, 10) }, snare: { 2: at(4), 3: at(7) }, cymbals: { 1: OFF8, 2: at(4), 3: E8 }, perc: { 1: S16, 2: THREE } },
      ],
    ],
    moves: [
      { id: 'long kick on the last offbeat', grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      { id: 'late kick (Bicep)', grids: { kick: { 2: at(6) } }, add: ['kick.2'] },
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { kick: { 3: OFF8 } }, add: ['kick.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },

  // ----------------------------------------------------------- drum & bass

  // ------------------------------------------------------------- half-time
  // ---------------------------------------------- more techno, more breaks
  {
    id: 'dub',
    name: 'Dub techno',
    short: 'DUB',
    genre: 'techno',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Basic Channel style: a soft four with a rumble on the and of 1 and 3, a quiet rim shot on 2 and 4 (no clap), closed offbeat hats, a swung 16th shaker and a clave in threes. The drums stay out of the way of the echoing chord stab.',
    melody: { cine: 2, cineStyle: 'stab', bass: 1, chordBars: 0 },
    swing: { cymbals: 18, perc: 24, snare: 12 },
    chance: { cymbals: [60, 68, 76, 84, 92], perc: [50, 58, 66, 74, 82] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.3', 'cymbals.1'],
      ['kick.1', 'kick.4', 'snare.3', 'cymbals.1', 'perc.1'],
      ['kick.1', 'kick.4', 'snare.3', 'snare.4', 'cymbals.1', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.4', 'snare.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(3, 11) }, snare: { 3: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(6, 14), 3: FOUR }, perc: { 1: S16, 2: at(3, 11), 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 4: at(3, 11) }, snare: { 3: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(6, 14), 3: FOUR }, perc: { 1: S16, 2: at(3, 11), 3: FIVE } },
      ],
    ],
    moves: [
      { id: 'hand drum in 7', grids: { perc: { 2: SEVEN } }, add: ['perc.2'] },
      { id: 'the hat opens', grids: { cymbals: { 2: OFF8 } }, add: ['cymbals.2'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'rumble out', drop: ['kick.4'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(15) } }, add: ['perc.3'] },
      big: { grids: { kick: { 3: at(6, 14) } }, add: ['kick.3'], drop: ['cymbals.1', 'cymbals.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'electro',
    name: 'Electro',
    short: 'ELECTRO',
    genre: 'breaks',
    floor: null,
    backbeat: [4, 12],
    sounds: { 'kick.2': 2 },
    about: 'Detroit and Drexciya: an 808 pair (main kick on 1 and the "and" of 3, long kick just before beat 3, then before the line), snare and clap on 2 and 4, straight closed 16ths, an open hat on the offbeats, a cowbell figure on the clave and a hand drum in 5 (then in 7) against the beat. Machine-straight, no swing.',
    melody: { lead: 1, cine: 0, bass: 2, chordBars: 0 },
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 2: FIVE, 3: at(0, 6, 10) } },
        { kick: { 1: at(0, 10), 2: at(13) }, snare: { 1: BB, 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 2: SEVEN, 3: at(0, 6, 10) } },
      ],
    ],
    moves: [
      { id: 'long kick on the 12', grids: { kick: { 2: at(11) } }, add: ['kick.2'] },
      { id: 'rim answers', grids: { snare: { 3: at(10) } }, add: ['snare.3'] },
      { id: 'closed hats in 16ths', grids: { cymbals: { 1: S16 } }, add: ['cymbals.1'] },
      { id: 'cowbell figure out', drop: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { kick: { 3: at(14) }, snare: { 1: E8, 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },

  // -------------------------------------------------------- melodic techno
  {
    id: 'afterlife',
    name: 'Dark melodic techno',
    short: 'DARK MELODIC',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    about: 'The Afterlife sound: a deep round four, a soft clap on 2 and 4, closed hats on the offbeats over a 16th shaker, a hand drum in 3-3-2 and a low rumble at the end. Space for the arpeggio and the rolling bass, which do the work.',
    melody: { lead: 2, leadStyle: 'arp', cine: 2, bass: 3 },
    swing: { cymbals: 8, perc: 14 },
    chance: { cymbals: [65, 72, 80, 88, 95], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x' } },
      ],
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: SEVEN } },
      ],
    ],
    moves: [
      { id: 'toms answer', grids: { kick: { 3: at(7, 15) } }, add: ['kick.3'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
      { id: 'the hat opens', grids: { cymbals: { 2: OFF8 } }, add: ['cymbals.2'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(15) } }, add: ['perc.3'] },
      big: { grids: { kick: { 3: at(6, 14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'hypnotic',
    name: 'Hypnotic melodic',
    short: 'HYPNOTIC',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4],
    about: 'A long loop that barely moves: the four, a clap on 2 and 4 (on 4 only in the second half of some cycles), swung closed offbeat hats, a hand drum in 3-3-2 and a clave in threes against the four. The melody is a short theme that turns slowly, not an arpeggio.',
    melody: { lead: 1, leadStyle: 'theme', cine: 1, bass: 2, chordBars: 4 },
    swing: { cymbals: 22, perc: 26, snare: 14 },
    chance: { cymbals: [60, 66, 72, 80, 88], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.3'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.3'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.4', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: at(12), 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 2: SEVEN, 3: THREE } },
      ],
    ],
    moves: [
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'rim answers', grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'] },
      { id: 'the hat opens', grids: { cymbals: { 2: OFF8 } }, add: ['cymbals.2'] },
      { id: 'clap only', drop: ['snare.4'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(13) } }, add: ['perc.3'] },
      big: { grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'], drop: ['cymbals.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'peakmelodic',
    name: 'Peak-time melodic',
    short: 'PEAK MELODIC',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    sounds: { 'kick.2': 0 },
    about: 'Melodic techno for the big room: a punchy four with a short skip kick before the line, clap on 2 and 4, open hats on the offbeats over closed 16ths, a clave in 3, a ride on the kick at the peak. The arpeggio runs in 16ths and the drops land hard.',
    melody: { lead: 3, leadStyle: 'arp', cine: 3, bass: 3 },
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [75, 82, 88, 94, 100], perc: [60, 68, 76, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 2: at(14) }, snare: { 2: BB, 4: at(7, 15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: THREE } },
      ],
    ],
    moves: [
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
      { id: 'skip kick moves', grids: { kick: { 2: at(7) } }, add: ['kick.2'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'organic',
    name: 'Organic melodic',
    short: 'ORGANIC',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Warm and played by hand: the four, a soft clap on 2 and 4, a swung 16th shaker, a hand drum in the tresillo and a clave on the and of 2 and 4, closed hats on the offbeats. A slow theme and long pads over a gentle bass.',
    melody: { lead: 1, leadStyle: 'theme', cine: 2, bass: 2, chordBars: 4, tone: 0 },
    swing: { cymbals: 20, perc: 26, snare: 12 },
    chance: { cymbals: [60, 68, 76, 84, 92], perc: [65, 72, 80, 88, 95] },
    layers: [
      ['kick.1', 'perc.1'],
      ['kick.1', 'snare.2', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1', 'perc.2', 'perc.3'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(6, 14) } },
      ],
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(6, 14) } },
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(7, 15) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: at(7, 15), 3: at(6, 14) } },
      ],
    ],
    moves: [
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'ghost snares', grids: { snare: { 4: at(7, 15) } }, add: ['snare.4'] },
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { kick: { 3: at(6, 14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'indiedance',
    name: 'Indie dance',
    short: 'INDIE DANCE',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    about: 'The slow, disco-leaning side: the four, a snare and clap on 2 and 4, an open hat on every offbeat over closed 16ths, a shaker. A hooky lead line and an offbeat bass.',
    melody: { lead: 2, leadStyle: 'theme', cine: 1, cineStyle: 'stab', bass: 2, tone: 0 },
    swing: { cymbals: 10, perc: 12 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 1: BB, 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE } },
      ],
    ],
    moves: [
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'open hats only', drop: ['cymbals.1'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'cinematic',
    name: 'Cinematic melodic',
    short: 'CINEMATIC',
    genre: 'melodic',
    floor: 'four',
    backbeat: [12],
    sounds: { 'kick.2': 3 },
    about: 'Slow and wide: the four with a full-length 808 on the and of 2 and 4, one clap on beat 4 only, closed offbeat hats and a sparse hand drum. Big pads and a slow theme carry it; the drums only mark time.',
    melody: { lead: 1, leadStyle: 'theme', cine: 3, bass: 1, chordBars: 4 },
    swing: { cymbals: 8, perc: 10 },
    chance: { cymbals: [55, 62, 70, 78, 86], perc: [45, 52, 60, 68, 76] },
    layers: [
      ['kick.1'],
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1', 'perc.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 2: at(6, 14) }, snare: { 2: at(12) }, cymbals: { 1: OFF8, 2: at(14), 3: FOUR }, perc: { 1: S16, 2: at(7, 15), 3: THREE } },
      ],
    ],
    moves: [
      { id: 'clap on 2 and 4', grids: { snare: { 2: BB } } },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(4, 12) } } },
      big: { grids: { kick: { 3: at(14) }, snare: { 2: at(4, 12) } }, add: ['kick.3'] },
      kickdrop: { ...kickOut, grids: { snare: { 4: at(14) } }, add: ['snare.4'] },
    },
    turns: ['kickdrop'],
  },

  // ---------------------------------------------------------------- trance
  {
    id: 'uplifting',
    name: 'Uplifting trance',
    short: 'UPLIFTING',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Big and bright: the four, a clap and snare on 2 and 4, an open hat on every offbeat, closed 16ths and a ride on the kick at the peak. The drums stay plain so the 16th arpeggio, the gated chords and the rolling bass can lift.',
    melody: { lead: 4, leadStyle: 'arp', cine: 3, cineStyle: 'pulse', bass: 3, tone: 1 },
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 1: BB, 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE } },
      ],
    ],
    moves: [
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'open hats only', drop: ['cymbals.1'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['cymbals.1', 'perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'progtrance',
    name: 'Progressive trance',
    short: 'PROG TRANCE',
    genre: 'melodic',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Deeper and slower-building: the four, a soft clap on 2 and 4, closed 16th hats with open hats on the offbeats, a 16th shaker and a clave every third beat that lines up only every 3 bars. An 8th-note arpeggio and long pads.',
    melody: { lead: 2, leadStyle: 'arp', cine: 2, cineStyle: 'pad', bass: 3, chordBars: 4, tone: 0 },
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [70, 78, 85, 92, 98], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(0, 12) } },
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(8) } },
        { kick: { 1: FOUR }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(4) } },
      ],
    ],
    moves: [
      { id: 'toms', grids: { kick: { 3: at(6, 14) } }, add: ['kick.3'] },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'hand drum in 5', grids: { perc: { 2: FIVE } }, add: ['perc.2'] },
      { id: 'shaker locks in', trig: { perc: 95 }, add: ['perc.1'] },
    ],
    fills: {
      small: { grids: { perc: { 3: at(15) } }, add: ['perc.3'] },
      big: { grids: { kick: { 3: at(6, 14) }, snare: { 4: at(15) } }, add: ['kick.3', 'snare.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'techtrance',
    name: 'Tech trance',
    short: 'TECH TRANCE',
    genre: 'trance',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Trance with techno drums: the four with a rumble on 7 and 15, a clap on 2 and 4, an open hat on every offbeat, closed 16ths, noise stabs and a clave in threes. A short stabbing lead, a rolling bass, few chords.',
    melody: { lead: 2, leadStyle: 'theme', cine: 1, cineStyle: 'pulse', bass: 3, tone: -1 },
    swing: {},
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.3', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: at(6, 14) }, snare: { 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 3: THREE, 4: at(8) } },
      ],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'clave in 5', grids: { perc: { 3: FIVE } }, add: ['perc.3'] },
      { id: 'rumble out', drop: ['kick.4'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(4, 12) } } },
      big: { grids: { kick: { 3: OFF8 }, snare: { 2: at(4, 12) } }, add: ['kick.3'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'psy',
    name: 'Psytrance',
    short: 'PSY',
    genre: 'trance',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Full-on psy: a short tight four with nothing between (the bass rolls in the three 16ths after every kick), a clap on 2 and 4, an open hat on the offbeats, closed 16ths, noise in 5 and a clave in threes. One chord all the way; the lead twists over it.',
    melody: { lead: 2, leadStyle: 'theme', cine: 0, bass: 4, chordBars: 0, tone: -1 },
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [45, 52, 60, 68, 76] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.4'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.3', 'perc.4'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 1: BB, 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 3: THREE, 4: '.....x....x....x' } },
      ],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
      { id: 'noise moves', grids: { perc: { 4: at(3, 8, 13) } } },
      { id: 'closed hats in 16ths', grids: { cymbals: { 1: S16 } }, add: ['cymbals.1'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'hardtrance',
    name: 'Hard trance',
    short: 'HARD TRANCE',
    genre: 'trance',
    floor: 'four',
    backbeat: [4, 12],
    about: 'Fast and driving: the four plus a rumble on every offbeat, a clap on 2 and 4, an open hat on the offbeats, closed 16ths and noise stabs in 5. A 16th arpeggio and pulsing chords; the drops come in on snare rolls.',
    melody: { lead: 3, leadStyle: 'arp', cine: 2, cineStyle: 'pulse', bass: 3, tone: 0 },
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [40, 46, 52, 58, 64] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.4'],
      ['kick.1', 'kick.4', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR, 4: OFF8 }, snare: { 1: BB, 2: BB }, cymbals: { 1: S16, 2: OFF8, 3: E8 }, perc: { 3: THREE, 4: '.....x....x....x' } },
      ],
    ],
    moves: [
      { id: 'rumble rolls', grids: { kick: { 4: '.xxx.xxx.xxx.xxx' } }, add: ['kick.4'] },
      { id: 'rumble out', drop: ['kick.4'] },
      { id: 'clap on every beat', grids: { snare: { 2: FOUR } } },
      { id: 'noise moves', grids: { perc: { 4: at(3, 8, 13) } } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { main: { cymbals: '1/32' }, grids: { cymbals: { 1: S16 + S16, 2: BB + BB, 3: FOUR + FOUR } }, trig: { cymbals: 100 } },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.4', 'perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop', 'roll'],
  },
  {
    id: 'nineties',
    name: '90s trance',
    short: "90s TRANCE",
    genre: 'trance',
    floor: 'four',
    backbeat: [4, 12],
    about: 'The classic sound: the four, a clap on 2 and 4 with a ghost pickup before beat 1, an open hat on every offbeat, closed 16ths, a hand drum tresillo and a ride on the kick at the peak. A singing lead theme over big pads.',
    melody: { lead: 3, leadStyle: 'theme', cine: 3, cineStyle: 'pad', bass: 2, tone: 1 },
    swing: { cymbals: 4, perc: 8 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2'],
      ['kick.1', 'snare.2', 'cymbals.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.2', 'cymbals.1', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.2', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.3', 'perc.2'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 2: BB, 4: at(15) }, cymbals: { 1: S16, 2: OFF8, 3: FOUR }, perc: { 1: S16, 2: '..x..x.x..x..x.x', 3: at(6, 14) } },
      ],
    ],
    moves: [
      { id: 'ride in 8ths', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'ghost pickups', grids: { snare: { 4: at(7, 15) } }, add: ['snare.4'] },
      { id: 'clave in 3', grids: { perc: { 3: THREE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(15), 4: at(14) } }, add: ['snare.4', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.2', 'perc.3', 'perc.4'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
];

// The top row: four genres, six variations each (his call 2026-12-04:
// Techno, Melodic Techno, House, Breaks; Drum & Bass gone; trance blends into
// Melodic Techno, whose last two variations are progressive and uplifting
// trance). The other programs below (indie dance, cinematic and four trance
// ones) are kept but have no button: "groove <id>" still plays one. The
// variation row shows the programs of the genre that plays.
//
// Each genre also says how much melody it wants (the melody player,
// melody.js, plays lead, cine and bass as live notes); a program can change
// any of it with its own `melody`. Techno is rhythmic, not melodic (his call
// 2026-12-04): the lead plays riffs (leadwriter.js), the cine stabs and
// pulses, one chord. Melodic techno has the tunes, pads and moving chords.
//   lead / cine / bass  how much of each part plays at level 2 (0 = none,
//                       1 sparse .. 4 busy); MORE and LESS move all three
//   chordBars           bars per chord: 0 = one chord all the way (a drone)
//   leadStyle           'theme' (a tune that changes a little at a time),
//                       'arp' (the chord's notes in 8ths or 16ths) or
//                       'riff' (techno: a short rhythmic figure)
//   cineStyle           'pad' (long chords), 'stab' (short offbeat chords)
//                       or 'pulse' (chords chopped in 8ths or 16ths)
//   tone                -2 darker .. +2 brighter (the room's Lighter and
//                       Darker add to it)
export const GENRES = [
  { id: 'techno', name: 'Techno', programs: ['berlin', 'minimal', 'rolling', 'hardgroove', 'peak', 'dub'], melody: { lead: 2, leadStyle: 'riff', cine: 2, cineStyle: 'stab', bass: 2, chordBars: 0, tone: -1 } },
  { id: 'melodic', name: 'Melodic Techno', programs: ['afterlife', 'hypnotic', 'peakmelodic', 'organic', 'progtrance', 'uplifting'], melody: { lead: 2, leadStyle: 'arp', cine: 2, cineStyle: 'pad', bass: 3, chordBars: 2, tone: -1 } },
  { id: 'house', name: 'House', programs: ['classic', 'deep', 'techhouse', 'garage', 'progressive', 'hardhouse'], melody: { lead: 0, cine: 2, cineStyle: 'stab', bass: 2, chordBars: 2, tone: 0 } },
  { id: 'breaks', name: 'Breaks', programs: ['nuskool', 'amen', 'bigbeat', 'florida', 'broken', 'electro'], melody: { lead: 0, cine: 1, cineStyle: 'stab', bass: 2, chordBars: 2, tone: 0 } },
];
export const VARIATIONS = Math.max(...GENRES.map((g) => g.programs.length)); // buttons in the variation row
export const genreOf = (id) => GENRES.find((g) => g.programs.includes(id)) ?? null;

// The melody a program wants: its genre's, with the program's own changes.
// For "Yours" (no program), the genre on the genre row.
export function melodyOf(id, genre = null) {
  const g = genreOf(id) ?? GENRES.find((x) => x.id === genre) ?? GENRES[0];
  const p = PROGRAMS.find((x) => x.id === id);
  return { lead: 0, cine: 0, bass: 0, chordBars: 2, leadStyle: 'theme', cineStyle: 'pad', tone: 0, ...g.melody, ...(p?.melody ?? {}) };
}

// The melody in a few words, for the iPad ("arpeggio, pads, rolling bass").
export function melodyWords(m) {
  const parts = [];
  if (m.lead) parts.push(m.leadStyle === 'arp' ? (m.lead >= 3 ? '16th arpeggio' : 'arpeggio') : m.lead >= 3 ? 'lead tune' : 'a sparse tune');
  if (m.cine) parts.push({ pad: 'pads', stab: 'chord stabs', pulse: 'pulsing chords' }[m.cineStyle] ?? 'pads');
  if (m.bass) parts.push(['', 'a held bass', 'an offbeat bass', 'a rolling bass', 'a driving bass'][Math.min(m.bass, 4)]);
  if (!parts.length) return 'no melody';
  const chords = m.chordBars === 0 ? 'one chord' : `a chord every ${m.chordBars === 1 ? 'bar' : `${m.chordBars} bars`}`;
  return `${parts.join(', ')}; ${chords}`;
}
