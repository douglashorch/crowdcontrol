// The Scaler player: plays Scaler's own patterns, with their own rhythm, as
// live MIDI notes on the lead, cine and bass channels (the same notes path as
// the melody player: no Polymath, no clips, nothing stored in the set).
// Steer "scaler on" / "scaler off". Pure logic: bar() returns one bar of
// events like melody.js does; the conductor plays them on Live's clock and in
// Live's key at the moment each note sounds.
//
// Where the notes come from: sets/scaler-bank.json (tools/scaler_bank.py).
//   lead  WRITTEN on the chords (leadwriter.js: pluck, slow or hook), a 4-bar
//         phrase that follows the bass's chord each bar. "scaler lead" plays a
//         sparse Scaler Motif or Theme instead (every 8 bars its answer).
//         "hold lead" keeps the lead through new grooves; "keep lead" saves
//         it (sets/kept-leads.json, numbered); "lead 3" brings kept lead 3 back.
//   bass  a Scaler bass line, as busy as the genre asks (how many bass
//         sequencers it would play: 1 = sparse ... 3+ = busy)
//   cine  on each bar, a chord on the bass line's note (so the two agree):
//         held as a pad, or played in a Scaler chord rhythm (stab) or a Scaler
//         arpeggio (pulse), as the genre's cine style says
// How much plays follows the genre (info.plays): 0 = that part rests.
// A new groove brings new patterns; "new lead" a new lead on the next
// 4-bar line. The bar before a drop the lead rests (it holds its breath).
//
// Device mode ("device lead", "crowd melody on"): nothing plays as live notes;
// the three parts are written into the Crowd Melody devices on the lead, cine
// and bass tracks instead (devices/Crowd Melody.amxd): one 4-bar grid each, on
// the same 4 chords (the bass line's notes), clocked by one Chronology lane.
// He edits and keeps them there. "new song" writes all three again.
//
// When a new melody comes in: "new melody" waits for the top of the devices'
// 4-bar loop (bars 1, 5, 9 ... of Live's transport: the devices' step counter
// starts with Live), so a whole new phrase starts on its first note, never in
// the middle (his ask 2026-12-04). A new groove still brings one at once.
//
// EVOLVE (his ask 2026-12-04, "take a solid melody and evolve it into other
// things, slowly, endlessly"): while it is on, the lead never stands still.
// A new tune is written on the same 4 chords, and at the top of every 8 bars
// EVOLVE_NOTES of the lead grid's 32 columns become that tune's (a note
// added, one taken away, one moved); in between it repeats as it is, so the
// ear keeps the tune. (Until 2026-12-22 a few changed every bar and a whole
// new tune was there after 16 bars: "we want to evolve the melody over
// time".) Then the next tune, and so on.
// The cine turns with it (the same kind of cine part, written around the
// tune the lead is heading for). The chords and bass stay, so it always
// fits; NEW MELODY is the way to new chords.

export const LEAD_CH = 13;
export const CINE_CH = 14;
export const BASS_CH = 11;
// EVOLVE's ending (his ask 2026-12-10): after this many bars on one melody
// (about 3 minutes at 128 BPM) lead and cine thin out over FADE bars (the
// shared Trigger, bridge/crowd-trigger.js) and a new melody comes in.
export const EVOLVE_BARS = 96;
export const EVOLVE_EVERY = 8; // bars between two small changes
export const EVOLVE_NOTES = 2; // columns that change each time
export const EVOLVE_FADE_BARS = 8;
export const EVOLVE_FADE_TO = 0.3;
const BAR = 96; // pulses per bar (24 per beat)
const REG = {
  lead: { ref: 53, lo: 45, hi: 81 }, // an octave under the melody player's lead
  cine: { ref: 65, lo: 48, hi: 84 },
  bass: { ref: 41, lo: 28, hi: 55 },
};

import { writeLead, stepOf, leadGrid, LEAD_GATE } from './leadwriter.js';
import { writeCine, chooseKind } from './cinewriter.js';
import { writeBass, chooseBassStyle } from './basswriter.js';
import { writeAcid } from './acidwriter.js';
import { writeKeys, writeAmbience, writeEffect, ambiencePlays, effectPlays, isFull, clearOf } from './keyswriter.js';
import { columns, RHYTHMS } from './melodylanes.js';
import { melodyHash } from './favorites.js';
import { laneHits } from './polyplayer.js';
import { toneOf, toneGrid, turnAt, sceneAt, plays as mayPlay, up, down } from './tone.js';
import { moodsOf, moodGrid, heldChord, turnBars, move, CALM } from './moods.js';
import { LANE_LETTERS } from '../shared/live.js';

// The bass device follows the kick's floor lane (his ruling 2026-12-11).
export const KICK_LANE = LANE_LETTERS.kick[0]; // Z
export const KICK_CLOCK = KICK_LANE.charCodeAt(0) - 64; // 26
// an 8th-note grid with notes only on the beats (even columns)
export const onBeat = (masks) => masks.every((m, i) => i % 2 === 0 || !m);
// its beats as 16 quarter-note columns (the device takes 32: the rest empty)
export const quarters = (masks) => [...masks.filter((_, i) => i % 2 === 0), ...new Array(masks.length - Math.ceil(masks.length / 2)).fill(0)];

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// Notes { col, deg } (deg = scale step) as a device grid: 32 columns, each a
// 12-bit number (bit 0 = row 1). The lowest note's octave becomes row 1's;
// notes above row 12 fold down an octave.
export function gridOf(hits) {
  const masks = new Array(32).fill(0);
  if (!hits.length) return masks;
  const base = 7 * Math.floor(Math.min(...hits.map((h) => h.deg)) / 7);
  for (const { col, deg } of hits) {
    let r = deg - base;
    while (r >= 12) r -= 7;
    if (col >= 0 && col < 32) masks[col] |= 1 << r;
  }
  return masks;
}
const mod7 = (s) => ((s % 7) + 7) % 7;

