// The performer: decides, bar by bar, what the FlowMaster set should be doing.
// Pure logic. bar() returns the whole target state ({ key: value }, keys from
// shared/live.js) plus a short note on what changed and why. The conductor
// sends only the differences.
//
// How it plays:
// - Sections of 8 or 16 bars, each split into 4-bar quarters. Each quarter
//   says which synths play and how many of their sequencers (I = simplest,
//   IV = busiest).
// - Drums are silenced at the Hub, never by stopping a lane, so the synths
//   (which step on the drum lanes) keep playing in drum-free breakdowns.
// - Complexity (0-4) sets how often something changes (every 8, 4 or 2
//   bars), how often fills come, and how far the polyrhythms go
//   (hats in 3s, percussion in 5s and 7s, swing).
// - Complexity grows over the set: each drop adds one, a strip takes one
//   away for a while. The room's Complexity votes add or take one.
// - Tone (darker -2 .. +2 lighter) moves the synths down or up an octave and,
//   at the darkest, turns the melodies upside down (scale invert).
// - Drums (grooves.js): a style (techno, breaks, house, progressive) sets the
//   grooves; energy sets how many lanes you hear; the drop is one hard bar.
import { DRUM_PARTS, SYNTH_PARTS } from '../shared/live.js';
import { drumTarget, DRUM_MOVES, persistMove, autoStyle, STYLES } from './grooves.js';
import { Drummer, crowdStep, evolveEvery } from './drummer.js';
import { PROGRAMS } from './programs.js';
import { SPICES } from './spices.js';
import { homeSounds } from '../shared/kit.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// His V1_5 settings as read on 2026-12-02. The bridge replaces this with what
// it reads from Live when the performer starts.
export const DEFAULT_HOME = {
  drums: {
    // pitch: the sound each lane starts on (0-3, shared/kit.js)
    kick: { clock: [1, 2, 6, 4], fills: [2, 8, 8, 1], swing: 0, pitch: homeSounds('kick') },
    snare: { clock: [1, 2, 1, 1], fills: [8, 6, 3, 6], swing: 0, pitch: homeSounds('snare') },
    cymbals: { clock: [1, 1, 2, 1], fills: [8, 8, 8, 1], swing: 0, pitch: homeSounds('cymbals') },
    perc: { clock: [1, 2, 3, 1], fills: [8, 8, 1, 4], swing: 0, pitch: homeSounds('perc') },
  },
  synths: {
    bass: [
      { oct: -24, shift: 1, steps: 4, dur: 4, interval: 1 },
      { oct: 0, shift: 19, steps: 32, dur: 4, interval: 1 },
      { oct: 0, shift: 27, steps: 32, dur: 4, interval: 1 },
      { oct: 0, shift: 15, steps: 32, dur: 4, interval: 1 },
    ],
    lead: [
      { oct: 0, shift: 1, steps: 8, dur: 4, interval: 1 },
      { oct: 0, shift: 1, steps: 16, dur: 4, interval: 1 },
      { oct: 12, shift: 1, steps: 12, dur: 4, interval: 1 },
      { oct: 0, shift: 1, steps: 32, dur: 4, interval: 1 },
    ],
    cine: [
      { oct: -12, shift: 1, steps: 16, dur: 4, interval: 1 },
      { oct: 0, shift: 1, steps: 32, dur: 4, interval: 1 },
      { oct: 12, shift: 1, steps: 8, dur: 4, interval: 1 },
      { oct: -12, shift: 1, steps: 32, dur: 4, interval: 1 },
    ],
  },
};

