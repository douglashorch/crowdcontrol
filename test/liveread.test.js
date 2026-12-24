import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { Conductor } from '../conductor/conductor.js';
import { TRACKS, POLY_PATH, DRUM_PARTS } from '../shared/live.js';

test('the once-a-second drum read works in a set without Polymath, and never asks for it', async () => {
  const { oscMessage } = await import('../bridge/polywrite.js');
  const { decode } = await import('../bridge/osc.js');
  const names = [...new Set(Object.values(TRACKS))];
  const synths = new Set(['bass', 'lead', 'cine'].map((p) => TRACKS[p]).filter(Boolean));
  const P = dgram.Socket.prototype;
  const real = { send: P.send, bind: P.bind };
  const asked = [];
  P.bind = function (...a) { const cb = a.at(-1); if (typeof cb === 'function') queueMicrotask(cb); return this; };
  P.send = function (buf) {
    const m = decode(Buffer.from(buf));
    const say = (args) => queueMicrotask(() => this.emit('message', oscMessage(m.address, args), {}));
    if (m.address === '/live/song/get/track_names') say(names);
    if (m.address !== '/live/xcelon/nested/params') return;
    asked.push(`${names[m.args[0]]}|${m.args[1]}`);
    if (synths.has(names[m.args[0]])) return; // no Polymath there: no answer
    say(['x', ...Array.from({ length: 60 }, (_, i) => `${m.args[2] + i}|n|0`)]);
  };
  try {
    const { liveOut } = await import('../bridge/live-out.js');
    const v = await liveOut({ log() {}, homeFile: '/nowhere' }).readDrums();
    for (const p of DRUM_PARTS) assert.ok(`clock.${p}.1` in v, p);
    assert.deepEqual(asked.filter((a) => synths.has(a.split('|')[0])), [], `nothing is asked at ${POLY_PATH} of a synth track`);
  } finally {
    Object.assign(P, real);
  }
});

test('on his own Crowd Melody lanes, a drum lane that stops moves no melody', () => {
  const run = (own) => {
    const sent = [];
    const c = new Conductor({ log() {}, send: (m) => sent.push(m) });
    c.start();
    c.melody.on = true;
    c.scaler.clockCheck = () => [{ part: 'lead', clock: 26 }];
    c.ownLetters = own;
    sent.length = 0;
    c.liveDrums({ 'mute.kick.1': true });
    assert.deepEqual(c.scaler.liveKnobs, { 'mute.kick.1': true }, 'what Live holds is still noted');
    return sent.length;
  };
  assert.equal(run(['J', 'I', 'H', 'G']), 0);
});
