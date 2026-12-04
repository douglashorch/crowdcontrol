// The melody player: composes the LEAD, CINE and BASS parts bar by bar while
// the set plays. The bridge sends its notes to Live as live MIDI notes (no
// clips, nothing stored in the set), on the port "Crowd Control": lead on
// channel 13, cine on 14, bass on 11. While it plays, the Polymath sequencers
// on those tracks rest. Pure logic: bar() returns one bar of notes.
//
// How it writes:
// - A theme: a one-bar rhythm and a few notes of F Phrygian
//   (F Gb Ab Bb C Db Eb), with a rise and a fall.
// - 4-bar phrases: theme, answer (the theme a step higher or lower), theme,
//   cadence (half the theme, then a long home note).
// - A slow chord pattern (a chord per 2 bars) carries the theme up and down
//   and gives the cine its chord. Darker leans on Gb (the half step above
//   home), lighter on Ab, Db and Eb major.
// - Every few bars (as often as the performer changes things: 8, 4 or 2 bars
//   by complexity) the theme changes ONE thing: moved along the scale,
//   upside down, backwards, a new rhythm on the same notes, one note
//   changed, pushed off the beat, a passing note added. Sometimes it comes
//   home to the theme as first heard, so the ear has something to hold.
// - A new theme at every drop, after a no-drums strip, or on "new melody".
// - Mood: darker = lower; intensity = more notes, louder; complexity =
//   changes come faster, and from 3 the lead loops every 3 beats against
//   the 4 (it lands in a new place each bar); space = the cine chord spreads
//   wide or sits close; texture = smooth long notes or short gritty repeats.
// - The key: everything is written in scale steps and played in the key the
//   set is in (Live's global key, or "key A minor"); see pitch().
// - Before a drop: the lead climbs for 3 bars, then one bar of silence.
// - The bass plays the root of the same chord the lead and cine are on, so
//   all three change chord together. How busy it is follows how many bass
//   sequencers the performer would play: one long note, half time, offbeat
//   eighths, then rolling sixteenths that leave the kick's beats free. Before
//   a chord change it steps onto the next root a sixteenth early. Before a
//   drop it pumps, then stops for the silent bar with the lead.
// - In the Drum Lab the genre shapes all of it (programs.js GENRES): how
//   much lead, cine and bass play, the lead as a tune or an arpeggio (the
//   tune's notes moved onto the chord, in 8ths or 16ths), the cine as long
//   pads, short offbeat stabs or chopped pulses, and how long a chord lasts
//   (0 = one chord all the way: techno's bass just sits on the home note).

export const LEAD_CH = 13;
export const CINE_CH = 14;
export const BASS_CH = 11;
export const CHANNELS = [LEAD_CH, CINE_CH, BASS_CH];
export const SCALE = [0, 1, 3, 5, 7, 8, 10]; // F Phrygian, in semitones above F
const F4 = 65;
const F2 = 41;
const PULSES = 6; // clock pulses per sixteenth note (24 per beat)
const BAR = 16; // sixteenths per bar

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// --- the key ---
// Everything is written in scale steps (0 = the key's home note, 7 = the
// octave above in a 7-note scale) and turned into MIDI notes in the key the
// set is in right now, so a key change in Live moves every part with it.
// Live's scale names -> semitones above the root.
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  wholetone: [0, 2, 4, 6, 8, 10],
  halfwholedim: [0, 1, 3, 4, 6, 7, 9, 10],
  wholehalfdim: [0, 2, 3, 5, 6, 8, 9, 11],
  minorblues: [0, 3, 5, 6, 7, 10],
  minorpentatonic: [0, 3, 5, 7, 10],
  majorpentatonic: [0, 2, 4, 7, 9],
  harmonicminor: [0, 2, 3, 5, 7, 8, 11],
  harmonicmajor: [0, 2, 4, 5, 7, 8, 11],
  dorian4: [0, 2, 3, 6, 7, 9, 10],
  phrygiandominant: [0, 1, 4, 5, 7, 8, 10],
  melodicminor: [0, 2, 3, 5, 7, 9, 11],
  lydianaugmented: [0, 2, 4, 6, 8, 9, 11],
  lydiandominant: [0, 2, 4, 6, 7, 9, 10],
  superlocrian: [0, 1, 3, 4, 6, 8, 10],
  '8tonespanish': [0, 1, 3, 4, 5, 6, 8, 10],
  bhairav: [0, 1, 4, 5, 7, 8, 11],
  hungarianminor: [0, 2, 3, 6, 7, 8, 11],
  hirajoshi: [0, 2, 3, 7, 8],
  insen: [0, 1, 5, 7, 10],
  iwato: [0, 1, 5, 6, 10],
  kumoi: [0, 2, 3, 7, 9],
  pelogselisir: [0, 1, 3, 7, 8],
  pelogtembung: [0, 1, 5, 7, 8],
  messiaen3: [0, 2, 3, 4, 6, 7, 8, 10, 11],
  messiaen4: [0, 1, 2, 5, 6, 7, 8, 11],
  messiaen5: [0, 1, 5, 6, 7, 11],
  messiaen6: [0, 2, 4, 5, 6, 8, 10, 11],
  messiaen7: [0, 1, 2, 3, 5, 6, 7, 8, 9, 11],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11],
};
export const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const scaleId = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');

