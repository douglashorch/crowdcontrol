// DRIFT (his idea 2026-12-22): with Chronology's Reset Interval on None a
// lane's loop runs on over the bar line, so a 3- or 5-figure moves against
// the four on the floor instead of being cut at every bar. A program says
// which drum drifts, for how many bars, and each lane's knobs:
//   drift: { part: 'perc', bars: 16, lanes: { 2: { steps, clock, fills, shift } } }
// (clock in Main Clock 1/32 pulses). The other drums stay on Reset Bar.
//
// Coming home without a skip: Chronology does the restart itself. In the
// middle of the last bar the interval goes to Bar, so the next downbeat
// restarts the lanes; in the middle of that bar it goes back to None. A
// message half a bar early does not have to arrive on time.
// The first bar of a drift is a lead-in: it plays bar 1 with Reset on Bar,
// so the drift is sure to start on a downbeat even if the knobs came late.
// With 3 and 5 (home after 15 bars) and 16-bar phrases every return is
// smooth: 15 bars after the lead-in the lanes are home by themselves, and
// after that the 16th bar is bar 1 again.
//
// While it drifts nobody else turns these lanes' knobs: a new Clock or Steps
// keeps the lane's old place and would land anywhere. Mutes and Trigger are
// free (the lane runs on underneath).
export class Drift {
  constructor() {
    this.stop();
  }

  // Not drifting: the next bar with a plan starts with a lead-in.
  stop() {
    this.held = null; // the interval Chronology holds: 'bar' or 'none'
    this.anchor = null; // the bar the phrase counts from
    this.phase = null;
    this.k = null;
  }

  // One bar. target = what goes out for this bar (after toMainClock), and is
  // changed here. wanted = the drummer's own bar, in 16ths. Returns
  // { mid: 'none' | 'bar' | null, stopped }: mid = the interval to send in
  // the middle of this bar.
  bar(plan, { bar, k, fresh, frozen, wanted, target }) {
    const p = plan?.part;
    const others = [1, 2, 3, 4].some((l) => plan && !plan.lanes[l] && wanted[`mute.${p}.${l}`] === false);
    // a move or a spice needs this drum for itself: it plays that on Reset Bar
    const own = plan && !others && wanted[`main.${p}`] === '1/16' && wanted[`reset.${p}`] === 'bar';
    if (!own) {
      const stopped = this.held !== null;
      this.stop();
      return { mid: null, stopped };
    }
    for (const [l, L] of Object.entries(plan.lanes)) for (const what of ['steps', 'clock', 'fills', 'shift']) target[`${what}.${p}.${l}`] = L[what];
    target[`swing.${p}`] = 0; // swing delays every second step of a lane: on a 3- or 5-figure that is another rhythm
    const leadIn = this.held === null || fresh;
    // FREEZE and HOLD repeat one bar of the form: the phrase counts on by itself
    if (this.anchor === null || (!frozen && k !== this.k)) this.anchor = bar - k;
    this.k = k;
    this.phase = (((bar - this.anchor) % plan.bars) + plan.bars) % plan.bars;
    if (leadIn) this.held = 'bar';
    target[`reset.${p}`] = this.held;
    const last = this.phase === plan.bars - 1; // the next bar line is home
    let mid = null;
    if (this.held === 'bar' && !leadIn && !last) mid = 'none';
    else if (this.held === 'none' && last) mid = 'bar';
    if (mid) this.held = mid;
    return { mid, stopped: false };
  }
}
