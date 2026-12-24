import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdTrigger, HOLD_BARS, GROW_BARS, CROWD_LOW, BREATH, CLIP_TRIGGER } from '../bridge/crowd-trigger.js';
import fs from 'node:fs';
import { ScalerPlayer, EVOLVE_BARS, EVOLVE_FADE_BARS, EVOLVE_FADE_TO } from '../conductor/scalerplayer.js';
import { Conductor, seeded } from '../conductor/conductor.js';

// A fake Live: three synth tracks, each with a Crowd Melody inside its rack
// (path 0/0/1), Trigger = parameter 11, Part = parameter 6 (0 lead, 1 cine, 2 bass).
function fakeLive(values = { 8: 100, 9: 100, 10: 35 }) {
  const parts = { 8: 2, 9: 0, 10: 1 };
  const sent = [];
  const live = {
    values,
    trackIndex: async (name) => ({ 'BASS SYNTH': 8, 'LEAD SYNTH': 9, 'CINE SYNTH': 10 })[name],
    ask: async (address, [t, path, start]) => {
      if (address === '/live/xcelon/nested/tree') return ['0 BASS Rack V1.3', '0/0/0 MIDI Rack', '0/0/1 Crowd Melody', '0/0/2 Deviate'];
      if (address === '/live/xcelon/nested/params') {
        const rows = [`6|Part|${parts[t]}.0|0.0|2.0|on|x`, `11|Trigger|${live.values[t]}|0.0|100.0|on|${live.values[t]} %`];
        return ['Crowd Melody', ...rows.filter((r) => Number(r.split('|')[0]) >= (start ?? 0))];
      }
      return null;
    },
    send: (address, args) => {
      sent.push([address, args]);
      if (address === '/live/xcelon/nested/set') live.values[args[0]] = args[3];
    },
  };
  return { live, sent };
}

test('shared Trigger: finds each Crowd Melody by its Part menu; his settings are home; nothing moves on its own', async () => {
  const { live, sent } = fakeLive();
  const tr = crowdTrigger({ live, log: () => {} });
  await tr.resolve();
  const st = tr.state();
  assert.deepEqual(Object.keys(st.parts).sort(), ['bass', 'cine', 'lead']);
  assert.equal(st.parts.cine.home, 35, 'his cine Trigger at 35 % is home');
  assert.equal(st.parts.bass.track, 'BASS SYNTH');
  tr.tick({ bar: 1, songs: 0 });
  tr.tick({ bar: 2, songs: 0 });
  assert.equal(sent.length, 0);
});

test('shared Trigger: a new melody grows in (lead and cine from a quarter of home over 8 bars); the bass stays', async () => {
  const { live, sent } = fakeLive();
  let clock = 0;
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 1000) });
  await tr.resolve();
  tr.tick({ bar: 9, songs: 0 });
  tr.tick({ bar: 10, songs: 1 }); // a new melody at bar 10
  const at = () => Object.fromEntries(sent.map(([, [t, , i, v]]) => [`${t}/${i}`, v]));
  assert.deepEqual(at(), { '9/11': 25, '10/11': 9 }, 'lead 25 % of 100, cine 25 % of 35; the bass not touched');
  tr.tick({ bar: 14, songs: 1 });
  assert.deepEqual(at(), { '9/11': 63, '10/11': 22 }, 'half way');
  tr.tick({ bar: 10 + GROW_BARS, songs: 1 });
  assert.deepEqual(at(), { '9/11': 100, '10/11': 35 }, 'back to his level, not to 100');
  assert.ok(sent.every(([a, [, p, i]]) => a === '/live/xcelon/nested/set' && p === '0/0/1' && i === 11));
});

test('shared Trigger: his hand wins, becomes home, and the bridge waits 8 still bars', async () => {
  let clock = 0;
  const { live, sent } = fakeLive();
  const tr = crowdTrigger({ live, log: () => {}, now: () => clock });
  await tr.resolve();
  tr.tick({ bar: 20, songs: 0 });
  tr.tick({ bar: 20, songs: 1 }); // lead 25, cine 9
  clock += 5000;
  live.values[9] = 60; // his hand on the lead
  await tr.poll();
  assert.equal(tr.state().parts.lead.who, 'you');
  assert.equal(tr.state().parts.lead.home, 60);
  sent.length = 0;
  for (let b = 21; b < 20 + HOLD_BARS; b++) tr.tick({ bar: b, songs: 1 });
  assert.ok(!sent.some(([, [t]]) => t === 9), 'nothing goes to the lead while his hand holds it');
  assert.ok(sent.some(([, [t]]) => t === 10), 'the cine still grows');
  tr.tick({ bar: 20 + HOLD_BARS, songs: 1 });
  assert.equal(tr.state().parts.lead.who, 'auto');
  assert.ok(!sent.some(([, [t]]) => t === 9), 'and then it stays at his 60 %');
  clock += 5000;
  tr.tick({ bar: 41, songs: 2 }); // the next melody grows in from a quarter of HIS level
  assert.equal(live.values[9], 15);
});

