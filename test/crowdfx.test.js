import { test } from 'node:test';
import { PART_FX, TRACKS } from '../conductor/band.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowdFx } from '../bridge/crowd-fx.js';

// A stand-in for Live: BASS SYNTH (track 8) holds the Crowd Melody device,
// then the bass rack (16 macros; 0 = Device On).
// a clock that moves a second per look (past the bridge's send limit)
const tickClock = () => {
  let t = 0;
  return () => (t += 1000);
};

function fakeLive({ devices = ['Crowd Melody', 'BASS Rack V1.3'], classes = ['MxDeviceMidiEffect', 'InstrumentGroupDevice'] } = {}) {
  const sent = [];
  const macroNames = ['Device On', 'Sound', 'Deviate', 'Movement', 'Saturation', 'Rhythm Filter', 'Rate', 'Auto Filter', 'Delay', 'Micro Tuner', ...Array.from({ length: 7 }, (_, i) => `Macro ${i + 10}`)];
  const live = {
    devices,
    classes,
    crowdNames: ['Device On', ...Array.from({ length: 8 }, (_, i) => `Macro ${i + 1}`)],
    trackIndex: async (name) => {
      if (name !== 'BASS SYNTH') throw new Error(`no track named "${name}" in the open set`);
      return 8;
    },
    ask: async (address, args) => {
      const [t, d] = args;
      if (address === '/live/track/get/devices/name') return [t, ...live.devices];
      if (address === '/live/track/get/devices/class_name') return [t, ...live.classes];
      if (address === '/live/device/get/parameters/name') {
        if (/^crowd/i.test(live.devices[d])) return [t, d, ...live.crowdNames];
        return live.classes[d] === 'InstrumentGroupDevice' ? [t, d, ...(live.synthNames ?? macroNames)] : [t, d, 'Device On', 'Gate'];
      }
      if (address === '/live/device/get/parameters/max') return [t, d, 1, ...Array(16).fill(127)];
      return null;
    },
    send: (address, args) => sent.push([address, args.map(Number)]),
  };
  return { live, sent };
}

test('crowd fx: every track has its own crowd effects (2026-12-23), with the same names on every rack', () => {
  const config = JSON.parse(fs.readFileSync(new URL('../sets/crowd-fx.json', import.meta.url)));
  assert.deepEqual(config.tracks.map((t) => [t.track, t.device, t.macros[0].macro, t.macros.at(-1).macro]), [
    ['DRUMS', 'Crowd FX', 1, 8],
    ['LOW', 'Crowd FX', 1, 7],
    ['BASS SYNTH', 'Crowd FX', 1, 7],
    ['SAWWAVE', 'Crowd FX', 1, 7],
    ['ACID SYNTH', 'Crowd FX', 1, 7],
    ['KEYS', 'Crowd FX', 1, 7],
    ['CINEMATICS', 'Crowd FX', 1, 7],
  ]);
  const KEY = { 'Colour Filter': ['colour', 'tone', 64], 'Energy Calm': ['calm', 'intensity', 0], 'Energy Push': ['push', 'intensity', 0], 'Texture Grit': ['grit', 'grit', 0], 'Texture Smooth': ['smooth', 'grit', 0], 'Complexity Motion': ['motion', 'motion', 0], 'Space Echo': ['space', 'space', 0] };
  for (const [part, track] of Object.entries(TRACKS)) {
    if (part === 'drums') continue;
    const t = config.tracks.find((x) => x.track === track);
    assert.deepEqual(Object.fromEntries(t.macros.map((m) => [KEY[m.name][0], m.macro])), PART_FX[part], `${track}: the config and the moves mean the same macros`);
    for (const m of t.macros) assert.deepEqual([m.mood, m.home], KEY[m.name].slice(1), `${track} ${m.name}`);
  }
  for (const t of config.tracks) for (const m of t.macros) assert.ok(m.does, `${t.track} ${m.macro} says what it does`);
  const drums = config.tracks[0];
  assert.deepEqual(
    drums.macros.map((m) => [m.macro, m.name, m.mood]),
    [
      [1, 'Colour Filter', 'tone'],
      [2, 'Energy Calm', 'intensity'],
      [3, 'Texture Smooth', 'grit'],
      [4, 'Energy Push', 'intensity'],
      [5, 'Texture Grit', 'grit'],
      [6, 'Complexity Stutter', 'motion'],
      [7, 'Space Room', 'space'],
      [8, 'Space Throw', 'space'],
    ],
    'the front of the drums\' own rack',
  );
});

