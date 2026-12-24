// Turns the crowd's values into what Ableton actually receives. This is
// where the artist stays in charge: per-axis influence, range and freeze,
// plus a glide so nothing ever jumps. Pure logic, no I/O.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export const defaultSettings = (axes) => ({
  glide: 4, // seconds for the output to cover ~63% of a change
  mapping: false, // true = normal output paused so one CC at a time can be MIDI-mapped
  axes: Object.fromEntries(axes.map((a) => [a.id, { influence: 1, min: 0, max: 1, freeze: false }])),
});

export class Shaper {
  constructor(axes, settings = defaultSettings(axes)) {
    this.axes = axes;
    this.settings = settings;
    this.crowd = Object.fromEntries(axes.map((a) => [a.id, 0.5]));
    this.held = { ...this.crowd }; // crowd value as of the last unfrozen moment
    this.out = Object.fromEntries(axes.map((a) => [a.id, this.target(a.id)]));
    this.sent = {}; // last 7-bit value sent per axis
  }

  setCrowd(values) {
    for (const a of this.axes) {
      if (typeof values[a.id] === 'number') this.crowd[a.id] = clamp01(values[a.id]);
    }
  }

  target(id) {
    const s = this.settings.axes[id];
    if (!s.freeze) this.held[id] = this.crowd[id];
    const lo = Math.min(s.min, s.max);
    const hi = Math.max(s.min, s.max);
    // influence scales the crowd's push away from centre; range then limits travel.
    const pushed = 0.5 + (this.held[id] - 0.5) * clamp01(s.influence);
    return lo + pushed * (hi - lo);
  }

  // Advance by dt seconds. Returns the CCs whose 7-bit value changed.
  tick(dt) {
    const k = this.settings.glide > 0 ? 1 - Math.exp(-dt / this.settings.glide) : 1;
    const changes = [];
    for (const a of this.axes) {
      this.out[a.id] += (this.target(a.id) - this.out[a.id]) * k;
      const v = Math.round(clamp01(this.out[a.id]) * 127);
      if (this.sent[a.id] !== v && !this.settings.mapping) {
        this.sent[a.id] = v;
        changes.push({ id: a.id, cc: a.cc, value: v });
      }
    }
    return changes;
  }

  // After mapping mode ends, resend everything so Live catches up.
  forgetSent() {
    this.sent = {};
  }
}