// Sections. drums: 'full' | 'tops' (no kick or snare) | 'none' (synths only).
// energy: per quarter, absolute or '+n' from the energy the section starts on.
// play: per quarter, synth -> how many sequencers (0 or missing = out).
export const SECTIONS = {
  intro: { len: 16, drums: 'full', energy: [1, 1, 2, 2], play: [{ cine: 1 }, { cine: 1 }, { cine: 1, bass: 1 }, { cine: 2, bass: 1 }] },
  build: { len: 16, drums: 'full', energy: ['+0', '+0', '+1', '+1'], play: [{ bass: 2, cine: 1 }, { bass: 2, cine: 1 }, { bass: 2, cine: 1, lead: 1 }, { bass: 2, lead: 2, cine: 1 }] },
  groove: { len: 16, drums: 'full', energy: [3, 3, 3, 3], play: [{ bass: 2, lead: 2 }, { bass: 2, lead: 2 }, { bass: 2, lead: 1, cine: 2 }, { bass: 3, lead: 2, cine: 1 }] },
  peak: { len: 16, drums: 'full', energy: [4, 4, 5, 5], play: [{ bass: 3, lead: 2, cine: 2 }, { bass: 3, lead: 3 }, { bass: 3, lead: 3, cine: 2 }, { bass: 4, lead: 3, cine: 3 }] },
  break: { len: 8, drums: 'tops', energy: [3, 3], play: [{ lead: 2, cine: 2 }, { lead: 2, cine: 2, bass: 1 }] },
  strip: { len: 16, drums: 'none', energy: [0, 0, 0, 0], play: [{ cine: 2 }, { cine: 2, bass: 1 }, { cine: 2, bass: 2, lead: 1 }, { cine: 3, bass: 2, lead: 1 }] },
  drop: { len: 16, drums: 'full', energy: [5, 5, 5, 4], play: [{ bass: 4, lead: 2 }, { bass: 4, lead: 2 }, { bass: 4, lead: 3, cine: 2 }, { bass: 3, lead: 3, cine: 2 }] },
};

// What may follow each section; the second list is used when the room
// (or the artist) leans toward more energy.
const NEXT = {
  intro: [['build'], ['build']],
  build: [['groove', 'peak'], ['peak']],
  groove: [['strip', 'break', 'build'], ['build', 'break']],
  peak: [['strip', 'groove', 'break'], ['break', 'groove']],
  break: [['drop'], ['drop']],
  strip: [['build'], ['build']],
  drop: [['groove', 'peak'], ['peak']],
};

// How each chapter (one per drop) rotates the synth sequencers' notes, in
// steps: the melodies stay the same notes but start in a new place.
const STRIDES = { bass: [0, 9, 13, 7], lead: [3, 5, 4, 11], cine: [5, 9, 3, 13] };

export function initialState() {
  return {
    section: 'intro',
    len: SECTIONS.intro.len,
    k: -1, // bar within the section, 0-based (-1 = not started)
    entryEnergy: 1,
    toDrop: false, // the section after this one is a drop
    drops: 0, // drops so far: the set's complexity grows with them
    chapter: 0,
    tone: 0, // -2 darkest .. +2 lightest
    energyBias: 0, // -2 .. +2, from the room or steering words
    complexityBias: 0, // -2 .. +2, from the room or steering words
    lean: 0, // > 0: choose higher-energy sections
    spice: { drums: null, synth: null, bass: null },
    forced: null, // next section, set by "drop", "break", "strip"
    style: 'techno', // the drums' style (grooves.js STYLES)
    styleLock: false, // true once someone chose a style: no automatic changes
    styleNext: null, // a chosen style, starting on the next 4-bar line
    sounds: null, // per drum, the sound (0-3) of each lane; starts at the kit's (shared/kit.js)
    percTurns: [0, 0, 0, 0], // how far each percussion lane is turned (an index into its style's percMoves)
    labVerdicts: {}, // program id -> keep | kill | maybe (the last verdict)
    clip: {}, // synth -> true while something else plays it (the melody player, or a clip): its Polymath sequencers stay quiet
  };
}

export class Performer {
  constructor({ rng = Math.random, home = DEFAULT_HOME } = {}) {
    this.rng = rng;
    this.home = home;
    this.s = initialState();
    this.drummer = new Drummer({ seed: Math.floor(rng() * 2 ** 31) });
  }

  complexity() {
    const s = this.s;
    const base = Math.min(3, s.drops) - (s.section === 'strip' ? 1 : 0);
    return clamp(base + s.complexityBias, 0, 4);
  }

  // Bars between changes inside a section, by complexity.
  every() {
    return [8, 4, 4, 2, 2][this.complexity()];
  }