test('shared Trigger: an old reading just after a send is not his hand', async () => {
  let clock = 0;
  const { live } = fakeLive();
  const tr = crowdTrigger({ live, log: () => {}, now: () => clock });
  await tr.resolve();
  tr.tick({ bar: 5, songs: 0 });
  tr.tick({ bar: 5, songs: 1 }); // the bridge sets the lead to 25
  tr.seen('lead', 100); // a reading from before the send arrives late
  assert.equal(tr.state().parts.lead.who, 'auto');
  assert.equal(tr.state().parts.lead.home, 100);
});

test('shared Trigger: AUTO off leaves every knob to him; on again it plays from where he left them', async () => {
  let clock = 0;
  const { live, sent } = fakeLive();
  const tr = crowdTrigger({ live, log: () => {}, now: () => clock });
  await tr.resolve();
  assert.equal(tr.setAuto(), false);
  tr.tick({ bar: 3, songs: 0 });
  tr.tick({ bar: 4, songs: 1 });
  assert.equal(sent.length, 0);
  assert.ok(Object.values(tr.state().parts).every((p) => p.who === 'you'));
  live.values[10] = 70;
  await tr.poll();
  assert.equal(tr.setAuto(true), true);
  assert.equal(tr.state().parts.cine.who, 'auto', 'AUTO on: no waiting');
  assert.equal(tr.state().parts.cine.home, 70);
});

test('shared Trigger: "auto trigger" steers it; the melody player counts whole new melodies', () => {
  const c = new Conductor({ send: () => {}, rng: seeded(3) });
  let auto = true;
  c.trigger = { setAuto: (on = !auto) => (auto = on), state: () => ({ auto }) };
  assert.equal(c.steer('auto trigger').understood, true);
  assert.equal(auto, false);
  c.steer('auto trigger on');
  assert.equal(auto, true);
  c.steer('auto trigger off');
  assert.equal(auto, false);
  assert.equal(c.state().trigger.auto, false);
  assert.equal(c.scaler.songs, 0);
});

test('shared Trigger moves with the room: neutral = home, all the way up = 100 %, all the way down = 40 % of home; the bass stays', async () => {
  let clock = 0;
  const { live, sent } = fakeLive({ 8: 100, 9: 60, 10: 40 });
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 1000) });
  await tr.resolve();
  tr.tick({ bar: 1, songs: 0, crowd: 0.5 });
  assert.equal(sent.length, 0, 'a neutral room: his levels');
  tr.tick({ bar: 1, crowd: 1 });
  assert.deepEqual([live.values[9], live.values[10], live.values[8]], [100, 100, 100]);
  tr.tick({ bar: 1, crowd: 0.75 });
  assert.deepEqual([live.values[9], live.values[10]], [80, 70]);
  tr.tick({ bar: 1, crowd: 0 });
  assert.deepEqual([live.values[9], live.values[10]], [Math.round(60 * CROWD_LOW), Math.round(40 * CROWD_LOW)]);
  assert.ok(!sent.some(([, [t]]) => t === 8), 'the bass is the floor');
});

test('shared Trigger: the lead breathes in bars 7 and 8 of each 8-bar phrase; the bridge\'s own moves are never taken for his hand', async () => {
  let clock = 0;
  const { live } = fakeLive();
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 200) });
  await tr.resolve();
  const lead = [];
  for (let bar = 1; bar <= 9; bar++) {
    tr.tick({ bar, songs: 0 });
    lead.push(live.values[9]);
  }
  assert.deepEqual(lead, [100, 100, 100, 100, 100, 100, 100 * BREATH[0], 100 * BREATH[1], 100]);
  assert.equal(live.values[10], 35, 'the cine does not breathe');
  // a reading that lags behind a send: still the bridge's own
  tr.tick({ bar: 15, songs: 0 }); // the lead goes to 80
  tr.seen('lead', 100);
  tr.seen('lead', 80);
  assert.equal(tr.state().parts.lead.who, 'auto');
  tr.seen('lead', 50); // that one is his
  assert.equal(tr.state().parts.lead.who, 'you');
});

