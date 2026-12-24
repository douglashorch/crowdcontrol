import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Conductor } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { MelodyClock, fitBar, laneHitsAt, score, letterClock } from '../conductor/melodyclock.js';

const BANK = JSON.parse(readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
const EIGHTHS = [0, 4, 8, 12, 16, 20, 24, 28];
const KICK = { hits: [0, 8, 16, 24], sure: true };
const HATS = { hits: Array.from({ length: 16 }, (_, i) => i * 2), sure: true };
const line = Array.from({ length: 32 }, (_, i) => i + 1); // every column its own note
const beats = line.map((m, i) => (i % 2 ? 0 : m));

// The device as built (tools/build_crowdmelody.py): a hit plays column
// count % steps, then the count goes on; Steps and Clock change at once.
class Device {
  constructor() { Object.assign(this, { count: 5, steps: 32, clock: 0, masks: new Array(32).fill(0), heard: [] }); }
  take(m) {
    if (m.masks) this.masks = m.masks;
    if (m.steps) this.steps = m.steps;
    if (m.clock) this.clock = m.clock;
  }
  hit(bar, at) {
    const mask = this.masks[this.count % this.steps];
    if (mask) this.heard.push({ bar, at, mask });
    this.count = (this.count + 1) % this.steps;
  }
}
// what should sound: the phrase's bar on that lane's hits
const expected = (masks, bar, hits) => fitBar(masks.slice(((bar - 1) % 4) * 8, ((bar - 1) % 4) * 8 + 8), hits).cols.flatMap((mask, i) => (mask ? [{ bar, at: hits[i], mask }] : []));

test('a note plays where it is written or it rests; nothing slides to another beat', () => {
  assert.deepEqual(fitBar([1, 2, 3, 0, 0, 6, 0, 8], KICK.hits), { cols: [1, 3, 0, 0], exact: 2, moved: 0, notes: 5 });
  assert.deepEqual(fitBar([1, 2, 3, 4, 5, 6, 7, 8], EIGHTHS).cols, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('hats to kick to an odd lane and back, from any bar: the phrase never loses its place', () => {
  const plan = [HATS, HATS, KICK, KICK, KICK, { hits: [2, 4, 6, 10, 12, 14, 18, 20, 22, 26, 28, 30], sure: true }, KICK, HATS, HATS, HATS, HATS, HATS, HATS];
  const mc = new MelodyClock();
  const dev = new Device();
  const want = [];
  plan.forEach((lane, i) => {
    const bar = i + 3; // it starts in the middle of the phrase
    const f = mc.bar(bar, { lead: { masks: line, gate: 90 } }, { R: lane });
    f.now.forEach((m) => dev.take(m));
    const later = [...f.later];
    for (let t = 0; t < 96; t++) {
      while (later.length && later[0].tick <= t) dev.take(later.shift().msg);
      if (t % 3 === 0 && lane.hits.includes(t / 3)) dev.hit(bar, t / 3);
    }
    want.push(...expected(line, bar, lane.hits));
  });
  assert.deepEqual(dev.heard, want);
});

test('the choice: the hats while they run, the kick when they go; a bass on the beats stays on the kick', () => {
  assert.ok(score('lead', line, 'R', HATS) > score('lead', line, 'Z', KICK) + 0.25);
  assert.ok(score('bass', beats, 'Z', KICK) > score('bass', beats, 'R', HATS));
  const mc = new MelodyClock();
  const music = { lead: { masks: line }, bass: { masks: beats } };
  mc.bar(1, music, { Z: KICK, R: HATS });
  assert.deepEqual([mc.parts.lead.letter, mc.parts.bass.letter], ['R', 'Z']);
  assert.equal(mc.bar(2, music, { Z: KICK, R: HATS }).now.length, 0, 'nothing changes: nothing is sent');
  const f = mc.bar(3, music, { R: HATS });
  assert.deepEqual(f.now.filter((m) => m.steps === 1).map((m) => [m.part, m.clock]), [['bass', letterClock('R')]], 'the kick goes: only the bass moves (the lead just turns its page)');
  assert.match(mc.bar(4, music, {}).notes.join(), /no drum lane/);
});

test('a lane he muted by hand is not used', () => {
  const t = { 'main.kick': '1/32', 'steps.kick.1': 8, 'fills.kick.1': 2, 'clock.kick.1': 2, 'shift.kick.1': 0, 'mute.kick.1': false };
  assert.deepEqual(laneHitsAt(t).Z.hits, [0, 8, 16, 24]);
  assert.deepEqual(laneHitsAt(t, { before: t, live: { 'mute.kick.1': true } }), {});
  assert.ok(laneHitsAt(t, { before: { 'mute.kick.1': true }, live: { 'mute.kick.1': true } }).Z, 'one the plan opens now is');
});

test('every groove, as the room goes dark and light again: every note sounds where the phrase says', () => {
  const total = { notes: 0, kick: 0, rests: 0 };
  for (const prog of PROGRAMS) {
    const knobs = {};
    const devs = { lead: new Device(), bass: new Device(), cine: new Device() };
    const c = new Conductor({ log: () => {}, send: (m) => {
      if (m.type === 'live') knobs[m.key] = m.value;
      else if (m.type === 'drumMute') knobs[m.key] = m.mute;
      else if (m.type === 'melody' || m.type === 'melodyClock') devs[m.part].take(m);
    } });
    c.scaler.bank = BANK;
    c.steer('scaler on');
    c.steer('device lead');
    c.start();
    c.performer.drummer.start(prog.id);
    const plan = {}; // bar -> { part: [masks, hits] }
    const orig = c.melodyClock.bar.bind(c.melodyClock);
    c.melodyClock.bar = (bar, music, lanes) => {
      const f = orig(bar, music, lanes);
      plan[bar] = Object.fromEntries(Object.entries(music).map(([p, m]) => [p, { masks: m.masks, lane: c.melodyClock.parts[p].letter, hits: lanes[c.melodyClock.parts[p].letter]?.hits ?? [], sure: lanes[c.melodyClock.parts[p].letter]?.sure }]));
      return f;
    };
    const cut = new Set();
    for (let bar = 1; bar <= 48; bar++) {
      let hits = null;
      for (let t = 0; t < 96; t++) {
        if (t === 0) {
          c.crowdSteps.colour = bar < 14 ? 0 : bar < 22 ? -2 : bar < 38 ? -3 : 0;
          hits = laneHitsAt(Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, v]))); // the lanes as Live has them now
          if (c.now?.cut != null) cut.add(bar);
        }
        if (t % 3 === 0) for (const d of Object.values(devs)) {
          const l = String.fromCharCode(64 + d.clock);
          const [p, i] = Object.entries({ kick: 'ZYXW', snare: 'VUTS', cymbals: 'RQPO', perc: 'NMLK' }).map(([q, s]) => [q, s.indexOf(l)]).find(([, x]) => x >= 0) ?? [];
          if (p && knobs[`mute.${p}.${i + 1}`] === false && hits[l]?.hits.includes(t / 3)) d.hit(bar, t / 3);
        }
        c.onTick({ bar, inBar: t, tick: (bar - 1) * 96 + t });
      }
    }
    for (let bar = 3; bar <= 48; bar++) {
      if (cut.has(bar) || !plan[bar]) continue; // a fill cuts the lanes off in the middle: the melody rests with them
      for (const [part, d] of Object.entries(devs)) {
        const w = plan[bar][part];
        const got = d.heard.filter((h) => h.bar === bar);
        if (!w.hits.length) total.rests += 1; // every drum rests this bar, and the melody with them
        assert.deepEqual(got, w.hits.length ? expected(w.masks, bar, w.hits) : [], `${prog.id} bar ${bar}: ${part} on ${w.lane}`);
        total.notes += got.length;
        if (w.lane === 'Z') total.kick += got.length;
      }
    }
  }
  assert.ok(total.notes > 5000 && total.kick > 500 && total.rests <= 15, JSON.stringify(total));
});

test('hats to kick and back: every note that sounds is the same note in the same place (his report 2026-12-22)', () => {
  const mc = new MelodyClock();
  const dev = new Device();
  [HATS, HATS, KICK, KICK, KICK, KICK, HATS, HATS, HATS, HATS].forEach((lane, i) => {
    const f = mc.bar(i + 1, { lead: { masks: line } }, { R: lane });
    f.now.forEach((m) => dev.take(m));
    const later = [...f.later];
    for (let t = 0; t < 96; t++) {
      while (later.length && later[0].tick <= t) dev.take(later.shift().msg);
      if (t % 3 === 0 && lane.hits.includes(t / 3)) dev.hit(i + 1, t / 3);
    }
  });
  for (const h of dev.heard) assert.equal(h.mask, line[((h.bar - 1) % 4) * 8 + h.at / 4], `bar ${h.bar} at ${h.at}`);
  assert.equal(dev.heard.length, 6 * 8 + 4 * 4, 'the kick thins it out, the hats bring all of it back');
});
