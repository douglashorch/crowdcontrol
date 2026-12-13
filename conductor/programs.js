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
// and 11. What each lane is (VRAC+ pads, docs/chronology.md):
//   kick    1 main kick   2 punchy kick   3 long low boom   4 impact kick
//   snare   1 hard snare (and rolls)   2 dark snare (ghosts)   3 body/tom   4 clap
//   cymbals 1 hat, closed (sound 0) to open (sound 3)   2 tight hats
//           3 long hats/ride   4 crash
//   perc    1 short perc   2 claps   3 short perc   4 snappy clap
//
// Program fields:
//   bpm      the tempo Live goes to (and comes back from on GROOVE OFF)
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
    bpm: 134,
    floor: 'four',
    backbeat: [4],
    about: 'Dark and straight (no swing): the four, a low boom on steps 7 and 15 as a second kick, the clap on beat 2 only, an open hat on every offbeat. Later the clap goes to every beat and the snare breaks up (Phase Fatale style).',
    sounds: { 'cymbals.1': 2 },
    swing: {},
    chance: { cymbals: [70, 78, 85, 92, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.4'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.4'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3', 'perc.4'],
    ],
    cores: [
      // Ostgut: clap on 2 only, a noise stab on 3 (and before 4 every other bar)
      [
        { kick: { 1: FOUR, 3: at(6, 14) }, snare: { 4: at(4) }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11), 4: at(8) } },
        { kick: { 1: FOUR, 3: at(6, 14) }, snare: { 3: at(11), 4: at(4) }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11), 4: at(8) }, add: ['snare.3'] },
      ],
      // Phase Fatale: clap on every beat, the snare broken on 5 8 10 13 16
      [{ kick: { 1: FOUR, 3: at(6, 14) }, snare: { 1: BB, 2: at(7, 15), 3: at(9), 4: FOUR }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11), 4: at(13) } }],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
      { id: 'broken snare', grids: { snare: { 1: BB, 2: at(7, 15), 3: at(9) } }, add: ['snare.1', 'snare.2', 'snare.3'] },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'second /3 lane', grids: { perc: { 3: '.x..x..x..x..x..' } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 4: at(4, 12) } } },
      big: { grids: { kick: { 2: at(15) }, snare: { 4: at(4, 12) } }, add: ['kick.2'] },
      kickdrop: { ...kickOut, grids: { snare: { 2: at(14) } }, add: ['snare.2'] },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'minimal',
    name: 'Minimal / hypnotic techno',
    short: 'MINIMAL',
    genre: 'techno',
    melody: { bass: 1 },
    bpm: 127,
    floor: 'four',
    backbeat: null,
    about: 'Few sounds and a lot of swing: offbeat hats with a ghost before beat 3, percussion in a 3-step figure against the four, a ghost snare just before every new bar. Changes are small, one thing at a time.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 26, perc: 30, snare: 20 },
    chance: { cymbals: [60, 66, 72, 80, 88], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: at(7), 3: at(11) }, perc: { 1: THREE, 3: 'x..x..x.x..x..x.' } }],
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: at(12) }, cymbals: { 1: OFF8, 2: at(7), 3: at(11) }, perc: { 1: THREE, 3: '..x..x.x..x..x.x' } }],
    ],
    moves: [
      { id: 'the 3-3-2 turns', grids: { perc: { 3: '.x..x..x.x..x..x' } } },
      { id: 'rim answers', grids: { snare: { 3: at(3, 11) } }, add: ['snare.3'] },
      { id: 'hats in 32nds', main: { cymbals: '1/32' }, grids: { cymbals: { 1: BB + BB, 2: S16 + S16, 3: at(12) + '................' } }, trig: { cymbals: 40 } },
      { id: 'clap only', drop: ['snare.2'] },
    ],
    fills: {
      small: { grids: { perc: { 4: at(13) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'], drop: ['cymbals.1'] },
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
    bpm: 131,
    floor: 'four',
    backbeat: [4, 12],
    about: 'A pendulum: ghost kicks just before beats 2 and 4, toms filling every 16th the kick leaves free, offbeat and 16th hats, and claps on 2 and 4 with a ghost clap scattered around them.',
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 12, perc: 14, snare: 8 },
    chance: { cymbals: [72, 80, 86, 92, 98], perc: [50, 58, 66, 76, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.2'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.2', 'perc.1'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: at(3, 11) }, snare: { 3: '.xxx.xxx.xxx.xxx', 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: at(5, 11) }, perc: { 1: THREE, 2: at(1, 9) } }],
      [{ kick: { 1: FOUR, 2: at(3, 11) }, snare: { 3: '.xxx.xxx.xxx.xxx', 4: BB }, cymbals: { 1: OFF8, 2: S16 }, perc: { 1: THREE, 2: at(6, 14) } }],
    ],
    moves: [
      { id: 'toms gallop', grids: { snare: { 3: 'xxx.xxx.xxx.xxx.' } } },
      { id: 'ghost kicks out', drop: ['kick.2'] },
      { id: 'clap scatter', grids: { perc: { 2: at(1, 9) } }, add: ['perc.2'] },
      { id: 'ride', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14) } }, add: ['snare.2'] },
      big: { grids: { snare: { 2: at(15), 3: S16 } }, add: ['snare.2'] },
      kickdrop: { ...kickOut, grids: { snare: { 2: at(14) } }, add: ['snare.2'] },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'hardgroove',
    name: 'Hardgroove',
    short: 'HARDGROOVE',
    genre: 'techno',
    bpm: 137,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Constant motoring percussion with a funk swing: a tom galloping in threes on every beat, congas, an open hat on every eighth, 16th hats and the clap on 2 and 4. It never lets up; a kick repeat ends every 8 bars.',
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 18, perc: 22, snare: 14 },
    chance: { cymbals: [80, 86, 92, 96, 100], perc: [70, 78, 86, 92, 100] },
    layers: [
      ['kick.1', 'snare.4', 'cymbals.2'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3', 'perc.4'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 3: 'xxx.xxx.xxx.xxx.', 4: BB }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 1: '..x..x.x..x..x.x', 3: at(0, 4, 8), 4: at(10) } },
        { kick: { 1: FOUR }, snare: { 3: 'xxx.xxx.xxx.xxx.', 4: BB }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 1: '..x..x.x..x..x.x', 3: at(0, 8), 4: at(14) } },
      ],
    ],
    moves: [
      { id: 'congas swap', grids: { perc: { 1: 'x..x..x.x..x..x.' } } },
      { id: 'toms roll in 16ths', grids: { snare: { 3: '.xxx.xxx.xxx.xxx' } } },
      { id: 'ride on quarters', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'shaker', grids: { perc: { 4: E8 } }, add: ['perc.4'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(15) } }, add: ['snare.2'] },
      big: { grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      strip: { drop: ['snare.3', 'cymbals.1', 'cymbals.3', 'perc.4'] },
    },
    turns: ['strip'],
  },
  {
    id: 'peak',
    name: 'Hard techno',
    short: 'HARD TECHNO',
    genre: 'techno',
    melody: { bass: 3, tone: -2 },
    bpm: 146,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Fast, straight and loud: the four plus a smaller kick on every offbeat (the gallop), a rumble that fills the 16ths at the peak, the clap on 2 and 4, an open hat on every offbeat, 16th hats and metal percussion at chance. A 32nd-hat burst ends every 8 bars.',
    sounds: { 'cymbals.1': 3 },
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [40, 46, 52, 58, 64] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: '.xxx.xxx.xxx.xxx', 3: OFF8 }, snare: { 1: BB, 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '.....x....x....x', 3: THREE } }],
    ],
    moves: [
      { id: 'rumble rolls', add: ['kick.2'] },
      { id: 'gallop out', drop: ['kick.3'] },
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
      { id: 'metal moves', grids: { perc: { 1: at(3, 8, 13) } } },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { main: { cymbals: '1/32' }, grids: { cymbals: { 1: BB + BB, 2: S16 + S16, 3: FOUR + FOUR } }, trig: { cymbals: 100 } },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.2', 'kick.3', 'perc.1', 'perc.3'] },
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
    bpm: 124,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Chicago and New York: the four, a clap on 2 and 4, an open hat on every offbeat, 16th hats, a shaker and a conga answering on the and of 1 and 3. A ride on the kick at the peak.',
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: at(3, 11) } }],
      [
        { kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: 'x..x..x.x..x..x.' } },
      ],
    ],
    moves: [
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'conga tresillo', grids: { perc: { 3: 'x..x..x.x..x..x.' } }, add: ['perc.3'] },
      { id: 'snare pickups', grids: { snare: { 2: at(7, 15) } }, add: ['snare.2'] },
      { id: 'claps answer', grids: { perc: { 2: at(6, 14) } }, add: ['perc.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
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
    bpm: 120,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Warm and swung: the four, a soft clap on 2 and 4, a closed hat on the offbeats, a swung 16th shaker and a rim that leans late. Few hits, lots of room; layers come one at a time.',
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 14, perc: 18, snare: 8 },
    chance: { cymbals: [65, 72, 80, 88, 95], perc: [50, 58, 66, 75, 85] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: E8, 3: OFF8 }, perc: { 1: S16, 2: at(10), 3: '..x..x.x..x..x.x' } }],
      [
        { kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: E8, 3: OFF8 }, perc: { 1: S16, 2: at(10), 3: '..x..x.x..x..x.x' } },
        { kick: { 1: FOUR }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: E8, 3: OFF8 }, perc: { 1: S16, 2: at(14), 3: '..x..x.x..x..x.x' } },
      ],
    ],
    moves: [
      { id: 'shaker locks in', trig: { perc: 95 } },
      { id: 'ride', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'hat opens up', sounds: { 'cymbals.1': 2 } },
      { id: 'rim ghosts', grids: { snare: { 2: at(7, 15) } }, add: ['snare.2'] },
    ],
    fills: {
      small: { grids: { perc: { 4: at(15) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14), 2: at(15) } }, add: ['snare.3', 'snare.2'] },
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
    bpm: 126,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Tight and bouncy: the four with a ghost kick before beat 4, a clap on 2 and 4, open hats on the offbeats over 16th hats, rims on the and of 1 and 3 and a /3 percussion lane that rolls across the bar.',
    sounds: { 'cymbals.1': 2 },
    swing: { cymbals: 10, perc: 16 },
    chance: { cymbals: [75, 82, 88, 94, 100], perc: [60, 68, 76, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: at(14) }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: THREE, 2: at(6, 14), 3: at(3, 11) } }],
      [{ kick: { 1: FOUR, 2: at(10) }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: THREE, 2: at(14), 3: '.x..x..x..x..x..' } }],
    ],
    moves: [
      { id: 'shaker 16ths', grids: { perc: { 1: S16 } }, add: ['perc.1'] },
      { id: 'ghost kick moves', grids: { kick: { 2: at(7) } }, add: ['kick.2'] },
      { id: 'hats open up', sounds: { 'cymbals.1': 3 } },
      { id: 'rim on the /3', grids: { perc: { 3: THREE } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'garage',
    name: 'Garage house',
    short: 'GARAGE',
    genre: 'house',
    bpm: 130,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Shuffled and skippy (speed garage): the four with a skip kick on the and of 3, a clap on 2 and 4, heavily swung 16th hats and an open hat on the offbeats, a swung rim figure. The shuffle is the point.',
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 28, perc: 28, snare: 14 },
    chance: { cymbals: [70, 78, 86, 94, 100], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: at(10) }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '..x..x.x..x..x.x', 3: at(3, 11) } }],
      [
        { kick: { 1: FOUR, 2: at(10) }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '..x..x.x..x..x.x', 3: at(3, 11) } },
        { kick: { 1: FOUR, 2: at(6, 14) }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '..x..x.x..x..x.x', 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'skip kick late', grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      { id: 'rims in 3', grids: { perc: { 3: THREE } }, add: ['perc.3'] },
      { id: 'ride', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'ghost snares', grids: { snare: { 2: at(3, 11) } }, add: ['snare.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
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
    bpm: 150,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Loud, simple and straight: the four with no ghost kicks, a big open hat on every offbeat, claps and snare on 2 and 4, 16th hats. The bass stabs carry the bounce, so the drums stay clean; the drops come in on snare rolls.',
    sounds: { 'cymbals.1': 3 },
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'snare.4', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: at(3, 11), 3: THREE } }],
    ],
    moves: [
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'clap doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'hats only open', drop: ['cymbals.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3', 'cymbals.2'] },
      break: { ...kickOut, drop: ['kick.1', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'], grids: { snare: { 1: S16 } }, add: ['snare.1'] },
    },
    turns: ['roll', 'break'],
  },
  {
    id: 'progressive',
    name: 'Progressive house',
    short: 'PROGRESSIVE',
    genre: 'house',
    melody: { lead: 1, cine: 2, cineStyle: 'pad', bass: 3, chordBars: 4 },
    bpm: 124,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Smooth and slow-building: closed and open hats on the offbeats, a 16th shaker leaning on the 2nd and 4th 16th, a soft clap on 2 and 4 and a third clap every third beat, so it lines up only every 3 bars. One layer comes or goes at a time.',
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 8, perc: 12 },
    chance: { cymbals: [70, 78, 85, 92, 98], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      // the clap every third beat: a 3-bar loop
      [
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(0, 12), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(8), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(4), 3: 'x..x..x.x..x..x.' } },
      ],
      // deep: the extra percussion answers at the end of every 2 bars
      [
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 3: '..x..x.x..x..x.x' } },
        { kick: { 1: FOUR }, snare: { 3: at(3, 11), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(14), 3: '..x..x.x..x..x.x' }, add: ['snare.3'] },
      ],
    ],
    moves: [
      { id: 'toms', grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'] },
      { id: 'ride', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'congas turn', grids: { perc: { 3: '.x..x..x.x..x..x' } }, add: ['perc.3'] },
      { id: 'shaker locks in', trig: { perc: 95 } },
    ],
    fills: {
      small: { grids: { perc: { 4: at(15) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14), 2: at(15) } }, add: ['snare.3', 'snare.2'] },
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
    bpm: 136,
    floor: null,
    backbeat: [4, 12],
    about: 'The UK breaks backbone: kick on 1 and the "and" of 3, hard snare on 2 and 4, ghost snares only in the Amen slots, broken 16th hats and a shaker bed. The kick moves bar to bar; the snare never does.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 22, perc: 26, snare: 12 },
    chance: { cymbals: [85, 90, 94, 97, 100], perc: [50, 58, 66, 76, 86] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      // Standard break, then the rolling break (Pocket Operations)
      [
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(14) }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(6) }, perc: { 1: S16, 3: at(3, 11) } },
      ],
      // Rolling 7, four bars: the kick walks, the snare stays
      [
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(14) }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10), 2: at(3) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(6) }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(14) }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10), 2: at(13) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 1: 'x.xx.xx.x.xx.xx.', 2: S16, 3: at(6) }, perc: { 1: S16, 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'kick on the 3', grids: { kick: { 3: at(2) } }, add: ['kick.3'] },
      { id: 'ghost run', grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.' } } },
      { id: 'ride', grids: { cymbals: { 3: E8 } }, add: ['cymbals.3'] },
      { id: 'tight hats', trig: { cymbals: 100 }, add: ['cymbals.2'] },
    ],
    fills: {
      // the Amen turnaround: the second snare waits an eighth
      small: { grids: { kick: { 1: at(0, 10) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) } } },
      big: { grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.2', 'snare.3'], drop: ['cymbals.2', 'perc.1'] },
      roll: { ...kickOut, grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.1', 'kick.2', 'kick.3', 'snare.2', 'snare.3', 'perc.1', 'perc.3'] },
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
    bpm: 136,
    floor: null,
    backbeat: [4],
    about: 'The Amen as Gregory Coleman played it, near its own tempo: two plain bars, the third delays the second snare, the fourth drops the downbeat and throws an early crash. Ride on every eighth, ghosts on 8, 10 and 16.',
    sounds: {},
    swing: { snare: 10, cymbals: 14, perc: 18 },
    chance: { cymbals: [90, 94, 97, 100, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.3'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.2', 'cymbals.3'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.2', 'snare.3', 'cymbals.3', 'cymbals.4'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.2', 'snare.3', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.2', 'snare.3', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(11), 3: at(2) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(0, 10), 2: at(11), 3: at(2) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(0, 10), 3: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(10), 2: at(3), 3: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: 'x.x.x.x.x...x.x.', 4: at(10) }, perc: { 1: S16 } },
      ],
    ],
    moves: [
      { id: 'tambourine (Think)', grids: { perc: { 1: S16 } }, add: ['perc.1'], trig: { perc: 92 } },
      { id: 'tight 16ths', add: ['cymbals.2'] },
      { id: 'ghost run', grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.' } } },
    ],
    fills: {
      big: { grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.2', 'snare.3'] },
      chop: { grids: { kick: { 1: at(10), 2: at(3), 3: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) } }, add: ['kick.1', 'kick.2', 'kick.3'] },
      roll: { ...kickOut, grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.1', 'kick.2', 'kick.3', 'snare.2', 'snare.3', 'perc.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['chop', 'roll', 'kickdrop'],
  },
  {
    id: 'bigbeat',
    name: 'Big beat',
    short: 'BIG BEAT',
    genre: 'breaks',
    melody: { lead: 1, cine: 0, bass: 2, chordBars: 0 },
    bpm: 134,
    floor: null,
    backbeat: [4, 12],
    about: 'Heavy and simple: a funk-break kick, snare and clap together on 2 and 4, eighth hats and an open hat on the one. The second bar adds kicks at its end.',
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 14, perc: 16 },
    chance: { cymbals: [90, 94, 97, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.2'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(2) }, snare: { 1: BB, 2: at(7), 4: BB }, cymbals: { 1: at(0), 2: E8, 3: at(14) }, perc: { 1: S16 } },
        { kick: { 1: at(0, 10), 2: at(2), 3: at(14) }, snare: { 1: BB, 2: at(9), 4: BB }, cymbals: { 2: E8, 3: at(14) }, perc: { 1: S16 } },
      ],
    ],
    moves: [
      { id: 'double kick', grids: { kick: { 3: at(11) } }, add: ['kick.3'] },
      { id: 'hats in 16ths', grids: { cymbals: { 2: S16 } }, trig: { cymbals: 80 } },
      { id: 'ghost snares', add: ['snare.2'] },
    ],
    fills: {
      small: { grids: { kick: { 3: at(13) }, snare: { 2: at(15) } }, add: ['kick.3', 'snare.2'] },
      big: { grids: { snare: { 1: E8, 4: BB } }, add: ['snare.1'] },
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
    bpm: 135,
    floor: null,
    backbeat: [4, 12],
    about: 'Miami bass under breaks: a long 808 boom on the "and" of 2, a clap and snare on 2 and 4, and the hat on every 16th but the beat. Every 4 bars it breaks down to kick and clap and builds back.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 8, perc: 10 },
    chance: { cymbals: [88, 92, 96, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.2'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'kick.3', 'snare.1', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0), 3: at(6) }, snare: { 1: BB, 3: at(10), 4: BB }, cymbals: { 1: at(3, 7, 11, 15), 2: E8 }, perc: { 1: at(3, 11), 3: THREE } },
        { kick: { 1: at(0, 10), 2: at(13), 3: at(6) }, snare: { 1: BB, 3: at(14), 4: BB }, cymbals: { 1: at(3, 7, 11, 15), 2: E8 }, perc: { 1: at(3, 11), 3: THREE } },
      ],
    ],
    moves: [
      { id: 'cowbell', grids: { perc: { 3: at(0, 6, 10) } }, add: ['perc.3'] },
      { id: 'open hat', grids: { cymbals: { 3: at(14) } }, add: ['cymbals.3'] },
      { id: 'electro kick', grids: { kick: { 2: at(10) } } },
    ],
    fills: {
      small: { drop: ['cymbals.1', 'cymbals.2', 'perc.1', 'perc.3', 'snare.3'] },
      big: { grids: { snare: { 3: '..x...x...x...x.', 1: BB } }, add: ['snare.3'] },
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
    bpm: 134,
    floor: null,
    backbeat: [4],
    about: 'Techno played as a break: kick on 1 and the "and" of 3, a rim one 16th before beat 3, a 16th shaker and an open hat on each snare. The second bar leaves beat 4 empty.',
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 10, perc: 12, snare: 6 },
    chance: { cymbals: [80, 86, 92, 96, 100], perc: [60, 70, 78, 88, 96] },
    layers: [
      ['kick.1', 'snare.4', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.3', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.2', 'perc.1', 'cymbals.4'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10) }, snare: { 3: at(7), 4: BB }, cymbals: { 1: BB, 2: OFF8, 3: E8 }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10) }, snare: { 3: at(7), 4: at(4) }, cymbals: { 1: at(4), 2: OFF8, 3: E8 }, perc: { 1: S16, 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'kick on the last offbeat', grids: { kick: { 2: at(14) } }, add: ['kick.2'] },
      { id: 'late kick (Bicep)', grids: { kick: { 2: at(6) } }, add: ['kick.2'] },
      { id: 'conga figure', grids: { perc: { 3: at(5, 13) } }, add: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 2: '.x.x..x..x.x..x.' } }, add: ['snare.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },

  // ----------------------------------------------------------- drum & bass
  {
    id: 'twostep',
    name: 'Drum & bass two-step',
    short: 'TWO-STEP',
    genre: 'dnb',
    bpm: 176,
    floor: null,
    backbeat: [4, 12],
    about: 'The DnB two-step: kick on 1 and the "and" of 3, snare on 2 and 4, eighth hats, ghost snares on 8 and 10, a ride on the offbeats and a low 16th shaker. Every 4th bar an extra snare on the last eighth.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 14, perc: 18, snare: 8 },
    chance: { cymbals: [88, 92, 96, 100, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.2'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: at(7, 15), 2: E8, 3: OFF8 }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 1: at(7, 15), 2: E8, 3: OFF8 }, perc: { 1: S16, 3: at(3, 11) } },
      ],
      [
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: at(7, 15), 2: E8, 3: OFF8 }, perc: { 1: S16, 3: at(3, 11) } },
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 1: at(7, 15), 2: E8, 3: OFF8 }, perc: { 1: S16, 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'kick before the snare', grids: { kick: { 2: at(7) } }, add: ['kick.2'] },
      { id: 'kick on the 4', grids: { kick: { 2: at(3) } }, add: ['kick.2'] },
      { id: '16th hats', grids: { cymbals: { 2: S16 } }, trig: { cymbals: 85 } },
      { id: 'ghost run', grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.' } } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(14) } }, add: ['snare.3'] },
      big: { grids: { snare: { 2: '.x.x..x..x.x..x.', 3: at(13) } }, add: ['snare.2', 'snare.3'], drop: ['perc.1'] },
      roll: { ...kickOut, grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.1', 'kick.2', 'snare.2', 'snare.3', 'perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'jungle',
    name: 'Jungle (chopped Amen)',
    short: 'JUNGLE',
    genre: 'dnb',
    melody: { cine: 2, bass: 1 },
    bpm: 176,
    floor: null,
    backbeat: [4],
    about: 'The Amen chopped at 176: the bar-4 move comes every second bar (beat 1 empty, a snare on the weakest 16th), ghosts on 8 and 10, the ride on every eighth. Double kicks are gone: they smear at this speed.',
    sounds: {},
    swing: { snare: 8, cymbals: 12, perc: 16 },
    chance: { cymbals: [90, 94, 97, 100, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.3', 'cymbals.4'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: E8, 4: at(0) }, perc: { 1: S16 } },
        { kick: { 1: at(10), 2: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
      ],
      [
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(0, 10), 2: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(9) }, cymbals: { 2: S16, 3: E8 }, perc: { 1: S16 } },
        { kick: { 1: at(10), 2: at(2) }, snare: { 1: at(4, 14), 2: at(7), 3: at(9) }, cymbals: { 2: S16, 3: 'x.x.x.x.x...x.x.', 4: at(10) }, perc: { 1: S16 } },
      ],
    ],
    moves: [
      { id: 'ghost run', grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.' } } },
      { id: 'tambourine', add: ['perc.1'], trig: { perc: 90 } },
      { id: 'tight 16ths', add: ['cymbals.2'] },
    ],
    fills: {
      small: { grids: { snare: { 3: at(13), 2: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.2', 'snare.3'] },
      kickback: { grids: { kick: { 1: at(0) }, cymbals: { 1: at(2) } }, add: ['cymbals.1'], drop: ['kick.2', 'snare.1', 'snare.2', 'snare.3', 'cymbals.2', 'cymbals.3', 'perc.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickback', 'kickdrop'],
  },
  {
    id: 'roller',
    name: 'Minimal roller',
    short: 'ROLLER',
    genre: 'dnb',
    melody: { cine: 0, bass: 3, chordBars: 0, tone: -1 },
    bpm: 176,
    floor: null,
    backbeat: [4, 12],
    about: 'Drum & bass that just rolls: the two-step kick and snare, a ghost shuffle right after the first snare, a constant 16th shaker and a ride on the offbeats. Almost no fills; the change is in what comes and goes.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 16, perc: 20, snare: 10 },
    chance: { cymbals: [86, 90, 94, 98, 100], perc: [60, 68, 76, 84, 92] },
    layers: [
      ['kick.1', 'snare.1', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'perc.1', 'cymbals.3'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'perc.1', 'cymbals.3'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'perc.1', 'cymbals.1', 'cymbals.3'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'perc.1', 'perc.3', 'cymbals.1', 'cymbals.2', 'cymbals.3'],
    ],
    cores: [
      [{ kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(6) }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 1: S16, 3: at(5, 13) } }],
      [{ kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7, 15), 3: at(5) }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 1: S16, 3: at(3, 11) } }],
    ],
    moves: [
      { id: 'shaker locks in', trig: { perc: 100 } },
      { id: 'tight hats', add: ['cymbals.2'] },
      { id: 'ghost kick', grids: { kick: { 2: at(15) } }, add: ['kick.2'] },
    ],
    fills: {
      big: { grids: { kick: { 2: at(14) } }, add: ['kick.2'], drop: ['cymbals.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'liquid',
    name: 'Liquid drum & bass',
    short: 'LIQUID',
    genre: 'dnb',
    melody: { lead: 2, cine: 3, bass: 2, chordBars: 2, tone: 1 },
    bpm: 174,
    floor: null,
    backbeat: [4, 12],
    about: 'Soft and quick: the two-step with quiet ghosts on 8 and 10, hats in the gaps, a ride, and a tambourine on every 16th like the Think break laid on top. A ghost kick ends every 8 bars.',
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 18, perc: 22, snare: 10 },
    chance: { cymbals: [86, 90, 94, 98, 100], perc: [60, 70, 78, 86, 94] },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.1'],
      ['kick.1', 'snare.1', 'snare.2', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.1', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: at(0, 10) }, snare: { 1: BB, 2: at(7), 3: at(9) }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: S16, 3: at(6) } }],
    ],
    moves: [
      { id: 'ghost kick', grids: { kick: { 2: at(15) } }, add: ['kick.2'] },
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } } },
      { id: 'ghosts on 8 and 16', grids: { snare: { 2: at(7, 15) } } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(14) } }, add: ['snare.3'] },
      big: { grids: { kick: { 2: at(14) }, snare: { 3: at(13) } }, add: ['kick.2', 'snare.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'neuro',
    name: 'Neurofunk',
    short: 'NEURO',
    genre: 'dnb',
    melody: { cine: 0, bass: 4, chordBars: 0, tone: -2 },
    bpm: 176,
    floor: null,
    backbeat: [4, 12],
    about: 'Tight, dry and loud: the second kick moves to the last 16th before beat 3, the snare hits 2 and 4 hard, eighth hats and a ride on the offbeats. No swing; the edits are on the kick.',
    sounds: { 'cymbals.1': 0 },
    swing: {},
    chance: { cymbals: [90, 94, 97, 100, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'kick.2', 'snare.1', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'snare.3', 'cymbals.1', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.3', 'cymbals.4', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0), 2: at(7) }, snare: { 1: BB, 2: at(10), 4: BB }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 3: at(3, 11) } },
        { kick: { 1: at(0), 2: at(7) }, snare: { 1: BB, 2: at(15), 3: at(10), 4: BB }, cymbals: { 1: E8, 2: S16, 3: OFF8 }, perc: { 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'kick stutter', grids: { kick: { 3: at(10) } }, add: ['kick.3'] },
      { id: 'kick on the a of 4', grids: { kick: { 3: at(15) } }, add: ['kick.3'] },
      { id: '16th hats', add: ['cymbals.2'], trig: { cymbals: 90 } },
    ],
    fills: {
      small: { grids: { snare: { 3: at(14) } }, add: ['snare.3'] },
      big: { grids: { snare: { 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },

  // ------------------------------------------------------------- half-time
  {
    id: 'halftime',
    name: 'Half-time at 176',
    short: 'HALFTIME',
    genre: 'dnb',
    melody: { cine: 0, bass: 1, chordBars: 0, tone: -1 },
    bpm: 176,
    floor: null,
    backbeat: [8],
    about: 'Drum & bass tempo, half the pulse: one big snare and clap on beat 3, the kick on 1 and the "and" of 3, 16th hats breathing with Trigger and an open hat before the snare.',
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 16, perc: 18 },
    chance: { cymbals: [70, 78, 86, 94, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.1'],
      ['kick.1', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10) }, snare: { 1: at(8), 2: at(15), 4: at(8) }, cymbals: { 1: E8, 2: S16, 3: at(6, 14) }, perc: { 1: THREE, 3: at(3, 11) } },
        { kick: { 1: at(0, 10), 2: at(3) }, snare: { 1: at(8), 2: at(14), 4: at(8) }, cymbals: { 1: E8, 2: S16, 3: at(6, 14) }, perc: { 1: THREE, 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'kick on the 2', grids: { kick: { 2: at(6) } }, add: ['kick.2'] },
      { id: 'hats in triplets', main: { cymbals: '1/12' }, grids: { cymbals: { 1: 'x.x.x.x.x.x.', 2: 'xxxxxxxxxxxx', 3: at(9).slice(0, 12) } }, trig: { cymbals: 70 } },
      { id: 'ghost snares', grids: { snare: { 2: at(5, 13) } }, add: ['snare.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(13), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.2', 'snare.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  // ---------------------------------------------- more techno, more breaks
  {
    id: 'dub',
    name: 'Dub techno',
    short: 'DUB',
    genre: 'techno',
    bpm: 122,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Basic Channel style: a soft four with a low boom on the and of 1 and 3, a quiet rim on 2 and 4, closed offbeat hats, a swung 16th shaker and a rim in threes. The drums stay out of the way of the echoing chord stab.',
    melody: { cine: 2, cineStyle: 'stab', bass: 1, chordBars: 0 },
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 18, perc: 24, snare: 12 },
    chance: { cymbals: [60, 68, 76, 84, 92], perc: [50, 58, 66, 74, 82] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'kick.3', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11) } }],
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: at(12) }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: 'x..x..x.x..x..x.' } }],
    ],
    moves: [
      { id: 'rim in 3-3-2', grids: { perc: { 3: '.x..x..x.x..x..x' } } },
      { id: 'hat opens', sounds: { 'cymbals.1': 2 } },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'boom out', drop: ['kick.3'] },
    ],
    fills: {
      small: { grids: { perc: { 4: at(15) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'], drop: ['cymbals.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'electro',
    name: 'Electro',
    short: 'ELECTRO',
    genre: 'breaks',
    bpm: 128,
    floor: null,
    backbeat: [4, 12],
    about: 'Detroit and Drexciya: an 808 kick on 1 and the and of 3, a second kick just before beat 3, snare and clap on 2 and 4, straight 16th hats, an open hat on the offbeats and a cowbell. Machine-straight, no swing.',
    melody: { lead: 1, cine: 0, bass: 2, chordBars: 0 },
    sounds: { 'cymbals.1': 0 },
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'snare.1', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.2'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: at(0, 10), 2: at(7) }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: at(14) }, perc: { 1: at(3, 11), 3: at(0, 6, 10) } },
        { kick: { 1: at(0, 10), 2: at(3) }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: at(14) }, perc: { 1: at(3, 11), 3: at(0, 6, 10) } },
      ],
    ],
    moves: [
      { id: 'kick on the 3', grids: { kick: { 3: at(2) } }, add: ['kick.3'] },
      { id: 'clap doubles', grids: { snare: { 2: at(7, 15) } }, add: ['snare.2'] },
      { id: 'hats in 32nds', main: { cymbals: '1/32' }, grids: { cymbals: { 1: BB + BB, 2: S16 + S16, 3: at(12) + '................' } }, trig: { cymbals: 60 } },
      { id: 'cowbell out', drop: ['perc.3'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: BB, 2: '.x.x..x..x.x..x.', 3: at(14) } }, add: ['snare.2', 'snare.3'] },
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
    bpm: 122,
    floor: 'four',
    backbeat: [4, 12],
    about: 'The Afterlife sound: a deep round four, a soft clap on 2 and 4, closed hats on the offbeats over a 16th shaker and toms in threes. Space for the arpeggio and the rolling bass, which do the work.',
    melody: { lead: 2, leadStyle: 'arp', cine: 2, bass: 3 },
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 8, perc: 14 },
    chance: { cymbals: [65, 72, 80, 88, 95], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(6, 14) }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 3: 'x..x..x.x..x..x.' } }],
      [{ kick: { 1: FOUR, 3: at(6, 14) }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 3: '..x..x.x..x..x.x' } }],
    ],
    moves: [
      { id: 'toms in threes', grids: { snare: { 3: at(3, 11) } }, add: ['snare.3'] },
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'shaker locks in', trig: { perc: 95 } },
      { id: 'hat opens', sounds: { 'cymbals.1': 2 } },
    ],
    fills: {
      small: { grids: { perc: { 4: at(15) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14), 2: at(15) } }, add: ['snare.3', 'snare.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'hypnotic',
    name: 'Hypnotic melodic',
    short: 'HYPNOTIC',
    genre: 'melodic',
    bpm: 123,
    floor: 'four',
    backbeat: [4],
    about: 'A long loop that barely moves: the four, one clap on beat 2, swung offbeat hats, a percussion lane in threes against the four. The melody is a short theme that turns slowly, not an arpeggio.',
    melody: { lead: 1, leadStyle: 'theme', cine: 1, bass: 2, chordBars: 4 },
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 22, perc: 26, snare: 14 },
    chance: { cymbals: [60, 66, 72, 80, 88], perc: [55, 62, 70, 78, 86] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: at(7), 3: at(11) }, perc: { 1: THREE, 3: 'x..x..x.x..x..x.' } }],
      [{ kick: { 1: FOUR, 3: at(3, 11) }, snare: { 2: at(15), 4: at(12) }, cymbals: { 1: OFF8, 2: at(7), 3: at(11) }, perc: { 1: THREE, 3: '..x..x.x..x..x.x' } }],
    ],
    moves: [
      { id: 'the 3-3-2 turns', grids: { perc: { 3: '.x..x..x.x..x..x' } } },
      { id: 'rim answers', grids: { snare: { 3: at(3, 11) } }, add: ['snare.3'] },
      { id: 'hat opens', sounds: { 'cymbals.1': 1 } },
      { id: 'clap only', drop: ['snare.2'] },
    ],
    fills: {
      small: { grids: { perc: { 4: at(13) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'], drop: ['cymbals.1'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'peakmelodic',
    name: 'Peak-time melodic',
    short: 'PEAK MELODIC',
    genre: 'melodic',
    bpm: 126,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Melodic techno for the big room: a punchy four with a ghost kick before beat 4, clap on 2 and 4, open hats on the offbeats over 16th hats, a ride at the peak. The arpeggio runs in 16ths and the drops land hard.',
    melody: { lead: 3, leadStyle: 'arp', cine: 3, bass: 3 },
    sounds: { 'cymbals.1': 2 },
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [75, 82, 88, 94, 100], perc: [60, 68, 76, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: at(14) }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: THREE, 2: at(6, 14), 3: at(3, 11) } }],
    ],
    moves: [
      { id: 'shaker 16ths', grids: { perc: { 1: S16 } }, add: ['perc.1'] },
      { id: 'ghost kick moves', grids: { kick: { 2: at(7) } }, add: ['kick.2'] },
      { id: 'hats open up', sounds: { 'cymbals.1': 3 } },
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'organic',
    name: 'Organic melodic',
    short: 'ORGANIC',
    genre: 'melodic',
    bpm: 120,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Warm and played by hand: the four, a soft clap on 2 and 4, a swung 16th shaker, congas in the tresillo and a rim on the and of 1 and 3. A slow theme and long pads over a gentle bass.',
    melody: { lead: 1, leadStyle: 'theme', cine: 2, bass: 2, chordBars: 4, tone: 0 },
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 20, perc: 26, snare: 12 },
    chance: { cymbals: [60, 68, 76, 84, 92], perc: [65, 72, 80, 88, 95] },
    layers: [
      ['kick.1', 'perc.1'],
      ['kick.1', 'snare.4', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.2', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: 'x..x..x.x..x..x.' } }],
      [
        { kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 2: at(7, 15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: at(3, 11) } },
      ],
    ],
    moves: [
      { id: 'conga turns', grids: { perc: { 3: '.x..x..x.x..x..x' } } },
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'rim ghosts', grids: { snare: { 2: at(7, 15) } }, add: ['snare.2'] },
      { id: 'shaker locks in', trig: { perc: 95 } },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 3: at(6, 14), 2: at(15) } }, add: ['snare.3', 'snare.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'indiedance',
    name: 'Indie dance',
    short: 'INDIE DANCE',
    genre: 'melodic',
    bpm: 118,
    floor: 'four',
    backbeat: [4, 12],
    about: 'The slow, disco-leaning side: the four, a snare and clap on 2 and 4, an open hat on every offbeat and 16th hats, a tambourine on the backbeat. A hooky lead line and an offbeat bass.',
    melody: { lead: 2, leadStyle: 'theme', cine: 1, cineStyle: 'stab', bass: 2, tone: 0 },
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 10, perc: 12 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.1', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: at(3, 11), 3: THREE } }],
    ],
    moves: [
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'clap doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'hats only open', drop: ['cymbals.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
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
    bpm: 120,
    floor: 'four',
    backbeat: [12],
    about: 'Slow and wide: the four with a long low boom, one clap on beat 4 only, offbeat closed hats and a sparse tom figure. Big pads and a slow theme carry it; the drums only mark time.',
    melody: { lead: 1, leadStyle: 'theme', cine: 3, bass: 1, chordBars: 4 },
    sounds: { 'cymbals.1': 0 },
    swing: { cymbals: 8, perc: 10 },
    chance: { cymbals: [55, 62, 70, 78, 86], perc: [45, 52, 60, 68, 76] },
    layers: [
      ['kick.1'],
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'perc.1', 'perc.3'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(6, 14) }, snare: { 4: at(12) }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11) } }],
    ],
    moves: [
      { id: 'clap on 2 and 4', grids: { snare: { 4: BB } } },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'second /3 lane', grids: { perc: { 3: '.x..x..x..x..x..' } } },
    ],
    fills: {
      small: { grids: { snare: { 4: at(4, 12) } } },
      big: { grids: { kick: { 2: at(15) }, snare: { 4: at(4, 12) } }, add: ['kick.2'] },
      kickdrop: { ...kickOut, grids: { snare: { 2: at(14) } }, add: ['snare.2'] },
    },
    turns: ['kickdrop'],
  },

  // ---------------------------------------------------------------- trance
  {
    id: 'uplifting',
    name: 'Uplifting trance',
    short: 'UPLIFTING',
    genre: 'trance',
    bpm: 138,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Big and bright: the four, a clap and snare on 2 and 4, an open hat on every offbeat, 16th hats and a ride at the peak. The drums stay plain so the 16th arpeggio, the gated chords and the rolling bass can lift.',
    melody: { lead: 4, leadStyle: 'arp', cine: 3, cineStyle: 'pulse', bass: 3, tone: 1 },
    sounds: { 'cymbals.1': 3 },
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [60, 70, 80, 90, 100] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: at(3, 11), 3: THREE } }],
    ],
    moves: [
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'clap doubles', grids: { perc: { 2: at(7, 15) } }, add: ['perc.2'] },
      { id: 'hats only open', drop: ['cymbals.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3', 'cymbals.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'progtrance',
    name: 'Progressive trance',
    short: 'PROG TRANCE',
    genre: 'trance',
    bpm: 132,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Deeper and slower-building: the four, a soft clap on 2 and 4, open and closed hats on the offbeats, a 16th shaker and a clap every third beat that lines up only every 3 bars. An 8th-note arpeggio and long pads.',
    melody: { lead: 2, leadStyle: 'arp', cine: 2, cineStyle: 'pad', bass: 3, chordBars: 4, tone: 0 },
    sounds: { 'cymbals.1': 1 },
    swing: { cymbals: 6, perc: 10 },
    chance: { cymbals: [70, 78, 85, 92, 98], perc: [55, 65, 75, 85, 92] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.3', 'perc.1', 'perc.2'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(0, 12), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(8), 3: 'x..x..x.x..x..x.' } },
        { kick: { 1: FOUR }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: OFF8 }, perc: { 1: S16, 2: at(4), 3: 'x..x..x.x..x..x.' } },
      ],
    ],
    moves: [
      { id: 'toms', grids: { snare: { 3: at(6, 14) } }, add: ['snare.3'] },
      { id: 'ride', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'congas turn', grids: { perc: { 3: '.x..x..x.x..x..x' } }, add: ['perc.3'] },
      { id: 'shaker locks in', trig: { perc: 95 } },
    ],
    fills: {
      small: { grids: { perc: { 4: at(15) } }, add: ['perc.4'] },
      big: { grids: { snare: { 3: at(6, 14), 2: at(15) } }, add: ['snare.3', 'snare.2'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop'],
  },
  {
    id: 'techtrance',
    name: 'Tech trance',
    short: 'TECH TRANCE',
    genre: 'trance',
    bpm: 136,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Trance with techno drums: the four with a low boom on 7 and 15, a clap on 2 and 4, an open hat on every offbeat, 16th hats and percussion in threes. A short stabbing lead, a rolling bass, few chords.',
    melody: { lead: 2, leadStyle: 'theme', cine: 1, cineStyle: 'pulse', bass: 3, tone: -1 },
    sounds: { 'cymbals.1': 2 },
    swing: {},
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [50, 60, 70, 80, 90] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.4'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.4'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3', 'perc.4'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 3: at(6, 14) }, snare: { 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: THREE, 3: at(3, 11), 4: at(8) } }],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
      { id: 'ride on the kick', grids: { cymbals: { 3: FOUR } }, add: ['cymbals.3'] },
      { id: 'second /3 lane', grids: { perc: { 3: '.x..x..x..x..x..' } }, add: ['perc.3'] },
      { id: 'boom out', drop: ['kick.3'] },
    ],
    fills: {
      small: { grids: { snare: { 4: at(4, 12) } } },
      big: { grids: { kick: { 2: at(15) }, snare: { 4: at(4, 12) } }, add: ['kick.2'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
  {
    id: 'psy',
    name: 'Psytrance',
    short: 'PSY',
    genre: 'trance',
    bpm: 142,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Full-on psy: a short tight four with nothing between (the bass rolls in the three 16ths after every kick), a clap on 2 and 4, an open hat on the offbeats, 16th hats and a tom in threes. One chord all the way; the lead twists over it.',
    melody: { lead: 2, leadStyle: 'theme', cine: 0, bass: 4, chordBars: 0, tone: -1 },
    sounds: { 'cymbals.1': 2 },
    swing: {},
    chance: { cymbals: [80, 88, 94, 100, 100], perc: [45, 52, 60, 68, 76] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 1: BB, 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '.....x....x....x', 3: THREE } }],
    ],
    moves: [
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
      { id: 'metal moves', grids: { perc: { 1: at(3, 8, 13) } } },
      { id: 'hats in 32nds', main: { cymbals: '1/32' }, grids: { cymbals: { 1: BB + BB, 2: S16 + S16, 3: at(12) + '................' } }, trig: { cymbals: 50 } },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['kickdrop', 'roll'],
  },
  {
    id: 'hardtrance',
    name: 'Hard trance',
    short: 'HARD TRANCE',
    genre: 'trance',
    bpm: 145,
    floor: 'four',
    backbeat: [4, 12],
    about: 'Fast and driving: the four plus a smaller kick on every offbeat, a clap on 2 and 4, an open hat on the offbeats, 16th hats and metal percussion. A 16th arpeggio and pulsing chords; the drops come in on snare rolls.',
    melody: { lead: 3, leadStyle: 'arp', cine: 2, cineStyle: 'pulse', bass: 3, tone: 0 },
    sounds: { 'cymbals.1': 3 },
    swing: {},
    chance: { cymbals: [85, 90, 95, 100, 100], perc: [40, 46, 52, 58, 64] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.3', 'snare.4', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1'],
      ['kick.1', 'kick.2', 'snare.4', 'snare.1', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'cymbals.4', 'perc.1', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR, 2: '.xxx.xxx.xxx.xxx', 3: OFF8 }, snare: { 1: BB, 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: E8 }, perc: { 1: '.....x....x....x', 3: THREE } }],
    ],
    moves: [
      { id: 'rumble rolls', add: ['kick.2'] },
      { id: 'gallop out', drop: ['kick.3'] },
      { id: 'clap on every beat', grids: { snare: { 4: FOUR } } },
      { id: 'metal moves', grids: { perc: { 1: at(3, 8, 13) } } },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { main: { cymbals: '1/32' }, grids: { cymbals: { 1: BB + BB, 2: S16 + S16, 3: FOUR + FOUR } }, trig: { cymbals: 100 } },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['kick.2', 'kick.3', 'perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop', 'roll'],
  },
  {
    id: 'nineties',
    name: '90s trance',
    short: "90s TRANCE",
    genre: 'trance',
    bpm: 136,
    floor: 'four',
    backbeat: [4, 12],
    about: 'The classic sound: the four, a clap on 2 and 4 with a snare pickup before beat 1, an open hat on every offbeat, 16th hats, a conga tresillo and a ride on the kick at the peak. A singing lead theme over big pads.',
    melody: { lead: 3, leadStyle: 'theme', cine: 3, cineStyle: 'pad', bass: 2, tone: 1 },
    sounds: { 'cymbals.1': 3 },
    swing: { cymbals: 4, perc: 8 },
    chance: { cymbals: [75, 82, 90, 96, 100], perc: [55, 65, 75, 85, 95] },
    layers: [
      ['kick.1', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1'],
      ['kick.1', 'snare.4', 'cymbals.1', 'cymbals.2', 'perc.1'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'perc.1', 'perc.3'],
      ['kick.1', 'snare.4', 'snare.2', 'cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3'],
    ],
    cores: [
      [{ kick: { 1: FOUR }, snare: { 2: at(15), 4: BB }, cymbals: { 1: OFF8, 2: S16, 3: FOUR }, perc: { 1: S16, 2: at(6, 14), 3: 'x..x..x.x..x..x.' } }],
    ],
    moves: [
      { id: 'ride on the offbeat', grids: { cymbals: { 3: OFF8 } }, add: ['cymbals.3'] },
      { id: 'snare pickups', grids: { snare: { 2: at(7, 15) } }, add: ['snare.2'] },
      { id: 'claps answer', grids: { perc: { 2: at(6, 14) } }, add: ['perc.2'] },
    ],
    fills: {
      small: { grids: { snare: { 2: at(14), 3: at(15) } }, add: ['snare.2', 'snare.3'] },
      big: { grids: { snare: { 1: E8 } }, add: ['snare.1'] },
      roll: { grids: { snare: { 1: S16 } }, add: ['snare.1'], drop: ['perc.1', 'perc.3'] },
      kickdrop: { ...kickOut },
    },
    turns: ['roll', 'kickdrop'],
  },
];

// The Drum Lab's top row: six genres, six variations each (his order,
// 2026-12-03: Melodic Techno next to Techno, Trance next to House). The
// variation row shows the programs of the genre that plays.
//
// Each genre also says how much melody it wants (the melody player,
// melody.js, plays lead, cine and bass as live notes); a program can change
// any of it with its own `melody`. Most techno is not melodic: no lead, no
// chords, the bass on the key's home note. Melodic techno and trance are.
//   lead / cine / bass  how much of each part plays at level 2 (0 = none,
//                       1 sparse .. 4 busy); MORE and LESS move all three
//   chordBars           bars per chord: 0 = one chord all the way (a drone)
//   leadStyle           'theme' (a tune that changes a little at a time) or
//                       'arp' (the chord's notes in 8ths or 16ths)
//   cineStyle           'pad' (long chords), 'stab' (short offbeat chords)
//                       or 'pulse' (chords chopped in 8ths or 16ths)
//   tone                -2 darker .. +2 brighter (the room's Lighter and
//                       Darker add to it)
export const GENRES = [
  { id: 'techno', name: 'Techno', programs: ['berlin', 'minimal', 'rolling', 'hardgroove', 'peak', 'dub'], melody: { lead: 0, cine: 0, bass: 2, chordBars: 0, tone: -1 } },
  { id: 'melodic', name: 'Melodic Techno', programs: ['afterlife', 'hypnotic', 'peakmelodic', 'organic', 'indiedance', 'cinematic'], melody: { lead: 2, leadStyle: 'arp', cine: 2, cineStyle: 'pad', bass: 3, chordBars: 2, tone: -1 } },
  { id: 'house', name: 'House', programs: ['classic', 'deep', 'techhouse', 'garage', 'progressive', 'hardhouse'], melody: { lead: 0, cine: 2, cineStyle: 'stab', bass: 2, chordBars: 2, tone: 0 } },
  { id: 'trance', name: 'Trance', programs: ['uplifting', 'progtrance', 'techtrance', 'psy', 'hardtrance', 'nineties'], melody: { lead: 3, leadStyle: 'arp', cine: 3, cineStyle: 'pulse', bass: 3, chordBars: 2, tone: 1 } },
  { id: 'breaks', name: 'Breaks', programs: ['nuskool', 'amen', 'bigbeat', 'florida', 'broken', 'electro'], melody: { lead: 0, cine: 1, cineStyle: 'stab', bass: 2, chordBars: 2, tone: 0 } },
  { id: 'dnb', name: 'Drum & Bass', programs: ['twostep', 'jungle', 'roller', 'liquid', 'neuro', 'halftime'], melody: { lead: 0, cine: 1, cineStyle: 'pad', bass: 2, chordBars: 4, tone: 0 } },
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