test('EVOLVE: after 96 bars lead and cine thin out over 8 bars and a new melody comes in; it starts again from there', () => {
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
  const p = new ScalerPlayer({ bank, rng: seeded(12) });
  p.on = true;
  p.leadTo = 'device';
  let bar = 1;
  const play = (x = {}) => p.bar({ plays: { lead: 2, bass: 2, cine: 2 }, k: bar - 1, bar: bar++, ...x }, { 'fills.kick.1': 2 });
  play({ fresh: true });
  p.setEvolve(true);
  const fades = [];
  const songs = p.songs;
  while (p.songs === songs && bar < 200) {
    fades.push(p.evolveFade());
    play();
  }
  const newAt = bar - 1;
  assert.ok(newAt >= 1 + EVOLVE_BARS && newAt <= 1 + EVOLVE_BARS + 4, `the new melody at bar ${newAt}, on the top of a 4-bar loop`);
  assert.equal((newAt - 1) % 4, 0);
  assert.equal(fades[EVOLVE_BARS - EVOLVE_FADE_BARS - 1], 1, 'no thinning before the last 8 bars');
  assert.ok(Math.abs(Math.min(...fades) - EVOLVE_FADE_TO) < 1e-9, 'thinned to 30 %');
  assert.ok(fades.slice(EVOLVE_BARS - EVOLVE_FADE_BARS).every((f, i, a) => i === 0 || f <= a[i - 1]), 'steadily');
  play();
  assert.equal(p.evolveFade(), 1, 'the new melody plays whole (the grow-in brings it up)');
  assert.equal(p.state().untilNew, EVOLVE_BARS - 1);
  p.setEvolve(false);
  assert.equal(p.evolveFade(), 1);
  assert.equal(p.state().untilNew, null);
});

// His set as it is now: LEAD SYNTH a group, two lead devices, clips on SAWWAVE.
function hisSet() {
  const T = [['PRESETS', 0, 1], ['KICK', 0, 1], ['LEAD SYNTH', 1, 0], ['SAWWAVE', 0, 1], ['ACID SYNTH', 0, 1], ['CINE SYNTH', 0, 1], ['MELODIC-1', 0, 0]];
  const st = { values: { 3: 36, 4: 100, 5: 40 }, slots: { 3: -2, 4: -2, 5: -2 }, notes: {}, muted: {}, trees: [], sent: [] };
  const part = { 3: 0, 4: 0, 5: 1 };
  const live = {
    trackIndex: async () => { throw new Error('not by name'); },
    ask: async (a, args) => {
      const [t, s] = args;
      if (a === '/live/song/get/track_data') return T.flat();
      if (a.endsWith('/tree')) { st.trees.push(t); return t in part ? ['0 Rack', '0/1 Crowd Melody'] : ['0 Rack']; }
      if (a.endsWith('/params')) return ['Crowd Melody', ...[`0|Device On|1`, `6|Part|${part[t]}`, `11|Trigger|${st.values[t]}`].filter((r) => Number(r.split('|')[0]) >= args[2])];
      if (a.endsWith('playing_slot_index')) return [t, st.slots[t]];
      if (a.endsWith('get/muted')) return [t, s, st.muted[s] ?? false];
      if (a.endsWith('get/notes')) return [t, s, ...(st.notes[s] ?? [])];
      return null;
    },
    send: (a, args) => { st.sent.push(args); if (args[2] === 11) st.values[args[0]] = args[3]; },
  };
  return { live, st };
}
const NOTE = [60, 0, 1, 100, false];

test('every Crowd Melody is found by looking, not by track name; the drums and groups are skipped', async () => {
  const { live, st } = hisSet();
  const tr = crowdTrigger({ live, log: () => {}, skip: ['KICK'] });
  await tr.resolve();
  assert.deepEqual(Object.entries(tr.state().parts).map(([k, p]) => [k, p.track]), [['lead', 'SAWWAVE'], ['lead ACID SYNTH', 'ACID SYNTH'], ['cine', 'CINE SYNTH']]);
  assert.deepEqual(st.trees, [0, 3, 4, 5]);
  await tr.resolve();
  assert.equal(Object.keys(tr.state().parts).length, 3, 'the same devices the second time');
});

