// Turns individual taps into one value per axis (0..1, 0.5 = the artist's
// default sound). Pure logic, no I/O: time is always passed in.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export class Crowd {
  constructor(axisIds, opts = {}) {
    this.axisIds = axisIds;
    this.nudge = opts.nudge ?? 0.06; // how far one tap moves an axis when one person is voting
    this.minIntervalMs = opts.minIntervalMs ?? 400; // per person, per axis
    this.activeWindowMs = opts.activeWindowMs ?? 30_000; // who counts as "currently voting"
    this.pushWindowMs = opts.pushWindowMs ?? 8_000; // window for the up/down pressure display
    this.values = Object.fromEntries(axisIds.map((id) => [id, 0.5]));
    this.pushes = Object.fromEntries(axisIds.map((id) => [id, []])); // [{t, dir}]
    this.lastVote = new Map(); // clientId -> { axisId: t, any: t }
  }

  activeVoters(now) {
    let n = 0;
    for (const [id, seen] of this.lastVote) {
      if (now - seen.any <= this.activeWindowMs) n++;
      else this.lastVote.delete(id);
    }
    return n;
  }

  // Returns true if the vote counted.
  vote(clientId, axisId, dir, now) {
    if (!(axisId in this.values) || (dir !== 1 && dir !== -1)) return false;
    const seen = this.lastVote.get(clientId) ?? {};
    if (seen[axisId] !== undefined && now - seen[axisId] < this.minIntervalMs) return false;
    seen[axisId] = now;
    seen.any = now;
    this.lastVote.set(clientId, seen);

    // One person can move things alone; in a crowd each tap weighs less, so
    // it takes agreement to travel far.
    const step = this.nudge / Math.sqrt(Math.max(1, this.activeVoters(now)));
    this.values[axisId] = clamp01(this.values[axisId] + dir * step);
    this.pushes[axisId].push({ t: now, dir });
    return true;
  }

  forget(clientId) {
    this.lastVote.delete(clientId);
  }

  reset() {
    for (const id of this.axisIds) {
      this.values[id] = 0.5;
      this.pushes[id] = [];
    }
  }

  snapshot(now) {
    const axes = {};
    for (const id of this.axisIds) {
      const recent = this.pushes[id].filter((p) => now - p.t <= this.pushWindowMs);
      this.pushes[id] = recent;
      axes[id] = {
        value: Math.round(this.values[id] * 1000) / 1000,
        up: recent.filter((p) => p.dir === 1).length,
        down: recent.filter((p) => p.dir === -1).length,
      };
    }
    return axes;
  }
}
