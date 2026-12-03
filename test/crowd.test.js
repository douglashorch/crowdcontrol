import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { Crowd } from '../relay/crowd.js';
import { startRelay } from '../relay/server.js';
import { Shaper, defaultSettings } from '../bridge/shaper.js';
import { AXES, AXIS_IDS } from '../shared/axes.js';

test('a lone voter moves an axis; rapid repeat taps are ignored', () => {
  const crowd = new Crowd(AXIS_IDS);
  assert.equal(crowd.vote('a', 'colour', 1, 1000), true);
  assert.equal(crowd.vote('a', 'colour', 1, 1100), false); // inside 400 ms
  assert.equal(crowd.vote('a', 'energy', -1, 1100), true); // other axis is fine
  assert.equal(crowd.values.colour, 0.56);
  assert.equal(crowd.values.energy, 0.44);
});

test('bad input is rejected and values stay within 0..1', () => {
  const crowd = new Crowd(AXIS_IDS);
  assert.equal(crowd.vote('a', 'nope', 1, 0), false);
  assert.equal(crowd.vote('a', 'colour', 5, 0), false);
  for (let i = 0; i < 50; i++) crowd.vote('a', 'colour', 1, i * 500);
  assert.equal(crowd.values.colour, 1);
});

test('each tap weighs less as more people vote', () => {
  const crowd = new Crowd(AXIS_IDS);
  for (let i = 0; i < 99; i++) crowd.vote(`p${i}`, 'space', i % 2 ? 1 : -1, 0); // 99 voters, roughly balanced
  const before = crowd.values.space;
  crowd.vote('late', 'space', 1, 1);
  assert.ok(Math.abs(crowd.values.space - before - 0.006) < 1e-9); // 0.06 / sqrt(100)
});

test('snapshot reports recent pressure and forgets old pushes', () => {
  const crowd = new Crowd(AXIS_IDS);
  crowd.vote('a', 'texture', 1, 0);
  crowd.vote('b', 'texture', -1, 0);
  crowd.vote('c', 'texture', 1, 0);
  assert.deepEqual({ up: 2, down: 1 }, { up: crowd.snapshot(100).texture.up, down: crowd.snapshot(100).texture.down });
  assert.equal(crowd.snapshot(60_000).texture.up, 0);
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

test('relay end to end: phone votes reach the device; devices need the key', async () => {
  const relay = startRelay({ port: 0, key: 'secret' });
  await new Promise((r) => relay.server.once('listening', r));
  const base = `ws://localhost:${relay.server.address().port}/ws`;
  const open = (url) => new Promise((resolve) => { const s = new WebSocket(url); s.once('open', () => resolve(s)); });
  const nextState = (s) => new Promise((resolve) => s.on('message', function on(raw) {
    const m = JSON.parse(raw);
    if (m.type === 'state') { s.off('message', on); resolve(m); }
  }));

  const rejected = await new Promise((resolve) => new WebSocket(`${base}?role=device&key=wrong`).once('close', resolve));
  assert.equal(rejected, 4401);

  const device = await open(`${base}?role=device&key=secret`);
  const phone = await open(base);
  phone.send(JSON.stringify({ type: 'vote', axis: 'energy', dir: 1 }));
  phone.send('not json');
  phone.send(JSON.stringify({ type: 'reset' })); // phones cannot reset
  await nextState(device);
  let state = await nextState(device);
  assert.equal(state.axes.energy.value, 0.56);
  assert.equal(state.people, 1);

  device.send(JSON.stringify({ type: 'reset' }));
  await nextState(device);
  state = await nextState(device);
  assert.equal(state.axes.energy.value, 0.5);
  await relay.close();
});

test('relay passes the song position from the bridge to the phones, and only known fields', async () => {
  const relay = startRelay({ port: 0, key: 'k' });
  await new Promise((r) => relay.server.once('listening', r));
  const base = `ws://localhost:${relay.server.address().port}/ws`;
  const open = (url) => new Promise((resolve) => { const s = new WebSocket(url); s.once('open', () => resolve(s)); });
  const nextState = (s) => new Promise((resolve) => s.on('message', function on(raw) {
    const m = JSON.parse(raw);
    if (m.type === 'state') { s.off('message', on); resolve(m); }
  }));
  const device = await open(`${base}?role=device&key=k`);
  const phone = await open(base);
  device.send(JSON.stringify({ type: 'music', running: true, section: 'break', bar: 20, of: 32, dropIn: 13, evil: '<script>' }));
  phone.send(JSON.stringify({ type: 'music', running: true, section: 'drop' })); // phones cannot set it
  await nextState(phone);
  const state = await nextState(phone);
  assert.deepEqual(state.music, { running: true, section: 'break', bar: 20, of: 32, dropIn: 13 });
  device.close();
  await new Promise((r) => setTimeout(r, 50));
  await nextState(phone);
  assert.deepEqual((await nextState(phone)).music, { running: false }, 'no bridge, nothing conducting');
  await relay.close();
});