  // Advance one bar and return { target, note, section, k, len, complexity }.
  bar() {
    const s = this.s;
    const notes = [];
    s.k += 1;
    if (!s.sounds) s.sounds = Object.fromEntries(DRUM_PARTS.map((p) => [p, homeSounds(p)]));
    this.drummer.sounds = s.sounds;
    if (this.drummer.prog) {
      s.k -= 1; // the set waits where it was while the drummer plays
      return this.grooveBar();
    }
    if (s.k === 0 || s.k >= s.len) this.nextSection(notes);
    if (s.styleNext && s.k % 4 === 0) {
      notes.push(`style: ${s.style} -> ${s.styleNext}`);
      s.style = s.styleNext;
      s.styleNext = null;
    }
    const sec = SECTIONS[s.section];
    const C = this.complexity();
    if (s.k > 0 && s.k % this.every() === 0) this.vary(notes, C);
    const target = this.render(sec, C, notes);
    // what the melody player (melody.js) needs to know about this bar
    const info = { section: s.section, k: s.k, len: s.len, complexity: C, tone: s.tone, energy: this.lastEnergy, plays: this.lastPlays, every: this.every(), toDrop: s.toDrop, drops: s.drops, drums: sec.drums, bassMove: s.spice.bass, style: s.style };
    return { target, note: notes.join('; '), section: s.section, k: s.k, len: s.len, complexity: C, info };
  }

  nextSection(notes) {
    const s = this.s;
    const first = s.k === 0 && s.section === 'intro' && s.chapter === 0 && s.drops === 0 && !this.started;
    this.started = true;
    if (!first) {
      const prevEnergy = this.energyOf(SECTIONS[s.section], s.len - 1);
      let next;
      if (s.forced) next = s.forced;
      else if (s.toDrop) next = 'drop';
      else {
        next = this.peekNext();
      }
      s.forced = null;
      // A strip leads into a build, and that build leads into the drop.
      s.toDrop = next === 'break' || (s.section === 'strip' && next === 'build');
      if (next === 'drop') {
        s.drops += 1;
        s.chapter = (s.chapter + 1) % 4;
        // a new chapter: maybe a new style, new cymbal and percussion colours
        const style = s.styleLock ? s.style : autoStyle(s.drops);
        if (style !== s.style) notes.push(`style: ${s.style} -> ${style}`);
        s.style = style;
        notes.push(...['swap cymbals', 'swap perc', 'rotate perc'].map((m) => persistMove(s, m, this.rng)));
      }
      s.entryEnergy = prevEnergy;
      s.section = next;
      s.k = 0;
    }
    s.len = SECTIONS[s.section].len;
    s.nextDraw = this.rng(); // the dice for the section after this one (peekNext)
    s.spice = { drums: null, synth: null, bass: null };
    notes.push(`${s.section.toUpperCase()} (${s.len} bars, ${s.style}, complexity ${this.complexity()}${s.toDrop ? ', drop next' : ''})`);
  }

  energyOf(sec, k) {
    const q = Math.min(sec.energy.length - 1, Math.floor(k / 4));
    const e = sec.energy[q];
    return typeof e === 'string' ? clamp(Math.max(2, this.s.entryEnergy) + Number(e), 0, 5) : e;
  }

  // A small change that lasts until the next one: one drum move, one synth
  // move, and from complexity 1 a bass move.
  vary(notes, C) {
    const s = this.s;
    const sec = SECTIONS[s.section];
    const drumPool = DRUM_MOVES[sec.drums];
    s.spice.drums = drumPool.length ? pick(drumPool, this.rng) : null;
    const lasting = s.spice.drums && persistMove(s, s.spice.drums, this.rng);
    if (lasting) s.spice.drums = lasting;
    const synthPool = ['twist', 'rest', ...(C >= 2 ? ['invert'] : []), ...(C >= 3 ? ['octaves', 'ratchet'] : [])];
    s.spice.synth = pick(synthPool, this.rng) + ':' + pick(['lead', 'cine'], this.rng);
    s.spice.bass = C >= 1 && sec.drums !== 'none' ? pick(['shift', 'halftime', ...(C >= 2 ? ['octup'] : []), 'shift'], this.rng) : null;
    notes.push(`vary: ${[s.spice.drums, s.spice.synth, s.spice.bass && `bass ${s.spice.bass}`].filter(Boolean).join(', ')}`);
  }