// A key: { root: 0-11 (0 = C), name, intervals }. null if the scale is unknown.
export function keyOf(root, name) {
  const intervals = SCALES[scaleId(name)];
  if (!intervals || !Number.isFinite(Number(root))) return null;
  const r = ((Math.round(Number(root)) % 12) + 12) % 12;
  return { root: r, name: String(name), intervals, label: `${NOTE_NAMES[r]} ${String(name).toLowerCase()}` };
}
export const DEFAULT_KEY = keyOf(5, 'Phrygian');

// Words like "F phrygian", "A minor", "C# dorian", "Bb" -> a key (the scale
// stays when only a note is named).
export function parseKey(words, current = DEFAULT_KEY) {
  const m = String(words).toLowerCase().match(/\b([a-g])(#|b|sharp|flat)?(?:\s+|$)([a-z0-9#\- ]*)/);
  if (!m) return null;
  let root = NOTE_NAMES.indexOf(m[1].toUpperCase());
  if (root < 0) root = { D: 2, E: 4, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  if (m[2] === '#' || m[2] === 'sharp') root += 1;
  if (m[2] === 'b' || m[2] === 'flat') root -= 1;
  const rest = (m[3] || '').trim();
  const name = Object.keys(SCALES).find((id) => rest && scaleId(rest).startsWith(id)) ?? (rest.startsWith('maj') ? 'major' : rest.startsWith('min') ? 'minor' : null);
  return keyOf(root, name ?? current.name);
}

// Scale step -> MIDI note in `key`. `base` is an F (65 = F4, 41 = F2): the
// key's home note is the one closest to it, so a key change moves the parts
// by at most a tritone, not up the keyboard.
export function pitch(step, base = F4, key = DEFAULT_KEY) {
  const tonic = base + ((((key.root - 5) % 12) + 18) % 12) - 6;
  const iv = key.intervals;
  const oct = Math.floor(step / 7);
  const idx = ((step % 7) + 7) % 7;
  let semis;
  if (iv.length === 7) semis = iv[idx];
  else {
    // other sizes: the 7-step position, moved onto the nearest note of the scale
    const want = Math.round((idx * 12) / 7);
    semis = iv.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  }
  return tonic + 12 * oct + semis;
}

// Is this MIDI note in the key?
export const inKey = (note, key = DEFAULT_KEY) => key.intervals.includes((((note - key.root) % 12) + 12) % 12);

// Keep a note between lo and hi by whole octaves (so it stays in key).
export function fold(note, lo, hi) {
  while (note < lo) note += 12;
  while (note > hi) note -= 12;
  return note;
}

// An event's MIDI note in `key` (events carry their scale step, so the
// conductor can play a note in the key of the moment it sounds).
export const noteIn = (e, key) => fold(pitch(e.deg, e.ref, key), e.lo, e.hi);

// One-bar rhythms, [start, length] in sixteenths, from sparse (0) to busy (4).
const RHYTHMS = [
  [[[0, 16]], [[0, 8], [8, 8]], [[0, 12], [12, 4]]],
  [[[0, 6], [6, 6], [12, 4]], [[0, 4], [6, 2], [8, 8]], [[0, 8], [10, 2], [12, 4]]],
  [[[0, 3], [3, 3], [6, 4], [12, 4]], [[0, 4], [4, 2], [6, 6], [12, 4]], [[0, 2], [3, 1], [4, 4], [10, 2], [12, 4]]],
  [
    [[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]],
    [[2, 2], [4, 2], [6, 4], [10, 2], [12, 2], [14, 2]],
    [[0, 2], [2, 4], [6, 2], [8, 2], [10, 4], [14, 2]],
  ],
  [
    [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]],
    [[0, 2], [2, 1], [3, 3], [6, 2], [8, 2], [10, 1], [11, 3], [14, 2]],
    [[0, 1], [1, 2], [3, 3], [6, 2], [8, 1], [9, 2], [11, 3], [14, 2]],
  ],
];

// Offbeat chord stabs, by how many stabs a bar (the cine count): starts in
// sixteenths.
const STABS = [
  [[2], [3], [10]],
  [[2, 10], [3, 10], [6, 14]],
  [[2, 6, 10], [0, 3, 6], [3, 6, 11]],
  [[2, 6, 10, 14], [0, 3, 6, 10], [3, 6, 11, 14]],
];
// The chord's notes as scale steps above its root (a triad, over 2 octaves):
// an arpeggio moves each note of the tune onto the nearest of these.
const CHORD_TONES = [-7, -5, -3, 0, 2, 4, 7, 9, 11, 14];
const snapToChord = (s) => CHORD_TONES.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a));

