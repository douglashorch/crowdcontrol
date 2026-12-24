// What each move button plays, per genre and per variation (his ask
// 2026-12-12: "the moves are different based on the genre and variation ...
// more on brand for those genres and variations"). Before this every groove
// got the same snare roll.
//
//   fill      Fill: the variation's own fill, the same every press.
//             size 'small' = the last 2 beats, 'big' = the last 3, 'huge' = the bar.
//   big       Big Fill: one of these shapes, a new one every press.
//   rise      the drum that rises in a Build's last bars, a Breakdown and a Drop:
//             voice (the drum), under (a second sound, or null), fast (false = no 32nds).
//   keep      the drums that stay in a Breakdown's first 4 bars.
//   gap       the silence before a Drop lands, in pulses (24 = one beat).
//
// The shapes are in drumnotes.js (FILL_SHAPES). All of it is my estimate of
// each style; nobody has heard it yet.
import { genreOf } from './programs.js';
import { soundName } from '../shared/kit.js';

const GENRE = {
  // techno: short and low. The rumble, the toms and the claps do the work, not a snare roll.
  techno: { fill: { size: 'small', shape: 'kickroll' }, big: { size: 'big', shapes: ['kickroll', 'claps', 'stutter', 'stabs'] }, rise: { voice: ['snare', 2], under: ['cymbals', 1], fast: true }, keep: ['cymbals'], gap: 24 },
  // melodic: soft and long. Rims, toms and the clave; it never ends on 32nds.
  melodic: { fill: { size: 'small', shape: 'rims' }, big: { size: 'big', shapes: ['toms', 'rims', 'tumble'] }, rise: { voice: ['snare', 1], under: ['perc', 3], fast: false }, keep: ['cymbals', 'perc'], gap: 48 },
  // house: the classic snare fill with an open hat, claps that rise.
  house: { fill: { size: 'small', shape: 'housefill' }, big: { size: 'big', shapes: ['housefill', 'claps', 'ramp', 'triplets'] }, rise: { voice: ['snare', 2], under: ['snare', 1], fast: true }, keep: ['cymbals', 'perc'], gap: 24 },
  // breaks: the whole bar, chopped. Kick and snare trade places.
  breaks: { fill: { size: 'big', shape: 'chop' }, big: { size: 'huge', shapes: ['chop', 'tumble', 'stabs', 'stutter', 'triplets'] }, rise: { voice: ['snare', 1], under: ['kick', 3], fast: true }, keep: ['perc'], gap: 12 },
};

// A variation changes only what makes it its own.
const VARIATION = {
  minimal: { fill: { size: 'small', shape: 'hatroll' }, big: { size: 'small', shapes: ['hatroll', 'stutter'] }, rise: { voice: ['cymbals', 1], under: ['snare', 3], fast: true } },
  dub: { fill: { size: 'small', shape: 'hatroll' }, big: { size: 'big', shapes: ['hatroll', 'rims'] }, rise: { voice: ['snare', 3], under: null, fast: false }, gap: 48 },
  rolling: { fill: { size: 'small', shape: 'toms' }, big: { size: 'big', shapes: ['toms', 'kickroll', 'tumble'] } },
  hardgroove: { fill: { size: 'small', shape: 'stabs' }, big: { size: 'big', shapes: ['stabs', 'toms', 'triplets'] }, rise: { voice: ['snare', 1], under: ['perc', 2], fast: true } },
  peak: { fill: { size: 'big', shape: 'kickroll' }, big: { size: 'huge', shapes: ['kickroll', 'ramp', 'stutter'] }, rise: { voice: ['kick', 3, 2], under: ['snare', 2], fast: true } },
  hypnotic: { fill: { size: 'small', shape: 'hatroll' }, big: { size: 'small', shapes: ['hatroll', 'rims'] } },
  peakmelodic: { fill: { size: 'small', shape: 'ramp' }, big: { size: 'big', shapes: ['ramp', 'toms', 'claps'] }, rise: { voice: ['snare', 1], under: ['snare', 2], fast: true }, gap: 24 },
  organic: { fill: { size: 'small', shape: 'toms' }, big: { size: 'big', shapes: ['toms', 'tumble'] } },
  progtrance: { fill: { size: 'small', shape: 'ramp' }, big: { size: 'big', shapes: ['ramp', 'triplets', 'toms'] }, rise: { voice: ['snare', 1], under: ['snare', 3], fast: true } },
  uplifting: { fill: { size: 'big', shape: 'ramp' }, big: { size: 'huge', shapes: ['ramp', 'triplets'] }, rise: { voice: ['snare', 1], under: ['snare', 2], fast: true }, gap: 24 },
  deep: { fill: { size: 'small', shape: 'rims' }, big: { size: 'small', shapes: ['rims', 'toms'] }, rise: { voice: ['snare', 3], under: ['perc', 3], fast: false } },
  garage: { fill: { size: 'small', shape: 'chop' }, big: { size: 'big', shapes: ['chop', 'stutter', 'housefill'] } },
  progressive: { fill: { size: 'small', shape: 'toms' }, big: { size: 'big', shapes: ['toms', 'housefill', 'tumble'] } },
  hardhouse: { fill: { size: 'big', shape: 'claps' }, big: { size: 'huge', shapes: ['claps', 'ramp', 'kickroll'] }, rise: { voice: ['snare', 1], under: ['snare', 2], fast: true } },
  amen: { fill: { size: 'big', shape: 'tumble' }, big: { size: 'huge', shapes: ['tumble', 'ramp', 'triplets'] } },
  bigbeat: { fill: { size: 'big', shape: 'tumble' }, big: { size: 'huge', shapes: ['tumble', 'stabs', 'ramp'] } },
  florida: { fill: { size: 'big', shape: 'machine' }, big: { size: 'big', shapes: ['machine', 'chop', 'stutter'] } },
  electro: { fill: { size: 'small', shape: 'machine' }, big: { size: 'big', shapes: ['machine', 'stutter', 'stabs'] }, rise: { voice: ['snare', 2], under: ['perc', 2], fast: true } },
  broken: { fill: { size: 'small', shape: 'stutter' }, big: { size: 'big', shapes: ['stutter', 'chop', 'rims'] } },
};

const DEFAULT = { fill: { size: 'small', shape: 'ramp' }, big: { size: 'big', shapes: ['ramp', 'triplets', 'stabs', 'stutter', 'tumble'] }, rise: { voice: ['snare', 1], under: ['snare', 3], fast: true }, keep: ['cymbals', 'perc'], gap: 24 };

// The style of a program id ('berlin', ...); 'yours' and unknown ids get the plain one.
export function moveStyle(id) {
  const g = GENRE[genreOf(id)?.id ?? genreOf(id)];
  return { ...DEFAULT, ...(g ?? {}), ...(VARIATION[id] ?? {}) };
}

// One line in plain words, for the docs and the tests.
export function styleWords(id) {
  const s = moveStyle(id);
  return `Fill: ${s.fill.shape} (${s.fill.size}) · Big Fill: ${s.big.shapes.join(', ')} (${s.big.size}) · the ${soundName(...s.rise.voice)} rises${s.rise.fast ? '' : ', no 32nds'} · a breakdown keeps ${s.keep.join(' and ')}`;
}