test('crowd fx: the drums\' macros rest clean and each phone button moves the one it should, all the way', async () => {
  const config = JSON.parse(fs.readFileSync(new URL('../sets/crowd-fx.json', import.meta.url)));
  const drums = { tracks: [config.tracks[0]] };
  const values = {};
  const live = {
    trackIndex: async () => 3,
    ask: async (address, [t] = []) => {
      if (address === '/live/track/get/devices/name') return [t, 'DRUM Group Rack V1', 'DRUM Utility V1.2'];
      if (address === '/live/track/get/devices/class_name') return [t, 'AudioEffectGroupDevice', 'AudioEffectGroupDevice'];
      if (address === '/live/xcelon/nested/tree') return ['0 DRUM Group Rack V1', '0/0/0 EQ Three', '0/0/6 Crowd FX', '0/0/6/0/0 Crowd Tone', '1 DRUM Utility V1.2'];
      if (address === '/live/xcelon/nested/params') return ['Crowd FX', '0|Device On|1.0|0.0|1.0|on|On', ...Array.from({ length: 16 }, (_, i) => `${i + 1}|Macro ${i + 1}|0.0|0.0|127.0|on|0`)];
      return null;
    },
    send: (address, [t, path, p, v]) => {
      assert.equal(address, '/live/xcelon/nested/setmany');
      assert.equal(path, '0/0/6', 'the Crowd FX rack itself, never the rack around it');
      values[p] = Number(v);
    },
  };
  let clock = 0;
  const out = { colour: 0.5, energy: 0.5, complexity: 0.5, space: 0.5, texture: 0.5 };
  const fx = crowdFx({ live, config: drums, out: () => out, log: () => {}, now: () => (clock += 1000) });
  await fx.resolveAll();
  const at = (room) => {
    Object.assign(out, { colour: 0.5, energy: 0.5, complexity: 0.5, space: 0.5, texture: 0.5 }, room);
    fx.tick({ bar: 1 });
    return { ...values };
  };
  assert.deepEqual(at({}), { 1: 64, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 }, 'the room in the middle: every effect clean');
  assert.deepEqual([at({ energy: 0.4 })[2], at({ energy: 0.3 })[2], at({ energy: 0.2 })[2], values[4]], [42, 85, 127, 0], 'Calmer: a third of the way each room step, all the way at 3; Push stays off');
  assert.deepEqual([at({ energy: 0.8 })[4], values[2]], [127, 0], 'More intense, 3 steps: Push all the way, Calm off');
  assert.deepEqual([at({ texture: 0.2 })[3], values[5]], [127, 0], 'Smoother');
  assert.deepEqual([at({ texture: 0.8 })[5], values[3]], [127, 0], 'Grittier');
  assert.equal(at({ complexity: 0.8 })[6], 76, 'Busier, 3 steps: the stutter up to 60 %');
  assert.equal(at({ complexity: 0.2 })[6], 0, 'Simpler: no stutter');
  assert.deepEqual([at({ space: 0.8 })[7], values[8]], [127, 127], 'Vast, 3 steps: the room and the full delay throw');
  assert.deepEqual([at({ space: 0.2 })[7], values[8]], [0, 0], 'Intimate, 3 steps: dry, no throw');
  assert.deepEqual([at({ colour: 0.2 })[1], at({ colour: 0.8 })[1]], [0, 127], 'Darker low-pass, Lighter high-pass, 3 steps each');
});

