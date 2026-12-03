// The conductor: on every bar line it sends what the music should change to.
// It plans one 8-bar phrase at a time from the song form (form.js), takes
// steering words ("darker", "drop") and plans from a director (Claude, via
// POST /plan). Moves go out on the last clock pulse before the downbeat, so
// they land on beat 1. Feed it clock positions with onTick(); it calls
// send(move) for each change. No MIDI or timers in here.
import { PHRASE, SECTION, home, render, diff, nextPhrase, steer as steerScene } from './form.js';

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

export class Conductor {
  constructor({ send, log = () => {}, rng = seeded(), ticksPerBar = 96 } = {}) {
    this.send = send;
    this.log = log;
    this.rng = rng;
    this.ticksPerBar = ticksPerBar;
    this.running = false;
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
    if ((bar - 1) % PHRASE === 0) this.beginPhrase(bar);
    else if (this.dirty) this.apply(bar, 'steer');
    this.dirty = false;
    for (const m of this.queue.get(bar) ?? []) this.emit(m);
    this.queue.delete(bar);
  }

  beginPhrase(bar) {
    const { scene, section, roll } = nextPhrase(this.scene, this.phrase, this.section, this.rng);
    this.scene = this.override ? { ...scene, ...this.override } : scene;
    this.override = null;
    this.section = section;
    const pos = this.phrase % SECTION;
    this.planned = { bar, section, pos };
    this.phrase += 1;
    this.apply(bar, `${section} ${pos + 1}/${SECTION}`);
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

  state() {
    return {
      running: this.running,
      section: this.section,
      phrase: this.planned,
      scene: this.scene,
      history: this.history.slice(-8),
    };
  }
}

function describe(m) {
  if (m.type === 'drum') return `${m.part} ${m.lane} ${m.mute ? 'out' : 'in'}`;
  if (m.type === 'fills') return `${m.part} ${m.lane} fills ${m.fills}`;
  return `${m.part} ${m.control} ${m.value === true ? 'on' : m.value === false ? 'off' : m.value}`;
}
