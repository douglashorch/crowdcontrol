// The Polymath player: plays the LEAD, CINE and BASS parts on their own
// Polymath sequencers, live, while the set plays. Pure logic: bar() says,
// for one bar, what to write into the note grids and which Polymath knobs to
// move. The bridge writes the grids through the PolyWrite device and moves
// the knobs over OSC. Nothing is stored in the set: when he likes what he
// hears, he saves it himself (a Selfie preset).
//
// Where the notes come from: the phrase bank (tools/poly_bank.py), Scaler's
// melodies, chords, arpeggios and bass lines turned into grid rows. Row 0 is
// the home note of Live's current scale, so every part follows Live's key
// and scale. One bank "idea" fills a part's four sequencers from simple (I)
// to busy (IV); how many sequencers play is how complex the part is.
//
// Where the rhythm comes from: the drums. Each sequencer moves one step on
// every hit of the Chronology lane that clocks it, so the player only picks
// lanes: for each sequencer, the running (unmuted) lane whose hits per bar
// come closest to what that sequencer wants (a riff's anchors on a sparse
// lane, an arpeggio on a busy one). Lanes are picked again when a new groove
// starts, and when the drummer mutes a lane in use.
//
// How it moves (one change every few bars, as often as the performer's
// "every"), always on one part at a time:
//   rotate   a sequencer starts its loop on another step
//   invert   a sequencer slides to the inverted scale (Scale Morph)
//   home     everything back as first heard (no rotation, no inversion)
//   new      a new idea for that part (rare)
// A new groove, or "new melody", brings a new idea on every part, but one
// part at a time, on 4-bar lines (cine, then bass, then lead), so the music
// turns over instead of jumping. Only the very first ideas go in at once.

export const PARTS = ['lead', 'cine', 'bass'];
export const ROMAN = ['I', 'II', 'III', 'IV'];
const ROWS = 12;
const STEPS = 32;

// Hits per bar each sequencer wants, I-IV.
const WANT = {
  lead: [8, 8, 8, 8], // one grid column = a 16th of the Scaler melody, rests kept: an 8-hit lane plays it at half speed
  cine: [2, 1, 8, 4],
  bass: [4, 8, 8, 4],
};
// Register (semitones) when his own settings say nothing.
const OCT = { lead: [-12, -12, -12, -12], cine: [-12, -12, 0, 0], bass: [-24, -24, -24, -24] };
const LANES = { kick: 'ZYXW', snare: 'VUTS', cymbals: 'RQPO', perc: 'NMLK' };
const PULSES_PER_BAR = { '1/32': 32, '1/24': 24, '1/20': 20, '1/16': 16, '1/12': 12, '1/10': 10, '1/8': 8, '1/6': 6, '1/5': 5, '1/4': 4, '1/3': 3, '1/2': 2, '1/1': 1 };
const MOVES = ['rotate', 'rotate', 'invert', 'home', 'new'];
// The lead plays ONE sequencer at a time: II (the Scaler riff) or III (its
// answer, the same family). Its moves only switch between the two grids that
// are already written, so it keeps a melody: no rotation, no inversion.
const LEAD_MOVES = ['answer', 'answer', 'home', 'new'];
const LEAD_VOICE = 2;
// Trigger chance (%) per sequencer, I-IV: the layers on top of the first one
// fire less often, so the sequencers do not all hit at the same time.
const TRIG = { lead: [85, 85, 85, 85], cine: [100, 75, 60, 50], bass: [100, 75, 60, 50] };
export const SWAP_ORDER = ['cine', 'bass', 'lead']; // new ideas come in in this order
const SWAP_BARS = 4; // one part per 4-bar line

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A sequencer's rows -> PolyWrite cells: [column, row], both from 1.
export function cellsOf(steps) {
  const cells = [];
  steps.slice(0, STEPS).forEach((rows, i) => {
    for (const r of rows) if (r >= 0 && r < ROWS) cells.push([i + 1, r + 1]);
  });
  return cells;
}

