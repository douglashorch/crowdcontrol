// The Host device's macros (devices/host/mapper.js), run against a stand-in
// for Live's API: map, ignore the device's own knobs, hand + crowd values,
// Min/Max, glide, and targets that come back with the set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../devices/host/mapper.js', import.meta.url), 'utf8');

// a tiny Live: id -> object
const LOM = {
  1: { type: 'Device', name: 'Crowd Control Host', parent: 30 },
  11: { type: 'DeviceParameter', name: 'Macro 1', parent: 1, min: 0, max: 100 },
  10: { type: 'DeviceParameter', name: 'Frequency', parent: 20, min: 20, max: 20000 },
  12: { type: 'DeviceParameter', name: 'Filter Type', parent: 20, min: 0, max: 3, quant: 1 },
  20: { type: 'Device', name: 'Auto Filter', parent: 30 },
  30: { type: 'Track', name: 'BASS SYNTH', parent: 0 },
};

function load() {
  const out = [];
  let view = null;
  let task = null;
  class LiveAPI {
    constructor(a, b) {
      const pathOrCb = typeof a === 'function' ? b : a;
      if (typeof a === 'function') view = this, (this.cb = a);
      const m = /^id (\d+)$/.exec(pathOrCb);
      this.id = pathOrCb === 'this_device' ? 1 : m ? (LOM[m[1]] ? Number(m[1]) : 0) : 99;
      this.type = LOM[this.id]?.type;
    }
    get(prop) {
      const o = LOM[this.id];
      if (prop === 'canonical_parent') return ['id', o.parent];
      if (prop === 'is_quantized') return [o.quant ?? 0];
      return [o[prop]];
    }
  }
  class Task {
    constructor(fn) {
      task = fn;
    }
    repeat() {}
  }
  const ctx = {
    LiveAPI,
    Task,
    outlet: (...a) => out.push(a),
    arrayfromargs: (args) => Array.from(args),
    post: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  const select = (id) => view.cb(['selected_parameter', 'id', id]);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) task();
  };
  const sent = (k) => out.filter((a) => a[0] === 0 && a[1] === k && typeof a[2] === 'number').map((a) => a[2]);
  return { ctx, out, select, tick, sent };
}

test('Map, then click a knob in Live: the macro takes it', () => {
  const { ctx, out, select, tick, sent } = load();
  ctx.init();
  ctx.map(1);
  select(11); // the device's own knob (the Map button was just pressed): ignored
  assert.deepEqual(out.at(-1), [1, 1, 'click a knob in Live ...']);
  select(10);
  assert.ok(out.some((a) => a[0] === 0 && a[1] === 1 && a[2] === 'id' && a[3] === 10));
  assert.ok(out.some((a) => a[0] === 2 && a[1] === 1 && a[2] === 10), 'target stored with the set');
  assert.deepEqual(out.at(-1), [1, 1, 'BASS SYNTH > Auto Filter > Frequency']);
  ctx.dial(1, 50);
  tick();
  assert.equal(sent(1).at(-1), 20 + (20000 - 20) * 0.5);
});

test('the crowd nudges the macro from where the hand put it, gliding', () => {
  const { ctx, select, tick, sent } = load();
  ctx.init();
  ctx.map(1);
  select(10);
  ctx.dial(1, 50);
  ctx.mood(1, 2); // Energy
  tick();
  ctx.axes(64, 127, 64, 64, 64); // Energy all the way up: +63/127 of the travel
  tick(100);
  const full = 20 + 19980 * Math.min(1, 0.5 + 63 / 127);
  assert.ok(Math.abs(sent(1).at(-1) - full) < 1e-6);
  const steps = sent(1).length;
  assert.ok(steps > 10, 'it glides rather than jumps');
  ctx.dial(1, 0); // the hand: straight there, crowd push still on top
  tick();
  assert.ok(Math.abs(sent(1).at(-1) - (20 + 19980 * (63 / 127))) < 1e-6);
});

test('Min / Max limit the range, Min above Max turns it upside down; quantized parameters get whole steps', () => {
  const { ctx, select, tick, sent } = load();
  ctx.init();
  ctx.map(2);
  select(12);
  ctx.lo(2, 100);
  ctx.hi(2, 0);
  ctx.dial(2, 0);
  tick();
  assert.equal(sent(2).at(-1), 3);
  ctx.dial(2, 60);
  tick();
  assert.equal(sent(2).at(-1), 1); // 3 * 0.4 = 1.2 -> 1
});

test('one parameter, one macro; Clear lets go', () => {
  const { ctx, out, select } = load();
  ctx.init();
  ctx.map(1);
  select(10);
  ctx.map(2);
  select(10);
  assert.deepEqual(out.at(-1), [1, 2, 'Macro 1 has that one']);
  ctx.clear(1);
  assert.ok(out.some((a) => a[0] === 0 && a[1] === 1 && a[2] === 'id' && a[3] === 0));
  assert.deepEqual(out.at(-1), [1, 1, 'not mapped']);
});

test('targets saved with the set come back; a deleted one says so', () => {
  const { ctx, out } = load();
  ctx.stored(1, 10);
  ctx.stored(2, 555); // gone since the save
  ctx.init();
  assert.ok(out.some((a) => a[0] === 0 && a[1] === 1 && a[2] === 'id' && a[3] === 10));
  assert.ok(out.some((a) => a[0] === 1 && a[1] === 2 && a[2] === 'lost: press Map again'));
});
