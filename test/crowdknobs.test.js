// The Host's eight knobs: how much of the crowd's push gets through, how many
// taps it takes, how long it lasts (his ask 2026-12-22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Conductor } from '../conductor/conductor.js';
import { AXES } from '../shared/axes.js';
import { BUTTON_IDS } from '../shared/buttons.js';
import { KNOBS, REACTION, FADE } from '../shared/crowdknobs.js';

const make = () => {
  const c = new Conductor({ log() {}, send() {} });
  c.start();
  c.steer('groove berlin');
  c.barLine(1);
  return c;
};
const to = (c, bar) => { while (c.bar < bar) c.barLine(c.bar + 1); };

test('as it starts: nothing is limited, 4 taps go all the way, nothing fades', () => {
  const c = make();
  c.addVotes({ darker: 4 });
  assert.equal(c.heard().colour, -3);
  to(c, 60);
  assert.equal(c.crowdSteps.colour, -3);
  assert.equal(c.settled.colour, -3);
});

test('a mood limit and the Crowd knob multiply, reach the drums at the 8-bar line, and turning back up gives the push back', () => {
  const c = make();
  c.addVotes({ darker: 4, busier: 4 });
  to(c, 9);
  assert.equal(c.performer.s.tone, -2);
  c.limits.colour = 0.5;
  assert.equal(c.restSteps().colour, -1.5, 'the sound rests by the new limit at once');
  assert.equal(c.settled.colour, -3, 'the patterns wait');
  to(c, 17);
  assert.equal(c.settled.colour, -1.5);
  assert.equal(c.performer.s.tone, -1);
  assert.equal(c.settled.complexity, 3, 'the other moods are left alone');
  c.master = 0;
  to(c, 25);
  assert.ok(Object.values(c.settled).every((v) => v === 0));
  assert.ok(Object.values(c.crowdMacros()).every((v) => v === 0.5));
  assert.equal(c.performer.s.tone, 0);
  c.master = 1;
  c.limits.colour = 1;
  to(c, 33);
  assert.equal(c.settled.colour, -3);
});

test('a mood at 0 % takes no taps and gives no answer; a frozen mood stays', () => {
  const c = make();
  c.lastTick = 0;
  c.limits.space = 0;
  c.addVotes({ vast: 4 });
  assert.equal(c.crowdSteps.space, 0);
  assert.equal(c.flicks?.space, undefined);
  c.addVotes({ grittier: 2 });
  c.isHeld = (id) => id === 'texture';
  c.fade = 4;
  c.addVotes({ grittier: 2 });
  to(c, 20);
  assert.equal(c.crowdSteps.texture, 1.5);
});

test('Reaction: the taps for all the way', () => {
  for (const n of REACTION) {
    const c = make();
    c.taps = n;
    for (let i = 0; i < n; i++) c.addVotes({ lighter: 1 });
    assert.ok(Math.abs(c.crowdSteps.colour - 3) < 1e-9, `${n} taps`);
  }
});

test('Fade: a full push is gone after its bars, a tap holds it, the other end works too', () => {
  for (const n of FADE.filter(Boolean)) {
    const c = make();
    c.fade = n;
    c.addVotes({ darker: 4, vast: 4 });
    to(c, 1 + n);
    assert.notEqual(c.crowdSteps.colour, 0, `${n}: not before its time`);
    to(c, 2 + n);
    assert.deepEqual([c.crowdSteps.colour, c.crowdSteps.space], [0, 0], `${n} bars`);
  }
  const c = make();
  c.fade = 8;
  for (let bar = 2; bar < 20; bar++) { c.addVotes({ darker: 4 }); c.barLine(bar); }
  assert.equal(c.crowdSteps.colour, -3, 'taps keep it there');
});