// The drum lanes as the drummer has them: { letter: hits per bar }, only
// lanes that are running (a muted Chronology lane clocks nothing).
// knobs = the performer's keys ({ 'fills.kick.1': 3, 'clock.kick.1': 1, 'main.kick': '1/16', ... }).
export function laneHits(knobs = {}) {
  const out = {};
  for (const [part, letters] of Object.entries(LANES)) {
    const ppb = PULSES_PER_BAR[knobs[`main.${part}`] ?? '1/16'] ?? 16;
    const trig = clamp((knobs[`trig.${part}`] ?? 100) / 100, 0, 1);
    for (let l = 1; l <= 4; l++) {
      const fills = knobs[`fills.${part}.${l}`];
      if (fills === undefined) continue;
      if (knobs[`mute.${part}.${l}`] === true) continue; // a muted lane sends no pulses at all (the Hub only silences the sound)
      const clock = Math.max(1, knobs[`clock.${part}.${l}`] ?? 1);
      const steps = clamp(knobs[`steps.${part}.${l}`] ?? knobs[`steps.${part}`] ?? 8, 1, 8);
      out[letters[l - 1]] = ((ppb / clock) * clamp(fills, 0, steps)) / steps * trig;
    }
  }
  return out;
}

// For each of a part's four sequencers, the lane closest to what it wants.
export function pickLanes(part, hits) {
  const lanes = Object.entries(hits).filter(([, h]) => h >= 0.5);
  if (!lanes.length) return null;
  return WANT[part].map((want) => lanes.reduce((best, l) => (Math.abs(Math.log(l[1] / want)) < Math.abs(Math.log(best[1] / want)) ? l : best))[0]);
}

export class PolyPlayer {
  constructor({ bank = null, rng = Math.random } = {}) {
    this.bank = bank;
    this.rng = rng;
    this.on = false;
    this.parts = {}; // part -> { idea, steps: [len x4], shift: [x4], morph: [x4], lanes: [x4] }
    this.turn = 0; // which part changes next
    this.moves = 0;
    this.waiting = {}; // part -> the idea that comes in on a coming 4-bar line
    this.renewing = false; // "new melody" asked: choose new ideas next bar
  }

  get ready() {
    return !!this.bank && PARTS.every((p) => this.bank[p]?.length);
  }

  // An idea for a part: darker tone -> darker ideas (the darker half of the bank).
  choose(part, tone = 0) {
    const ideas = [...this.bank[part]].sort((a, b) => b.dark - a.dark);
    const half = Math.max(1, Math.ceil(ideas.length / 2));
    const pool = tone < 0 ? ideas.slice(0, half) : tone > 0 ? ideas.slice(-half) : ideas;
    const was = this.parts[part]?.idea;
    let idea = pool[Math.floor(this.rng() * pool.length) % pool.length];
    if (idea === was && pool.length > 1) idea = pool[(pool.indexOf(idea) + 1) % pool.length];
    return idea;
  }

  // Write a new idea into a part's four grids.
  load(part, idea, grids) {
    const old = this.parts[part];
    this.parts[part] = { idea, steps: idea.seqs.map((s) => clamp(s.length, 1, STEPS)), shift: [1, 1, 1, 1], morph: [0, 0, 0, 0], voice: LEAD_VOICE, lanes: old?.lanes ?? null };
    idea.seqs.forEach((s, i) => grids.push({ part, seq: i + 1, cells: cellsOf(s) }));
  }

  // "new melody": new ideas for every part, coming in one part per 4-bar line.
  renew() {
    this.renewing = true;
  }

  // Start over: new ideas on every part at once (switching on; nothing plays yet).
  reset() {
    this.parts = {};
    this.waiting = {};
    this.renewing = false;
  }