test('crowd fx: a moves-only macro rests at its home; a category macro moves from its home by the room', async () => {
  let clock = 0;
  const sent = {};
  const live = {
    trackIndex: async () => 2,
    ask: async (address, [t, d] = []) => {
      if (address === '/live/track/get/devices/name') return [t, 'Audio Effect Rack'];
      if (address === '/live/track/get/devices/class_name') return [t, 'AudioEffectGroupDevice'];
      if (address === '/live/device/get/parameters/name') return [t, d, 'Device On', ...Array.from({ length: 16 }, (_, i) => `Macro ${i + 1}`)];
      if (address === '/live/device/get/parameters/max') return [t, d, 1, ...Array(16).fill(127)];
      return null;
    },
    send: (a, [t, d, p, v]) => (sent[p] = Number(v)),
  };
  const out = { colour: 0.5, energy: 0.5, complexity: 0.5, space: 0.5, texture: 0.5 };
  const config = { tracks: [{ track: 'DRUMS', macros: [{ macro: 10, name: 'Kick', home: 127 }, { macro: 11, name: 'Tone', mood: 'tone' }, { macro: 13, name: 'Space', mood: 'space', home: 10 }] }] };
  const fx = crowdFx({ live, config, out: () => out, log: () => {}, now: () => (clock += 1000) });
  await fx.resolveAll();
  fx.tick({ bar: 1 });
  assert.deepEqual([sent[10], sent[11], sent[13]], [127, 64, 10], 'each at home in a neutral room');
  Object.assign(out, { colour: 1, space: 0.75, energy: 0 });
  fx.tick({ bar: 2 });
  assert.deepEqual([sent[10], sent[11], sent[13]], [127, 127, Math.round(10 + 117 * 0.5)], 'Kick follows no mood; Tone and Space move from home');
  out.space = 0;
  fx.tick({ bar: 3 });
  assert.equal(sent[13], 0);
});

test('crowd fx: a synth rack\'s macros 11-16 follow the moods, whatever Live names them; other macros are never touched', async () => {
  const { live, sent } = fakeLive();
  live.devices = ['BASS Rack V1.3'];
  live.classes = ['InstrumentGroupDevice'];
  live.synthNames = ['Device On', 'Sound', 'Deviate', 'Movement', 'Saturation', 'Rhythm Filter', 'Rate', 'Auto Filter', 'Delay', 'Micro Tuner', 'Macro 10', 'Frequency', 'Macro 12', 'Drive', 'Macro 14', 'Macro 15', 'Macro 16'];
  const config = { tracks: [{ track: 'BASS SYNTH', macros: [
    { macro: 11, mood: 'colour' }, { macro: 12, mood: 'energy' }, { macro: 13, mood: 'texture' },
    { macro: 14, mood: 'space' }, { macro: 15, mood: 'complexity' }, { macro: 16, mood: 'texture' }] }] };
  const out = { colour: 0.5, energy: 0.5, complexity: 0.5, space: 0.5, texture: 0.5 };
  const fx = crowdFx({ live, now: tickClock(), config, out: () => out, log: () => {} });
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([a, [t, d, p, v]]) => [a, t, d, p, v]), [11, 12, 13, 14, 15, 16].map((p) => ['/live/device/set/parameter/value', 8, 0, p, 64]), 'a neutral room: 11-16 in the middle (also "Frequency" and "Drive", renamed by his mappings), nothing else');
  assert.equal(fx.state()[0].macros[0].name, 'Frequency');
  sent.length = 0;
  fx.tick();
  assert.equal(sent.length, 0, 'only changes go out');
  out.colour = 1;
  out.texture = 0.25;
  fx.tick();
  assert.deepEqual(sent.map(([, [, , p, v]]) => [p, v]), [[11, 127], [13, 32], [16, 32]], 'brighter opens 11; smoother turns both texture macros down');
});

test('crowd fx: a separate rack named by "device" (e.g. Crowd FX) is turned whatever he names its macros', async () => {
  const { live, sent } = fakeLive();
  const config = { tracks: [{ track: 'BASS SYNTH', device: 'Crowd FX', macros: [{ macro: 1, mood: 'colour' }, { macro: 2, mood: 'space' }] }] };
  const fx = crowdFx({ live, now: tickClock(), config, out: () => ({ colour: 0.5, space: 1 }), log: () => {} });
  await fx.resolveAll();
  fx.tick();
  assert.equal(sent.length, 0);
  assert.match(fx.state()[0].error, /no "Crowd FX" rack on BASS SYNTH yet/);
  live.devices = ['BASS Rack V1.3', 'Crowd FX Bass'];
  live.classes = ['InstrumentGroupDevice', 'AudioEffectGroupDevice'];
  live.crowdNames = ['Device On', 'Cutoff', 'Echo'];
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([, [, d, p, v]]) => [d, p, v]), [[1, 1, 64], [1, 2, 127]]);
});

