// A stand-in for Live's MIDI clock, for when Live is not sending one. It
// counts pulses from the wall clock at a fixed tempo, so it drifts against
// Live over time: use Live's clock (MIDI Sync to "Crowd Control Clock") for
// real playing. Starts counting at bar 1 beat 1 when started.
import { PPQN } from './clock.js';

export class SoftClock {
  constructor(barClock, bpm = 129) {
    this.clock = barClock;
    this.bpm = bpm;
    this.timer = null;
  }

  start(bpm = this.bpm) {
    this.stop();
    this.bpm = bpm;
    const msPerTick = 60000 / bpm / PPQN;
    const t0 = performance.now();
    let sent = 0;
    this.clock.handle([0xfa]);
    this.clock.handle([0xf8]);
    sent = 1;
    this.timer = setInterval(() => {
      const due = Math.floor((performance.now() - t0) / msPerTick) + 1;
      while (sent < due) {
        this.clock.handle([0xf8]);
        sent += 1;
      }
    }, 4);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.clock.handle([0xfc]);
    }
  }

  get running() {
    return !!this.timer;
  }
}
