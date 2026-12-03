// The conductor: follows the clock and, on every bar line, asks the performer
// (performer.js) what the set should be doing in the bar to come, then sends
// only what changed. Moves go out a few clock pulses before the downbeat,
// because AbletonOSC applies them on its own 100 ms tick. It also turns the
// room's votes into small steps (every 8 bars), takes steering words
// ("darker", "drop", "no drums") and a director's plan. No MIDI, OSC or
// timers in here: it calls send({ type: 'live', key, value }).
import { Performer, DEFAULT_HOME } from './performer.js';
import { BUTTONS, OPPOSITE } from '../shared/buttons.js';

export const PHRASE = 8;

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
    this.reset();
  }

  reset() {
    this.performer = new Performer({ rng: this.rng, home: this.home });
    this.sent = {}; // last value sent per key
    this.started = false;
    this.now = null; // the performer's answer for the bar playing
    this.history = [];
    this.bar = 1; // the bar about to start (or playing, between bar lines)
    this.votes = {}; // button -> votes since the last 8-bar line
    this.pressure = {}; // button -> 0..1+; a step happens when it reaches 1
    this.crowdSteps = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0 }; // the room's steps so far, per crowd macro
    this.lastCrowd = null; // { button, bar } of the room's last step
  }

  // The artist's settings as read from Live, so the set comes back to them.
  setHome(home) {
    this.home = home;
    this.performer.home = home;
  }

  start() {
    this.running = true;
    this.reset();
    this.log('conductor on');
  }

  stop() {
    this.running = false;
    this.log('conductor off (everything stays as it is)');
  }

  // A clock pulse. Plans each bar a few pulses before it starts. If switched
  // on mid-bar, the first bar's state goes out right away.
  onTick(pos) {
    if (!this.running) return;
    if (!this.started) {
      this.started = true;
      this.barLine(pos.bar);
      return;
    }
    if (pos.inBar !== this.ticksPerBar - this.leadTicks) return;
    this.barLine(pos.bar + 1);
  }

  barLine(bar) {
    this.bar = bar;
    const crowd = (bar - 1) % PHRASE === 0 ? this.crowdTurn(bar) : null;
    const r = this.performer.bar();
    this.now = r;
    let changes = 0;
    for (const [key, value] of Object.entries(r.target)) {
      if (this.sent[key] === value) continue;
      this.sent[key] = value;
      this.send({ type: 'live', key, value });
      changes += 1;
    }
    const why = [r.note, crowd && `the room: ${crowd}`].filter(Boolean).join('; ');
    if (why || changes) {
      this.log(`bar ${bar} · ${r.section} ${r.k + 1}/${r.len} · complexity ${r.complexity} · ${why || 'steady'} · ${changes} changes`);
      this.history.push({ bar, section: r.section, k: r.k, why, changes });
      if (this.history.length > 50) this.history.shift();
    }
  }

  // "darker", "busier", "no drums", "drop", ... heard from the next bar.
  steer(words) {
    const ok = this.performer.steer(words);
    this.log(`steer "${words}" -> ${ok ? JSON.stringify(this.lean()) : 'not understood'}`);
    return { understood: ok, lean: this.lean() };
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
      music: this.music(),
      history: this.history.slice(-8),
    };
  }
}
