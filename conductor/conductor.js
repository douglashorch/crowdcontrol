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
import { Performer, DEFAULT_HOME, SECTIONS } from './performer.js';
import { PROGRAMS } from './programs.js';
import { Melody, CHANNELS, BASS_CH, keyOf, parseKey, noteIn } from './melody.js';
import { toneOf, scaleFor, nextScale } from './tone.js';
import { DRUM_CHANNELS, DRUM_CH } from './drumnotes.js';
import { ONE_SHOTS, TOGGLES } from './moves.js';
import { SPICES } from './spices.js';
import { toMainClock } from './mainclock.js';
import { Drift } from './drift.js';
import { MelodyClock, laneHitsAt, letterClock, PARKED } from './melodyclock.js';
import { MelodyLanes, RHYTHMS, LANE_LEAD } from './melodylanes.js';
import { drumOf, drumIn, melodyIn, awake, LAST } from './layers.js';
import { LANE_LETTERS, CONDUCTOR_HUB, handsOffHub } from '../shared/live.js';
import { PolyPlayer } from './polyplayer.js';
import { ScalerPlayer } from './scalerplayer.js';
import { bandAt, textureOf, fxPulls, TRACKS } from './band.js';
import { soundAt } from './sounds.js';
import { gesturesAt, flicksAt, restLean, HANDS, FLICK_BARS } from './gestures.js';
import { partsAt, partRest, partFlicksAt } from './bandhands.js';
import { BUTTONS, OPPOSITE } from '../shared/buttons.js';

// How far ahead of Live's clock the Hands run, in bars (about 75 ms at 128 BPM).
const HANDS_LOOK = 0.04;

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
const FULL = 3; // a mood's steps from the centre to all the way
const TAPS = 4; // quick taps: this many in one direction = all the way (the Host's Reaction knob)
const PLAN_ONLY = /^steps\.\w+$/; // the drummer's Steps per drum: Live gets each lane's own (steps.perc.2)
const DRUM_MUTE = /^mute\.(kick|snare|cymbals|perc)\.[1-4]$/;

// THIN / THICKEN: a Trigger value (0-100) at step n (-6..6). Down:
// 15 % less each step (-6 = a tenth of it). Up: a sixth of the way to 100 each step.
export const THICK_STEPS = 6;
export const thickened = (v, n) => (n < 0 ? v * (1 + n * 0.15) : v + (100 - v) * (n / THICK_STEPS));

