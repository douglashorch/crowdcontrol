import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { TRACKS, DRUM_PARTS } from '../shared/live.js';

// What really leaves for Live, on a stand-in socket (nothing reaches Live).
test('no message to a drum Hub (device 0) leaves the bridge, by a move or by STOP', async () => {
  const names = [...new Set(Object.values(TRACKS))];
  const out = [];
  const { oscMessage } = await import('../bridge/polywrite.js');
  const P = dgram.Socket.prototype;
  const real = { send: P.send, bind: P.bind };
  P.bind = function (...a) { const cb = a.at(-1); if (typeof cb === 'function') queueMicrotask(cb); return this; };
  P.send = function (buf) {
    const text = Buffer.from(buf).toString('latin1');
    out.push(text);
    if (text.startsWith('/live/song/get/track_names')) queueMicrotask(() => this.emit('message', oscMessage('/live/song/get/track_names', names), {}));
  };
  try {
    const { liveOut } = await import('../bridge/live-out.js');
    const pads = [];
    const live = liveOut({ log: () => {}, homeFile: '/nowhere', onMute: (...a) => pads.push(a) });
    for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) for (const v of [true, false]) {
      live.move(`hub.${p}.${l}`, v, { fresh: true });
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(out.filter((t) => t.includes('/nested/setmany')).length, 0, 'moves: nothing for the Hub');
    live.move('clock.kick.1', 4);
    live.restore?.({ 'hub.kick.1': 1, 'hub.snare.2': 0 });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(out.filter((t) => t.includes('/nested/setmany')).length, 1, 'only the Clock knob goes out');
    await live.restore({ 'mute.kick.1': 1, 'mute.snare.2': 0 });
    assert.deepEqual(pads, [['kick', 1, true], ['snare', 2, false]], 'mutes put back reach the Beatstep pads');
  } finally {
    Object.assign(P, real);
  }
});

test('a track he adds while the bridge runs is found, and no lookup waits for the new list (2026-12-23)', async () => {
  let names = ['LOW', 'SAWWAVE', 'PADS'];
  let answers = true;
  const { oscMessage } = await import('../bridge/polywrite.js');
  const P = dgram.Socket.prototype;
  const real = { send: P.send, bind: P.bind };
  P.bind = function (...a) { const cb = a.at(-1); if (typeof cb === 'function') queueMicrotask(cb); return this; };
  P.send = function (buf) {
    if (answers && Buffer.from(buf).toString('latin1').startsWith('/live/song/get/track_names')) setTimeout(() => this.emit('message', oscMessage('/live/song/get/track_names', names), {}), 5);
  };
  try {
    const { liveOut } = await import('../bridge/live-out.js');
    const live = liveOut({ log: () => {}, homeFile: '/nowhere', tracksMs: 20 });
    assert.equal(await live.trackIndex('PADS'), 2);
    names = ['LOW', 'SAWWAVE', 'KEYS', 'PADS'];
    await new Promise((r) => setTimeout(r, 40));
    const t0 = Date.now();
    await live.trackIndex('PADS');
    assert.ok(Date.now() - t0 < 5, 'the lookup did not wait');
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual([await live.trackIndex('KEYS'), await live.trackIndex('PADS')], [2, 3], 'the new track, and the one that moved');
    answers = false;
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(await live.trackIndex('KEYS'), 2, 'Live is slow: the last list stays');
  } finally {
    Object.assign(P, real);
  }
});