export class ScalerPlayer {
  constructor({ bank = null, rng = Math.random } = {}) {
    this.bank = bank;
    this.rng = rng;
    this.on = false;
    this.n = 0; // bars played since the patterns were chosen
    this.songs = 0; // whole new melodies so far (the shared Trigger grows each one in)
    this.sinceSong = 0; // bars since the last whole new melody (or since EVOLVE went on)
    this.lead = null; // { fam, tune: index into fam.tunes, from }
    this.bass = null; // { pat, from }
    this.cine = null; // { style, pat }
    this.renewing = false;
    this.source = 'written'; // the lead: 'written' on the chords, or 'scaler' (Scaler's own tunes)
    this.written = null; // { style, bars, from, name }
    this.hold = false; // true: the lead stays through new grooves and "new melody"
    this.kept = []; // leads he kept: { name, style, bars }
    this.store = null; // { save(kept) } from the bridge
    this.leadTo = 'notes'; // 'notes': live MIDI notes; 'device': all three parts written into the Crowd Melody devices
    this.gridDue = false; // write all three devices' grids on the next bar
    this.leadDue = false; // only the lead changed: write the lead device's grid
    this.newParts = false; // "new song": new bass and cine patterns and a new lead at the top of the next 4-bar loop
    this.lane = null; // the Chronology lane that clocks the devices
    this.sentClock = null; // the clock letter (1 = A) the lead and cine devices were last given
    this.bassClock = null; // the bass device's letter: KICK_CLOCK (Z) when it follows the kick
    this.drifting = new Set(); // letters of the lanes that run over the bar line (drift.js)
    this.liveKnobs = null; // the drum lanes as Live holds them (read about once a second)
    this.lastKnobs = {}; // the drum lanes as the drummer sends them (the last bar)
    this.lastBar = null; // Live's bar of the last bar() (for when a new melody comes in)
    this.evolve = false; // EVOLVE: the lead turns into a new tune, a few notes a bar, endlessly
    this.morph = null; // the change under way: { lead, cine, cineGate, written, bars, left }
    this.morphs = 0; // changes finished since EVOLVE went on
    this.evolveRest = 0; // EVOLVE waits until bar n (a new tune is heard whole once first)
    this.tone = 0; // Darker / Brighter on the grids, -2..2 (tone.js)
    this.moods = CALM; // Intensity, Space, Motion and Grit on the grids (moods.js)
    this.own = false; // the melodies have their own Chronology (melodylanes.js)
    this.has = { acid: false, sub: false, keys: false, amb: false, fx: false, muted: [] }; // the Crowd Melody devices in the set by Part; muted = parts whose track he muted
    this.turn = 'both'; // whose turn it is: lead, cine, both or none
    this.turnFrom = 0; // the bar (n) the turns count from: a new melody starts with the lead
    this.now = null; // the melody as written (the devices get it through dress()): { lead, bass, cine, gates, roots, clock }
    // LIKE / DISLIKE / FAVORITE (favorites.js, his ask 2026-12-10)
    this.favorites = null; // the bank (the bridge loads it)
    this.favDue = null; // a favorite waiting for the top of the 4-bar loop
    this.rootsFrom = null; // a favorite's chords (instead of the Scaler line's)
    this.tagsFrom = null; // a favorite's tags
    this.recalled = false; // the grids due now are a favorite: write them as they are
    this.rejected = 0; // new melodies thrown away (banned or disliked styles)
    this.songInfo = {}; // the bar info of the last new song (to write again)
  }

  // What plays now, as one melody (for LIKE and DISLIKE): null before the
  // devices hold all three parts.
  snapshot() {
    const now = this.now;
    if (!now?.bass || !now.cine) return null;
    const parts = {
      lead: { masks: [...(now.lead ?? new Array(32).fill(0))], gate: now.gates?.lead ?? null, name: this.written?.name ?? '' },
      bass: { masks: [...now.bass], gate: now.gates?.bass ?? null, name: this.bass?.written?.name ?? '' },
      cine: { masks: [...now.cine], gate: now.gates?.cine ?? null, name: this.cine?.written?.name ?? '', kind: this.cine?.written?.kind },
    };
    return { hash: melodyHash(parts), roots: [...now.roots], parts, tags: this.tags(), written: this.written ? { style: this.written.style, bars: this.written.bars } : null, bassStyle: this.bass?.style ?? null };
  }

  // What wrote the parts that play: "lead:call", "bass:offbeat", "cine:pad", "chords:<Scaler line>".
  tags() {
    const lead = this.written?.style && this.written.style !== 'liked' ? [`lead:${this.written.style}`] : [];
    if (this.tagsFrom) return [...lead, ...this.tagsFrom.filter((t) => !t.startsWith('lead:'))];
    return [
      ...lead,
      this.bass?.style && `bass:${this.bass.style}`,
      this.cine?.written?.kind && `cine:${this.cine.written.kind}`,
      this.bass?.pat?.name && `chords:${this.bass.pat.name}`,
    ].filter(Boolean);
  }

  // LIKE: the melody that plays goes into the bank. extra = { genre }.
  like(extra = {}) {
    if (!this.favorites) return { added: false, fav: null };
    return this.favorites.like(this.snapshot(), extra);
  }

  // DISLIKE: the melody that plays is banned, and a new one comes in at the
  // top of the next 4-bar loop.
  dislike() {
    if (!this.favorites) return { removed: null };
    const r = this.favorites.dislike(this.snapshot());
    this.favDue = null;
    this.newSong();
    return r;
  }

  // FAVORITE: the bank's next melody, at the top of the next 4-bar loop.
  playFavorite() {
    const fav = this.favorites?.next() ?? null;
    if (fav) {
      this.favDue = fav;
      this.newParts = false;
    }
    return fav;
  }

