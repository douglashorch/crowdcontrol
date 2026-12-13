// The conductor: follows the clock and, on every bar line, asks the performer
// (performer.js) what the set should be doing in the bar to come, then sends
// only what changed. Moves go out a few clock pulses before the downbeat,
// because AbletonOSC applies them on its own 100 ms tick. It also turns the
// room's votes into small steps (every 8 bars), takes steering words
// ("darker", "drop", "no drums") and a director's plan. The melody player
// (melody.js) writes the lead, cine and bass notes for each bar; they go out on
// the clock pulse they belong to. No MIDI, OSC or timers in here: it calls
// send({ type: 'live', key, value }), send({ type: 'note', ch, note, vel })
// (vel 0 = note off), send({ type: 'allNotesOff', ch }) and, while the
// Polymath player (polyplayer.js) plays the parts instead,
// send({ type: 'grid', part, seq, cells }) = write one sequencer's note grid.
import { Performer, DEFAULT_HOME } from './performer.js';
import { PROGRAMS } from './programs.js';
import { Melody, CHANNELS, BASS_CH, keyOf, parseKey, noteIn } from './melody.js';
import { PolyPlayer } from './polyplayer.js';
import { ScalerPlayer } from './scalerplayer.js';
import { BUTTONS, OPPOSITE } from '../shared/buttons.js';

export const PHRASE = 8;
// Live's launch quantization (Song.clip_trigger_quantization, the menu in
// Live's transport bar) -> bars between launch points. A groove pad waits for
// the next launch point, like a clip. Values shorter than a bar (1/2, 1/4 ...)
// and None start on the next bar: the drummer plays whole bars, and a groove
// cut in at mid-bar would put its fills off the bar grid.
export const LAUNCH_BARS = { 0: 1, 1: 8, 2: 4, 3: 2, 4: 1 };
const LAUNCH_WORDS = /^\s*(?:groove|drummer|lab)\b\s*(off|stop|again|[\w-]+)?\s*$/;

