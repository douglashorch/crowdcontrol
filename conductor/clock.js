// Bar clock: follows Live's MIDI clock (24 pulses per beat) so the conductor
// counts in bars, not seconds. Feed it raw MIDI messages; it calls
// onTick(position) on every pulse. Pure logic, no I/O.
//
//   0xF8 clock pulse   0xFA start   0xFB continue   0xFC stop
//   0xF2 song position pointer (in 16th notes) - Live sends it when you
//   start or move the playhead.

export const PPQN = 24;

export class BarClock {
  constructor({ beatsPerBar = 4, onTick = () => {}, onStart = () => {}, onStop = () => {} } = {}) {
    this.beatsPerBar = beatsPerBar;
    this.ticksPerBar = PPQN * beatsPerBar;
    this.onTick = onTick;
    this.onStart = onStart;
    this.onStop = onStop;
    this.tick = 0; // pulses since bar 1 beat 1
    this.playing = false;
  }

  // position of the current pulse: bar and beat count from 1, like Live shows them
  position(tick = this.tick) {
    const bar = Math.floor(tick / this.ticksPerBar) + 1;
    const inBar = tick % this.ticksPerBar;
    return { tick, bar, beat: Math.floor(inBar / PPQN) + 1, pulse: inBar % PPQN, inBar };
  }

  // Join a song that is already playing (the bridge started after Play):
  // beats = Live's song time. The next pulse is counted from there.
  join(beats) {
    this.tick = Math.round(beats * PPQN);
    this.playing = true;
    this.pending = false;
    this.onStart(this.position());
  }

  handle(msg) {
    const status = msg[0];
    if (status === 0xf2) {
      this.tick = ((msg[2] << 7) | msg[1]) * (PPQN / 4);
    } else if (status === 0xfa) {
      this.tick = 0;
      this.playing = true;
      this.pending = true;
      this.onStart(this.position());
    } else if (status === 0xfb) {
      this.playing = true;
      this.pending = true;
      this.onStart(this.position());
    } else if (status === 0xfc) {
      this.playing = false;
      this.onStop(this.position());
    } else if (status === 0xf8 && this.playing) {
      // The first pulse after start IS the downbeat; every later one advances.
      if (this.pending) this.pending = false;
      else this.tick += 1;
      this.onTick(this.position());
    }
  }
}