test('his clip plays: that Trigger goes to 5 %, only there, whatever the room does; it stops: his level comes back', async () => {
  let clock = 0;
  const saved = [];
  const { live, st } = hisSet();
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 1000), onLow: (l) => saved.push(l) });
  await tr.resolve();
  const step = async (bar) => { await tr.poll(); await tr.pollClips(); tr.tick({ bar, songs: 0, crowd: 0.5 }); };
  await step(1);
  assert.equal(st.sent.length, 0);
  Object.assign(st.slots, { 3: 2 });
  await step(2);
  assert.equal(st.values[3], 36, 'an empty clip does not count');
  st.notes[4] = [...NOTE, 64, 1, 1, 90, false];
  st.slots[3] = 4;
  await step(3);
  assert.deepEqual(st.values, { 3: CLIP_TRIGGER, 4: 100, 5: 40 });
  assert.deepEqual(saved.at(-1), { SAWWAVE: { home: 36, sent: 5 } });
  tr.tick({ bar: 4, crowd: 1, thick: 6, move: { lead: { to: 100, amt: 1 } } });
  assert.equal(st.values[3], CLIP_TRIGGER, 'a full room or a build does not cover his notes');
  tr.tick({ bar: 4, crowd: 0.5, thick: 0, move: {} });
  st.slots[3] = -2;
  await step(5);
  assert.equal(st.values[3], 36);
  assert.deepEqual(saved.at(-1), {});
});

test('his hand while the clip plays sets the level for his clips, not home; muted notes and clips do not count', async () => {
  let clock = 0;
  const { live, st } = hisSet();
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 1000) });
  await tr.resolve();
  const step = async () => { clock += 5000; await tr.poll(); await tr.pollClips(); tr.tick({ bar: 1, songs: 0 }); };
  st.notes[1] = NOTE;
  st.slots[3] = 1;
  await step();
  clock += 10000; // well after the clip came in
  st.values[3] = 15;
  await step();
  st.slots[3] = -2;
  await step();
  assert.equal(st.values[3], 36, 'home as before');
  st.slots[3] = 1;
  await step();
  assert.equal(st.values[3], 15, 'his level for clips');
  st.notes[2] = [60, 0, 1, 100, true];
  st.slots[3] = 2;
  await step();
  assert.equal(st.values[3], 36, 'only muted notes');
  st.notes[3] = NOTE;
  st.muted[3] = true;
  st.slots[3] = 3;
  await step();
  assert.equal(st.values[3], 36, 'a switched-off clip');
});

test('the bridge stops, or crashes, while a clip plays: 5 % never becomes his own level', async () => {
  let clock = 0;
  const { live, st } = hisSet();
  const o = { live, log: () => {}, now: () => (clock += 1000) };
  const tr = crowdTrigger(o);
  await tr.resolve();
  st.notes[1] = NOTE;
  st.slots[3] = 1;
  await tr.pollClips();
  tr.tick({ bar: 1, songs: 0 });
  assert.equal(st.values[3], 5);
  const again = crowdTrigger({ ...o, low: { SAWWAVE: { home: 36, sent: 5 } } }); // a crash: the file says so
  await again.resolve();
  assert.equal(again.state().parts.lead.home, 36);
  await tr.sleep();
  assert.equal(st.values[3], 36, 'a proper stop puts it back');
});

test('STOP switches all three devices off at once, START brings back only those; the Host alone wakes nothing', async () => {
  let clock = 0;
  const { live, st } = hisSet();
  const lamp = { 3: 1, 4: 1, 5: 0 }; // he switched the cine off himself
  const ask = live.ask;
  live.ask = async (a, args) => {
    const r = await ask(a, args);
    return a.endsWith('/params') && r ? r.map((x) => (x.startsWith('0|Device On|') ? `0|Device On|${lamp[args[0]]}` : x)) : r;
  };
  const send = live.send;
  live.send = (a, args) => { if (args[2] === 0) lamp[args[0]] = args[3]; send(a, args); };
  let file = [];
  const o = { live, log: () => {}, now: () => (clock += 1000), onWake: (l) => (file = l) };
  const tr = crowdTrigger(o);
  await tr.resolve();
  tr.tick({ playing: true, bar: 1, songs: 0 });
  await tr.poll();
  tr.tick({ playing: false, bar: 2, songs: 0 });
  assert.deepEqual(lamp, { 3: 0, 4: 0, 5: 0 });
  assert.deepEqual(file, ['lead', 'lead ACID SYNTH']);
  const next = crowdTrigger({ ...o, asleep: new Set(file) }); // the Host off and on, the conductor still stopped
  next.tick({ playing: false });
  await next.resolve();
  next.tick({ playing: false });
  assert.deepEqual(lamp, { 3: 0, 4: 0, 5: 0 }, 'nothing plays by itself');
  lamp[3] = 1; // he switches one on himself while it is stopped
  await next.poll();
  next.tick({ playing: false });
  assert.equal(lamp[3], 1, 'his switch stays');
  next.tick({ playing: true });
  assert.deepEqual(lamp, { 3: 1, 4: 1, 5: 0 }, 'START: his own off stays off');
});