// Chord roots as scale steps: 0 F minor, 1 Gb, 2 Ab, 3 Bb minor, 5 Db, 6 Eb.
const PROGRESSIONS = {
  dark: [[0, 1], [0, 1, 0, 6], [0, 0, 1, 1], [0, 1, 3, 1]],
  mid: [[0, 6, 5, 6], [0, 3, 1, 0], [0, 5, 6, 0], [0, 1, 6, 0]],
  light: [[0, 5, 6, 0], [0, 2, 5, 6], [5, 6, 0, 0], [0, 2, 6, 0]],
};

const LOW = -2; // the theme stays between Db below home ...
const HIGH = 10; // ... and Bb an octave and a fourth above
const CENTRE = 4; // C, the note it drifts back toward
const copy = (t) => ({ group: t.group, rhythm: t.rhythm.map((r) => r.slice()), steps: t.steps.slice() });

// Put a theme's notes on a new rhythm with more or fewer notes, keeping its
// shape: squeezing drops notes, stretching fills in the notes between (or a
// neighbour note, so the same note is not just struck twice).
function restretch(steps, n) {
  if (n <= 1 || steps.length <= 1) return Array.from({ length: n }, () => steps[0]);
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = (i * (steps.length - 1)) / (n - 1);
    const a = steps[Math.floor(x)];
    const b = steps[Math.ceil(x)];
    let v = Math.round(a + (b - a) * (x - Math.floor(x)));
    if (i > 0 && v === out[i - 1] && x !== Math.floor(x)) v += b >= a ? 1 : -1;
    out.push(clamp(v, LOW, HIGH));
  }
  return out;
}

