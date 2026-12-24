// START and STOP in layers (his ask 2026-12-23: "when I press Start and Stop I
// get a CPU spike ... bring them in slowly and take them out slowly over the
// course of 4 bars or something"). Everything at once made Live work out four
// Chronologies and wake eight melody devices in the same moment.
//
// START: one drum track a bar, on the bar line. Half a bar later the melody
// devices of that layer switch on (silent), and their notes begin on the next
// bar line. A track that is not in yet plays on as he left it.
// STOP: the same way back, the last in goes first, the kick and bass last.
import { DRUM_PARTS } from '../shared/live.js';

export const LAYERS = [
  { drum: 'kick', melody: ['bass', 'sub'] },
  { drum: 'snare', melody: ['lead', 'acid'] },
  { drum: 'cymbals', melody: ['keys', 'cine'] },
  { drum: 'perc', melody: ['amb', 'fx'] },
];
const DRUM_AT = Object.fromEntries(LAYERS.map((l, i) => [l.drum, i]));
const MELODY_AT = Object.fromEntries(LAYERS.flatMap((l, i) => l.melody.map((p) => [p, i + 1])));
export const LAST = LAYERS.length; // the bar (from 0) when all of it is in

// The drum track a control belongs to; null = none (the tempo, a shared Shift).
export const drumOf = (key) => DRUM_PARTS.find((p) => key.split('.')[1] === p) ?? null;
// n = bars since START, 0 = the first. Does this part play the conductor's?
export const drumIn = (n, part) => part === null || n >= (DRUM_AT[part] ?? 0);
export const melodyIn = (n, part) => n >= (MELODY_AT[part] ?? 0);
// The melody devices that are switched on: half a bar before their notes.
export const awake = (n, half) => new Set(LAYERS.filter((_, i) => i < n || (i === n && half)).flatMap((l) => l.melody));

// The way out. steps go one by one: the first at once (he hears that STOP
// took), then one at each half bar and each bar line in turn. A song that
// stands still has no bar lines: then one every idleMs.
const DRUM_LEAD = 12; // pulses before the bar line: his values are compared with Live's first, which takes a moment
export class WayOut {
  constructor({ step, done = () => {}, playing = () => true, ticksPerBar = 96, idleMs = 400 }) {
    Object.assign(this, { step, done, playing, ticksPerBar, idleMs });
    this.left = []; // steps still to go
    this.timer = null;
  }
  get active() {
    return this.left.length > 0;
  }
  // The melody parts not switched off yet.
  get awake() {
    return new Set(this.left.flatMap((s) => s.melody ?? []));
  }
  begin() {
    this.cancel();
    this.left = [...LAYERS].reverse().flatMap((l) => [{ melody: l.melody }, { drum: l.drum }]);
    this.next();
    this.timer = setInterval(() => !this.playing() && this.next(), this.idleMs);
    this.timer.unref?.();
  }
  next() {
    const s = this.left.shift();
    if (!s) return;
    const last = !this.left.length;
    if (last) this.end();
    this.step(s, last);
    if (last) this.done();
  }
  // A clock pulse.
  tick(pos) {
    if (!this.active) return;
    const at = this.left[0].drum ? this.ticksPerBar - DRUM_LEAD : this.ticksPerBar / 2;
    if (pos.inBar === at) this.next();
  }
  end() {
    clearInterval(this.timer);
    this.timer = null;
  }
  // Stop here (START again, or the Host off). True = it was under way.
  cancel() {
    const was = this.active;
    this.left = [];
    this.end();
    return was;
  }
}