test('a preset that brings its own Trigger with the clip does not switch the 5 % off', async () => {
  let clock = 0;
  const { live, st } = hisSet();
  const tr = crowdTrigger({ live, log: () => {}, now: () => clock });
  await tr.resolve();
  st.notes[1] = NOTE;
  st.slots[3] = 1;
  await tr.pollClips();
  tr.tick({ playing: true, bar: 1, songs: 0 });
  clock += 3000;
  st.values[3] = 100; // the Selfie recall lands a moment later
  await tr.poll();
  tr.tick({ playing: true, bar: 2 });
  assert.equal(st.values[3], CLIP_TRIGGER);
  assert.equal(tr.state().parts.lead.home, 100);
});

test('STOP in the middle of a grow-in puts every Trigger back to his level, and it stays home after a restart', async () => {
  let clock = 0;
  const { live, st } = hisSet();
  const o = { live, log: () => {}, now: () => (clock += 1000) };
  const tr = crowdTrigger(o);
  await tr.resolve();
  tr.tick({ playing: true, bar: 1, songs: 0 });
  tr.tick({ playing: true, bar: 2, songs: 1 }); // a new melody grows in
  assert.ok(st.values[3] < 36 && st.values[4] < 100);
  tr.tick({ playing: false, bar: 2, songs: 1 });
  assert.deepEqual(st.values, { 3: 36, 4: 100, 5: 40 });
  await tr.poll();
  assert.ok(Object.values(tr.state().parts).every((p) => p.who === 'auto'), 'its own move, not his hand');
  const next = crowdTrigger(o);
  await next.resolve();
  assert.deepEqual(Object.values(next.state().parts).map((p) => p.home), [36, 100, 40]);
});

// his new tracks (2026-12-23): KEYS beside SAWWAVE both said Lead, and three
// cinematic tracks said Cine: only one device a Part gets notes
function newTracks(max = 7) {
  const names = ['SAWWAVE', 'KEYS', 'PADS', 'AMBIENCE', 'CINEMATICS'];
  const part = [0, 0, 1, 1, 1];
  const octave = [0, 0, 0, 0, 0];
  const mute = [0, 1, 0, 0, 0];
  const live = {
    part, octave,
    ask: async (a, [t]) => {
      if (a === '/live/song/get/track_data') return names.flatMap((n) => [n, 0, 1]);
      if (a.endsWith('/tree')) return ['0 Crowd Melody'];
      if (a.endsWith('/params')) return ['Crowd Melody', '0|Device On|1|0|1|on|', `6|Part|${part[t]}|0|${max}|on|`, `8|Octave|${octave[t]}|-3|3|on|`, '11|Trigger|100|0|100|on|'];
      if (a === '/live/track/get/mute') return [t, mute[t]];
      return a === '/live/track/get/playing_slot_index' ? [t, -2] : null;
    },
    send: (a, [t, , i, v]) => (i === 6 ? (part[t] = v) : i === 8 ? (octave[t] = v) : null),
  };
  return live;
}
test('two devices on one Part: the track name says which Part it takes, once; keys go an octave up', async () => {
  const live = newTracks();
  const tr = crowdTrigger({ live, log: () => {} });
  await tr.resolve();
  assert.deepEqual(live.part, [0, 5, 1, 6, 7]);
  assert.deepEqual(live.octave, [0, 1, 0, 0, 0]);
  assert.deepEqual(Object.keys(tr.state().parts), ['lead', 'keys', 'cine', 'amb', 'fx']);
  await tr.pollClips();
  assert.deepEqual(tr.muted(), ['keys']);
  live.part[1] = 0; // his own pick stays
  await tr.resolve();
  assert.equal(live.part[1], 0);
});
test('an older Crowd Melody without those Parts is left as it is', async () => {
  const live = newTracks(4);
  await crowdTrigger({ live, log: () => {} }).resolve();
  assert.deepEqual(live.part, [0, 0, 1, 1, 1]);
});