  // Put favorite `f` into the player (its grids are written as they are).
  recall(f) {
    this.morph = null;
    this.evolveRest = this.n + 4;
    this.rootsFrom = [...f.roots];
    this.tagsFrom = f.tags ?? [];
    this.source = 'written';
    this.written = { ...(f.written ?? { style: 'liked', bars: [[], [], [], []] }), masks: [...f.parts.lead.masks], gate: f.parts.lead.gate, name: `favorite ${f.id}`, from: this.n };
    this.bass = { ...(this.bass ?? {}), from: this.n, style: f.bassStyle ?? this.bass?.style, written: { masks: [...f.parts.bass.masks], gate: f.parts.bass.gate, name: f.parts.bass.name } };
    this.cine = { ...(this.cine ?? {}), written: { masks: [...f.parts.cine.masks], gate: f.parts.cine.gate, name: f.parts.cine.name, kind: f.parts.cine.kind } };
    this.recalled = true;
    this.gridDue = true;
    this.songs++;
    this.sinceSong = 0;
  }

  // The bar a waiting new melody comes in (the next top of the 4-bar loop).
  newAt() {
    if ((!this.newParts && !this.favDue) || this.lastBar === null) return null;
    let b = this.lastBar + 1;
    while ((b - 1) % 4 !== 0) b += 1;
    return b;
  }

  get ready() {
    return !!this.bank && ['lead', 'bass', 'stab', 'arp'].every((p) => this.bank[p]?.length);
  }

  renew() {
    this.renewing = true;
  }

  reset() {
    this.lead = this.bass = this.cine = null;
    if (!this.hold) this.written = null;
    this.renewing = false;
  }

  newWritten(info) {
    const w = writeLead(this.rng, { leadStyle: info.leadStyle, tone: info.tone ?? 0 });
    this.written = { ...w, from: this.n, name: `new ${w.style}` };
    this.leadDue = true;
    return `lead written: ${w.style}`;
  }

  // Keep the lead that plays now; returns its number (1, 2, ...).
  keepLead() {
    if (!this.written) return 0;
    const k = { name: `lead ${this.kept.length + 1}`, style: this.written.style, bars: this.written.bars };
    this.kept.push(k);
    this.written.name = k.name;
    this.store?.save(this.kept);
    return this.kept.length;
  }

  // Bring kept lead `i` (from 1) back, and hold it.
  recallLead(i) {
    const k = this.kept[i - 1];
    if (!k) return false;
    this.written = { style: k.style, bars: k.bars, from: this.n, name: k.name };
    this.source = 'written';
    this.hold = true;
    this.leadDue = true;
    return true;
  }

  chooseLead(tone) {
    const fams = this.bank.lead;
    const dark = (f) => f.tunes[0].dark;
    const pool = tone < 0 ? fams.filter((f) => dark(f) > 0) : tone > 0 ? fams.filter((f) => dark(f) === 0) : fams;
    let fam = pick(pool.length ? pool : fams, this.rng);
    if (fam === this.lead?.fam && fams.length > 1) fam = fams[(fams.indexOf(fam) + 1) % fams.length];
    return { fam, tune: 0, from: this.n };
  }

  // The Scaler bass line gives the chords (its note at the start of each
  // bar). As live notes it plays as written (as busy as the genre asks); in
  // the Crowd Melody device the bass writer (basswriter.js) plays a simple
  // bass part on those chords instead, in `style`.
  chooseBass(plays, leadStyle) {
    const max = plays <= 1 ? 4 : plays === 2 ? 8 : 99;
    const min = plays >= 3 ? 6 : 0;
    const pool = this.bank.bass.filter((b) => b.perBar <= max && b.perBar >= min);
    return { pat: pick(pool.length ? pool : this.bank.bass, this.rng), from: this.n, style: chooseBassStyle(this.rng, { plays, leadStyle }) };
  }

  chooseCine(style, room = 0) {
    const s = style === 'stab' ? 'stab' : style === 'pulse' ? 'arp' : 'pad';
    // kind: what the cine writer (cinewriter.js) writes into the device
    return { style: s, pat: s === 'pad' ? null : pick(this.bank[s], this.rng), kind: chooseKind(this.rng, style, room) };
  }

  // The notes of pattern `pat` that start in its bar `b` (looped), as events.
  notesOf(pat, b, ch, reg, shift = 0, vel = 0) {
    const lo = b * BAR;
    return pat.notes
      .filter(([s]) => s >= lo && s < lo + BAR)
      .map(([s, len, step, v]) => ({ ch, deg: step + shift, ...reg, at: s - lo, len, vel: Math.max(1, Math.min(127, v + vel)) }));
  }

  // The bass line's note at the start of its bar b: the root for the cine.
  rootAt(pat, b) {
    const lo = b * BAR;
    const inBar = pat.notes.filter(([s]) => s >= lo && s < lo + BAR);
    if (!inBar.length) return this.lastRoot ?? 0;
    const first = Math.min(...inBar.map(([s]) => s));
    const at = inBar.filter(([s]) => s - first < 12); // notes in the bar's first 8th
    return mod7(Math.min(...at.map(([, , st]) => st)));
  }

  // A lane counts only if it runs in Live too: a Selfie recall (or his hand)
  // can stop a lane without the drummer knowing (his report 2026-12-11: the
  // Crowd Melody stopped on a Selfie preset, its lane Q gone quiet).
  lanesNow(knobs) {
    const want = laneHits(knobs);
    const steady = (hits) => Object.fromEntries(Object.entries(hits).map(([l, h]) => [l, this.drifting.has(l) ? 0 : h])); // a drifting lane (drift.js) is no clock for a melody
    if (!this.liveKnobs) return steady(want);
    const live = steady(laneHits(this.liveKnobs));
    const out = { ...live }; // a lane only Live knows about counts as Live has it
    for (const [l, h] of Object.entries(want)) out[l] = Math.min(h, live[l] ?? 0); // muted or silent in Live: 0
    return out;
  }

  // The lane for the device's clock: the running one closest to 8 hits a bar
  // (one grid column = an 8th note), as a letter.
  // All three devices share it, and keep it while it still runs (the drummer
  // changes lanes; devices on different lanes would drift apart).
  deviceClock(knobs) {
    const all = this.lanesNow(knobs);
    if (this.lane && (all[this.lane] ?? 0) >= 2) return this.lane;
    const hits = Object.entries(all).filter(([, h]) => h >= 2);
    if (!hits.length) return null;
    return (this.lane = hits.reduce((a, b) => (Math.abs(Math.log(b[1] / 8)) < Math.abs(Math.log(a[1] / 8)) ? b : a))[0]);
  }

