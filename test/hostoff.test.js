import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdTrigger } from '../bridge/crowd-trigger.js';

// A fake Live with one Crowd Melody per synth track: params 0 Device On, 6 Part, 11 Trigger.
function fakeLive(on = { 8: 1, 9: 1, 10: 1 }) {
  const sets = [];
  const live = {
    ask: async (address, args) => {
      if (address === '/live/xcelon/nested/tree') return [args[0], '0/0/1 Crowd Melody'];
      if (address === '/live/xcelon/nested/params') {
        // as AbletonOSC's xcelon.py answers: the device name, then a row per parameter from args[2]
        const t = args[0];
        const rows = [`0|Device On|${on[t]}|0|1|on|${on[t] ? 'On' : 'Off'}`, `6|Part|${{ 8: 2, 9: 0, 10: 1 }[t]}|0|2|on|x`, '11|Trigger|100|0|100|on|100'];
        return ['Crowd Melody', ...rows.filter((r) => Number(r.split('|')[0]) >= (args[2] ?? 0))];
      }
      return null;
    },
    trackIndex: async (n) => ({ 'BASS SYNTH': 8, 'LEAD SYNTH': 9, 'CINE SYNTH': 10 })[n],
    send: (address, [t, , i, v]) => {
      sets.push([t, i, v]);
      if (i === 0) on[t] = v;
    },
  };
  return { live, sets, on };
}

test('host off: the bridge stopping switches every Crowd Melody off, and the next START of the conductor switches the same ones back on', async () => {
  const { live, on } = fakeLive({ 8: 1, 9: 1, 10: 0 }); // he switched the cine's off himself
  const tr = crowdTrigger({ live, log: () => {} });
  await tr.resolve();
  const off = await tr.sleep();
  assert.deepEqual(off.sort(), ['bass', 'lead'], 'the ones that were on');
  assert.deepEqual([on[8], on[9], on[10]], [0, 0, 0], 'all off with the Host');
  let saved = null;
  const next = crowdTrigger({ live, log: () => {}, asleep: new Set(off), onWake: (l) => (saved = l) });
  await next.resolve();
  assert.deepEqual([on[8], on[9], on[10]], [0, 0, 0], 'the Host alone wakes nothing (his report 2026-12-22)');
  next.tick({ playing: true });
  assert.deepEqual([on[8], on[9], on[10]], [1, 1, 0], 'back on with the conductor; the one he switched off stays off');
  assert.deepEqual(saved, [], 'nothing left asleep');
});

test('host off: a device already off is left off, and nothing is woken that the bridge did not put to sleep', async () => {
  const { live, on } = fakeLive({ 8: 0, 9: 0, 10: 0 });
  const tr = crowdTrigger({ live, log: () => {} });
  await tr.resolve();
  assert.deepEqual(await tr.sleep(), []);
  assert.deepEqual([on[8], on[9], on[10]], [0, 0, 0]);
});
