import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore, makeApi, pickMusic } from '../relay/api.js';
import { startRelay } from '../relay/server.js';
import { Shaper, defaultSettings } from '../bridge/shaper.js';
import { AXES } from '../shared/axes.js';

test('votes: one per phone per second, any button; take() empties the box', async () => {
  const store = new MemoryStore();
  assert.equal(await store.vote('phone1', 'darker', 0), true);
  assert.equal(await store.vote('phone1', 'harder', 500), false, 'too soon');
  assert.equal(await store.vote('phone1', 'darker', 1000), true);
  assert.equal(await store.vote('phone2', 'calmer', 1000), true);
  assert.deepEqual(await store.take(), { darker: 2, calmer: 1 });
  assert.deepEqual(await store.take(), {});
  assert.equal((await store.state(1000)).voting, 2);
  assert.equal((await store.state(120_000)).voting, 0, 'quiet phones stop counting');
});

test('only known music fields reach the phones', () => {
  assert.deepEqual(pickMusic({ running: false, section: 'drop' }), { running: false });
  const m = pickMusic({ running: true, section: 'nope', bar: 3, of: 32, dropIn: null, pressure: { darker: 2, evil: 1 }, moved: '<b>', x: 1 });
  assert.deepEqual(m, { running: true, section: null, bar: 3, of: 32, dropIn: null, pressure: { darker: 1, lighter: 0, calmer: 0, intense: 0, simpler: 0, busier: 0, intimate: 0, vast: 0, smoother: 0, grittier: 0 }, moved: null });
});

test('shaper: glide, influence, range, freeze and mapping mode', () => {
  const settings = defaultSettings(AXES);
  const shaper = new Shaper(AXES, settings);
  assert.equal(shaper.tick(0.05).length, 5); // initial values go out once
  assert.equal(shaper.tick(0.05).length, 0);

  shaper.setCrowd({ colour: 1 });
  shaper.tick(0.05);
  assert.ok(shaper.out.colour > 0.5 && shaper.out.colour < 0.52, 'glides, does not jump');
  for (let i = 0; i < 2000; i++) shaper.tick(0.05);
  assert.ok(shaper.out.colour > 0.999);

  settings.axes.colour.influence = 0.5; // crowd at full push only gets half way
  for (let i = 0; i < 2000; i++) shaper.tick(0.05);
  assert.ok(Math.abs(shaper.out.colour - 0.75) < 0.001);

  Object.assign(settings.axes.colour, { influence: 1, min: 0.2, max: 0.6 });
  for (let i = 0; i < 2000; i++) shaper.tick(0.05);
  assert.ok(Math.abs(shaper.out.colour - 0.6) < 0.001);

  settings.axes.colour.freeze = true;
  shaper.setCrowd({ colour: 0 });
  for (let i = 0; i < 2000; i++) shaper.tick(0.05);
  assert.ok(Math.abs(shaper.out.colour - 0.6) < 0.001, 'frozen axis ignores the crowd');

  settings.axes.colour.freeze = false;
  settings.mapping = true;
  let sent = 0;
  for (let i = 0; i < 2000; i++) sent += shaper.tick(0.05).length;
  assert.equal(sent, 0, 'nothing is sent in mapping mode');
  settings.mapping = false;
  shaper.forgetSent();
  const after = shaper.tick(0.05);
  assert.equal(after.length, 5);
  assert.equal(after.find((c) => c.id === 'colour').value, Math.round(0.2 * 127));
});

test('relay end to end: phone votes reach the bridge; the bridge needs the key', async () => {
  const relay = startRelay({ port: 0, key: 'secret' });
  await new Promise((r) => relay.server.once('listening', r));
  const base = `http://localhost:${relay.server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  assert.equal((await post('/api/vote', { voter: 'abcdef123456', button: 'darker' })).status, 200);
  assert.equal((await post('/api/vote', { voter: 'abcdef999999', button: 'louder' })).status, 400);
  assert.equal((await post('/api/vote', { voter: 'x', button: 'darker' })).status, 400);
  assert.equal((await post('/api/bridge', { music: {} }, { authorization: 'Bearer wrong' })).status, 401);

  const music = { running: true, section: 'build', bar: 5, of: 32, dropIn: null, pressure: { darker: 0.5 } };
  const res = await (await post('/api/bridge', { music }, { authorization: 'Bearer secret' })).json();
  assert.deepEqual(res, { votes: { darker: 1 }, voting: 1 });
  const state = await (await fetch(base + '/api/state')).json();
  assert.equal(state.music.section, 'build');
  assert.equal(state.music.pressure.darker, 0.5);
  assert.equal((await fetch(base + '/')).status, 200);
  await relay.close();
});

test('the API refuses the bridge on Vercel when no key is set', async () => {
  const api = makeApi(new MemoryStore(), { requireKey: true });
  assert.equal((await api.bridge(new Request('http://x/api/bridge', { method: 'POST', body: '{}' }))).status, 503);
});