// Small seeded random generator, so a run can be repeated in tests.
export function seeded(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Conductor {
  constructor({ send, log = () => {}, rng = seeded(), ticksPerBar = 96, leadTicks = 4, home = DEFAULT_HOME } = {}) {
    this.send = send;
    this.log = log;
    this.rng = rng;
    this.ticksPerBar = ticksPerBar;
    this.leadTicks = leadTicks; // pulses before the downbeat that a bar's moves go out
    this.home = home;
    this.running = false;
    // The artist's Crowd amount, 0..1: how much the room's votes move the song.
    // At 1, a room all pressing one button moves the song one step every
    // 8 bars; at 0.25, one step every 32 bars; at 0, never.
    this.amount = 0.25;
    // Notes go out this many clock pulses early (1 pulse = 1/24 beat), to
    // make up for Live taking a moment to play a note it receives.
    this.early = 0;
    this.melody = new Melody({ rng });
    this.poly = new PolyPlayer({ rng }); // the bridge gives it the phrase bank
    this.scaler = new ScalerPlayer({ rng }); // Scaler patterns as live notes; the bridge gives it its bank
    this.queue = []; // notes waiting for their pulse: { tick, ch, note, vel, len }
    this.held = []; // notes sounding: { ch, note, off }
    this.lastTick = null;
    this.liveKeySeen = null; // the last key Live reported ("5|Phrygian")
    this.pendingKey = null; // a key Live moved to, waiting for the next 4-bar line: { key, seenBar }
    this.keySwitch = null; // that key, booked for a downbeat: { tick, key }
    this.reset();
  }

  // A new key: every note from now on sounds in it. Notes still ringing in
  // the old key end, so nothing clashes across the change.
  setKey(key, from) {
    if (!key) return false;
    this.pendingKey = null;
    this.keySwitch = null;
    const was = this.melody.key;
    this.melody.key = key;
    if (was.root === key.root && was.name === key.name) return true;
    for (const h of this.held) this.send({ type: 'note', ch: h.ch, note: h.note, vel: 0 });
    this.held = [];
    this.log(`key: ${was.label} -> ${key.label} (${from})`);
    return true;
  }

  // Live's global key, as the bridge reads it (root 0-11, Live's scale name).
  // Only a CHANGE in Live moves the key, so a key set by words holds until
  // the set itself changes key.
  liveKey(root, name) {
    const seen = `${root}|${name}`;
    if (seen === this.liveKeySeen) return;
    this.liveKeySeen = seen;
    const key = keyOf(root, name);
    if (!key) return this.log(`key: Live says root ${root}, scale "${name}" - a scale I do not know; staying in ${this.melody.key.label}`);
    // Not playing: change at once. Playing: land it on the next 4-bar line
    // of the section (at most 8 bars away), so the change sits on the
    // phrase. If Live goes back before then, nothing changes.
    if (!this.running || !this.now) return this.setKey(key, 'Live');
    const cur = this.melody.key;
    if (cur.root === key.root && cur.name === key.name) {
      if (this.pendingKey || this.keySwitch) this.log(`key: Live is back in ${cur.label}; no change`);
      this.pendingKey = null;
      this.keySwitch = null;
      return;
    }
    this.pendingKey = { key, seenBar: this.bar };
    this.keySwitch = null;
    this.log(`key: Live moved to ${key.label}; the parts follow at the next 4-bar line`);
  }

  // Play a waiting key change now ("key now").
  keyNow() {
    const k = this.keySwitch?.key ?? this.pendingKey?.key;
    if (k) this.setKey(k, 'Live, now');
    return !!k;
  }

  reset() {
    this.performer = new Performer({ rng: this.rng, home: this.home });
    this.melody.reset();
    this.useMelody(this.melody.on);
    this.sent = {}; // last value sent per key
    this.started = false;
    this.now = null; // the performer's answer for the bar playing
    this.history = [];
    this.bar = 1; // the bar about to start (or playing, between bar lines)
    this.votes = {}; // button -> votes since the last 8-bar line
    this.pressure = {}; // button -> 0..1+; a step happens when it reaches 1
    this.crowdSteps = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0 }; // the room's steps so far, per crowd macro
    this.lastCrowd = null; // { button, bar } of the room's last step
    this.launch = null; // a groove pad waiting for Live's next launch point: { run, name }
  }

  // The artist's settings as read from Live, so the set comes back to them.
  setHome(home) {
    this.home = home;
    this.performer.home = home;
  }

  start() {
    this.running = true;
    this.reset();
    this.poly.reset(); // fresh grids on the first bar
    this.scaler.reset();
    this.log('conductor on');
  }

  stop() {
    this.running = false;
    this.keyNow();
    this.allOff();
    this.log('conductor off (everything stays as it is)');
  }

  // The melody player on or off. On: it plays lead and cine (and the bass,
  // unless the bass line is off) and their Polymath sequencers rest. Off:
  // Polymath plays them again.
  useMelody(on) {
    this.melody.on = on;
    this.performer.s.clip.lead = on;
    this.performer.s.clip.cine = on;
    this.performer.s.clip.bass = on && this.melody.bassOn;
    if (!on) this.allOff();
  }

  // The Polymath player on or off. On: it writes the lead, cine and bass
  // into their Polymath grids and plays them there (the melody player's MIDI
  // notes stop). Off: the melody player is back in charge.
  usePoly(on) {
    if (on && !this.poly.ready) {
      this.log('polymath player: no phrase bank (run tools/poly_bank.py)');
      return false;
    }
    this.poly.on = on;
    if (on) {
      this.poly.reset();
      this.useMelody(false);
    }
    this.log(`polymath player ${on ? 'on: Polymath plays lead, cine and bass' : 'off'}`);
    return true;
  }

  // The bass line on or off (Polymath plays the bass when off).
  useBassLine(on) {
    this.melody.bassOn = on;
    this.performer.s.clip.bass = on && this.melody.on;
    if (!on) {
      this.held = this.held.filter((h) => h.ch !== BASS_CH || (this.send({ type: 'note', ch: h.ch, note: h.note, vel: 0 }), false));
      this.queue = this.queue.filter((e) => e.ch !== BASS_CH);
      this.send({ type: 'allNotesOff', ch: BASS_CH });
    }
  }

  // Silence every note the melody player has sounding or waiting.
  allOff() {
    for (const h of this.held) this.send({ type: 'note', ch: h.ch, note: h.note, vel: 0 });
    if (this.held.length || this.queue.length) for (const ch of CHANNELS) this.send({ type: 'allNotesOff', ch });
    this.held = [];
    this.queue = [];
  }

  // Send the notes that belong to this pulse (and end the ones that are done).
  playNotes(tick) {
    if (this.lastTick !== null && tick < this.lastTick - 4) {
      this.allOff(); // the song jumped back
      if (this.keySwitch) this.keyNow();
    }
    this.lastTick = tick;
    const now = tick + this.early;
    if (this.keySwitch && now >= this.keySwitch.tick) this.setKey(this.keySwitch.key, 'Live');
    this.held = this.held.filter((h) => {
      if (h.off > now) return true;
      this.send({ type: 'note', ch: h.ch, note: h.note, vel: 0 });
      return false;
    });
    const due = [];
    this.queue = this.queue.filter((e) => {
      if (e.tick > now) return e.tick < now + 2 * this.ticksPerBar; // far ahead = left over from a jump
      if (e.tick >= now - 2) due.push(e); // too late (the song jumped ahead): skip it
      return false;
    });
    for (const e of due) {
      const sounding = e.deg === undefined ? e.note : noteIn(e, this.melody.key);
      const same = this.held.findIndex((h) => h.ch === e.ch && h.note === sounding);
      if (same >= 0) {
        this.send({ type: 'note', ch: e.ch, note: e.note, vel: 0 });
        this.held.splice(same, 1);
      }
      const note = e.deg === undefined ? e.note : noteIn(e, this.melody.key); // in the key of this moment
      this.send({ type: 'note', ch: e.ch, note, vel: e.vel });
      this.held.push({ ch: e.ch, note, off: e.tick + e.len });
    }
  }

  // A clock pulse. Plans each bar a few pulses before it starts. If switched
  // on mid-bar, the first bar's state goes out right away.
  onTick(pos) {
    if (!this.running) return;
    if (!this.started) {
      this.started = true;
      this.barLine(pos.bar);
      this.playNotes(pos.tick);
      return;
    }
    if (pos.inBar === this.ticksPerBar - this.leadTicks) this.barLine(pos.bar + 1);
    this.playNotes(pos.tick);
  }

  // Live's launch quantization, as Live reports it (index, see LAUNCH_BARS).
  setQuantization(index) {
    const bars = LAUNCH_BARS[Number(index)] ?? 1;
    if (bars !== this.launchBars) this.log(`grooves start every ${bars} bar${bars > 1 ? 's' : ''} (Live's launch quantization)`);
    this.launchBars = bars;
  }

  // The bar a waiting groove will start on (bars count from 1, like Live).
  nextLaunchBar() {
    const q = this.launchBars ?? 1;
    let b = this.started ? this.bar + 1 : this.bar;
    while ((b - 1) % q !== 0) b += 1;
    return b;
  }

  // Start a groove (or stop it) at Live's next launch point. A newer press
  // replaces one still waiting. With the conductor off it happens at once.
  queueLaunch(run, name) {
    if (!this.running) return run();
    this.launch = { run, name };
    this.log(`[groove] ${name} starts at bar ${this.nextLaunchBar()}`);
    return true;
  }

  barLine(bar) {
    this.bar = bar;
    if (this.launch && (bar - 1) % (this.launchBars ?? 1) === 0) {
      const { run, name } = this.launch;
      this.launch = null;
      run();
      this.log(`[groove] ${name} now (bar ${bar})`);
    }
    const crowd = (bar - 1) % PHRASE === 0 ? this.crowdTurn(bar) : null;
    this.performer.drummer.crowd = this.crowdSteps; // the room steers the drums too
    const r = this.performer.bar();
    this.now = r;
    if (r.fresh) this.sent = {}; // a new groove: send every knob (Live may hold a Selfie preset)
    let changes = 0;
    for (const [key, value] of Object.entries(r.target)) {
      const polyKey = key.startsWith('poly.') || key.startsWith('polyport.');
      if (this.poly.on && polyKey) continue; // the Polymath player has them
      if (this.scaler.on && this.melody.on && polyKey) continue; // Polymath is not playing: leave its knobs alone (each move costs Live CPU)
      if (this.sent[key] === value) continue;
      this.sent[key] = value;
      this.send({ type: 'live', key, value });
      changes += 1;
    }
    let keyNote = '';
    const pk = this.pendingKey;
    if (pk && bar > pk.seenBar && (r.k % 4 === 0 || bar - pk.seenBar >= 8)) {
      this.keySwitch = { tick: (bar - 1) * this.ticksPerBar, key: pk.key };
      this.pendingKey = null;
      keyNote = `KEY ${this.melody.key.label} -> ${pk.key.label}`;
    }
    let polyNote = '';
    if (this.poly.on) {
      // Polymath plays the parts: its grids first, then its knobs, which
      // replace the performer's Polymath moves for this bar
      const p = this.poly.bar({ ...r.info, fresh: r.fresh, k: r.k }, r.target, this.home);
      for (const g of p.grids) this.send({ type: 'grid', ...g });
      for (const [key, value] of Object.entries(p.target)) {
        if (this.sent[key] === value) continue;
        this.sent[key] = value;
        this.send({ type: 'live', key, value });
        changes += 1;
      }
      polyNote = p.note && `polymath: ${p.note}`;
    }
    let melodyNote = '';
    if (r.fresh && r.info.lab) this.melody.newTheme(); // a new groove: a new tune in its genre's style
    if (this.melody.on) {
      // the Scaler player when it is on (Scaler's own patterns), else the melody player's own tunes
      const m = this.scaler.on && this.scaler.ready ? this.scaler.bar({ ...r.info, fresh: r.fresh, k: r.k, bar }, r.target) : this.melody.bar({ ...r.info, crowd: this.crowdSteps });
      if (m.melody) this.send({ type: 'melody', ...m.melody }); // the Crowd Melody device's grid, in one message
      const start = (bar - 1) * this.ticksPerBar;
      for (const e of m.events) this.queue.push({ ...e, note: e.note ?? noteIn(e, this.melody.key), tick: start + e.at });
      melodyNote = m.note;
    }
    const why = [keyNote, r.note, polyNote, melodyNote, crowd && `the room: ${crowd}`].filter(Boolean).join('; ');
    if (why || changes) {
      this.log(`bar ${bar} · ${r.section} ${r.k + 1}/${r.len} · complexity ${r.complexity} · ${why || 'steady'} · ${changes} changes`);
      this.history.push({ bar, section: r.section, k: r.k, why, changes });
      if (this.history.length > 50) this.history.shift();
    }
  }

  // "darker", "busier", "no drums", "drop", ... heard from the next bar.
  steer(words) {
    const w = String(words).toLowerCase();
    let mel = false;
    // "key A minor", "key of C# dorian", "key Bb": the key, until Live's changes
    if (/\bkey now\b|change (the )?key now/.test(w)) {
      const ok = this.keyNow();
      this.log(`steer "${words}" -> ${ok ? `key ${this.melody.key.label}` : 'no key change waiting'}`);
      return { understood: ok, lean: this.lean() };
    }
    const km = w.match(/\bkey\b(?: of)?\s+(.*)/);
    if (km) {
      const key = parseKey(km[1], this.melody.key);
      if (key) this.setKey(key, 'your words');
      this.log(`steer "${words}" -> ${key ? `key ${key.label}` : 'not understood'}`);
      return { understood: !!key, lean: this.lean() };
    }
    if (/(new|change|another|different) (the )?(melody|theme|tune|hook)/.test(w)) {
      this.melody.newTheme();
      this.poly.renew();
      this.scaler.renew();
      mel = true;
    }
    // the lead: hold it, keep it, bring a kept one back, or Scaler's own tunes
    if (/\b(hold|lock|freeze) (the )?lead\b|\blead (hold|lock)\b/.test(w)) (this.scaler.hold = true), this.log('lead held: it stays through new grooves'), (mel = true);
    if (/\b(free|release|unlock|unhold) (the )?lead\b/.test(w)) (this.scaler.hold = false), this.log('lead free: a new groove writes a new one'), (mel = true);
    if (/\bkeep (the |this )?lead\b|\bkeep this\b|\bsave (the )?lead\b/.test(w)) {
      const i = this.scaler.keepLead();
      this.log(i ? `lead kept as lead ${i} (say "lead ${i}" to bring it back)` : 'no written lead to keep');
      mel = true;
    }
    const lm = w.match(/\b(?:kept )?lead (\d+)\b/);
    if (lm) {
      const ok = this.scaler.recallLead(Number(lm[1]));
      this.log(ok ? `lead ${lm[1]} back (held)` : `there is no kept lead ${lm[1]}`);
      mel = true;
    }
    if (/scaler lead|scaler('s)? (tunes|melod)/.test(w)) (this.scaler.source = 'scaler'), this.log('lead: Scaler tunes'), (mel = true);
    if (/written lead|write (the )?lead/.test(w)) (this.scaler.source = 'written'), this.log('lead: written on the chords'), (mel = true);
    if (/(lead (to|in|into) (the )?device|device lead|crowd melody( on)?$)/.test(w)) {
      this.scaler.leadTo = 'device';
      this.scaler.gridDue = true;
      this.log('lead: written into the Crowd Melody device (its grid, clocked by Chronology)');
      mel = true;
    }
    if (/lead (live|notes)|live lead|crowd melody off/.test(w)) (this.scaler.leadTo = 'notes'), this.log('lead: live notes again'), (mel = true);
    if (/scaler (off|stop)|stop (the )?scaler/.test(w)) {
      this.scaler.on = false;
      this.log('scaler player off: the melody player writes the tunes again');
      mel = true;
    } else if (/scaler( on| play)|^scaler$|play (the )?scaler/.test(w)) {
      if (!this.scaler.ready) this.log('scaler player: no bank (run tools/scaler_bank.py)');
      else {
        if (this.poly.on) this.usePoly(false);
        this.scaler.on = true;
        this.scaler.reset();
        this.useMelody(true);
        this.log('scaler player on: Scaler patterns play as live notes on lead, cine and bass (no Polymath)');
      }
      mel = true;
    }
    if (/polymath (off|stop)|stop polymath/.test(w)) {
      this.usePoly(false);
      mel = true;
    } else if (/polymath( on| play|$)|play polymath/.test(w)) {
      this.usePoly(true);
      mel = true;
    }
    if (/(melody|tune) off|no melody|stop (the )?melody/.test(w)) {
      this.useMelody(false);
      mel = true;
    } else if (/(melody|tune) on|bring (back )?(the )?melody|start (the )?melody/.test(w)) {
      if (this.poly.on) this.usePoly(false); // one of the two plays the parts
      this.useMelody(true);
      mel = true;
    }
    if (/bass (up|higher)/.test(w)) (this.melody.bassRegister = clamp(this.melody.bassRegister + 1, -1, 1)), (mel = true);
    else if (/bass (down|lower)/.test(w)) (this.melody.bassRegister = clamp(this.melody.bassRegister - 1, -1, 1)), (mel = true);
    else if (/higher/.test(w)) (this.melody.register = clamp(this.melody.register + 1, -1, 1)), (mel = true);
    else if (/lower/.test(w)) (this.melody.register = clamp(this.melody.register - 1, -1, 1)), (mel = true);
    if (/more notes|busier melody|more melod/.test(w)) (this.melody.densityBias = clamp(this.melody.densityBias + 1, -2, 2)), (mel = true);
    if (/fewer notes|less melody|sparser/.test(w)) (this.melody.densityBias = clamp(this.melody.densityBias - 1, -2, 2)), (mel = true);
    // the genre and variation rows: the program they ask for waits for Live's
    // launch point; the variation row turns over to a new genre at once
    const gv = w.match(/^\s*(?:groove|drummer|lab)\s+(genre|var|variation)\s+(.+?)\s*$/);
    if (gv && !mel) {
      const d = this.performer.drummer;
      const playing = d.program ? d.prog : null;
      const id = d.pick(gv[1] === 'genre' ? 'genre' : 'var', gv[2]);
      if (!id) {
        this.log(`steer "${words}" -> not understood`);
        return { understood: false, lean: this.lean(), verdict: null, lab: this.performer.labState() };
      }
      if (gv[1] === 'genre' && playing && d.rows().variations.some((v) => v.id === playing)) return { understood: true, lean: this.lean(), verdict: null, lab: this.performer.labState() };
      if (id === playing && gv[1] !== 'genre') return { understood: true, lean: this.lean(), verdict: null, lab: this.performer.labState() };
      const prog = PROGRAMS.find((p) => p.id === id);
      this.queueLaunch(() => this.performer.steer(`groove ${id}`), prog.name);
      this.log(`steer "${words}" -> ${prog.name}, waits for bar ${this.running ? this.nextLaunchBar() : 'now'}`);
      return { understood: true, lean: this.lean(), verdict: null, lab: this.performer.labState() };
    }
    // a groove pad (a program, off, again): wait for Live's launch point
    const pad = w.match(LAUNCH_WORDS);
    if (pad && !mel) {
      const what = pad[1] ?? '';
      const prog = PROGRAMS.find((p) => p.id === what);
      if (prog || /^(off|stop|again)$/.test(what) || !what) {
        const name = prog ? prog.name : what === 'again' ? 'the groove again' : what ? 'groove off' : 'the groove';
        this.queueLaunch(() => this.performer.steer(words), name);
        this.log(`steer "${words}" -> waits for bar ${this.running ? this.nextLaunchBar() : 'now'}`);
        return { understood: true, lean: this.lean(), verdict: null, lab: this.performer.labState() };
      }
    }
    const ok = this.performer.steer(words) || mel;
    const verdict = this.performer.verdict;
    if (verdict) this.log(`[groove] ${verdict.verdict.toUpperCase()} ${verdict.name} (cycle ${verdict.cycle}, bar ${verdict.bar})${verdict.words ? `: ${verdict.words}` : ''}`);
    this.log(`steer "${words}" -> ${ok ? JSON.stringify(this.lean()) : 'not understood'}`);
    return { understood: ok, lean: this.lean(), verdict, lab: this.performer.labState() };
  }

  lean() {
    const s = this.performer.s;
    return { tone: s.tone, energy: s.energyBias, complexity: s.complexityBias };
  }

  // A director's plan: { tone, energy, complexity } leans (-2..2) and/or
  // { section } to start at the next 8-bar line.
  plan(fields = {}) {
    const s = this.performer.s;
    if (Number.isFinite(fields.tone)) s.tone = clamp(fields.tone, -2, 2);
    if (Number.isFinite(fields.energy)) s.energyBias = clamp(fields.energy, -2, 2);
    if (Number.isFinite(fields.complexity)) s.complexityBias = clamp(fields.complexity, -2, 2);
    if (typeof fields.section === 'string') this.performer.forceSoon(fields.section);
    // { clip: { lead: true } }: a written clip plays that synth; its sequencers rest
    if (fields.clip && typeof fields.clip === 'object') Object.assign(s.clip, fields.clip);
    // { melody: true|false }: the melody player plays lead, cine and bass, or Polymath does
    if (typeof fields.melody === 'boolean') this.useMelody(fields.melody);
    // { bassLine: true|false }: the melody player plays the bass too, or Polymath does
    if (typeof fields.bassLine === 'boolean') this.useBassLine(fields.bassLine);
    // { key: "A minor" } or { key: { root: 9, scale: "Minor" } }
    if (typeof fields.key === 'string') this.setKey(parseKey(fields.key, this.melody.key), 'the plan');
    else if (fields.key && typeof fields.key === 'object') this.setKey(keyOf(fields.key.root, fields.key.scale ?? this.melody.key.name), 'the plan');
    // { style: "techno" | "breaks" | "house" | "progressive" | "auto" }: the drums' style
    if (typeof fields.style === 'string') {
      if (fields.style === 'auto') s.styleLock = false;
      else this.performer.setStyle(fields.style);
    }
    if (Number.isFinite(fields.early)) this.early = clamp(Math.round(fields.early), 0, 6);
    this.log(`plan: ${JSON.stringify(fields)}`);
  }

  // Votes from the phones since the last call: { darker: 3, busier: 1, ... }.
  addVotes(counts = {}) {
    for (const b of BUTTONS) {
      const n = Number(counts[b.id]);
      if (n > 0) this.votes[b.id] = (this.votes[b.id] ?? 0) + n;
    }
  }

  // At each 8-bar line: the votes add pressure (share of the votes x amount);
  // a vote also takes pressure off the opposite button; buttons nobody
  // pressed lose half their pressure. The button whose pressure reaches 1
  // moves the song one step. One step per 8 bars at most. Returns the button.
  crowdTurn(bar) {
    const total = Object.values(this.votes).reduce((a, b) => a + b, 0);
    for (const b of BUTTONS) {
      const share = total ? (this.votes[b.id] ?? 0) / total : 0;
      const against = total && OPPOSITE[b.id] ? (this.votes[OPPOSITE[b.id]] ?? 0) / total : 0;
      let p = this.pressure[b.id] ?? 0;
      if (share || against) p = Math.max(0, p + this.amount * (share - against));
      else p *= 0.5;
      this.pressure[b.id] = p < 0.01 ? 0 : p;
    }
    this.votes = {};
    const top = BUTTONS.filter((b) => this.pressure[b.id] >= 1).sort((a, b) => this.pressure[b.id] - this.pressure[a.id])[0];
    if (!top) return null;
    this.pressure[top.id] -= 1;
    const s = this.performer.s;
    if (top.step.tone) s.tone = clamp(s.tone + top.step.tone, -2, 2);
    if (top.step.energy) s.energyBias = clamp(s.energyBias + top.step.energy, -2, 2);
    if (top.step.busy) s.complexityBias = clamp(s.complexityBias + top.step.busy, -2, 2);
    this.crowdSteps[top.axis] = clamp(this.crowdSteps[top.axis] + top.dir, -3, 3);
    this.lastCrowd = { button: top.id, bar };
    return top.id;
  }

  // Where the room's steps put the crowd macros (0..1, 0.5 = centre), for the bridge.
  crowdMacros() {
    return Object.fromEntries(Object.entries(this.crowdSteps).map(([axis, n]) => [axis, 0.5 + n * 0.1]));
  }

  // Where the song is, for the artist panel; button pressure and the room's
  // last move, for the phones.
  music() {
    if (!this.running || !this.now) return { running: false };
    const r = this.now;
    return {
      running: true,
      section: r.section,
      bar: r.k + 1,
      of: r.len,
      dropIn: this.performer.dropIn(),
      complexity: r.complexity,
      pressure: Object.fromEntries(BUTTONS.map((b) => [b.id, Math.round(Math.min(1, this.pressure[b.id] ?? 0) * 100) / 100])),
      moved: this.lastCrowd && this.bar - this.lastCrowd.bar < PHRASE * 2 ? this.lastCrowd.button : null,
    };
  }

  state() {
    return {
      running: this.running,
      section: this.now?.section ?? null,
      lean: this.lean(),
      amount: this.amount,
      votes: this.votes,
      pressure: this.pressure,
      crowdSteps: this.crowdSteps,
      poly: this.poly.state(),
      scaler: this.scaler.state(),
      melody: { on: this.melody.on, key: this.melody.key.label, keyNext: (this.keySwitch ?? this.pendingKey)?.key.label ?? null, bassLine: this.melody.bassOn, register: this.melody.register, bassRegister: this.melody.bassRegister, density: this.melody.densityBias, early: this.early },
      drums: { style: this.performer.s.style, next: this.performer.s.styleNext, auto: !this.performer.s.styleLock },
      lab: this.performer.labState(),
      launch: { bars: this.launchBars ?? 1, next: this.launch ? { name: this.launch.name, bar: this.nextLaunchBar() } : null },
      music: this.music(),
      history: this.history.slice(-8),
    };
  }
}
