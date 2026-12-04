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
// A new groove brings new patterns; "new melody" a new lead on the next
// 4-bar line. The bar before a drop the lead rests (it holds its breath).

export const LEAD_CH = 13;
export const CINE_CH = 14;
export const BASS_CH = 11;
const BAR = 96; // pulses per bar (24 per beat)
const REG = {
  lead: { ref: 53, lo: 45, hi: 81 }, // an octave under the melody player's lead
  cine: { ref: 65, lo: 48, hi: 84 },
  bass: { ref: 41, lo: 28, hi: 55 },
};

import { writeLead, stepOf, leadGrid } from './leadwriter.js';
import { laneHits } from './polyplayer.js';
import { LANE_LETTERS } from '../shared/live.js';

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];
const mod7 = (s) => ((s % 7) + 7) % 7;

export class ScalerPlayer {
  constructor({ bank = null, rng = Math.random } = {}) {
    this.bank = bank;
    this.rng = rng;
    this.on = false;
    this.n = 0; // bars played since the patterns were chosen
    this.lead = null; // { fam, tune: index into fam.tunes, from }
    this.bass = null; // { pat, from }
    this.cine = null; // { style, pat }
    this.renewing = false;
    this.source = 'written'; // the lead: 'written' on the chords, or 'scaler' (Scaler's own tunes)
    this.written = null; // { style, bars, from, name }
    this.hold = false; // true: the lead stays through new grooves and "new melody"
    this.kept = []; // leads he kept: { name, style, bars }
    this.store = null; // { save(kept) } from the bridge
    this.leadTo = 'notes'; // 'notes': live MIDI notes; 'device': written into the Crowd Melody device's grid
    this.gridDue = false; // the lead changed: write the device's grid on the next bar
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
    this.gridDue = true;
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
    this.gridDue = true;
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

  chooseBass(plays) {
    const max = plays <= 1 ? 4 : plays === 2 ? 8 : 99;
    const min = plays >= 3 ? 6 : 0;
    const pool = this.bank.bass.filter((b) => b.perBar <= max && b.perBar >= min);
    return { pat: pick(pool.length ? pool : this.bank.bass, this.rng), from: this.n };
  }

  chooseCine(style) {
    const s = style === 'stab' ? 'stab' : style === 'pulse' ? 'arp' : 'pad';
    return { style: s, pat: s === 'pad' ? null : pick(this.bank[s], this.rng) };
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

  // The lane for the device's clock: the running one closest to 8 hits a bar
  // (one grid column = an 8th note), as a letter.
  deviceClock(knobs) {
    const hits = Object.entries(laneHits(knobs)).filter(([, h]) => h >= 2);
    if (!hits.length) return null;
    return hits.reduce((a, b) => (Math.abs(Math.log(b[1] / 8)) < Math.abs(Math.log(a[1] / 8)) ? b : a))[0];
  }

  // The device's grid for the written lead: the device plays column 1 on Live
  // bars 1, 5, 9, ... so each of its 4 bars gets the chord the bass plays then.
  deviceGrid(bar, n, knobs) {
    const bp = this.bass.pat;
    const roots = [0, 1, 2, 3].map((j) => {
      let B = bar;
      while ((B - 1) % 4 !== j) B += 1;
      return this.rootAt(bp, (n + (B - bar) - this.bass.from) % bp.bars);
    });
    const clock = this.deviceClock(knobs);
    return { part: 'lead', masks: leadGrid(this.written, roots), steps: 32, clock: clock && Object.values(LANE_LETTERS).join('').indexOf(clock) >= 0 ? clock.charCodeAt(0) - 64 : null };
  }

  // One bar. info = the performer's bar info ({ plays, tone, energy, cineStyle, fresh, k, rollBars, bar }),
  // knobs = the drum knobs (for the device's clock lane).
  bar(info = {}, knobs = {}) {
    const events = [];
    const notes = [];
    if (!this.on || !this.ready) return { events, note: '' };
    const plays = info.plays ?? {};
    const tone = info.tone ?? 0;
    if (info.fresh || !this.lead) {
      this.n = 0;
      this.lead = this.chooseLead(tone);
      this.bass = this.chooseBass(plays.bass ?? 2);
      this.cine = this.chooseCine(info.cineStyle);
      this.renewing = false;
      if (!this.hold || !this.written) notes.push(this.newWritten(info));
      else this.written.from = this.n;
      notes.push(`bass ${this.bass.pat.name}, cine ${this.cine.style}${this.cine.pat ? ` ${this.cine.pat.name}` : ''}`);
    } else if (this.renewing && (info.k ?? this.n) % 4 === 0) {
      this.lead = this.chooseLead(tone);
      this.renewing = false;
      if (this.source === 'written') notes.push(this.newWritten(info));
      else notes.push(`new lead ${this.lead.fam.name}`);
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
    if (this.leadTo === 'device' && this.source === 'written' && this.written && this.gridDue) {
      melody = this.deviceGrid(info.bar ?? 1, n, knobs);
      this.gridDue = false;
      notes.push('lead written into Crowd Melody');
    }
    if ((plays.lead ?? 0) > 0 && !breath && !(this.leadTo === 'device' && this.source === 'written')) {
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
      kept: this.kept.length,
      bass: this.bass?.pat.name,
      cine: this.cine && (this.cine.pat ? `${this.cine.style} ${this.cine.pat.name}` : this.cine.style),
    };
  }
}
