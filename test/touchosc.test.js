import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { encode } from '../bridge/osc.js';
import { startTouchOsc, songStrip } from '../bridge/touchosc.js';

// The MELODY row and the CROWD page reach the same actions as the browser panel's buttons.
test('TouchOSC: the melody buttons and the CROWD page', async () => {
  const calls = [];
  const st = { running: true, master: 0.5, melody: { on: false, bassLine: true }, drums: { style: 'techno', next: null, auto: false }, music: { section: 'groove', bar: 3, of: 32 }, lab: null, launch: {} };
  const conductor = {
    state: () => st,
    steer: (w) => (calls.push(['steer', w]), {}),
    performer: { drummer: { rows: () => ({ genre: 'techno', variations: [] }) } },
  };
  const actions = new Proxy({}, { get: (_, k) => (arg) => calls.push([k, arg]) });
  const port = 9310;
  const panel = () => ({ glide: 4, knobs: { crowd: 50, reaction: 7, fade: 0 }, axes: [{ id: 'energy', influence: 0.8, freeze: false, min: 0, max: 1, crowd: 0.5, out: 0.5 }] });
  const t = startTouchOsc({ conductor, actions, verdictFile: '/dev/null', port, replyPort: 9311, panel });
  await new Promise((r) => setTimeout(r, 100));
  const sock = dgram.createSocket('udp4');
  for (const a of ['/set/newmelody', '/set/evolve', '/set/restore', '/set/crowd/up', '/set/crowd/down', '/groove/bpm', '/crowd/reset', '/crowd/energy/freeze', '/crowd/energy/inf/down', '/crowd/glide/up']) {
    sock.send(encode(a, [1]), port, '127.0.0.1');
    await new Promise((r) => setTimeout(r, 20));
  }
  await new Promise((r) => setTimeout(r, 100));
  sock.close();
  t.close();
  assert.deepEqual(calls, [
    ['steer', 'new melody'],
    ['steer', 'evolve melody'],
    ['neutral', 8],
    ['knobs', { crowd: 60 }],
    ['knobs', { crowd: 40 }],
    // /groove/bpm: gone (no BPM LOCK)
    ['reset', undefined],
    ['axis', { id: 'energy', freeze: true }],
    ['axis', { id: 'energy', influence: 0.7 }],
    ['glide', { seconds: 5 }],
  ]);
});

test('the song strip: the section, its bar, what comes next and four quarters', () => {
  const s = songStrip({ running: true, section: 'build', bar: 5, of: 16, dropIn: null }, { source: 'Live', bar: 37, beat: 2, playing: true });
  assert.equal(s.section, 'BUILD');
  assert.equal(s.bar, 'bar 5 of 16');
  assert.equal(s.next, 'then groove or peak in 12 bars');
  assert.equal(s.live, 'Live: bar 37 · beat 2');
  assert.deepEqual(s.phrases, [1, 0.25, 0, 0]);
  assert.deepEqual(s.labels, ['bars 1-4', 'bars 5-8', 'bars 9-12', 'bars 13-16']);
  assert.equal(songStrip({ running: false }, null).section, 'STOPPED');
});