  // The bass device's message for its 8th-note grid (32 columns): on the
  // kick lane Z as 16 quarter notes when Z plays four a bar and the line sits
  // on the beats (his ruling 2026-12-11: "lock bass to Z"); else on the lead
  // and cine's lane, as it is.
  bassOut(masks, gate, clock, knobs = this.lastKnobs) {
    const kick = this.lanesNow(knobs)[KICK_LANE] ?? 0;
    if (Math.abs(kick - 4) < 0.01 && onBeat(masks)) {
      this.bassClock = KICK_CLOCK;
      return { part: 'bass', masks: quarters(masks), gate: Math.max(10, Math.round(gate / 2)), steps: 16, clock: KICK_CLOCK };
    }
    this.bassClock = clock;
    return { part: 'bass', masks, gate, steps: 32, clock };
  }

  // KEYS is in the set: saw, acid and keys play in scenes (tone.js), the cine is only pads.
  get full() {
    return this.own && !!this.has.keys;
  }

  // One part in the room's five moods. rests = the other melody's turn.
  // Bigger puts a held chord of the cine under the lead; Smaller lets not
  // even a pad play there.
  paint(part) {
    if (part === 'cine' && this.full) return this.paintPads();
    const kind = this.cine?.written?.kind;
    const grid = { masks: this.now[part] ?? new Array(32).fill(0), gate: this.now.gates?.[part] ?? null };
    const under = part === 'cine' && (this.turn === 'lead' || this.turn === 'acid');
    // on its own clock Looser is the lane's rhythm, not notes pushed off the beat
    const moods = this.own && this.moods.motion > 0 ? { ...this.moods, motion: 0, key: `${this.moods.energy},${this.moods.space},0,${this.moods.grit}` } : this.moods;
    const held = under && this.moods.space === 2 && kind !== 'pad';
    const g = held ? heldChord(this.now.roots) : moodGrid(part, toneGrid(part, grid, this.tone), moods, { roots: this.now.roots, held: kind === 'pad' });
    return { ...g, rests: !held && (!mayPlay(part, this.turn, kind) || (under && this.moods.space < 0)) };
  }

  // One part as its device gets it now: the written grid in the room's tone,
  // or an empty one when it is the other melody's turn (tone.js).
  dress(part, knobs = this.lastKnobs) {
    const { clock } = this.now;
    const g = this.paint(part);
    if (part === 'bass') return this.bassOut(g.masks, g.gate, clock, knobs);
    return { part, masks: g.rests ? new Array(32).fill(0) : [...g.masks], ...(g.gate ? { gate: g.gate } : {}), steps: 32, clock };
  }

  // The three parts as music (32 eighths each, in the room's tone; empty when
  // it is the other melody's turn), for melodyclock.js, or null.
  music() {
    if (!this.now?.bass || !this.now.cine) return null;
    const out = {};
    for (const part of ['lead', 'bass', 'cine']) {
      const g = this.paint(part);
      if (part === 'lead' && this.full) g.rests = !this.turn.split('+').includes('lead');
      out[part] = { rest: !!g.rests, masks: g.rests ? new Array(32).fill(0) : [...g.masks], shape: [...g.masks], gate: g.gate };
    }
    return out;
  }

  // The pads beside keys, saw and acid: one held chord every second bar, and
  // they leave when two voices play. Bigger: every bar, always there. Smaller:
  // one chord in 4 bars, only when the voices rest. A breakdown keeps them.
  paintPads() {
    const { space } = this.moods;
    const written = this.cine?.written?.kind === 'pad' ? this.now.cine : heldChord(this.now.roots).masks;
    const every = space >= 1 ? 1 : space < 0 ? 4 : 2;
    const grid = toneGrid('cine', { masks: written, gate: null }, this.tone);
    const masks = grid.masks.map((m, c) => (c % 8 === 0 && (c / 8) % every === 0 ? m : 0));
    const two = this.turn.includes('+');
    return { masks, gate: space < 0 ? 380 : 95 * 8, rests: !this.breaking && space < 1 && (space < 0 ? this.turn !== 'none' : two) };
  }

  // The keys in the room's tone and moods; never on a note of the saw.
  paintKeys(lead) {
    const k = this.now.keys;
    const { energy, motion } = this.moods;
    let { masks } = k;
    if (motion < 0) masks = moodGrid('keys', { masks }, { ...CALM, motion, key: 'tighter' }, { roots: this.now.roots }).masks;
    if (energy < 0 || this.tone < 0) masks = masks.map((m, c) => (masks.slice(c - (c % 8), c).filter(Boolean).length < (energy === -2 || this.tone === -2 ? 1 : 2) ? m : 0)); // Softer, Darker: fewer
    if (this.tone > 0) masks = masks.map((m, c) => (c >= 16 || this.tone > 1 ? up(m) : m));
    return moodGrid('keys', { masks: clearOf(masks, lead), gate: k.gate }, { ...this.moods, energy: 0, motion: 0, key: 'length' });
  }

  // The acid riff in the room's tone and moods: { masks (32 sixteenths), gate }.
  paintAcid() {
    const { energy, space, motion, grit } = this.moods;
    let masks = [...(this.now.acid ?? new Array(32).fill(0))];
    if (motion < 0) masks = masks.map((_, c) => masks[c % 16]); // Tighter: one bar again and again
    if (energy < 0) masks = masks.map((m, c) => (c % (energy === -1 ? 4 : 8) === 1 || (energy === -2 && c % 2) ? 0 : m)); // Softer: the weak 16ths go
    if (energy > 0) masks = masks.map((m, c) => m || ((c % 4 === 2 || (energy > 1 && c % 4 === 1)) && c ? masks[c - 1] : 0)); // Harder: notes struck again
    if (this.tone < 0) masks = masks.map(down);
    if (this.tone > 0) masks = masks.map((m, c) => (c >= 16 || this.tone > 1 ? up(m) : m));
    const k = { [-2]: 0.6, [-1]: 0.8, 0: 1, 1: 1.4, 2: 1.9 }[space] * { [-2]: 1.4, [-1]: 1.2, 0: 1, 1: 0.8, 2: 0.6 }[grit];
    return { masks, gate: Math.round((this.now.acidGate ?? 60) * k) };
  }