  // One bar. info = the performer's bar info ({ plays, tone, every, k, fresh, ... }),
  // knobs = the drum knobs it set (for the lanes), home = his own Polymath settings.
  bar(info = {}, knobs = {}, home = null) {
    const target = {};
    const grids = [];
    const notes = [];
    if (!this.on || !this.ready) return { target, grids, note: '' };
    const tone = info.tone ?? 0;
    const hits = laneHits(knobs);
    const k = info.k ?? 0;
    // new ideas: at once when nothing plays yet, else queued
    if ((info.fresh || this.renewing) && PARTS.every((p) => this.parts[p])) {
      for (const part of PARTS) this.waiting[part] = this.choose(part, tone);
      notes.push(`new ideas coming in, one part every ${SWAP_BARS} bars: ${SWAP_ORDER.map((p) => `${p} ${this.waiting[p].name}`).join(', ')}`);
    }
    this.renewing = false;
    // one waiting part comes in on each 4-bar line
    const next = SWAP_ORDER.find((p) => this.waiting[p]);
    if (next && k % SWAP_BARS === 0) {
      this.load(next, this.waiting[next], grids);
      delete this.waiting[next];
      notes.push(`${next}: ${this.parts[next].idea.name} comes in`);
    }
    for (const part of PARTS) {
      if (!this.parts[part]) {
        this.load(part, this.choose(part, tone), grids);
        notes.push(`${part}: ${this.parts[part].idea.name}`);
      }
      const st = this.parts[part];
      // pick lanes for a new groove, and again when the drummer mutes one we use
      const quiet = st.lanes && Object.keys(hits).length && st.lanes.some((l) => !(l in hits));
      if (info.fresh || !st.lanes || quiet) {
        const lanes = pickLanes(part, hits);
        if (lanes) {
          if (quiet && !info.fresh) notes.push(`${part} lanes ${st.lanes.join('')} -> ${lanes.join('')} (a lane went quiet)`);
          st.lanes = lanes;
        }
      }
    }
    // one change every few bars, on one part
    const every = info.every ?? 8;
    const turning = Object.keys(this.waiting).length > 0; // no other changes while new ideas come in
    if (!info.fresh && !turning && k > 0 && k % every === 0) notes.push(this.move(tone, grids, info.plays ?? {}));

    for (const part of PARTS) {
      const st = this.parts[part];
      const plays = clamp(info.plays?.[part] ?? 2, 0, 4);
      const homeOct = home?.synths?.[part];
      for (let q = 1; q <= 4; q++) {
        const key = (c) => `poly.${part}.${q}.${c}`;
        target[key('out')] = part === 'lead' ? plays > 0 && q === st.voice : q <= plays;
        target[key('steps')] = st.steps[q - 1];
        target[key('shift')] = st.shift[q - 1];
        target[key('morph')] = st.morph[q - 1];
        target[key('trig')] = TRIG[part][q - 1];
        target[key('oct')] = homeOct?.[q - 1]?.oct ?? OCT[part][q - 1];
        for (let c = 1; c <= 4; c++) target[key(`clk${c}`)] = c === q;
      }
      if (st.lanes) st.lanes.forEach((letter, i) => (target[`polyport.${part}.${i + 1}`] = letter));
    }
    return { target, grids, note: notes.filter(Boolean).join('; ') };
  }

  move(tone, grids, plays) {
    // the parts take turns, skipping any that is silent
    const live = PARTS.filter((p) => clamp(plays[p] ?? 2, 0, 4) > 0);
    if (!live.length) return '';
    const part = live[this.turn++ % live.length];
    const st = this.parts[part];
    const playing = clamp(plays[part] ?? 2, 0, 4);
    const q = Math.floor(this.rng() * playing); // a sequencer that is playing
    const moves = part === 'lead' ? LEAD_MOVES : MOVES;
    const kind = moves[Math.floor(this.rng() * moves.length) % moves.length];
    this.moves += 1;
    if (part === 'lead' && kind === 'answer') {
      st.voice = st.voice === LEAD_VOICE ? 3 : LEAD_VOICE;
      return `lead plays ${st.voice === LEAD_VOICE ? 'the riff' : 'the answer'} (${ROMAN[st.voice - 1]})`;
    }
    if (kind === 'rotate' && st.steps[q] > 2) {
      st.shift[q] = 1 + ((st.shift[q] - 1 + 1 + Math.floor(this.rng() * (st.steps[q] - 1))) % st.steps[q]);
      return `${part} ${ROMAN[q]} starts on step ${st.shift[q]}`;
    }
    if (kind === 'invert') {
      st.morph[q] = st.morph[q] ? 0 : 100;
      return `${part} ${ROMAN[q]} ${st.morph[q] ? 'inverted' : 'back to the scale'}`;
    }
    if (kind === 'new') {
      this.load(part, this.choose(part, tone), grids);
      return `${part}: new idea ${this.parts[part].idea.name}`;
    }
    st.shift = [1, 1, 1, 1];
    st.morph = [0, 0, 0, 0];
    st.voice = LEAD_VOICE;
    return `${part} home (as first heard)`;
  }

  state() {
    return {
      on: this.on,
      ready: this.ready,
      waiting: Object.fromEntries(Object.entries(this.waiting).map(([p, i]) => [p, i.name])),
      parts: Object.fromEntries(PARTS.map((p) => [p, this.parts[p] && { idea: this.parts[p].idea.name, from: this.parts[p].idea.from, lanes: this.parts[p].lanes, shift: this.parts[p].shift, morph: this.parts[p].morph }])),
    };
  }
}