  render(sec, C, notes) {
    const s = this.s;
    const h = this.home;
    const out = {};
    const q = Math.min(sec.play.length - 1, Math.floor(s.k / 4));
    const energy = clamp(this.energyOf(sec, s.k) + s.energyBias, 0, 5);
    const inBlock = s.k % 8; // position in the 8-bar block
    const lastOfSection = s.k === s.len - 1;
    const rollBars = s.toDrop ? s.len - s.k : 99; // bars left before the drop
    const fill = sec.drums !== 'none' && rollBars > 4 && (inBlock === 7 || (C >= 2 && s.k % 4 === 3));

    // --- drums (grooves.js) ---
    const drums = drumTarget({ style: s.style, drums: sec.drums, section: s.section, k: s.k, energy, C, rollBars, fill, spice: s.spice.drums, sounds: s.sounds, percTurns: s.percTurns });
    Object.assign(out, drums.out);
    notes.push(...drums.notes);

    // --- synths ---
    const plays = sec.play[q];
    const extra = [-1, 0, 0, 1, 2][C];
    const [synthMove, synthWho] = (s.spice.synth ?? ':').split(':');
    this.lastEnergy = energy;
    this.lastPlays = {};
    for (const syn of SYNTH_PARTS) {
      const base = plays[syn] ?? 0;
      const count = base ? clamp(base + extra, 1, 4) : 0;
      this.lastPlays[syn] = count;
      for (let k = 1; k <= 4; k++) {
        const home = h.synths[syn][k - 1];
        const key = (c) => `poly.${syn}.${k}.${c}`;
        let on = k <= count && !s.clip?.[syn];
        let oct = home.oct;
        let shift = home.shift;
        let inv = false;
        let octChance = 0;
        let ratchetChance = 0;
        let dur = home.dur;
        let interval = home.interval;
        // each chapter starts the melodies in a new place
        shift = 1 + ((home.shift - 1 + s.chapter * STRIDES[syn][k - 1]) % home.steps);
        // tone
        if (syn === 'lead') oct += s.tone <= -1 ? -12 : s.tone >= 1 ? 12 : 0;
        if (syn === 'cine') oct += s.tone <= -1 ? -12 : s.tone >= 2 ? 12 : 0;
        if (syn === 'bass' && s.tone <= -2 && home.oct > -24) oct -= 12;
        if (syn === 'lead' && s.section === 'break' && s.tone >= 0) oct += 12; // breakdowns float the lead up
        if (s.tone <= -2 && syn !== 'bass') inv = true; // darkest: melodies upside down
        // call and response: from complexity 2 the lead answers itself upside down
        if (syn === 'lead' && C >= 2 && inBlock >= 4 && sec.drums === 'full') inv = !inv;
        // the synth move of this window, on one of its playing sequencers
        if (syn === synthWho && on) {
          const target = Math.max(1, count);
          if (k === target) {
            if (synthMove === 'twist') shift = 1 + ((shift - 1 + Math.floor(home.steps / 2)) % home.steps);
            if (synthMove === 'rest' && count > 1) on = false;
            if (synthMove === 'invert') inv = !inv;
            if (synthMove === 'octaves') octChance = 25;
            if (synthMove === 'ratchet') ratchetChance = 20;
          }
        }
        // bass: half time and long notes when the drums thin out; moves of its own
        if (syn === 'bass') {
          if (sec.drums !== 'full') {
            interval = 2;
            dur = 10;
          }
          const bm = s.spice.bass;
          if (bm === 'shift' && k <= 2) shift = 1 + ((shift - 1 + Math.max(1, Math.floor(home.steps / 4))) % home.steps);
          if (bm === 'halftime' && k === 1) interval = 2;
          if (bm === 'octup' && k === 2) oct += 12;
        }
        out[key('out')] = on;
        out[key('oct')] = clamp(oct, -36, 36);
        out[key('shift')] = shift;
        out[key('inv')] = inv;
        out[key('octChance')] = octChance;
        out[key('ratchetChance')] = ratchetChance;
        out[key('notesChance')] = syn === 'lead' && C >= 3 ? (C >= 4 ? 15 : 8) : 0;
        out[key('dur')] = dur;
        out[key('interval')] = interval;
      }
    }
    if (lastOfSection && s.toDrop) notes.push('drop next bar');
    return out;
  }