  // Every part as the pulse it chose plays it (melodylanes.js): { part: { cols, gate, res } }.
  // lanes = the MelodyLanes: late = the bass between the beats this bar.
  // bar = Live's bar (the ambience and the effects count from it).
  ownMusic({ late = false, now = {}, at = {} } = {}, bar = 1) {
    const music = this.music();
    if (!music) return null;
    const four = (bar) => (((bar - 1) % 4) + 4) % 4;
    const out = {};
    const add = (part, masks, gate, rest = false, how = {}) => (out[part] = { gate, masks, rest, cols: (bar, hits) => columns(part, masks.slice(four(bar) * 8, four(bar) * 8 + 8), hits, how) });
    // a resting part keeps its notes (shape) and says so (rest)
    add('bass', music.bass.shape, music.bass.gate, music.bass.rest, { late });
    add('lead', music.lead.shape, music.lead.gate, music.lead.rest);
    // held chords: two a bar, or one when Bigger; each lasts to the next one
    const held = this.full ? [0] : this.cine?.written?.kind !== 'pad' ? null : this.moods.space >= 1 ? [0] : [0, 16];
    const hold = held && this.moods.space >= 0 ? (95 * 8) / held.length : 0;
    add('cine', music.cine.shape, Math.max(music.cine.gate ?? 0, hold), music.cine.rest, { held });
    if (this.has.sub) {
      // the sub under it: the lowest note of each half bar, held
      const sub = new Array(32).fill(0);
      for (let c = 0; c < 32; c += 4) {
        const m = down(music.bass.masks.slice(c, c + 4).find(Boolean) ?? 0);
        sub[c] = m & -m;
      }
      add('sub', sub, 350, false, { late });
    }
    const voices = this.turn.split('+');
    let keys = null;
    // the 1/32s of a bar where a part sounds, on the pulse it has now
    const strikes = (part, b) => {
      const hits = RHYTHMS[now[at[part]]]?.hits ?? RHYTHMS.eighths.hits;
      return new Set(out[part].cols(b, hits).flatMap((m, i) => (m ? [hits[i]] : [])));
    };
    if (this.full) {
      if (!this.now.keys) this.now.keys = writeKeys(this.rng, { roots: this.now.roots, leadMasks: this.now.lead });
      keys = this.paintKeys(music.lead.shape);
      add('keys', keys.masks, keys.gate, !voices.includes('keys'));
      if (voices.includes('lead') && voices.includes('keys') && !isFull(music.lead.shape)) {
        // a broken pulse can shift a note onto the saw's: the saw has it
        const { cols } = out.keys;
        out.keys.cols = (b, hits) => {
          const saw = strikes('lead', b);
          const mine = cols(b, hits);
          const kept = mine.map((m, i) => (saw.has(hits[i]) ? 0 : m));
          return kept.some(Boolean) ? kept : mine;
        };
      }
    }
    if (this.own && this.has.amb) {
      this.now.amb ??= writeAmbience(this.rng, { roots: this.now.roots });
      add('amb', this.now.amb.masks, this.now.amb.gate, !ambiencePlays(bar, this.moods), { held: [0] });
    }
    if (this.own && this.has.fx) {
      this.now.fx ??= writeEffect(this.rng);
      add('fx', this.now.fx.masks, this.now.fx.gate, !effectPlays(bar, this.moods), { held: [0] });
    }
    if (this.has.acid) {
      const { masks, gate } = this.paintAcid();
      const rests = this.full ? !voices.includes('acid') : !mayPlay('acid', this.turn);
      // beside another voice the acid rests where that one strikes (never on the downbeat)
      const other = !this.full || rests ? null : voices.includes('lead') ? 'lead' : voices.includes('keys') ? 'keys' : null;
      out.acid = {
        gate,
        rest: rests,
        res: 16,
        masks,
        cols: (bar, hits) => {
          const b = four(bar);
          const by = ((this.now.roots[b] % 7) + 7) % 7; // the riff moves with the chord
          const riff = masks.slice((b % 2) * 16, (b % 2) * 16 + 16).map((m) => move(m, by > 3 ? by - 7 : by));
          const cols = columns('acid', riff, hits);
          const theirs = other ? strikes(other, bar) : null;
          return theirs ? cols.map((m, i) => (hits[i] && theirs.has(hits[i]) ? 0 : m)) : cols;
        },
      };
    }
    return out;
  }

  // Between grid writes: if a device's clock lane stopped (in Live or in
  // the drummer's plan), the messages that move it to a lane that runs, else
  // []. { part, clock } moves only the letter; the bass, which changes its
  // grid too when it goes onto or off the kick lane, gets its whole grid.
  clockCheck(knobs = this.lastKnobs) {
    if (!this.on || !this.ready || this.leadTo !== 'device') return []; // (after a restart the devices' letter is unknown: send it once)
    const out = [];
    const lane = this.deviceClock(knobs);
    const clock = lane ? lane.charCodeAt(0) - 64 : null;
    if (clock && clock !== this.sentClock) {
      this.sentClock = clock;
      if (this.now) this.now.clock = clock;
      out.push({ part: 'lead', clock }, { part: 'cine', clock });
      if (!this.now?.bass) out.push({ part: 'bass', clock }); // its grid is not known yet: only the letter
    }
    if (this.now?.bass && this.sentClock) {
      const was = this.bassClock;
      const b = this.dress('bass', knobs);
      if (b.clock !== was) out.push(b);
    }
    return out;
  }

  // The 4 chord roots of the devices' phrase: the bass line's note at the
  // start of its bars 1-4 (a shorter line repeats).
  deviceRoots() {
    if (this.rootsFrom) return [...this.rootsFrom];
    const bp = this.bass.pat;
    return [0, 1, 2, 3].map((j) => this.rootAt(bp, j % bp.bars));
  }