export class Melody {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.on = true;
    this.densityBias = 0; // "more notes" / "fewer notes"
    this.register = 0; // "higher" / "lower", in octaves
    this.bassOn = true; // false: Polymath plays the bass again
    this.bassRegister = 0; // "bass up" / "bass down", in octaves
    this.key = DEFAULT_KEY; // the set's key, from Live (or "key A minor")
    this.reset();
  }

  reset() {
    this.theme = null; // the theme as first heard
    this.cur = null; // the theme as it is now
    this.wantNew = true;
    this.drops = 0;
    this.lastSection = null;
    this.prog = [0];
    this.answer = 1;
    this.step = 0; // sixteenths since the melody started (start of the bar being written)
    this.period = BAR;
    this.periodStart = 0;
    this.heard = 0; // bars written
    this.bassPat = null; // the bass line's one-bar pattern: [start, len, step above the root]
    this.bassLevel = -1;
    this.stab = 0; // which stab pattern of its row (STABS)
  }

  // How busy the bass is (0 one long note, 1 half time, 2 offbeat eighths,
  // 3-4 rolling sixteenths), from the performer's bass sequencer count.
  bassLevelFor(info) {
    const n = info.plays.bass ?? 0;
    let level = info.drums === 'full' ? n : n >= 2 ? 1 : 0;
    if (info.bassMove === 'halftime') level = Math.min(level, 1);
    return clamp(level, 0, 4);
  }

  makeBass(level) {
    const rng = this.rng;
    if (level === 0) return pick([[[0, 16, 0]], [[0, 12, 0], [12, 4, 0]]], rng);
    if (level === 1) {
      return pick([
        [[0, 6, 0], [6, 2, 0], [8, 8, 0]],
        [[0, 8, 0], [8, 8, 4]],
        [[0, 3, 0], [3, 5, 0], [10, 6, 0]],
      ], rng);
    }
    if (level === 2) {
      // offbeat eighths, the odd one popped up an octave or to the fifth
      return [2, 6, 10, 14].map((st, i) => [st, 2, i === 3 && rng() < 0.4 ? 4 : rng() < 0.25 ? 7 : 0]);
    }
    // rolling sixteenths around the kick: three per beat, a shape per beat
    const shapes = level >= 4 ? [[0, 0, 0], [0, 7, 0], [0, 0, 7], [7, 0, 0], [0, 4, 0]] : [[0, 0, 0], [0, 0, 0], [0, 7, 0], [0, 0, 7]];
    const out = [];
    for (let b = 0; b < 4; b++) {
      const shape = pick(shapes, rng);
      for (let j = 0; j < 3; j++) out.push([b * 4 + 1 + j, 1, shape[j]]);
    }
    return out;
  }

  // Change one beat of the bass (or one note at the slower levels).
  varyBass(level) {
    const fresh = this.makeBass(level);
    if (level >= 3) {
      const b = Math.floor(this.rng() * 4);
      this.bassPat = this.bassPat.map((n, i) => (Math.floor(n[0] / 4) === b ? fresh[i] ?? n : n));
    } else this.bassPat = fresh;
  }

  newTheme() {
    this.wantNew = true;
  }

  // How busy the lead is (0-4), from the section's energy and how many
  // sequencers the performer would give the lead.
  density(info) {
    const lead = info.plays.lead || 1;
    let d = Math.round((info.energy + lead * 1.5) / 2.5) + this.densityBias;
    if (info.drums === 'none' || info.section === 'break') d -= 1;
    return clamp(d, 0, 4);
  }

  makeTheme(group, tone) {
    const rng = this.rng;
    const rhythm = pick(RHYTHMS[group], rng).map((r) => r.slice());
    const n = rhythm.length;
    const leap = 0.1 + 0.05 * tone; // darker: smaller steps
    const peak = Math.max(1, Math.floor(n * 0.6));
    let s = pick(tone >= 1 ? [4, 7, 7, 9] : tone <= -1 ? [0, 2, 4] : [2, 4, 4, 7], rng);
    const steps = [];
    for (let i = 0; i < n; i++) {
      steps.push(s);
      let dir = i < peak ? 1 : -1;
      if (rng() < 0.3) dir = -dir;
      const r = rng();
      const size = r < 0.55 ? 1 : r < 0.8 ? 2 : r < 0.8 + leap ? 3 + Math.floor(rng() * 2) : 0;
      s = clamp(s + dir * size, LOW, HIGH);
    }
    // end on a note of the home chord (F, Ab, C) when one is close
    const last = steps[n - 1];
    const home = [0, 2, 4, 7].reduce((a, b) => (Math.abs(b - last) < Math.abs(a - last) ? b : a));
    if (Math.abs(home - last) <= 1 && n > 1) steps[n - 1] = home;
    return { group, rhythm, steps };
  }

  // Change one thing about the theme. Returns what changed.
  vary(C, group) {
    const rng = this.rng;
    const t = this.cur;
    const ops = ['move', 'move', 'note', 'rhythm', 'home', ...(C >= 1 ? ['flip', 'backwards'] : []), ...(C >= 2 ? ['offbeat', 'passing'] : [])];
    const op = pick(ops, rng);
    if (op === 'move') {
      // drift back toward the middle of the range rather than wander off
      const mean = t.steps.reduce((a, b) => a + b, 0) / t.steps.length;
      const up = mean < CENTRE - 2 ? rng() < 0.85 : mean > CENTRE + 2 ? rng() < 0.15 : rng() < 0.5;
      const by = (up ? 1 : -1) * pick([1, 1, 2], rng);
      t.steps = t.steps.map((s) => clamp(s + by, LOW, HIGH));
      return `moved ${by > 0 ? 'up' : 'down'} ${Math.abs(by)}`;
    }
    if (op === 'note') {
      const i = Math.floor(rng() * t.steps.length);
      t.steps[i] = clamp(t.steps[i] + pick([1, -1, 2, -2], rng), LOW, HIGH);
      return `note ${i + 1} changed`;
    }
    if (op === 'rhythm') {
      const options = RHYTHMS[group].filter((r) => JSON.stringify(r) !== JSON.stringify(t.rhythm));
      t.rhythm = pick(options, rng).map((r) => r.slice());
      t.steps = restretch(t.steps, t.rhythm.length);
      t.group = group;
      return 'new rhythm, same notes';
    }
    if (op === 'home') {
      this.cur = copy(this.theme);
      if (this.cur.group !== group) this.fitDensity(group);
      return 'back to the theme';
    }
    if (op === 'flip') {
      const first = t.steps[0];
      t.steps = t.steps.map((s) => clamp(2 * first - s, LOW, HIGH));
      return 'upside down';
    }
    if (op === 'backwards') {
      t.steps.reverse();
      return 'backwards';
    }
    if (op === 'offbeat') {
      const order = t.rhythm.map((r, i) => [(r[0] + 2) % BAR, r[1], t.steps[i]]).sort((a, b) => a[0] - b[0]);
      t.rhythm = order.map(([s, l]) => [s, l]);
      t.steps = order.map((o) => o[2]);
      return 'pushed off the beat';
    }
    // passing: fill a gap of a third with the note between, on a long note
    for (let i = 0; i < t.steps.length - 1; i++) {
      const gap = t.steps[i + 1] - t.steps[i];
      const [st, len] = t.rhythm[i];
      if (Math.abs(gap) === 2 && len >= 2) {
        const half = Math.floor(len / 2);
        t.rhythm.splice(i, 1, [st, half], [st + half, len - half]);
        t.steps.splice(i + 1, 0, t.steps[i] + gap / 2);
        return 'passing note added';
      }
    }
    return this.vary(Math.min(C, 1), group);
  }

  // Keep the notes, change how busy the rhythm is.
  fitDensity(group) {
    const t = this.cur;
    t.rhythm = pick(RHYTHMS[group], this.rng).map((r) => r.slice());
    t.steps = restretch(t.steps, t.rhythm.length);
    t.group = group;
  }

  // info: { section, k, len, complexity, tone, energy, plays: {lead, cine},
  //         every, toDrop, drops, drums, crowd: {space, texture} }
  // Returns { events: [{ ch, note, vel, at, len }] (at/len in clock pulses
  // from the bar's downbeat), note }.
  bar(info) {
    const rng = this.rng;
    const notes = [];
    const { section, k, tone, energy } = info;
    const C = info.complexity;
    const crowd = info.crowd ?? {};
    const group = this.density(info);
    const sectionStart = k === 0;

    // --- what the theme is this bar ---
    const afterStrip = sectionStart && this.lastSection === 'strip';
    const newDrop = info.drops > this.drops;
    if (sectionStart && (newDrop || afterStrip)) this.wantNew = true;
    this.drops = info.drops;
    if (this.wantNew || !this.theme) {
      this.theme = this.makeTheme(group, tone);
      this.cur = copy(this.theme);
      this.wantNew = false;
      notes.push('new theme');
    } else if (sectionStart && rng() < 0.5) {
      this.cur = copy(this.theme);
      if (this.cur.group !== group) this.fitDensity(group);
      notes.push('the theme again');
    } else if (k % 4 === 0 && this.cur.group !== group) {
      const more = group > this.cur.group;
      this.fitDensity(group);
      notes.push(more ? 'more notes' : 'fewer notes');
    } else if (k > 0 && k % info.every === 0) {
      notes.push(this.vary(C, group));
    }
    if (sectionStart) {
      const mood = tone <= -1 ? 'dark' : tone >= 1 ? 'light' : 'mid';
      this.prog = pick(PROGRESSIONS[mood], rng);
      this.stab = Math.floor(rng() * 3);
    }
    if (k % 4 === 0) this.answer = pick([1, -1, 2], rng);
    this.lastSection = section;

    // bars per chord: the genre's (0 = one chord all the way), else 2 (1 when busy and loud)
    const chordBars = info.chordBars ?? (C >= 3 && energy >= 4 ? 1 : 2);
    const chord = chordBars ? this.prog[Math.floor(k / chordBars) % this.prog.length] : 0;
    const root = chord > 3 ? chord - 7 : chord; // Db and Eb sit below home, not above

    const events = [];
    const rollBars = info.rollBars ?? (info.toDrop ? info.len - k : 99); // bars to the drop (1 = the silent bar)

    // --- lead ---
    const leadOn = info.plays.lead > 0;
    let leadBase = F4 + 12 * this.register;
    if (tone <= -1) leadBase -= 12;
    if (tone >= 2) leadBase += 12;
    if (section === 'break' && tone >= 0) leadBase += 12; // breakdowns float the lead up
    const texture = crowd.texture ?? 0;
    const gate = clamp(0.88 - 0.12 * texture, 0.35, 1);
    const leadVel = 70 + 6 * clamp(energy, 0, 5);
    const lead = (step, at, lenSteps, accent = 0) => {
      const n = { deg: clamp(step, LOW - 3, HIGH + 3), ref: leadBase, lo: 36, hi: 100 };
      const note = noteIn(n, this.key);
      const vel = clamp(leadVel + accent + (at % BAR === 0 ? 10 : at % 4 === 0 ? 4 : -4), 1, 127);
      if (texture >= 2 && lenSteps >= 4) {
        // gritty: a long note becomes repeated short hits
        for (let r = 0; r < lenSteps; r += 2) events.push({ ch: LEAD_CH, ...n, note, vel: clamp(vel - r * 2, 1, 127), at: (at + r) * PULSES, len: PULSES });
      } else {
        events.push({ ch: LEAD_CH, ...n, note, vel, at: at * PULSES, len: Math.max(2, Math.round(lenSteps * PULSES * gate)) });
      }
    };

    if (leadOn && rollBars <= 4) {
      // the climb into the drop: eighths that rise each bar, then silence
      if (rollBars > 1) {
        const base = root + (4 - rollBars) * 2;
        for (let i = 0; i < 8; i++) lead(base + (i % 2 ? 7 : 0), i * 2, 1, -10 + i * 3);
        notes.push('melody climbs');
      } else notes.push('melody holds its breath');
    } else if (leadOn && info.leadStyle === 'arp') {
      // an arpeggio: the tune's notes moved onto the chord, 16ths when busy, else 8ths
      const rate = group >= 3 ? 1 : 2;
      const seq = this.cur.steps.map(snapToChord);
      for (let st = 0, j = 0; st < BAR; st += rate, j++) lead(seq[j % seq.length] + root, st, rate, st % 4 === 0 ? 4 : 0);
    } else if (leadOn) {
      const poly = C >= 3 && info.plays.lead >= 2 && info.drums !== 'none';
      const period = poly ? 12 : BAR;
      if (period !== this.period) {
        this.period = period;
        this.periodStart = this.step;
        notes.push(poly ? 'lead loops in 3 beats against the 4' : 'lead back in 4');
      }
      let { rhythm, steps } = this.cur;
      if (period === BAR) {
        const pos = k % 4;
        if (pos === 1) steps = steps.map((s) => s + this.answer);
        if (pos === 3) {
          // cadence: the first half of the theme, then a long home note
          const keep = rhythm.map((r, i) => i).filter((i) => rhythm[i][0] < 8);
          const kept = keep.length ? keep : [0];
          const end = Math.min(12, Math.max(...kept.map((i) => rhythm[i][0] + Math.min(rhythm[i][1], 4))));
          const last = steps[kept[kept.length - 1]] + root;
          const target = tone >= 1 ? 4 : 0;
          const home = [target - 7, target, target + 7].reduce((a, b) => (Math.abs(b - last) < Math.abs(a - last) ? b : a));
          rhythm = [...kept.map((i) => [rhythm[i][0], Math.min(rhythm[i][1], end - rhythm[i][0])]), [end, BAR - end]];
          steps = [...kept.map((i) => steps[i]), home - root];
        }
        rhythm.forEach(([st, len], i) => lead(steps[i] + root, st, Math.min(len, BAR - st)));
      } else {
        // a loop shorter than the bar: it starts in a new place each bar
        const first = Math.floor((this.step - this.periodStart) / period);
        for (let n = first; ; n++) {
          const occ = this.periodStart + n * period;
          if (occ >= this.step + BAR) break;
          rhythm.forEach(([st, len], i) => {
            if (st >= period) return;
            const abs = occ + st;
            if (abs < this.step || abs >= this.step + BAR) return;
            lead(steps[i] + root, abs - this.step, Math.min(len, period - st));
          });
        }
      }
    }

    // --- cine: the chord, over the lead ---
    const cineN = info.plays.cine ?? 0;
    if (cineN > 0 && rollBars !== 1) {
      const space = crowd.space ?? 0;
      let cineBase = F4 + 12;
      if (tone <= -2) cineBase -= 12;
      if (tone >= 2) cineBase += 12;
      if (space <= -2) cineBase -= 12; // intimate: close and low
      let voices = cineN === 1 ? [root + 2] : cineN === 2 ? [root + 2, root + 4] : [root, root + 2, root + 4];
      if (space <= -2) voices = voices.slice(-2);
      if (space >= 2) voices = [root - 7, ...voices]; // vast: a low root under it
      const vel = 52 + 5 * clamp(energy, 0, 5);
      const play = (vs, at, len, v = vel) => vs.forEach((s) => {
        const n = { deg: s, ref: cineBase, lo: 36, hi: 100 };
        events.push({ ch: CINE_CH, ...n, note: noteIn(n, this.key), vel: clamp(v, 1, 127), at, len });
      });
      const chordStart = chordBars ? k % chordBars === 0 : k % 4 === 0;
      const style = info.cineStyle ?? 'pad';
      const slow = ['break', 'strip', 'intro'].includes(section) && cineN >= 2 && this.cur;
      if (slow && style === 'pad') {
        // the theme, slowed to half notes, on top of the chord
        play(voices.slice(0, -1), 0, 90);
        const t = this.cur.steps;
        for (let j = 0; j < 2; j++) play([t[(this.heard * 2 + j) % t.length] + root + 2], j * 48, 44, vel + 6);
      } else if (style === 'stab') {
        // short chords on the offbeats; longer and softer in a breakdown
        const row = STABS[clamp(cineN, 1, 4) - 1];
        const len = section === 'break' ? 30 : Math.round(12 * gate);
        for (const st of row[this.stab % row.length]) play(voices, st * PULSES, len, vel + (st % 4 === 2 ? 6 : 0));
      } else if (style === 'pulse') {
        // the chord chopped: 16ths when there is a lot of it, else 8ths
        const rate = cineN >= 3 && section !== 'break' ? 1 : 2;
        for (let st = 0; st < BAR; st += rate) play(voices, st * PULSES, Math.round(rate * PULSES * 0.6), vel - 8 + (st % 4 === 0 ? 10 : st % 2 === 0 ? 4 : 0));
      } else if (cineN <= 2) {
        if (chordStart) play(voices, 0, (chordBars || 4) * 96 - 6);
      } else if (cineN === 3) {
        play(voices, 0, 90);
      } else {
        play(voices, 0, 44);
        play(voices.slice(-2), 48, 44, vel - 6);
      }
    }

    // --- bass: the root of the same chord ---
    const bassN = info.plays.bass ?? 0;
    if (this.bassOn && bassN > 0 && rollBars !== 1) {
      const level = this.bassLevelFor(info);
      if (!this.bassPat || level !== this.bassLevel || sectionStart) {
        this.bassPat = this.makeBass(level);
        if (level !== this.bassLevel && this.bassLevel >= 0) notes.push(`bass ${['holds', 'half time', 'offbeat', 'rolls', 'drives'][level]}`);
        this.bassLevel = level;
      } else if (k > 0 && k % (info.every * 2) === 0) this.varyBass(level);
      const bassBase = F2 + 12 * this.bassRegister;
      const bassVel = 88 + 4 * clamp(energy, 0, 5);
      const bass = (step, at, lenSteps, accent = 0) =>
        events.push({
          ch: BASS_CH,
          deg: step,
          ref: bassBase,
          lo: 24,
          hi: 64,
          note: noteIn({ deg: step, ref: bassBase, lo: 24, hi: 64 }, this.key),
          vel: clamp(bassVel + accent, 1, 127),
          at: at * PULSES,
          len: lenSteps <= 1 ? PULSES - 2 : Math.max(2, Math.round(lenSteps * PULSES * 0.9) - 1),
        });
      if (rollBars <= 4) {
        // the pump into the drop: eighths, then sixteenths, then the silent bar
        const every = rollBars <= 2 ? 1 : 2;
        for (let st = 0; st < BAR; st += every) bass(root, st, every, -8 + st);
      } else {
        // the next chord's root, a sixteenth early, when the chord changes
        const nextK = k + 1;
        const changes = chordBars > 0 && nextK < info.len && nextK % chordBars === 0;
        const next = changes ? this.prog[Math.floor(nextK / chordBars) % this.prog.length] : null;
        const nextRoot = next === null ? root : next > 3 ? next - 7 : next;
        const pat = this.bassPat.map((n) => n.slice());
        if (nextRoot !== root && this.bassLevel >= 2) {
          const last = pat[pat.length - 1];
          if (last[0] >= BAR - 1) last[2] = nextRoot - root;
          else if (last[0] + last[1] >= BAR) {
            last[1] = BAR - 1 - last[0];
            pat.push([BAR - 1, 1, nextRoot - root]);
          } else last[2] = nextRoot - root;
        }
        for (const [st, len, deg] of pat) bass(root + deg, st, len, st % 4 === 2 ? 8 : st === 0 ? 6 : 0);
      }
    }

    this.step += BAR;
    this.heard += 1;
    return { events, note: notes.length ? `melody: ${notes.join(', ')}` : '' };
  }
}
