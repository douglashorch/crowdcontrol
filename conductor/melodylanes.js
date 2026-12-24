// The melodies' own clock: his Crowd Melody Chronology (2026-12-23). Its four
// lanes are a palette of pulses, not one lane per synth (his words: "think of
// each of those four clocks as a variety of rhythmic pulses you can send, and
// then decide how you want to send them to which tracks"):
//
//   lane 1 (J)  quarters        lane 3 (H)  16ths
//   lane 2 (I)  8ths            lane 4 (G)  a broken rhythm, one per melody
//
// Each part takes the pulse its line is written for, or the broken one when
// the melody or the room (Looser) asks for it. The rules:
//   - Rests are rests in the grid: a lane is never muted (it may clock several
//     tracks) and no count is lost.
//   - A part changes its pulse only on a 16-bar line, one part at a time, and
//     keeps its tune. A new melody may choose again at once.
//   - The lanes themselves hold still; only the broken rhythm changes, with a
//     new melody.
//   - No drum, mute, fill or breakdown touches these lanes.
// Drum lanes clock the melodies (melodyclock.js) only when the set has no
// Crowd Melody Chronology.
import { laneGrid } from '../shared/chronology.js';
import { fitBar } from './melodyclock.js';

const lane = (steps, clock, fills, shift = 0) => ({ steps, clock, fills, shift, hits: [...laneGrid({ steps, clock, fills, shift }, 32)].flatMap((c, i) => (c === 'x' ? [i] : [])) });
// Steps, Clock, Fills, Shift at Main Clock 1/32 with Reset Bar
export const RHYTHMS = {
  quarters: lane(8, 1, 1),
  eighths: lane(8, 1, 2),
  sixteenths: lane(8, 1, 4),
  'three-three-two': lane(8, 2, 3),
  'dotted eighths': lane(8, 3, 4),
  'five of eight': lane(8, 2, 5),
};
export const BROKEN = ['three-three-two', 'five of eight', 'dotted eighths'];
export const LINE = 16; // bars between two changes of pulse
export const LANE_LEAD = 5; // pulses before the bar line: after the last 16th, before the downbeat
const [QUARTERS, EIGHTHS, SIXTEENTHS, BREAK] = [1, 2, 3, 4];

const onBeat = (masks) => masks.every((m, i) => i % 2 === 0 || !m);

// The lane each part wants. bass = the bass as written, kind = the cine's kind.
export function wanted(moods, { bass, kind = 'pad', songs = 0 }) {
  const loose = moods.motion;
  const own = loose < 0 ? -1 : ((songs % 4) + 4) % 4; // each melody has its own taste; Tighter keeps to the straight pulses
  const low = !onBeat(bass) || moods.energy >= 2 || loose >= 1 ? EIGHTHS : QUARTERS; // Looser: between the beats
  return {
    bass: low,
    sub: low,
    lead: loose >= 1 || own === 2 ? BREAK : EIGHTHS,
    acid: loose >= 2 || own === 0 ? BREAK : SIXTEENTHS,
    keys: loose < 1 && (own === 1 || own === 3) ? BREAK : EIGHTHS, // Looser: the straight line over the broken ones
    amb: QUARTERS,
    fx: QUARTERS,
    cine: kind === 'pad' ? QUARTERS : loose >= 1 || own === 3 ? BREAK : EIGHTHS, // held chords on the beat; a line or an answer moves
  };
}

// One bar of a part as its lane's columns: one 12-bit number per hit.
// how = { late: the bass between the beats, held: chords at these 1/32s }
export function columns(part, bar, hits, { late = false, held = null } = {}) {
  if (part === 'acid') {
    // 16 columns a bar; on a broken rhythm every hit says the riff's latest note
    let last = bar.find(Boolean) ?? 0;
    const said = bar.map((m) => (m ? (last = m) : last));
    return hits.map((h) => (hits.length === 16 ? bar : said)[Math.floor(h / 2)]);
  }
  // held chords: the first chord of each stretch, on its start, whatever the pulse
  if (held) return hits.map((h) => (held.includes(h) ? bar.slice(h / 4, (held[held.indexOf(h) + 1] ?? 32) / 4).find(Boolean) ?? 0 : 0));
  // the bass between the beats: the same line, an eighth later
  return fitBar(late ? [0, ...bar.slice(0, 7)] : bar, hits).cols;
}

export class MelodyLanes {
  constructor() {
    this.reset();
  }
  reset() {
    this.now = {}; // lane -> rhythm name
    this.at = {}; // part -> lane
    this.songs = null;
    this.late = false; // the bass plays between the beats
  }
  // One bar: { set: [{ lane, name, steps, clock, fills, shift }], notes }
  bar(bar, { moods, bass, kind, songs }) {
    const want = wanted(moods, { bass, kind, songs });
    const fresh = this.songs !== songs; // a new melody chooses its pulses again
    this.songs = songs;
    const line = (bar - 1) % LINE === 0;
    const set = [];
    const names = { 1: 'quarters', 2: 'eighths', 3: 'sixteenths', 4: fresh ? BROKEN[((songs % BROKEN.length) + BROKEN.length) % BROKEN.length] : this.now[4] };
    for (const l of [1, 2, 3, 4]) {
      if (this.now[l] === names[l]) continue;
      const { hits, ...knobs } = RHYTHMS[names[l]];
      set.push({ lane: l, name: names[l], ...knobs });
      this.now[l] = names[l];
    }
    const notes = [];
    for (const part of ['bass', 'lead', 'acid', 'keys', 'cine', 'amb', 'fx']) {
      const late = part === 'bass' && moods.motion >= 1 && onBeat(bass) && moods.energy < 2;
      if (this.at[part] === want[part] && (part !== 'bass' || this.late === late)) continue;
      if (this.at[part] && !fresh && (!line || notes.length)) continue;
      this.at[part] = want[part];
      if (part === 'bass') [this.at.sub, this.late] = [want.sub, late];
      notes.push(`${part} in ${late ? 'offbeats' : this.now[want[part]]}`);
    }
    return { set, notes };
  }
}