  // Pattern notes [start, len, step, vel] over 4 bars (a shorter pattern
  // repeats) as one grid of 32 eighths. shift(j) moves bar j's steps (the
  // chord root for chord-relative patterns). chords: keep every note of a
  // column (a chord); else only the column's first note (a line).
  patGrid(pat, shift = () => 0, chords = false) {
    const hits = [];
    for (let j = 0; j < 4; j++) {
      const lo = (j % pat.bars) * BAR;
      const first = new Map();
      for (const [s, , step] of pat.notes.filter(([s]) => s >= lo && s < lo + BAR).sort((a, b) => a[0] - b[0])) {
        const col = j * 8 + Math.min(7, Math.floor((s - lo) / 12));
        if (!chords && first.has(col) && first.get(col) !== s) continue;
        first.set(col, first.get(col) ?? s);
        hits.push({ col, deg: step + shift(j) });
      }
    }
    return gridOf(hits);
  }

  // The three parts' grids as they are written now: [{ part, masks, gate }].
  writeGrids() {
    const roots = this.deviceRoots();
    const out = [];
    const w = this.source === 'written' ? this.written : null;
    const lead = w ? w.masks ?? leadGrid(w, roots) : null;
    if (lead) out.push({ part: 'lead', masks: lead, gate: w.gate ?? LEAD_GATE[w.style] });
    // the bass: a simple part on the same chords (basswriter.js), once per new song
    const bs = this.bass;
    if (!bs.written) bs.written = writeBass(this.rng, { roots, style: bs.style ?? 'half' });
    out.push({ part: 'bass', masks: bs.written.masks ?? gridOf(bs.written.hits), gate: bs.written.gate });
    // the cine: written once per new song on the same chords, around the lead
    // (cinewriter.js); it keeps its part when only the lead changes
    const c = this.cine;
    if (!c.written) c.written = writeCine(this.rng, { kind: c.kind ?? 'pad', roots, leadMasks: lead });
    out.push({ part: 'cine', masks: c.written.masks ?? gridOf(c.written.hits), gate: c.written.gate });
    return { out, roots, lead };
  }

  // The three devices' grids: [{ part, masks, steps, clock }]. A whole new
  // song that the favorites bank turns down (banned, or styles he dislikes)
  // is written again, up to 6 times.
  deviceGrids(knobs, parts = ['lead', 'bass', 'cine']) {
    const lane = this.deviceClock(knobs);
    const clock = lane && Object.values(LANE_LETTERS).join('').includes(lane) ? lane.charCodeAt(0) - 64 : null;
    const whole = parts.length === 3 && !this.recalled;
    let g = this.writeGrids();
    for (let tries = 0; whole && this.favorites && tries < 6; tries++) {
      const byPart = Object.fromEntries(g.out.map((x) => [x.part, x]));
      const snap = { hash: melodyHash(byPart), parts: byPart, tags: this.tags() };
      if (this.favorites.accept(snap, this.rng)) break;
      this.rejected += 1;
      const info = this.songInfo ?? {};
      this.bass = this.chooseBass(info.plays?.bass ?? 2, info.leadStyle);
      this.cine = this.chooseCine(info.cineStyle, info.room);
      if (!this.hold || !this.written) this.newWritten(info);
      g = this.writeGrids();
    }
    this.recalled = false;
    const { out, roots, lead } = g;
    // what the devices hold now (EVOLVE changes it from here)
    const by = Object.fromEntries(out.map((x) => [x.part, x]));
    const keep = parts.length === 3 ? null : this.now;
    this.now = {
      lead: lead ? [...lead] : keep?.lead ?? null,
      bass: parts.includes('bass') ? [...by.bass.masks] : keep?.bass ?? [...by.bass.masks],
      cine: parts.includes('cine') ? [...by.cine.masks] : keep?.cine ?? [...by.cine.masks],
      gates: { lead: by.lead?.gate ?? keep?.gates?.lead ?? null, bass: parts.includes('bass') || !keep ? by.bass.gate : keep.gates.bass, cine: parts.includes('cine') || !keep ? by.cine.gate : keep.gates.cine },
      roots,
      clock,
      acid: keep?.acid ?? null,
      acidGate: keep?.acidGate ?? null,
      keys: this.has.keys && lead ? writeKeys(this.rng, { roots, leadMasks: lead }) : null, // around this lead
      amb: keep?.amb ?? null,
      fx: keep?.fx ?? null,
    };
    if (!this.now.acid) {
      const a = writeAcid(this.rng);
      [this.now.acid, this.now.acidGate] = [a.masks, a.gate];
    }
    if (clock) this.sentClock = clock;
    return out
      .filter((x) => parts.includes(x.part))
      .map((x) => (x.part === 'bass' ? this.bassOut(x.masks, x.gate, clock, knobs) : { ...x, steps: 32, clock }));
  }

  // "new song": new bass and cine patterns and a new lead, into the devices,
  // at the top of the next 4-bar loop.
  // With a bank of liked melodies, a liked one comes in instead some of the
  // time (favorites.newShare, his ask 2026-12-10); returns it, or null.
  newSong() {
    const fav = this.favorites?.pick(this.rng, this.snapshot()?.hash ?? null) ?? null;
    if (fav) {
      this.favDue = fav;
      this.newParts = false;
      return fav;
    }
    this.newParts = true;
    return null;
  }

  // EVOLVE's thin-out for the shared Trigger: 1 = none, down to
  // EVOLVE_FADE_TO over the last EVOLVE_FADE_BARS before a new melody.
  evolveFade() {
    if (!this.evolve || this.leadTo !== 'device') return 1;
    const k = this.sinceSong - (EVOLVE_BARS - EVOLVE_FADE_BARS - 1); // thinnest in the last bar before it
    if (k <= 0) return 1;
    return 1 - (1 - EVOLVE_FADE_TO) * Math.min(1, k / EVOLVE_FADE_BARS);
  }

  // EVOLVE on or off (no argument: flip it).
  setEvolve(on = !this.evolve) {
    if (on && !this.evolve) this.sinceSong = 0; // the 3 minutes count from now
    this.evolve = !!on;
    if (!this.evolve) this.morph = null;
    this.morphs = 0;
    this.evolveRest = 0;
    return this.evolve;
  }

