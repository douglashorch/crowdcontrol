// The conductor: on every bar line it sends what the music should change to.
// It plans one 8-bar phrase at a time from the song form (form.js), takes
// steering words ("darker", "drop") and plans from a director (Claude, via
// POST /plan). Moves go out on the last clock pulse before the downbeat, so
// they land on beat 1. Feed it clock positions with onTick(); it calls
// send(move) for each change. No MIDI or timers in here.
import { PHRASE, SECTION, home, render, diff, nextPhrase, steer as steerScene } from './form.js';
import { BUTTONS, OPPOSITE } from '../shared/buttons.js';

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

const ROLL_FILLS = [40, 70, 100, 127]; // snare lane 1 Fills over the last 4 bars of a break
const SNARE_FILLS_HOME = 121; // his saved value in V1_3/V1_5
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Conductor {
  constructor({ send, log = () => {}, rng = seeded(), ticksPerBar = 96 } = {}) {
    this.send = send;
    this.log = log;
    this.rng = rng;
    this.ticksPerBar = ticksPerBar;
    this.running = false;
    // The artist's Crowd amount, 0..1: how much the room's votes move the song.
    // At 1, a room all pressing one button moves the song one step every
    // phrase (8 bars); at 0.25, one step every 4 phrases; at 0, never.
    this.amount = 0.25;
    this.reset();
  }

  reset() {
    this.scene = home();
    this.section = 'intro';
    this.phrase = 0; // phrases planned since start
    this.sent = {}; // last value sent per control
    this.queue = new Map(); // bar -> [moves]
    this.planned = null; // { bar, section, pos } of the current phrase
    this.dirty = false; // steering waiting for the next bar
    this.override = null; // director's scene changes for the next phrase
    this.history = [];
    this.bar = 1; // the bar about to start (or playing, between bar lines)
    this.dropAt = null; // bar the next drop lands on, while a break runs
    this.votes = {}; // button -> votes in the phrase now playing
    this.pressure = {}; // button -> 0..1+; a step happens when it reaches 1
    this.crowdSteps = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0 }; // the room's steps so far, per crowd macro
    this.lastCrowd = null; // { button, bar } of the room's last step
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

  // A clock pulse. Acts on the last pulse of each bar, for the bar to come.
  // If it is switched on mid-bar, the first plan goes out right away.
  onTick(pos) {
    if (!this.running) return;
    if (!this.planned) {
      this.beginPhrase(pos.bar, { now: true });
      return;
    }
    if (pos.inBar !== this.ticksPerBar - 1) return;
    this.barLine(pos.bar + 1);
  }

  barLine(bar) {
    this.bar = bar;
    if (this.dropAt !== null && bar >= this.dropAt) this.dropAt = null;
    if ((bar - 1) % PHRASE === 0) this.beginPhrase(bar);
    else if (this.dirty) this.apply(bar, 'steer');
    this.dirty = false;
    for (const m of this.queue.get(bar) ?? []) this.emit(m);
    this.queue.delete(bar);
  }

  beginPhrase(bar) {
    this.bar = bar;
    const { scene, section, roll } = nextPhrase(this.scene, this.phrase, this.section, this.rng);
    this.scene = this.override ? { ...scene, ...this.override } : scene;
    this.override = null;
    this.section = section;
    const pos = this.phrase % SECTION;
    const crowd = this.crowdTurn(bar);
    this.planned = { bar, section, pos };
    if (section === 'break' && this.dropAt === null) this.dropAt = bar + (SECTION - pos) * PHRASE;
    this.phrase += 1;
    this.apply(bar, `${section} ${pos + 1}/${SECTION}${crowd ? ` + the room: ${crowd}` : ''}`);
    if (roll) {
      // bars 5-8 of this phrase: snare lane 1 in, Fills climbing; back home at the drop
      const start = bar + PHRASE - ROLL_FILLS.length;
      ROLL_FILLS.forEach((v, k) => {
        const moves = [{ type: 'fills', part: 'snare', lane: 1, fills: v }];
        if (k === 0) moves.unshift({ type: 'drum', key: 'snare.1', part: 'snare', lane: 1, mute: false });
        this.queue.set(start + k, moves);
      });
      this.queue.set(bar + PHRASE, [{ type: 'fills', part: 'snare', lane: 1, fills: SNARE_FILLS_HOME }]);
    }
  }

  apply(bar, why) {
    const moves = diff(render(this.scene), this.sent);
    for (const m of moves) this.emit(m);
    const s = this.scene;
    const what = moves.length ? moves.map(describe).join(', ') : 'no change';
    this.log(`bar ${bar} · ${why} · energy ${s.energy}${s.breakdown ? ' (breakdown)' : ''} · ${s.mode} · tone ${s.tone} · busy ${s.busy} · chapter ${s.chapter + 1} · ${what}`);
    this.history.push({ bar, why, scene: { ...s }, moves: moves.length });
    if (this.history.length > 50) this.history.shift();
  }

  emit(m) {
    this.send(m);
    if (m.type === 'drum') this.sent[m.key] = !m.mute;
    else if (m.type === 'synth') this.sent[m.key] = m.value;
  }

  // "darker", "fuller", "techno", "drop", ... Heard at the next bar line;
  // a drop lands at the start of the phrase after next, with a roll before it.
  steer(words) {
    const { scene, flags } = steerScene(this.scene, words);
    this.scene = scene;
    if (flags.drop || flags.break) {
      // run the next phrase as the last one of a break (with the roll), then drop
      this.section = 'break';
      const want = flags.drop ? SECTION - 1 : SECTION - 2;
      while (this.phrase % SECTION !== want) this.phrase += 1;
      const next = this.planned ? this.planned.bar + PHRASE : this.bar;
      this.dropAt = next + (SECTION - want) * PHRASE;
    }
    this.dirty = true;
    this.log(`steer "${words}" -> ${flags.understood ? JSON.stringify(scene) : 'not understood'}${flags.drop ? ' + drop' : ''}${flags.break ? ' + break' : ''}`);
    return { understood: !!flags.understood, scene };
  }

  // A director's plan for the next phrase: scene fields to set ({ energy, mode, ... }).
  plan(fields) {
    const allowed = ['energy', 'breakdown', 'mode', 'tone', 'busy', 'chapter', 'bias'];
    this.override = Object.fromEntries(Object.entries(fields).filter(([k]) => allowed.includes(k)));
    this.log(`plan for next phrase: ${JSON.stringify(this.override)}`);
  }

  // Votes from the phones since the last call: { darker: 3, harder: 1, ... }.
  addVotes(counts = {}) {
    for (const b of BUTTONS) {
      const n = Number(counts[b.id]);
      if (n > 0) this.votes[b.id] = (this.votes[b.id] ?? 0) + n;
    }
  }

  // At each phrase line: the phrase's votes add pressure (share of the votes
  // x amount); a vote also takes pressure off the opposite button; buttons
  // nobody pressed lose half their pressure. The button whose pressure
  // reaches 1 moves the song one step, from where it is now. One step per
  // phrase at most. Returns the button, or null.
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
    this.scene = stepScene(this.scene, top.step);
    this.crowdSteps[top.axis] = clamp(this.crowdSteps[top.axis] + top.dir, -3, 3);
    this.lastCrowd = { button: top.id, bar };
    return top.id;
  }

  // Where the room's steps put the crowd macros (0..1, 0.5 = centre), for the bridge.
  crowdMacros() {
    return Object.fromEntries(Object.entries(this.crowdSteps).map(([axis, n]) => [axis, 0.5 + n * 0.1]));
  }

  // What the phones show: where the song is, and when the drop comes.
  music() {
    if (!this.running || !this.planned) return { running: false };
    return {
      running: true,
      section: this.section,
      bar: Math.max(1, this.planned.pos * PHRASE + (this.bar - this.planned.bar) + 1),
      of: SECTION * PHRASE,
      dropIn: this.dropAt === null ? null : Math.max(0, this.dropAt - this.bar),
      // how close each button is to moving the song (0..1), and the room's last move
      pressure: Object.fromEntries(BUTTONS.map((b) => [b.id, Math.round(Math.min(1, this.pressure[b.id] ?? 0) * 100) / 100])),
      moved: this.lastCrowd && this.bar - this.lastCrowd.bar < PHRASE * 2 ? this.lastCrowd.button : null,
    };
  }

  state() {
    return {
      running: this.running,
      section: this.section,
      phrase: this.planned,
      scene: this.scene,
      amount: this.amount,
      votes: this.votes,
      pressure: this.pressure,
      crowdSteps: this.crowdSteps,
      music: this.music(),
      history: this.history.slice(-8),
    };
  }
}

// One step of a crowd button: tone -2..2, energy 0..5 (kept as bias too, so the
// form keeps the room's lean), busy 0..3. At an edge the step changes nothing.
function stepScene(scene, step) {
  const s = { ...scene };
  if (step.tone) s.tone = clamp(s.tone + step.tone, -2, 2);
  if (step.energy) {
    s.bias = clamp((s.bias ?? 0) + step.energy, -2, 2);
    s.energy = clamp(s.energy + step.energy, 0, 5);
  }
  if (step.busy) s.busy = clamp(s.busy + step.busy, 0, 3);
  return s;
}

function describe(m) {
  if (m.type === 'drum') return `${m.part} ${m.lane} ${m.mute ? 'out' : 'in'}`;
  if (m.type === 'fills') return `${m.part} ${m.lane} fills ${m.fills}`;
  return `${m.part} ${m.control} ${m.value === true ? 'on' : m.value === false ? 'off' : m.value}`;
}