test('crowd fx: a moved rack is found again; a missing track or macro is skipped, not fatal', async () => {
  const config = { tracks: [{ track: 'BASS SYNTH', macros: [{ macro: 11, mood: 'colour', invert: true }, { macro: 20, mood: 'colour' }, { macro: 10, mood: 'nonsense' }] }, { track: 'NOPE', macros: [{ macro: 9, mood: 'space' }] }] };
  const { live, sent } = fakeLive();
  const out = { colour: 0.75 };
  const logs = [];
  const fx = crowdFx({ live, now: tickClock(), config, out: () => out, log: (l) => logs.push(l) });
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([, [, d, p, v]]) => [d, p, v]), [[1, 11, 32]], 'invert: 75 % -> 25 %; macro 20 and an unknown mood are left out');
  assert.match(fx.state()[1].error, /no track named "NOPE"/);
  // he puts another device in front: the rack is now device 2, and the macro goes out again there
  live.devices = ['Crowd Melody', 'EQ Eight', 'BASS Rack V1.3'];
  live.classes = ['MxDeviceMidiEffect', 'Eq8', 'InstrumentGroupDevice'];
  sent.length = 0;
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([, [, d, p, v]]) => [d, p, v]), [[2, 11, 32]]);
});


test('crowd fx: an edited sets/crowd-fx.json is read again on the next lookup; a broken one is ignored', async () => {
  const { live, sent } = fakeLive();
  let cfg = { tracks: [{ track: 'BASS SYNTH', macros: [{ macro: 10, mood: 'colour' }] }] };
  const logs = [];
  const fx = crowdFx({ live, now: tickClock(), load: () => cfg, out: () => ({ colour: 0.5, space: 1 }), log: (l) => logs.push(l) });
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([, [, , p, v]]) => [p, v]), [[10, 64]]);
  cfg = { tracks: [{ track: 'BASS SYNTH', macros: [{ macro: 10, mood: 'colour' }, { macro: 11, mood: 'space' }] }] };
  sent.length = 0;
  await fx.resolveAll();
  fx.tick();
  assert.deepEqual(sent.map(([, [, , p, v]]) => [p, v]), [[10, 64], [11, 127]], 'the new macro, and everything sent again');
  assert.ok(logs.some((l) => /changed/.test(l)));
  cfg = null; // half-saved
  sent.length = 0;
  await fx.resolveAll();
  fx.tick();
  assert.equal(fx.tracks[0].macros.length, 2, 'the last good list stays');
  assert.equal(sent.length, 0);
});

test('crowd fx: a track without its rack yet gets nothing, and the others work; its own instrument rack is never touched', async () => {
  const config = JSON.parse(fs.readFileSync(new URL('../sets/crowd-fx.json', import.meta.url)));
  const AT = { KEYS: 18, 'ACID SYNTH': 17 };
  const DEV = { 18: ['Synth Keys', 'Crowd FX Synth'], 17: ['ACID!!!', 'Echo'] };
  const sent = [];
  const live = {
    trackIndex: async (n) => { if (AT[n] === undefined) throw new Error(`no track named "${n}" in the open set`); return AT[n]; },
    ask: async (a, [t, d]) => {
      if (a.endsWith('devices/name')) return [t, ...DEV[t]];
      if (a.endsWith('class_name')) return [t, 'InstrumentGroupDevice', 'AudioEffectGroupDevice'];
      if (a.endsWith('parameters/name')) return [t, d, 'Device On', ...Array.from({ length: 16 }, (_, i) => `Macro ${i + 1}`)];
      if (a.endsWith('parameters/max')) return [t, d, 1, ...Array(16).fill(127)];
      return null;
    },
    send: (a, args) => sent.push(args.slice(0, 3).map(Number)),
  };
  const fx = crowdFx({ live, config, out: () => ({}), log: () => {} });
  await fx.resolveAll();
  fx.tick({ bar: 1 });
  assert.deepEqual(sent, [1, 2, 3, 4, 5, 6, 7].map((m) => [18, 1, m]), 'only the Crowd FX rack on KEYS, macros 1-7');
  assert.match(fx.state().find((t) => t.track === 'ACID SYNTH').error, /no "Crowd FX" rack on ACID SYNTH yet/);
});