  // One bar of EVOLVE: the grids that change this bar (or none).
  evolveBar(info) {
    const now = this.now;
    if (!now?.lead || this.source !== 'written') return [];
    if ((info.bar === undefined ? this.n : info.bar - 1) % EVOLVE_EVERY !== 0 || this.n < this.evolveRest) return []; // between two changes it repeats as it is
    if (!this.morph) {
      // where to go: a new tune on the same chords, sometimes in another style
      const w = writeLead(this.rng, { leadStyle: info.leadStyle, tone: info.tone ?? 0 });
      const lead = leadGrid(w, now.roots);
      const diff = lead.filter((m, i) => m !== now.lead[i]).length;
      if (!diff) return [];
      let cine = null;
      let cineGate = null;
      const kind = this.cine?.written?.kind;
      if (kind) {
        // the cine turns too: the same kind of part, around the tune the lead heads for
        const c = writeCine(this.rng, { kind, roots: now.roots, leadMasks: lead });
        cine = gridOf(c.hits);
        cineGate = c.gate;
        this.cine.written = c;
      }
      const acid = this.own && this.has.acid && now.acid ? writeAcid(this.rng).masks : null;
      const keys = this.full && now.keys ? writeKeys(this.rng, { roots: now.roots, leadMasks: lead }) : null; // the keys turn with the saw
      const most = Math.max(diff, keys ? keys.masks.filter((m, i) => m !== now.keys.masks[i]).length : 0, acid ? acid.filter((m, i) => m !== now.acid[i]).length : 0, cine ? cine.filter((m, i) => m !== now.cine[i]).length : 0);
      const bars = Math.ceil(most / EVOLVE_NOTES) * EVOLVE_EVERY;
      this.morph = { lead, cine, cineGate, acid, keys, written: w, bars, left: bars };
      this.evolveNote = `evolving the lead into a new ${w.style} over ${bars} bars${cine ? `, the cine into ${this.cine.written.name}` : ''}`;
    }
    const m = this.morph;
    const out = [];
    // a couple of the columns that still differ
    const step = (from, to) => {
      const left = from.map((x, i) => i).filter((i) => from[i] !== to[i]);
      const n = Math.min(EVOLVE_NOTES, left.length);
      for (let k = 0; k < n && left.length; k++) {
        const j = Math.floor(this.rng() * left.length) % left.length;
        from[left[j]] = to[left[j]];
        left.splice(j, 1);
      }
      return n > 0;
    };
    // past halfway the parts take the note length of where they are going
    const half = m.left <= m.bars / 2;
    if (step(now.lead, m.lead)) out.push({ part: 'lead', masks: [...now.lead], ...(half ? { gate: LEAD_GATE[m.written.style] } : {}) });
    if (m.cine && step(now.cine, m.cine)) out.push({ part: 'cine', masks: [...now.cine], ...(half ? { gate: m.cineGate } : {}) });
    if (m.acid) step(now.acid, m.acid);
    if (m.keys && now.keys) step(now.keys.masks, m.keys.masks);
    if (m.keys && now.keys && half) now.keys.gate = m.keys.gate;
    if (half && now.gates) {
      now.gates.lead = LEAD_GATE[m.written.style];
      if (m.cine) now.gates.cine = m.cineGate;
    }
    m.left -= EVOLVE_EVERY;
    if (m.left <= 0) {
      this.written = { ...m.written, from: this.n, name: `evolved ${m.written.style}` };
      this.morph = null;
      this.morphs += 1;
      this.evolveRest = this.n + 1; // the tune it arrived at plays 8 bars, whole
    }
    return out.map((g) => ({ ...g, steps: 32, clock: now.clock }));
  }