test('with the conductor off every crowd control still works, on Live\'s bars', () => {
  const c = make();
  c.stop();
  c.songPlays = () => true;
  const sent = [];
  c.send = (m) => sent.push(m);
  let bar = 0;
  const bars = (n) => { for (; n > 0; n--) { bar += 1; for (let t = 0; t < c.ticksPerBar; t += 24) c.onTick({ bar, inBar: t, tick: (bar - 1) * c.ticksPerBar + t }); } };
  bars(3);
  c.taps = 8;
  c.addVotes({ darker: 4 });
  assert.equal(c.crowdSteps.colour, -1.5, 'Reaction');
  c.limits.colour = 0.5;
  c.master = 0.5;
  assert.equal(c.heard().colour, -0.375, 'the limits');
  assert.ok(Math.abs(c.crowdMacros().colour - 0.425) < 1e-9, 'Crowd reaches the effects');
  c.addVotes({ darker: 4 });
  c.fade = 8;
  bars(1);
  assert.equal(c.crowdSteps.colour, -3, 'the bar of the tap');
  bar = 0; // the song jumps back to the start: the fade goes on
  bars(8);
  assert.equal(c.crowdSteps.colour, 0, 'Fade');
  c.fade = 0;
  c.addVotes({ busier: 8 });
  c.addVotes({ vast: 8 });
  c.isHeld = (id) => id === 'space';
  c.addVotes({ intimate: 8 });
  assert.equal(c.crowdSteps.space, 3, 'FREEZE');
  c.neutral(8);
  bars(4);
  assert.ok(c.crowdSteps.complexity > 0 && c.crowdSteps.complexity < 3, 'Neutral walks');
  assert.equal(c.music().moved, 'vast', 'the last push is shown');
  assert.equal(c.music().open, true, 'the phones stay open');
  bars(4);
  assert.ok(Object.values(c.crowdSteps).every((v) => v === 0), 'Neutral arrives');
  assert.equal(c.running, false);
  assert.deepEqual(sent, [], 'and nothing is played');
  c.addVotes({ busier: 8 });
  c.songPlays = () => false;
  c.neutral(8);
  assert.equal(c.crowdSteps.complexity, 0, 'Live stopped: at once');
});

test('less on the left, full on the right: 1 to 512 taps, 4 bars to Off', () => {
  const by = Object.fromEntries(KNOBS.map((k) => [k.id, k]));
  assert.deepEqual([by.reaction.steps[0], by.reaction.steps.at(-1), by.reaction.steps[by.reaction.start]], ['1 tap', '512 taps', '4 taps']);
  assert.deepEqual([by.fade.steps[0], by.fade.steps.at(-1), by.fade.steps[by.fade.start]], ['4 bars', 'Off', 'Off']);
});

test('the Host and the iPad use the phone page\'s names, words and votes', () => {
  const web = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const pairs = new Function(`return ${web.match(/const PAIRS = (\[[\s\S]*?\n\]);/)[1]}`)();
  const byId = (list) => Object.fromEntries(list);
  assert.deepEqual(
    byId(AXES.map((a) => [a.id, [a.name, a.votes[0], a.low, a.votes[1], a.high]])),
    byId(pairs.map((p) => [p.axis, [p.name, ...p.low, ...p.high]])),
  );
  assert.deepEqual(AXES.map((a) => a.id), pairs.map((p) => p.axis), 'the same order');
  assert.deepEqual(BUTTON_IDS, ['darker', 'lighter', 'calmer', 'intense', 'intimate', 'vast', 'simpler', 'busier', 'smoother', 'grittier']);
});

test('the device: eight knobs in order on the first Push page, wired both ways, no mapping left', () => {
  const raw = readFileSync(new URL('../devices/Crowd Control Host.amxd', import.meta.url));
  const p = JSON.parse(raw.subarray(32, raw.length).toString().replace(/\0$/, '')).patcher;
  const names = ['Crowd', 'Reaction', 'Fade', 'Tone', 'Intensity', 'Space', 'Motion', 'Grit'];
  assert.deepEqual(KNOBS.map((k) => k.name), names);
  assert.deepEqual(p.parameters.parameterbanks['0'].parameters, names);
  const boxes = Object.fromEntries(p.boxes.map(({ box }) => [box.id, box]));
  const wired = (a, b) => p.lines.some(({ patchline: l }) => l.source[0] === a && l.destination[0] === b);
  for (const { patchline: l } of p.lines) {
    assert.ok(boxes[l.source[0]] && boxes[l.destination[0]], JSON.stringify(l));
    assert.ok(l.source[1] < boxes[l.source[0]].numoutlets && l.destination[1] < boxes[l.destination[0]].numinlets, JSON.stringify(l));
  }
  for (const k of KNOBS) {
    const v = boxes[`k_${k.id}`].saved_attribute_attributes.valueof;
    assert.equal(v.parameter_longname, k.name);
    if (k.steps) assert.deepEqual(v.parameter_enum, k.steps);
    assert.ok(wired(`k_${k.id}`, `p_${k.id}`) && wired(`p_${k.id}`, 'node') && wired(`set_${k.id}`, `k_${k.id}`) && wired('t_ready', `k_${k.id}`));
  }
  assert.ok(!p.boxes.some(({ box }) => /live\.remote|v8|open (panel|phones)/.test(`${box.text} ${box.maxclass}`)));
});