  // One bar of the drummer (drummer.js): its drums, every Polymath
  // sequencer silent (Live's tempo is his: no genre changes it, his call
  // 2026-12-04), and what the melody
  // player needs to play the genre's melody (programs.js GENRES):
  //   how much lead, cine and bass   the genre's amounts, one less at level
  //                                  0-1, one more at level 4 (MORE / LESS)
  //   energy                         the level
  //   how often the tune changes     the room's Busier / Simpler
  //   darker or brighter             the genre's tone + Lighter / Darker
  //                                  + the "darker" / "brighter" words
  //   Breakdown                      the lead floats up, the bass holds
  //   Build                          the lead climbs its last 4 bars, then
  //                                  one silent bar before the crash
  //   Drop                           silent under the roll, back on the crash
  grooveBar() {
    const s = this.s;
    const d = this.drummer;
    const r = d.bar();
    const out = { ...r.out };
    for (const syn of SYNTH_PARTS) for (let q = 1; q <= 4; q++) out[`poly.${syn}.${q}.out`] = false;
    const mel = d.melody();
    const level = r.level ?? d.base;
    const crowd = d.crowd ?? {};
    const shift = level >= 4 ? 1 : level <= 1 ? -1 : 0;
    const amount = (x) => (x ? clamp(x + shift, level === 0 ? 0 : 1, 4) : 0);
    const act = r.act;
    let section = 'lab';
    let drums = 'full';
    let rollBars;
    if (act?.id === 'breakdown' && act.k < 8) {
      section = 'break';
      drums = 'part';
      if (act.k === 7) rollBars = 1; // silent under the last bar of the rise
    }
    if (act?.id === 'build') rollBars = act.len - act.k;
    if (act?.id === 'drop' && act.k < 2) rollBars = 2 - act.k;
    const info = {
      section,
      lab: true,
      k: r.b,
      len: 32,
      complexity: clamp(1 + crowdStep(crowd.complexity ?? 0), 0, 4),
      tone: clamp(s.tone + (mel.tone ?? 0) + crowdStep(crowd.colour ?? 0), -2, 2),
      moods: crowd, // all five moods, -3..3 (moods.js)
      room: crowd.colour ?? 0, // the room's Darker / Brighter alone, -3..3 (tone.js)
      energy: level + 1,
      plays: { lead: amount(mel.lead), cine: amount(mel.cine), bass: amount(mel.bass) },
      every: evolveEvery(crowd.complexity ?? 0),
      toDrop: false,
      rollBars,
      drops: s.drops,
      drums,
      bassMove: null,
      style: s.style,
      chordBars: mel.chordBars,
      leadStyle: mel.leadStyle,
      cineStyle: mel.cineStyle,
    };
    return { target: out, note: r.note, section: 'lab', k: r.b, len: 32, complexity: info.complexity, info, fresh: !!r.fresh, drumEvents: r.events ?? [], cut: r.cut ?? null, act: act ?? null };
  }

  // What the drummer plays (null when it is off), for the TouchOSC page.
  labState() {
    const st = this.drummer.state();
    if (!st) return null;
    return { ...st, verdicts: this.s.labVerdicts };
  }

  // Start "Yours": evolve what the Chronology devices hold (read from Live).
  startYours(home) {
    return this.drummer.start('yours', { home });
  }

  // The drummer's words, all starting with "groove": "groove techno",
  // "groove off", "groove more", "groove less", "groove fill", "groove drop",
  // "groove switch", "groove hold", "groove spice poly", "groove genre house",
  // "groove var 3", "groove move build", "groove keep ...",
  // "groove kill", "groove maybe". Returns true, or null when the words are
  // not the drummer's. A verdict is left in this.verdict.
  labSteer(w) {
    const s = this.s;
    const d = this.drummer;
    this.verdict = null;
    const m = w.match(/^\s*(?:groove|drummer|lab)\b\s*(.*)$/);
    if (!m) return null;
    const rest = m[1].trim();
    const [word, ...more] = rest.split(/\s+/);
    if (!word) return d.prog ? true : d.start(PROGRAMS[0].id);
    if (word === 'off' || word === 'stop') {
      d.stop();
      return true;
    }
    // "groove again": the groove that played last (GROOVE ON/OFF, his ask 2026-12-10)
    if (word === 'again') {
      if (d.prog) return true;
      const last = d.last ?? PROGRAMS[0].id;
      return last === 'yours' ? (d.home ? d.start('yours', { home: d.home }) : d.start(PROGRAMS[0].id)) : d.start(last);
    }
    if (PROGRAMS.some((p) => p.id === word)) return d.start(word);
    // the genre row and the variation row: "groove genre house", "groove var 3"
    if (/^(genre|var|variation)$/.test(word)) {
      const kind = word === 'genre' ? 'genre' : 'var';
      const playing = d.prog && d.program ? d.prog : null;
      const id = d.pick(kind, more.join(' '));
      if (!id) return null;
      // the genre that already plays: the variation row shows it, nothing restarts
      if (kind === 'genre' && playing && d.rows().variations.some((v) => v.id === playing)) return true;
      return d.start(id);
    }
    if (word === 'yours') return d.prog === 'yours' ? true : null; // needs a read from Live: the bridge does it
    if (!d.prog) return null;
    const act = { more: () => d.more(), less: () => d.less(), fill: () => d.fill(), drop: () => d.drop(), switch: () => d.switchUp(), hold: () => d.toggleHold(), again: () => d.start(d.prog, { home: d.home }) }[word];
    if (act) {
      act();
      return true;
    }
    // "groove notes on|off|auto": the drums as live notes, through Chronology, or as the genre wants
    if (word === 'notes') {
      d.notes = more[0] === 'on' ? true : more[0] === 'off' ? false : null;
      return true;
    }
    if (word === 'spice') return d.toggleSpice(more[0]) || null;
    // the move row: "groove move build", "groove move openhats" (or the id alone)
    if (word === 'move') return d.move(more[0]) || null;
    if (d.move(word)) return true;
    if (/^(keep|kill|maybe)$/.test(word)) {
      const st = d.state();
      s.labVerdicts[st.id] = word;
      this.verdict = { program: st.id, name: st.name, verdict: word, words: more.join(' '), cycle: st.cycle, bar: st.bar, level: st.level, spices: st.spices, playing: st.note };
      return true;
    }
    return null;
  }