// his racks on DRUMS, LOW and SAWWAVE hold their Crowd FX rack inside (2026-12-23)
function nestedLive({ locked = [] } = {}) {
  const values = Array(17).fill(0);
  const sent = [];
  const st = { path: '0/0/10', locked };
  const live = {
    trackIndex: async () => 16,
    ask: async (a, [t, path]) => {
      if (a.endsWith('devices/name')) return [t, 'LEAD SYNTH Rack V1.2'];
      if (a.endsWith('class_name')) return [t, 'InstrumentGroupDevice'];
      if (a.endsWith('nested/tree')) return ['0 LEAD SYNTH Rack V1.2', '0/0/0 Crowd Melody ', `${st.path} Crowd FX Synth`, `${st.path}/0/0 Auto Filter`];
      if (a.endsWith('nested/params') && path === st.path) return ['Crowd FX Synth', ...values.map((v, i) => `${i}|${i ? `A | ${i}` : 'Device On'}|${v}|0.0|${i ? 127 : 1}.0|${st.locked.includes(i) ? 'LOCKED' : 'on'}|x`)];
      return null;
    },
    send: (a, [t, path, p, v]) => {
      sent.push([a, t, path, p, Number(v)]);
      values[p] = Number(v);
    },
  };
  return { live, values, sent, st };
}
const nestedCfg = { tracks: [{ track: 'SAWWAVE', device: 'Crowd FX', macros: [{ macro: 1, mood: 'colour' }, { macro: 7, mood: 'space', home: 0 }] }] };

test('crowd fx: a rack inside his rack: its own macros are turned, his hand on them is seen, a moved rack is found again', async () => {
  const { live, values, sent, st } = nestedLive();
  const out = { colour: 0.5, space: 0.5 };
  const fx = crowdFx({ live, config: nestedCfg, out: () => out, log: () => {}, now: tickClock() });
  await fx.resolveAll();
  fx.tick({ bar: 1 });
  assert.deepEqual(sent, [['/live/xcelon/nested/setmany', 16, '0/0/10', 1, 64], ['/live/xcelon/nested/setmany', 16, '0/0/10', 7, 0]]);
  assert.equal(fx.state()[0].macros[0].name, 'A | 1', 'a name with a bar in it reads right');
  await fx.poll();
  assert.equal(fx.state()[0].macros[0].who, 'crowd', 'its own value is not his hand');
  values[1] = 100;
  await fx.poll();
  assert.equal(fx.state()[0].macros[0].who, 'you');
  st.path = '0/0/11'; // he puts a device in front of it
  sent.length = 0;
  await fx.resolveAll();
  out.space = 1;
  fx.tick({ bar: 2 });
  assert.deepEqual(sent, [['/live/xcelon/nested/setmany', 16, '0/0/11', 7, 127]], 'there, and still not the macro his hand holds');
});

test('crowd fx: a macro the rack around it still drives is left alone and named in the log', async () => {
  const { live, sent, st } = nestedLive({ locked: [7] });
  const logs = [];
  const fx = crowdFx({ live, config: nestedCfg, out: () => ({ colour: 1, space: 1 }), log: (l) => logs.push(l), now: tickClock() });
  await fx.resolveAll();
  await fx.resolveAll();
  fx.tick({ bar: 1 });
  assert.deepEqual(sent.map((x) => x[3]), [1]);
  assert.equal(logs.filter((l) => /macro 7 of Crowd FX Synth is still driven by LEAD SYNTH Rack V1\.2/.test(l)).length, 1, 'said once');
  assert.equal(fx.state()[0].macros[1].turning, false);
  st.locked = [];
  await fx.resolveAll();
  fx.tick({ bar: 2 });
  assert.equal(sent.at(-1)[3], 7, 'freed: turned from the next look');
  assert.equal(fx.state()[0].error, null);
});