  // One bar. info = the performer's bar info ({ plays, tone, energy, cineStyle, fresh, k, rollBars, bar }),
  // knobs = the drum knobs (for the device's clock lane).
  bar(info = {}, knobs = {}) {
    this.lastKnobs = knobs;
    const events = [];
    const notes = [];
    if (!this.on || !this.ready) return { events, note: '' };
    const plays = info.plays ?? {};
    const tone = info.tone ?? 0;
    const toDevice = this.leadTo === 'device';
    if (info.bar !== undefined) this.sinceSong += 1;
    // EVOLVE's ending: after EVOLVE_BARS a new melody (at the top of the loop)
    if (toDevice && this.evolve && this.sinceSong >= EVOLVE_BARS && !this.newParts && !this.favDue) this.newSong();
    // a new melody waits for the top of the 4-bar loop (a new groove does not)
    const loopTop = info.bar === undefined || (info.bar - 1) % 4 === 0;
    if (info.bar !== undefined) this.lastBar = info.bar;
    if (info.fresh || !this.lead || (this.newParts && loopTop)) {
      this.morph = null; // a new song: EVOLVE starts again from it, after one whole loop
      this.evolveRest = 4;
      this.n = 0;
      this.songs++;
      this.sinceSong = 0;
      this.rootsFrom = this.tagsFrom = null; // a favorite's chords and tags end with it
      this.favDue = null;
      this.songInfo = info;
      this.lead = this.chooseLead(tone);
      this.bass = this.chooseBass(plays.bass ?? 2, info.leadStyle);
      this.cine = this.chooseCine(info.cineStyle, info.room);
      this.renewing = false;
      if (!this.hold || !this.written) notes.push(this.newWritten(info));
      else this.written.from = this.n;
      this.newParts = false;
      this.gridDue = true;
      notes.push(`bass ${this.bass.pat.name}${this.leadTo === 'device' ? ` (plays ${this.bass.style})` : ''}, cine ${this.leadTo === 'device' ? this.cine.kind : `${this.cine.style}${this.cine.pat ? ` ${this.cine.pat.name}` : ''}`}`);
    } else if (this.renewing && (info.k ?? this.n) % 4 === 0) {
      this.lead = this.chooseLead(tone);
      this.renewing = false;
      if (this.source === 'written') notes.push(this.newWritten(info));
      else notes.push(`new lead ${this.lead.fam.name}`);
    }
    // FAVORITE: a melody from the bank, at the top of the 4-bar loop
    if (toDevice && this.favDue && loopTop) {
      const f = this.favDue;
      this.favDue = null;
      this.recall(f);
      notes.push(`favorite ${f.id} back`);
    }
    const n = this.n;
    // the lead: its tune, and every 8 bars the next tune of the family
    const lt = this.lead;
    const since = n - lt.from;
    if (since > 0 && since % 8 === 0) {
      lt.tune = (lt.tune + 1) % Math.min(lt.fam.tunes.length, 3);
      notes.push(`lead: ${lt.fam.tunes[lt.tune].name}`);
    }
    const tune = lt.fam.tunes[lt.tune];
    const breath = info.rollBars === 1;
    // the bass, and the chord root it gives the cine and the written lead
    const bp = this.bass.pat;
    const bb = (n - this.bass.from) % bp.bars;
    const root = (this.lastRoot = this.rootAt(bp, bb));
    let melody = null;
    if (toDevice && (this.gridDue || this.leadDue)) {
      melody = this.deviceGrids(knobs, this.gridDue ? undefined : ['lead']);
      this.turnFrom = n; // a new lead is heard at once
      this.gridDue = this.leadDue = false;
      notes.push(`written into Crowd Melody: ${melody.map((g) => g.part).join(', ')}${melody.some((g) => g.part === 'bass') ? ` (${this.bass.written.name})` : ''}${melody.some((g) => g.part === 'cine') ? ` (cine: ${this.cine.written.name})` : ''}`);
    }
    this.evolveNote = '';
    if (toDevice && this.evolve && !melody) {
      melody = this.evolveBar(info);
      if (!melody.length) melody = null;
      if (this.evolveNote) notes.push(this.evolveNote);
    }
    if (toDevice) {
      // the room's tone, and lead and cine in turns: only what changes goes out.
      // A breakdown shows the parts its own way (band.js), so both stay there.
      const wrote = new Set((melody ?? []).map((g) => g.part));
      const t = toneOf(info.room);
      this.breaking = info.section === 'break';
      const voices = ['lead', 'acid', 'keys'].filter((p) => (p === 'lead' || this.has[p]) && !this.has.muted?.includes(p));
      const turn = this.full ? (this.breaking ? 'lead+keys' : sceneAt(n - this.turnFrom, t, turnBars(moodsOf(info.moods)), voices)) : this.breaking ? 'both' : turnAt(n - this.turnFrom, t, turnBars(moodsOf(info.moods)), this.own && this.has.acid);
      const was = [this.tone, this.turn, this.moods.key];
      this.moods = moodsOf(info.moods);
      [this.tone, this.turn] = [t, turn];
      if (this.now) {
        if (t !== was[0] || this.moods.key !== was[2]) for (const p of ['lead', 'bass', 'cine']) wrote.add(p);
        if (turn !== was[1]) for (const p of ['lead', 'cine']) wrote.add(p);
        if (!this.now.lead) wrote.delete('lead');
        melody = wrote.size ? [...wrote].map((p) => this.dress(p, knobs)) : null;
        if (t !== was[0]) notes.push(`tone ${t > 0 ? `+${t}` : t}`);
        if (turn !== was[1]) notes.push({ lead: "the lead's turn", cine: "the cine's turn", acid: "the acid's turn", both: 'lead and cine', none: 'bass and drums alone', keys: 'the keys alone' }[turn] ?? `together: ${turn}`);
      }
      this.n += 1;
      return { events, melody, note: notes.length ? `scaler: ${notes.join(', ')}` : '' };
    }
    if ((plays.lead ?? 0) > 0 && !breath) {
      if (this.source === 'written' && this.written) {
        const w = this.written;
        for (const x of w.bars[(n - w.from) % w.bars.length]) events.push({ ch: LEAD_CH, deg: stepOf(x, root), ...REG.lead, at: x.at, len: x.len, vel: x.vel });
      } else events.push(...this.notesOf(tune, since % tune.bars, LEAD_CH, REG.lead));
    }
    if ((plays.bass ?? 0) > 0) events.push(...this.notesOf(bp, bb, BASS_CH, REG.bass));
    // the cine: a chord on that root
    if ((plays.cine ?? 0) > 0) {
      const c = this.cine;
      if (c.style === 'pad') {
        for (const d of [0, 2, 4]) events.push({ ch: CINE_CH, deg: root + d, ...REG.cine, at: 0, len: BAR - 2, vel: 70 });
      } else {
        events.push(...this.notesOf(c.pat, n % c.pat.bars, CINE_CH, REG.cine, root));
      }
    }
    this.n += 1;
    return { events, melody, note: notes.length ? `scaler: ${notes.join(', ')}` : '' };
  }

  state() {
    return {
      on: this.on,
      ready: this.ready,
      lead: this.source === 'written' ? this.written && `${this.written.name} (${this.written.style})` : this.lead && this.lead.fam.tunes[this.lead.tune].name,
      hold: this.hold,
      leadTo: this.leadTo,
      turn: this.turn,
      evolve: this.evolve,
      evolving: this.morph ? { to: this.morph.written.style, bars: this.morph.bars, left: this.morph.left } : null,
      newAt: this.newAt(),
      kept: this.kept.length,
      bass: this.bass && (this.bass.written ? `${this.bass.pat.name} (${this.bass.written.name})` : this.bass.pat.name),
      cine: this.cine && (this.cine.written ? this.cine.written.name : this.cine.pat ? `${this.cine.style} ${this.cine.pat.name}` : this.cine.style),
      untilNew: this.evolve && this.leadTo === 'device' ? Math.max(0, EVOLVE_BARS - this.sinceSong) : null, // EVOLVE: bars to its new melody
      favorites: this.favorites && (() => {
        const snap = this.snapshot();
        const fav = snap && this.favorites.isLiked(snap.hash);
        return { newShare: this.favorites.newShare, liked: this.favorites.liked.length, banned: this.favorites.banned.length, now: fav ? fav.id : null, due: this.favDue?.id ?? null, rejected: this.rejected };
      })(),
    };
  }
}