  // Steering words and the room's buttons. Returns true if understood.
  steer(words) {
    const s = this.s;
    const w = String(words).toLowerCase();
    const lab = this.labSteer(w);
    if (lab !== null) return lab;
    let ok = false;
    const nudge = (field, d) => {
      s[field] = clamp(s[field] + d, -2, 2);
      ok = true;
    };
    if (/dark/.test(w)) nudge('tone', -1);
    if (/bright|light|lift/.test(w)) nudge('tone', 1);
    if (/full|bigger|energy|intens|harder/.test(w)) nudge('energyBias', 1);
    if (/calm|softer|chill|quiet/.test(w)) nudge('energyBias', -1);
    if (/complex|busy|busier|wild|poly/.test(w)) nudge('complexityBias', 1);
    if (/simpl|strip back|minimal/.test(w)) nudge('complexityBias', -1);
    const style = /techno/.test(w) ? 'techno' : /breakbeat|breaks\b|broken/.test(w) ? 'breaks' : /house/.test(w) ? 'house' : /progressive|\bprog\b/.test(w) ? 'progressive' : null;
    if (style) this.setStyle(style);
    if (/auto style|style auto|\bauto\b/.test(w)) {
      s.styleLock = false;
      ok = true;
    }
    if (style) ok = true;
    else if (/drop/.test(w)) {
      this.forceSoon('break');
      ok = true;
    } else if (/no drums|strip$|^strip|ambient/.test(w)) {
      this.forceSoon('strip');
      ok = true;
    } else if (/\bbreak(down)?\b/.test(w)) {
      this.forceSoon('break');
      ok = true;
    }
    if (/home|reset/.test(w)) {
      Object.assign(s, { tone: 0, energyBias: 0, complexityBias: 0 });
      ok = true;
    }
    return ok;
  }

  // Choose the drums' style: it starts on the next 4-bar line and stays
  // until someone chooses another (or says "auto").
  setStyle(style) {
    if (!STYLES.includes(style)) return false;
    const s = this.s;
    s.styleLock = true;
    s.styleNext = style === s.style ? null : style;
    return true;
  }

  // Start a section at the next 8-bar line (a break always leads to a drop).
  forceSoon(section) {
    const s = this.s;
    s.forced = section;
    s.toDrop = false;
    const nextLine = Math.ceil((s.k + 1) / 8) * 8;
    if (nextLine < s.len) s.len = nextLine;
  }

  // The section that follows this one, known ahead (the groove bar on the
  // iPad shows it): the dice are thrown when a section starts, so what is
  // shown is what comes. It can still change when the room's
  // lean flips or a section is forced.
  peekNext() {
    const s = this.s;
    if (s.forced) return s.forced;
    if (s.toDrop) return 'drop';
    const options = NEXT[s.section][s.lean + s.energyBias > 0 ? 1 : 0];
    return options[Math.floor((s.nextDraw ?? 0) * options.length) % options.length];
  }

  // Bars until the drop lands, or null.
  dropIn() {
    const s = this.s;
    if (s.section === 'break' || (s.toDrop && s.section !== 'drop')) return s.len - s.k;
    if (s.forced === 'break') return s.len - s.k + SECTIONS.break.len;
    return null;
  }
}