export class Conductor {
  constructor({ send, log = () => {}, rng = seeded(), ticksPerBar = 96, leadTicks = 6, home = DEFAULT_HOME } = {}) {
    // The last door to the melody devices: with his Crowd Melody Chronology in
    // the set a device only ever hears one of that Chronology's letters (his rule
    // 2026-12-23: "They only use J, I, H, and G"), or A while it rests (he
    // agreed: a lane mute would silence every device on that lane).
    this.send = (m) => {
      if (this.ownLetters && (m.type === 'melody' || m.type === 'melodyClock') && m.clock) m = { ...m, clock: letterClock(m.rest ? PARKED : this.ownLetters[(this.lanes.at[m.part] ?? 1) - 1]) };
      // START in layers (layers.js): a part that is not in yet keeps its grid here
      if ((m.type === 'melody' || m.type === 'melodyClock') && this.running && !melodyIn(this.layer, m.part)) {
        if (m.type === 'melody') this.kept[m.part] = m;
        return;
      }
      send(m);
    };
    this.layered = false; // START brings its parts in one by one (the bridge turns it on)
    this.layer = LAST; // bars since START
    this.kept = {}; // part -> the grid it starts with
    this.log = log;
    this.rng = rng;
    this.ticksPerBar = ticksPerBar;
    // Pulses before the downbeat that a bar's moves go out. Live's OSC server
    // acts on messages every 100 ms, so 4 pulses (79 ms at 127 BPM) was
    // sometimes too late and the downbeat played the old bar's knobs; 6
    // pulses is 118 ms at 127 BPM, 100 ms at 150.
    this.leadTicks = leadTicks;
    this.home = home;
    this.running = false;
    // The artist's Crowd amount, 0..1: how much the room's votes move the song.
    // At 1, a room all pressing one button moves the song one step every
    // 8 bars; at 0.25, one step every 32 bars; at 0, never.
    this.amount = 0.25;
    // Quick taps (his call 2026-12-11, for testing until many phones vote):
    // every tap moves its mood at once, and 4 taps in one direction take it
    // all the way (4 = the Reaction knob's start). A tap
    // on the opposite button takes it back one tap. The Crowd amount is
    // ignored, except 0 still keeps the crowd out. Off = the 8-bar votes.
    this.quick = true;
    // The Host's eight knobs (his ask 2026-12-22): how much of the room's
    // push is let through. master = all five moods, limits = each mood on
    // its own (the bridge ties them to the iPad's influence). The room's own
    // steps (crowdSteps) stay as voted; heard() is what the music gets.
    this.master = 1;
    this.limits = { colour: 1, energy: 1, complexity: 1, space: 1, texture: 1 };
    this.taps = TAPS; // Reaction: taps to push a mood all the way
    this.fade = 0; // Fade: bars for a full push to drift back to the centre; 0 = it stays
    // Notes go out this many clock pulses early (1 pulse = 1/24 beat), to
    // make up for Live taking a moment to play a note it receives.
    this.early = 0;
    this.melody = new Melody({ rng });
    this.poly = new PolyPlayer({ rng }); // the bridge gives it the phrase bank
    this.scaler = new ScalerPlayer({ rng }); // Scaler patterns as live notes; the bridge gives it its bank
    this.queue = []; // notes waiting for their pulse: { tick, ch, note, vel, len }
    // A drum lane goes on or off this many pulses before the bar line (or
    // before a fill starts). Measured 2026-12-04: over OSC a mute lands up to
    // 100 ms after it is sent, so the last 16th before a fill was sometimes
    // cut and the downbeat after it sometimes lost; over his MIDI mapping it
    // lands within 5 ms. 2 pulses is after the bar's last 16th and 32nd.
    this.muteLead = 2;
    this.later = []; // Drum Lab button presses waiting for Live's launch point
    this.held = []; // notes sounding: { ch, note, off }
    this.lastTick = null;
    this.liveKeySeen = null; // the last key Live reported ("5|Phrygian")
    // Tone moves Live's scale (tone.js): from HIS key, one scale at a time
    this.toneScale = true; // "tone scale off" leaves Live's scale alone
    this.homeKey = null; // the key he (or his Keyfinder) set: { root, name }
    this.scaleNow = null; // the scale name we last put into Live, null = his own
    this.scaleWait = null; // his key just changed: no move until the room's tone does (this tone)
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
  // The drum lanes as Live holds them (the bridge reads the four Chronology
  // devices about once a second). If the lane that clocks the Crowd Melody
  // devices went quiet (a Selfie recall, his hand), they move to a lane that
  // runs, at once, so the melody keeps playing; the bass goes onto the kick
  // lane Z when it plays four a bar, and off it when it stops. Returns the
  // messages sent, or null.
  liveDrums(v) {
    const sc = this.scaler;
    sc.liveKnobs = v;
    if (!this.running || !this.melody.on) return null;
    if (this.ownLetters) return null; // the melodies run on his own Crowd Melody lanes (J I H G): a drum lane that stops moves nothing
    if (this.melodyClock.active) return null; // in a groove the next bar line moves the melody (melodyclock.js)
    const msgs = sc.clockCheck();
    if (!msgs.length) return null;
    for (const m of msgs) this.send(m.masks ? { type: 'melody', ...m } : { type: 'melodyClock', ...m });
    const said = msgs.map((m) => `${m.part} ${String.fromCharCode(64 + m.clock)}${m.masks ? (m.steps === 16 ? ' (on the kick, quarter notes)' : ' (8th notes)') : ''}`);
    this.log(`Crowd Melody clock -> ${said.join(', ')}: its lane changed in Live; the melody keeps playing`);
    return msgs;
  }

  // Only a CHANGE in Live moves the key, so a key set by words holds until
  // the set itself changes key.
  liveKey(root, name) {
    const seen = `${root}|${name}`;
    if (seen === this.liveKeySeen) return;
    this.liveKeySeen = seen;
    if (!(this.homeKey && root === this.homeKey.root && name === (this.scaleNow ?? this.homeKey.name))) {
      // his change: his key is the new neutral, and it stays as he set it
      // until the room moves Tone again (a DJ track may be playing in it)
      this.scaleWait = this.homeKey ? toneOf(this.settled.colour) : null;
      this.homeKey = { root, name };
      this.scaleNow = null;
    }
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

  // At each 8-bar line: Live's scale one step toward the room's tone.
  scaleLine() {
    if (!this.homeKey) return;
    const t = this.toneScale ? toneOf(this.settled.colour) : 0;
    if (this.scaleWait === t) return;
    this.scaleWait = null;
    const want = scaleFor(this.homeKey.name, t);
    const now = this.scaleNow ?? this.homeKey.name;
    if (want && want !== now) this.putScale(nextScale(now, want), 'the room');
  }

  // His own scale back into Live (STOP, the Host off, "tone scale off").
  scaleHome() {
    if (this.homeKey && this.scaleNow && this.scaleNow !== this.homeKey.name) this.putScale(this.homeKey.name, 'yours again');
  }

  putScale(name, why) {
    this.log(`scale: ${this.scaleNow ?? this.homeKey.name} -> ${name} (${why})`);
    this.scaleNow = name;
    this.send({ type: 'scale', name });
  }

  // Play a waiting key change now ("key now").
  keyNow() {
    const k = this.keySwitch?.key ?? this.pendingKey?.key;
    if (k) this.setKey(k, 'Live, now');
    return !!k;
  }

  // The drums whose lane Shifts a macro holds in Live (bridge.js answers).
  shiftLocked() {
    return [];
  }

  // Can the drift reach its knobs? (bridge.js answers: false when a macro holds one)
  canDrift() {
    return true;
  }

  // The drift is over, or its place in the song is gone.
  endDrift() {
    this.timed = this.timed.filter((e) => e.msg.type !== 'live'); // no late Reset message into what comes next
    this.drift.stop();
  }

  reset() {
    this.drift = new Drift();
    this.straight = new Set(); // drums that play this groove without swing
    this.resting = '';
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
    this.settled = { ...this.crowdSteps }; // the steps the music follows: caught up at each 8-bar line, within the limits
    this.settledVotes = { ...this.crowdSteps }; // the same line's steps as voted
    this.crowdBars = 0; // bars counted, also when the song jumps back
    this.tapped = {}; // when each mood was last tapped, in those bars
    this.lastCrowd = null; // { button, bar } of the room's last step
    this.launch = null; // a groove pad waiting for Live's next launch point: { run, name }
    this.timed = []; // lane mutes waiting for their pulse: { tick, msg }
    this.lane = {}; // 'mute.kick.1' -> that lane's mute as last booked
    this.melodyClock = new MelodyClock(); // which drum lane each melody device follows
    this.lanesBefore = null; // the last bar's drum knobs as sent
    this.lanes = new MelodyLanes(); // the rhythms of the melodies' own Chronology
    this.layer = this.layered ? -1 : LAST;
    this.kept = {};
  }

  // The melody devices that may be on now; null = all of them (layers.js).
  awakeParts() {
    if (!this.running || this.layer >= LAST) return null;
    const half = this.lastTick !== null && this.nowBar !== undefined && this.lastTick >= (this.nowBar - 0.5) * this.ticksPerBar;
    return awake(this.layer, half);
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
    this.lanes.reset();
    this.log('conductor on');
  }

  stop() {
    this.running = false;
    this.scaleHome();
    this.keyNow();
    this.allOff();
    this.log('conductor off (everything stays as it is)');
  }

  // STOP on the iPad (his asks 2026-12-12: "everything you're doing should
  // stop when I press Stop", then "I don't want my patterns to be muted
  // too"): only what the conductor itself plays goes silent. Its notes end
  // and the grids it wrote into the Crowd Melody devices are emptied. No
  // drum lane is muted: the bridge puts his own drum settings back instead
  // (bridge.js), so his Chronology pattern plays on.
  // parts = only these melody devices (STOP in layers takes them out in turn)
  silence(parts = ['lead', 'cine', 'bass', 'acid', 'sub', 'keys', 'amb', 'fx']) {
    this.lanes.reset();
    this.timed = [];
    this.melodyClock.reset();
    for (const part of parts) this.send({ type: 'melody', part, masks: new Array(32).fill(0) });
    this.allOff();
    this.log(`STOP: notes ended, the melody grids emptied (${parts.join(', ')}); no lane muted`);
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
    if (this.held.length || this.queue.length) for (const ch of [...CHANNELS, ...DRUM_CHANNELS]) this.send({ type: 'allNotesOff', ch });
    this.held = [];
    this.queue = [];
  }

  // Send the notes that belong to this pulse (and end the ones that are done).
  playNotes(tick) {
    if (this.lastTick !== null && tick < this.lastTick - 4) {
      this.allOff(); // the song jumped back
      this.timed = [];
      this.endDrift();
      this.lane = {}; // every lane's mute goes out again on the next bar line
      this.melodyClock.lose();
      if (this.keySwitch) this.keyNow();
    }
    this.lastTick = tick;
    const now = tick + this.early;
    if (this.timed.length && this.timed.some((e) => e.tick <= tick)) {
      const due = this.timed.filter((e) => e.tick <= tick);
      this.timed = this.timed.filter((e) => e.tick > tick);
      for (const e of due) this.send(e.msg);
    }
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

  // His Crowd Melody Chronology came into the set (letters of its lanes 1-4) or left it (null).
  setMelodyClock(letters) {
    this.ownLetters = letters;
    this.scaler.own = !!letters;
    this.lanes.reset();
    this.melodyClock.reset();
  }

  // Live started again after a stop (or jumped there). The bar that was
  // playing goes out once more, every knob and every lane, so whatever changed
  // in Live meanwhile (a Selfie he recalled, a knob he turned) fits the plan
  // again; the song form goes on from that bar at the next bar line.
  resume(pos) {
    if (!this.running || !this.started || !this.now) return;
    if (this.lastTick === null || Math.abs(pos.tick - this.lastTick) > 4) {
      this.allOff();
      this.timed = []; // booked for the old place in the song
    }
    this.endDrift(); // Live restarted the lanes: a new lead-in on the next bar line
    this.melodyClock.lose(); // the devices count from 0 again
    this.sent = {};
    this.lane = {};
    const { target } = toMainClock(this.now.target, { locked: this.shiftLocked() });
    for (const key of this.straight) target[key] = 0;
    for (const [key, value] of Object.entries(target)) {
      if (!drumIn(this.layer, drumOf(key))) continue; // not in yet
      if (DRUM_MUTE.test(key)) {
        const [, part, lane] = key.split('.');
        this.lane[key] = value;
        this.send({ type: 'drumMute', key, part, lane: Number(lane), mute: value });
      } else if (!key.startsWith('poly') && !PLAN_ONLY.test(key)) {
        this.sent[key] = value;
        this.send({ type: 'live', key, value, fresh: true });
      }
    }
    this.log(`Live starts at bar ${pos.bar}: the groove goes out again and moves on from here`);
  }

  // A clock pulse. Plans each bar a few pulses before it starts. If switched
  // on mid-bar, the first bar's state goes out right away.
  onTick(pos) {
    if (!this.running) {
      // the crowd still moves the effects over his own set, so its bars count on
      if (pos.inBar === 0) this.crowdBar(pos.bar);
      return;
    }
    if (!this.started) {
      this.started = true;
      this.barLine(pos.bar);
      this.melodyClock.lose(); // it began inside the bar: count from the next bar line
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

  // One bar with the conductor off (his ruling 2026-12-22: everything that
  // affects the crowd works then too).
  crowdBar(bar) {
    this.crowdLine(bar);
    if ((bar - 1) % PHRASE === 0) this.crowdTurn(bar); // the 8-bar votes, with quick taps off
  }

  // What every bar does to the crowd's push, conductor on or off.
  crowdLine(bar) {
    this.bar = bar;
    this.crowdBars += 1;
    this.homeStep(); // CROWD TO NEUTRAL, when it is under way
    this.fadeStep(); // the Host's Fade knob
  }

  // Does the song move? (the bridge answers from Live's clock)
  songPlays() {
    return this.running;
  }

  barLine(bar) {
    this.crowdLine(bar);
    const layerWas = this.layer;
    if (this.layer < LAST) this.layer += 1; // START in layers: the next parts come in
    if (this.launch && (bar - 1) % (this.launchBars ?? 1) === 0) {
      const { run, name } = this.launch;
      this.launch = null;
      run();
      this.log(`[groove] ${name} now (bar ${bar})`);
    }
    if (this.later.length && (bar - 1) % (this.launchBars ?? 1) === 0) for (const words of this.later.splice(0)) this.performer.steer(words);
    const crowd = (bar - 1) % PHRASE === 0 ? this.crowdTurn(bar) : null;
    this.performer.drummer.crowd = this.settled; // the room steers the drums too, from the 8-bar line
    this.performer.drummer.clockLane = null; // Darker may cut any lane: the melody moves to one that runs (melodyclock.js)
    if ((bar - 1) % PHRASE === 0 && !this.frozen) this.scaleLine();
    {
      // the move row follows Live's launch quantization, like the groove pads
      const q = this.launchBars ?? 1;
      Object.assign(this.performer.drummer, { quant: q, toLine: (q - ((bar - 1) % q)) % q });
    }
    // FREEZE ALL (his ask 2026-12-13: "pins all of your patterns ... it should
    // override everything automated that you're doing"): the bar that plays
    // now repeats. The performer is not asked for a new bar, so nothing
    // evolves, no cycle turns, no move lands; the melody devices keep the
    // grids they hold. His buttons wait until he lets go.
    let r;
    if (this.frozen) r = { ...this.frozen, fresh: false, drumEvents: [], cut: null, note: 'FROZEN' };
    else {
      r = this.performer.bar();
      // it takes hold on a plain bar (not in the middle of a fill or a move)
      if (this.freezeDue && !(r.drumEvents ?? []).length && r.cut == null && !this.performer.drummer?.active) {
        this.frozen = r;
        this.freezeDue = false;
        this.log(`FREEZE ALL: bar ${bar} repeats until you let go`);
      }
    }
    // THIN / THICKEN (his "just using the trigger"): the same patterns, more
    // or fewer of their notes. Trigger is the chance a step plays. Every drum,
    // the kick too (his call 2026-12-13); the bridge does the same on the
    // melody devices, the bass too (crowd-trigger.js).
    if (this.thick) {
      const target = { ...r.target };
      for (const p of ['kick', 'snare', 'cymbals', 'perc']) if (typeof target[`trig.${p}`] === 'number') target[`trig.${p}`] = Math.round(thickened(target[`trig.${p}`], this.thick));
      r = { ...r, target };
    }
    this.now = r;
    this.nowBar = bar;
    // the bars played, for the rolling track on the iPad (bridge/groovebar.js)
    this.played = (this.played ?? 0) + 1;
    this.trail = [...(this.trail ?? []), { section: r.section, k: r.k }].slice(-16);
    if (r.fresh) this.sent = {}; // a new groove: send every knob (Live may hold a Selfie preset)
    if (r.fresh) this.lane = {};
    // A new pattern takes the drums back (his ask 2026-12-12: "when you bring
    // in new drum patterns, it should unmute. It should change my changes"):
    // at the top of every 32-bar cycle, and of every section of the set,
    // every knob and every lane mute goes out again, so a lane he muted or a
    // knob he turned on the Beatstep follows the new pattern. Between those
    // points his changes stay. (Not marked fresh: a value Live already holds
    // changes nothing there, so this costs Live next to nothing.)
    if (r.k === 0 && !r.fresh && !this.frozen) {
      this.sent = {};
      this.lane = {};
    }
    let changes = 0;
    const line = (bar - 1) * this.ticksPerBar; // this bar's downbeat, in pulses
    const book = (key, mute, tick) => {
      const [, part, lane] = key.split('.');
      this.timed.push({ tick, msg: { type: 'drumMute', key, part, lane: Number(lane), mute } });
      this.lane[key] = mute;
      changes += 1;
    };
    // Main Clock always 1/32, and one shared Shift where a macro holds the lanes' own (mainclock.js)
    const live = toMainClock(r.target, { locked: this.shiftLocked() });
    if (!CONDUCTOR_HUB) handsOffHub(live.target, { lab: !!r.info?.lab, keep: this.scaler.on && this.scaler.leadTo === 'device' ? this.scaler.lane : null });
    // a drum that had to play a bar straight stays straight until the next
    // groove: swing that comes and goes from bar to bar is no groove
    if (r.fresh) this.straight = new Set();
    for (const p of ['kick', 'snare', 'cymbals', 'perc']) {
      const key = `swing.${p}`;
      if (r.target[key] && live.target[key] === 0) this.straight.add(key);
      if (this.straight.has(key)) live.target[key] = 0;
    }
    // the percussion may run on over the bar lines (drift.js)
    const plan = r.info?.lab && !this.shiftLocked().length && this.canDrift() ? PROGRAMS.find((x) => x.id === this.performer.drummer?.prog)?.drift : null;
    const d = this.drift.bar(plan, { bar, k: r.k, fresh: !!r.fresh, frozen: !!this.frozen, wanted: r.target, target: live.target });
    this.scaler.drifting = new Set(this.drift.held ? Object.keys(plan.lanes).map((l) => LANE_LETTERS[plan.part][l - 1]) : []);
    if (d.stopped || r.fresh) this.timed = this.timed.filter((e) => e.msg.type !== 'live');
    if (live.rests.join() !== this.resting) {
      this.resting = live.rests.join();
      if (live.rests.length) this.log(`one Shift for all drums (${live.shift + 1}): resting ${this.resting}`);
    }
    for (const [key, value] of Object.entries(live.target)) {
      const drum = drumOf(key);
      if (!drumIn(this.layer, drum)) continue; // START in layers: this drum still plays his pattern
      const comesIn = drum !== null && !drumIn(layerWas, drum);
      if (DRUM_MUTE.test(key)) {
        // a drum lane on or off: on the pulse, just before the bar line
        if (this.lane[key] !== value) book(key, value, line - this.muteLead);
        continue;
      }
      if (PLAN_ONLY.test(key)) continue;
      const polyKey = key.startsWith('poly.') || key.startsWith('polyport.');
      if (this.poly.on && polyKey) continue; // the Polymath player has them
      if (this.scaler.on && this.melody.on && polyKey) continue; // Polymath is not playing: leave its knobs alone (each move costs Live CPU)
      if (this.sent[key] === value) continue;
      this.sent[key] = value;
      this.send({ type: 'live', key, value, fresh: !!r.fresh || comesIn }); // fresh: the bridge makes sure Live's devices really take it
      changes += 1;
    }
    if (d.mid) {
      // after the bar's own knobs: Chronology's Reset Interval, half a bar before it matters
      const key = `reset.${plan.part}`;
      this.timed.push({ tick: line + this.ticksPerBar / 2, msg: { type: 'live', key, value: d.mid } });
      this.sent[key] = d.mid;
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
      const p = this.poly.bar({ ...r.info, fresh: r.fresh, k: r.k }, live.target, this.home);
      for (const g of p.grids) this.send({ type: 'grid', ...g });
      for (const [key, value] of Object.entries(p.target)) {
        if (this.sent[key] === value) continue;
        this.sent[key] = value;
        this.send({ type: 'live', key, value });
        changes += 1;
      }
      polyNote = p.note && `polymath: ${p.note}`;
    }
    // a fill takes over mid-bar: the lanes that play go silent just before
    // its first note, and the next bar line brings back the ones it needs
    if (r.cut != null) for (const [key, value] of Object.entries(live.target)) if (DRUM_MUTE.test(key) && value === false && drumIn(this.layer, drumOf(key))) book(key, true, line + r.cut - this.muteLead);
    // the drummer's live notes (drumnotes.js): fills, rolls, and the breaks' whole groove
    for (const e of r.drumEvents ?? []) if (drumIn(this.layer, Object.keys(DRUM_CH).find((p) => DRUM_CH[p] === e.ch) ?? null)) this.queue.push({ ch: e.ch, note: e.note, vel: e.vel, len: e.len, tick: (bar - 1) * this.ticksPerBar + e.at });
    let melodyNote = '';
    let clockNote = '';
    // START in layers: a part that comes in starts its count on this bar line
    const joining = Object.keys(this.kept).filter((p) => melodyIn(this.layer, p));
    for (const p of joining) delete this.melodyClock.parts[p];
    if (r.fresh && r.info.lab) this.melody.newTheme(); // a new groove: a new tune in its genre's style
    // frozen, with the parts in the Crowd Melody devices: the devices play on by themselves
    const still = this.frozen && this.scaler.on && this.scaler.ready && this.scaler.leadTo === 'device';
    if (this.melody.on && this.frozen && !still) {
      // frozen, with the parts as live notes: the last bar's notes play again
      const start = (bar - 1) * this.ticksPerBar;
      for (const e of this.lastMel ?? []) this.queue.push({ ...e, tick: start + e.at });
    } else if (this.melody.on && !still) {
      // the Scaler player when it is on (Scaler's own patterns), else the melody player's own tunes
      const m = this.scaler.on && this.scaler.ready ? this.scaler.bar({ ...r.info, fresh: r.fresh, k: r.k, bar }, live.target) : this.melody.bar({ ...r.info, crowd: this.settled });
      const device = this.scaler.on && this.scaler.ready && this.scaler.leadTo === 'device';
      const own = device && this.ownLetters && this.scaler.music() ? this.ownLetters : null;
      const music = device && !own && r.info?.lab ? this.scaler.music() : null;
      if (own) {
        // his Crowd Melody Chronology: each part on its own lane, whatever the drums do
        const l = this.lanes.bar(bar, { moods: this.scaler.moods, bass: this.scaler.music().bass.shape, kind: this.scaler.full ? 'pad' : this.scaler.cine?.written?.kind, songs: this.scaler.songs });
        for (const set of l.set) this.timed.push({ tick: line - Math.min(LANE_LEAD, this.leadTicks), msg: { type: 'melodyLane', ...set } });
        const lanes = Object.fromEntries([1, 2, 3, 4].map((n) => [own[n - 1], { hits: RHYTHMS[this.lanes.now[n]].hits, sure: true }]));
        const f = this.melodyClock.bar(bar, this.scaler.ownMusic(this.lanes, bar), lanes, Object.fromEntries(Object.entries(this.lanes.at).map(([p, n]) => [p, own[n - 1]])));
        for (const msg of f.now) this.timed.push({ tick: line - this.muteLead, msg });
        for (const e of f.later) this.timed.push({ tick: line + e.tick, msg: e.msg });
        if (l.set.length) this.melodyClock.lose(); // the knobs may land a hair after the bar line: count once more on the next one
        clockNote = l.notes.length ? `melody clock: ${l.notes.join(', ')}` : '';
      } else if (music) {
        // a groove: each part on the drum lane that fits it, moved before its lane goes quiet
        const lanes = laneHitsAt(live.target, { before: this.lanesBefore, live: this.scaler.liveKnobs, drifting: this.scaler.drifting });
        const f = this.melodyClock.bar(bar, music, lanes);
        for (const msg of f.now) this.timed.push({ tick: line - this.muteLead, msg });
        for (const e of f.later) this.timed.push({ tick: line + e.tick, msg: e.msg });
        clockNote = f.notes.length ? `melody: ${f.notes.join(', ')}` : '';
      } else {
        if (this.melodyClock.active) {
          // out of the grooves: the devices get their plain grids again
          this.melodyClock.reset();
          if (this.scaler.now) for (const p of ['lead', 'bass', 'cine']) if (this.scaler.now[p]) this.send({ type: 'melody', ...this.scaler.dress(p, live.target) });
        }
        for (const p of joining) this.send(this.kept[p]); // written while it was still out
        for (const g of m.melody ?? []) this.send({ type: 'melody', ...g }); // a Crowd Melody device's grid, one message each
      }
      const start = (bar - 1) * this.ticksPerBar;
      this.lastMel = m.events.map((e) => ({ ...e, note: e.note ?? noteIn(e, this.melody.key) }));
      for (const e of this.lastMel) this.queue.push({ ...e, tick: start + e.at });
      melodyNote = m.note;
      // EVOLVE's ending: a fill on the drums as the old melody hands over (band.js plays it on the whole band)
      const sc = this.scaler;
      const until = sc.on && sc.evolve && sc.leadTo === 'device' ? sc.state().untilNew : null;
      if (until !== null && until <= 3 && this.evolveFill !== sc.songs && this.performer.drummer?.prog) {
        this.evolveFill = sc.songs;
        this.performer.drummer.move('fill');
      }
    }
    for (const p of joining) delete this.kept[p];
    if (r.cut != null && !this.ownLetters) this.melodyClock.lose(); // the fill takes the lanes away mid-bar
    this.lanesBefore = live.target;
    const why = [keyNote, r.note, polyNote, melodyNote, clockNote, crowd && `the room: ${crowd}`].filter(Boolean).join('; ');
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
    // "tone scale off" / "on": may Darker and Brighter change Live's scale?
    const ts = w.match(/^\s*tone scale (on|off)\s*$/);
    if (ts) {
      this.toneScale = ts[1] === 'on';
      this.scaleWait = null;
      if (!this.toneScale) this.scaleHome();
      this.log(`Tone ${this.toneScale ? 'moves' : 'leaves'} Live's scale${this.toneScale ? '' : ' alone'}`);
      return { understood: true, lean: this.lean() };
    }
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
    // "new melody": with the Scaler player (the Crowd Melody devices), new
    // bass, cine and lead together on the next bar, all on the same chords
    // (his ask 2026-12-03); "new lead" changes the lead alone
    if (/(new|change|another|different) (the )?(melody|theme|tune|hook)/.test(w)) {
      this.melody.newTheme();
      this.poly.renew();
      if (this.scaler.on) {
        const fav = this.scaler.newSong();
        if (fav) this.log(`new melody: favorite ${fav.id} comes back (${Math.round(this.scaler.favorites.newShare * 100)} % new, the rest liked)`);
      } else this.scaler.renew();
      mel = true;
    }
    // NEW vs LIKED (his ask 2026-12-10): how many new melodies are newly
    // written and how many are liked ones. "more new" / "more liked" move it
    // 10 %, "mix 60" sets 60 % new.
    const mix = w.match(/^\s*(?:more (new|liked)|mix (?:new )?(\d{1,3}) ?%?)\s*$/);
    if (mix && this.scaler.favorites) {
      const fv = this.scaler.favorites;
      const v = fv.setNewShare(mix[2] !== undefined ? Number(mix[2]) / 100 : fv.newShare + (mix[1] === 'new' ? 0.1 : -0.1));
      this.log(`new melodies: ${Math.round(v * 100)} % newly written, ${Math.round((1 - v) * 100)} % from the ${fv.liked.length} you liked`);
      return { understood: true, lean: this.lean() };
    }
    // AUTO TRIGGER (his ask 2026-12-10): the bridge shares the Crowd Melody
    // Trigger knobs with his hand (bridge/crowd-trigger.js, set as
    // this.trigger by the bridge). "auto trigger" flips it.
    // "hands on" / "hands off": the drums' effect gestures through the
    // regular groove (gestures.js), for comparing with and without
    const hm = w.match(/^\s*hands (on|off)\s*$/);
    if (hm) {
      this.handsOff = hm[1] === 'off';
      this.log(this.handsOff ? 'hands off: the drums\' macros rest between your moves, and the room turns them directly again' : 'hands on: the drums\' macros play through the groove, and the room steers them through the interpreter');
      return { understood: true, lean: this.lean() };
    }
    // "crowd fx home": the crowd macros forget his hand's offsets (bridge/crowd-fx.js)
    if (/\bcrowd ?fx home\b/.test(w) && this.crowdFx) {
      const n = this.crowdFx.home();
      this.log(`crowd fx home: ${n} macro${n === 1 ? '' : 's'} follow the room again`);
      return { understood: true, lean: this.lean() };
    }
    const at = w.match(/\bauto ?trigger\b(?: (on|off))?/);
    if (at && this.trigger) {
      const on = this.trigger.setAuto(at[1] === 'on' ? true : at[1] === 'off' ? false : undefined);
      this.log(on ? 'auto trigger on: the bridge plays the Trigger knobs; your hand still wins (8 still bars, then it carries on from your setting)' : 'auto trigger off: the Trigger knobs are all yours');
      return { understood: true, lean: this.lean() };
    }
    // EVOLVE: the lead (and every second time the cine) turns into a new
    // tune a few notes a bar, endlessly. "evolve melody" flips it,
    // "evolve on" / "evolve off" set it.
    const ev = w.match(/\b(?:evolve|evolving)\b(?: (?:the )?(?:melody|lead|tune))?(?: (on|off|stop))?|\bstop evolving\b/);
    if (ev) {
      const on = this.scaler.setEvolve(/stop evolving/.test(w) || ev[1] === 'off' || ev[1] === 'stop' ? false : ev[1] === 'on' ? true : undefined);
      this.log(on ? `evolve on: the lead turns into a new tune, a few notes a bar${this.scaler.leadTo === 'device' ? '' : ' (only with the Crowd Melody devices: say "device lead")'}` : 'evolve off: the lead stays as it is now');
      mel = true;
    }
    // LIKE / DISLIKE / FAVORITE (his ask 2026-12-10, buttons on the TouchOSC
    // page): the bass, lead and cine that play now, together (favorites.js)
    if (/^\s*(?:dislike|ban|hate)(?: (?:the |this )?(?:melody|song|tune))?\s*$/.test(w)) {
      const r = this.scaler.dislike();
      this.log(`disliked: never again${r.removed ? `, favorite ${r.removed.id} left the bank` : ''}; a new melody comes in at the top of the loop`);
      mel = true;
    } else if (/^\s*(?:like|love|save)(?: (?:the |this )?(?:melody|song|tune))?\s*$/.test(w)) {
      const r = this.scaler.like({ genre: this.performer.labState?.()?.genre ?? null });
      this.log(r.fav ? (r.added ? `liked: favorite ${r.fav.id} saved` : `already favorite ${r.fav.id}`) : 'nothing to like yet (the devices hold no melody)');
      mel = true;
    }
    if (/^\s*(?:play )?(?:a |the next )?(?:favou?rite|faves?)(?: melody)?\s*$/.test(w)) {
      const fav = this.scaler.playFavorite();
      this.log(fav ? `favorite ${fav.id} comes in at the top of the next 4-bar loop` : 'no favorites yet: press LIKE first');
      mel = true;
    }
    if (/\bnew lead\b/.test(w)) {
      this.scaler.renew();
      mel = true;
    }
    if (/\bnew (song|parts|everything)\b|write (a )?new song/.test(w)) {
      this.scaler.newSong();
      this.log('new song: new bass, cine and lead on the next bar');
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
      this.log('lead, bass and cine: written into the Crowd Melody devices (their grids, clocked by Chronology)');
      mel = true;
    }
    if (/lead (live|notes)|live lead|crowd melody off/.test(w)) (this.scaler.leadTo = 'notes'), this.log('lead, bass and cine: live notes again'), (mel = true);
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
    // every other Drum Lab button (MORE, LESS, HOLD, the toggles, the spices)
    // also waits for Live's launch point (his call 2026-12-04). The one-shots
    // time themselves against it (moves.js).
    const btn = w.match(/^\s*(?:groove|drummer|lab)\s+(?:move\s+|spice\s+)?([\w-]+)\s*$/);
    if (btn && !mel && this.running && this.performer.drummer.prog && !ONE_SHOTS.some((m) => m.id === btn[1])) {
      const known = /^(more|less|hold)$/.test(btn[1]) || TOGGLES.some((t) => t.id === btn[1]) || SPICES.some((x) => x.id === btn[1]);
      if (known) {
        this.later.push(words);
        this.log(`steer "${words}" -> waits for bar ${this.nextLaunchBar()}`);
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
      if (!(n > 0)) continue;
      if (this.quick) this.tap(b, n);
      else this.votes[b.id] = (this.votes[b.id] ?? 0) + n;
    }
  }

  // Quick taps: n taps on button b move its mood 1/taps of the way each, now.
  tap(b, n) {
    if (!(this.amount > 0) || !(this.reach(b.axis) > 0) || this.isHeld(b.axis)) return;
    this.tapped[b.axis] = this.crowdBars; // Fade waits while they tap, also at the far end
    const was = this.crowdSteps[b.axis];
    const now = clamp(was + (b.dir * FULL * n) / this.taps, -FULL, FULL);
    if (now === was) return;
    this.crowdSteps[b.axis] = now; // the effect macros follow this at once
    // the phones' bars show how far each side has gone
    this.pressure[b.id] = Math.max(0, now * b.dir) / 3;
    this.pressure[b.pair] = Math.max(0, -now * b.dir) / 3;
    this.lastCrowd = { button: b.id, bar: this.bar };
    // the answer to the tap (gestures.js flicksAt): heard at once on the drums
    if (this.lastTick !== null) (this.flicks ??= {})[b.axis] = { dir: b.dir, tick: this.lastTick };
  }

  // CROWD TO NEUTRAL on the iPad (his ask 2026-12-12: "over the course of 4
  // to 8 bars, bring all of the crowd feedback to a neutral place"): every
  // mood walks back to the centre, one step at a time, spread so that all of
  // them arrive on the last bar. The macros glide between the steps. A tap
  // from the room still counts on top. Not playing = at once.
  neutral(bars = 8) {
    if (!this.songPlays()) {
      for (const axis of Object.keys(this.crowdSteps)) this.setCrowdStep(axis, 0);
      this.settle();
      this.log('crowd to neutral: at once (the song stands still)');
      return;
    }
    this.homing = { total: bars, done: 0, from: { ...this.crowdSteps } };
    this.log(`crowd to neutral over ${bars} bars`);
  }

  // FREEZE ALL on or off (no argument: flip it). It takes hold on the next
  // plain bar; off: the music goes on from where it stopped.
  freeze(on = !(this.frozen || this.freezeDue)) {
    if (on) {
      if (!this.frozen) this.freezeDue = true;
    } else {
      this.frozen = null;
      this.freezeDue = false;
      this.log('FREEZE ALL off: the patterns move again');
    }
    return on;
  }

  // THIN (-1) / THICKEN (+1): a step of Trigger, -6 to 6 (0 = as written).
  thicken(d) {
    this.thick = Math.max(-THICK_STEPS, Math.min(THICK_STEPS, (this.thick ?? 0) + d));
    this.sent = {}; // heard from the next bar
    this.log(`${d < 0 ? 'THIN' : 'THICKEN'}: trigger step ${this.thick}`);
    return this.thick;
  }

  // One bar of the walk back (barLine).
  homeStep() {
    const h = this.homing;
    if (!h) return;
    h.done += 1;
    for (const [axis, from] of Object.entries(h.from)) {
      const allowed = Math.abs(Math.round(from * (1 - h.done / h.total))); // how far out this mood may still be
      const now = this.crowdSteps[axis];
      if (Math.abs(now) > allowed) this.setCrowdStep(axis, now - Math.sign(now));
    }
    if (h.done >= h.total) {
      for (const axis of Object.keys(this.crowdSteps)) this.setCrowdStep(axis, 0);
      this.homing = null;
      this.log('crowd to neutral: there');
    }
  }

  // Is a mood frozen (FREEZE on the iPad's CROWD page)? The bridge answers.
  isHeld() {
    return false;
  }

  // How much of a mood's push the artist lets through, 0..1.
  reach(axis) {
    return clamp(this.master, 0, 1) * clamp(this.limits[axis] ?? 1, 0, 1);
  }

  // The room's steps as the music gets them: the votes, held to the limits.
  heard(steps = this.crowdSteps) {
    return Object.fromEntries(Object.entries(steps).map(([axis, n]) => [axis, n * this.reach(axis)]));
  }

  // The drums and melody take the room's steps (at each 8-bar line).
  settle() {
    this.settledVotes = { ...this.crowdSteps };
    Object.assign(this.settled, this.heard());
  }

  // Where the sound rests: the steps of the last 8-bar line under the limits
  // as they are NOW, so a limit he turns is heard within seconds.
  restSteps() {
    return this.heard(this.settledVotes);
  }

  // Fade: one bar of the way back to the centre, for every mood nobody
  // tapped in the last bar. A full push is gone after this.fade bars.
  fadeStep() {
    if (!(this.fade > 0) || this.homing) return;
    const step = FULL / this.fade;
    for (const [axis, n] of Object.entries(this.crowdSteps)) {
      if (!n || this.isHeld(axis) || (this.tapped[axis] ?? -Infinity) >= this.crowdBars - 1) continue;
      this.setCrowdStep(axis, Math.abs(n) <= step + 1e-9 ? 0 : n - Math.sign(n) * step);
    }
  }

  // A mood's step, with the phones' bars (how far each side has gone).
  setCrowdStep(axis, n) {
    this.crowdSteps[axis] = n;
    for (const b of BUTTONS) if (b.axis === axis) this.pressure[b.id] = Math.max(0, n * b.dir) / 3;
  }

  // At each 8-bar line: the votes add pressure (share of the votes x amount);
  // a vote also takes pressure off the opposite button; buttons nobody
  // pressed lose half their pressure. The button whose pressure reaches 1
  // moves the song one step. One step per 8 bars at most. Returns the button.
  crowdTurn(bar) {
    if (this.quick) {
      // Quick taps moved the effects at once; at the 8-bar line the music
      // catches up: the drums and melody take the room's steps, and the
      // song's lean (tone, energy, busy, -2..2) follows the whole steps.
      this.votes = {};
      return this.followRoom();
    }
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
    const top = BUTTONS.filter((b) => this.pressure[b.id] >= 1 && this.reach(b.axis) > 0 && !this.isHeld(b.axis)).sort((a, b) => this.pressure[b.id] - this.pressure[a.id])[0];
    if (!top) {
      this.followRoom(); // a limit he turned, or the fade
      return null;
    }
    this.pressure[top.id] -= 1;
    this.crowdSteps[top.axis] = clamp(this.crowdSteps[top.axis] + top.dir, -3, 3);
    this.lastCrowd = { button: top.id, bar };
    this.followRoom();
    return top.id;
  }

  // The song's lean (tone, energy, busy, -2..2) and the drums and melody take
  // the room's steps. Returns the button that moved it, or null.
  followRoom() {
    const lean = (x) => clamp(Math.round((x * 2) / 3), -2, 2);
    const s = this.performer.s;
    const heard = this.heard();
    let moved = null;
    for (const b of BUTTONS) {
      if (b.dir !== 1) continue;
      const d = lean(heard[b.axis]) - lean(this.settled[b.axis]);
      if (b.step.tone) s.tone = clamp(s.tone + d, -2, 2);
      if (b.step.energy) s.energyBias = clamp(s.energyBias + d, -2, 2);
      if (b.step.busy) s.complexityBias = clamp(s.complexityBias + d, -2, 2);
      if (this.crowdSteps[b.axis] !== this.settledVotes[b.axis]) moved = this.lastCrowd?.button ?? b.id;
    }
    this.settle();
    return moved;
  }

  // Where the room's steps put the crowd macros (0..1, 0.5 = centre), for the
  // bridge. Without the five limits: the bridge's shaper applies those.
  crowdMacros() {
    return Object.fromEntries(Object.entries(this.crowdSteps).map(([axis, n]) => [axis, 0.5 + n * clamp(this.master, 0, 1) * 0.1]));
  }

  // Where the song is, for the artist panel; button pressure and the room's
  // last move, for the phones.
  music() {
    const pressure = Object.fromEntries(BUTTONS.map((b) => [b.id, Math.round(Math.min(1, this.pressure[b.id] ?? 0) * 100) / 100]));
    const moved = this.lastCrowd && this.bar - this.lastCrowd.bar < PHRASE * 2 ? this.lastCrowd.button : null;
    if (!this.running || !this.now) return { running: false, open: this.songPlays(), pressure, moved }; // open: the votes still move the effects
    const r = this.now;
    return {
      running: true,
      section: r.section,
      bar: r.k + 1,
      of: r.len,
      dropIn: this.performer.dropIn(),
      played: this.played ?? 0, // bars played since the start (1 = the first)
      trail: this.trail ?? [], // the last 16 bars played, the newest last: { section, k }
      next: r.section === 'lab' ? null : { section: this.performer.peekNext(), len: SECTIONS[this.performer.peekNext()]?.len ?? 16 },
      complexity: r.complexity,
      homing: this.homing ? { bar: this.homing.done, of: this.homing.total } : null, // CROWD TO NEUTRAL under way
      pressure,
      moved,
    };
  }

  // What the band does in the move that plays now (band.js): the Trigger
  // pulls and the crowd-macro pulls for the bridge, on the drums' bars. The
  // bar is the drummer's; how far into it comes from Live's clock (0 until
  // the clock reaches the bar: the bar is worked out a few pulses early).
  band() {
    const act = this.now?.act;
    if (!act) return null;
    const tpb = this.ticksPerBar;
    let frac = 0;
    if (this.lastTick !== null && this.nowBar !== undefined && Math.floor(this.lastTick / tpb) + 1 >= this.nowBar) frac = (((this.lastTick % tpb) + tpb) % tpb) / tpb;
    return bandAt(act, frac);
  }

  // The pulls on the crowd's effect macros (crowd-fx.js): the playing
  // genre's lean, with the move's pulls on top.
  fxPulls() {
    const band = this.band();
    if (band) return fxPulls(band); // a move-row one-shot has the macros
    return this.hands()?.fx ?? null;
  }

  // The Hands (gestures.js): the drums' crowd macros played through the
  // regular groove. Null while a one-shot plays, on HOLD, when "hands off",
  // or for a program with no hands yet.
  // Timing: the drummer's bar is worked out a few pulses before its bar
  // line, and a knob change reaches Live late, so the gesture's clock runs
  // HANDS_LOOK of a bar ahead: a snap-back lands on the downbeat, not after
  // the kick.
  hands() {
    if (this.handsOff || !this.running) return null;
    const d = this.performer?.drummer;
    const last = d?.last;
    if (this.frozen || !d?.prog || !HANDS[d.prog] || d.hold || !last || typeof last !== 'object' || last.act) return this.handsNow(null);
    const tpb = this.ticksPerBar;
    if (this.lastTick === null || this.nowBar === undefined) return this.handsNow(null);
    const inBar = (((this.lastTick % tpb) + tpb) % tpb) / tpb;
    const reached = Math.floor(this.lastTick / tpb) + 1 >= this.nowBar;
    let { b, cycle } = last;
    let frac = inBar + HANDS_LOOK;
    if (reached) frac = Math.min(frac, 0.999);
    else if (frac >= 1) frac -= 1; // close enough to the line: the new bar
    else if (b > 0) b -= 1; // still the bar before
    else if (cycle > 0) [b, cycle] = [31, cycle - 1];
    else return this.handsNow(null);
    // the room's wish as of the last 8-bar line picks and shapes the
    // gestures; each tap is answered at once by a short flick on top
    const at = { b, frac, cycle, seed: d.seed, crowd: this.settled };
    const g = gesturesAt(d.prog, at);
    // a track he muted takes no ride; the CINEMATICS group is silent only with all three
    const m = this.scaler?.has?.muted ?? [];
    const silent = [['bass', ['bass']], ['low', ['sub']], ['lead', ['lead']], ['acid', ['acid']], ['keys', ['keys']], ['cine', ['cine', 'amb', 'fx']]].filter(([, t]) => t.every((x) => m.includes(x))).map(([p]) => p);
    const parts = partsAt(d.prog, { ...at, silent }); // every synth track (bandhands.js)
    const ages = this.flickAges();
    const fl = flicksAt(ages);
    const names = [...(g?.names ?? []), ...(parts?.names ?? []), ...(fl?.names ?? [])];
    if (!names.length) return this.handsNow(null);
    const fx = {};
    const put = (track, pulls) => {
      const to = (fx[track] ??= {});
      for (const [m, p] of Object.entries(pulls ?? {})) if (!to[m] || p.amt >= to[m].amt) to[m] = p;
    };
    for (const src of [g?.fx, parts?.fx, fl && { [TRACKS.drums]: fl.pulls }, fl && partFlicksAt(ages, FLICK_BARS)]) for (const [track, pulls] of Object.entries(src || {})) put(track, pulls);
    return this.handsNow({ names, fx });
  }

  // The taps still ringing: { mood: { dir, age in bars } }.
  flickAges() {
    const out = {};
    for (const [mood, fl] of Object.entries(this.flicks ?? {})) {
      const age = (this.lastTick - fl.tick) / this.ticksPerBar;
      if (age >= 0 && age < FLICK_BARS) out[mood] = { dir: fl.dir, age, gain: this.reach(mood) };
      else delete this.flicks[mood];
    }
    return out;
  }

  // Is the room's line to the drums' macros replaced by the interpreter?
  // (the playing program has hands and they are on). The bridge asks:
  // crowd-fx.js then leaves the room's moods out of those tracks' macros.
  fxInterpreted() {
    const d = this.performer?.drummer;
    return this.running && !this.handsOff && d?.prog && HANDS[d.prog] ? Object.values(TRACKS) : null;
  }

  // Remember which gestures play (for the state and one log line per change).
  handsNow(g) {
    const names = g ? g.names.join(' + ') : '';
    if (names !== (this.handsNames ?? '')) {
      if (names) this.log(`hands: ${names}`);
      this.handsNames = names;
    }
    return g;
  }

  // The drums' own sound now (sounds.js): the variation playing, at its
  // block of the cycle. { DRUMS: { macro: 0-127 } } or null.
  fxStyle() {
    const st = this.running ? this.performer?.labState?.() : null;
    let sound = st ? soundAt(st.id, Math.max(0, (st.bar ?? 1) - 1)) : null;
    // with the interpreter on, the sound rests a little the room's way (as of the last 8-bar line)
    if (sound && !this.handsOff) sound = restLean(st.id, sound, this.restSteps());
    if (!sound) return null;
    // the parts have no sound of their own per variation: they rest clean, leaned the room's way
    const parts = this.handsOff ? null : partRest(st.id, this.restSteps());
    return { [TRACKS.drums]: sound, ...(parts ?? {}) };
  }

  state() {
    return {
      running: this.running,
      frozen: !!this.frozen,
      freezeDue: !!this.freezeDue,
      thick: this.thick ?? 0,
      section: this.now?.section ?? null,
      lean: this.lean(),
      amount: this.amount,
      quick: this.quick,
      master: this.master,
      taps: this.taps,
      fade: this.fade,
      crowdNow: Object.fromEntries(Object.entries(this.heard()).map(([a, n]) => [a, Math.round((n / FULL) * 100) / 100])), // -1..1, what the limits let through
      votes: this.votes,
      pressure: this.pressure,
      crowdSteps: this.crowdSteps,
      scale: { on: this.toneScale, yours: this.homeKey?.name ?? null, now: this.scaleNow ?? this.homeKey?.name ?? null },
      poly: this.poly.state(),
      scaler: this.scaler.state(),
      melodyLanes: this.ownLetters ? Object.fromEntries(this.ownLetters.map((x, i) => [x, this.lanes.now[i + 1] ?? null])) : null,
      melodyPulses: this.ownLetters ? Object.fromEntries(Object.entries(this.lanes.at).map(([p, n]) => [p, this.ownLetters[n - 1]])) : null, // which part takes which lane
      trigger: this.trigger?.state() ?? null,
      band: (() => {
        const b = this.band();
        return { now: b?.name ?? null, nextBreakdown: textureOf(this.performer.drummer?.breaks ?? 0).name };
      })(),
      hands: { on: !this.handsOff, now: this.handsNames || null, interpreted: !!this.fxInterpreted() },
      melody: { on: this.melody.on, key: this.melody.key.label, keyNext: (this.keySwitch ?? this.pendingKey)?.key.label ?? null, bassLine: this.melody.bassOn, register: this.melody.register, bassRegister: this.melody.bassRegister, density: this.melody.densityBias, early: this.early },
      drums: { style: this.performer.s.style, next: this.performer.s.styleNext, auto: !this.performer.s.styleLock },
      lab: this.performer.labState(),
      launch: { bars: this.launchBars ?? 1, next: this.launch ? { name: this.launch.name, bar: this.nextLaunchBar() } : null },
      music: this.music(),
      history: this.history.slice(-8),
    };
  }
}
