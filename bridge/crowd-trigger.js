// The Crowd Melody Trigger, shared with his hand (his ask 2026-12-10).
//
// Trigger (0-100 %) is the chance that each of the crowd's notes plays; his
// clips pass through Crowd Melody untouched, so Trigger blends the crowd's
// part over his programmed melody. He rides it by hand; the bridge rides it
// too, and the more it does the less he has to.
//
//   - His hand wins. A value the bridge did not send is his hand: the bridge
//     leaves that Trigger alone until his hand has been still for 8 bars.
//   - His setting is home. The bridge's moves are fractions of home (1 =
//     where he left it), so it always comes back to his level, never to 100.
//   - A new melody grows in: lead and cine start at a quarter of home and
//     reach home over 8 bars, so his melody leads and the crowd's joins it.
//     The bass stays at home (the floor does not fade).
//   - It moves with the music all the time (his "build them", 2026-12-10):
//       the crowd: the room's energy and complexity (shaper.out, 0.5 =
//         neutral) move lead and cine around home: neutral = home, the room
//         all the way up = 100 %, all the way down = 40 % of home;
//       the phrase: the lead breathes in the last 2 bars of every 8-bar
//         phrase (80 %, then 65 %) and fills back in on the downbeat;
//       EVOLVE: after 96 bars (about 3 minutes at 128 BPM) on one melody,
//         lead and cine thin out over 8 bars and a new melody comes in
//         (ScalerPlayer.evolveFade, which also asks for the new melody).
//   - A move (conductor/band.js) pulls it on the drums' bars: a build fills
//     lead and cine in, a drop or a breakdown thins out the parts it takes
//     out (the bass too); when the move ends it goes back.
//   - His own clip first (his ask 2026-12-22): while a MIDI clip with notes
//     plays on a Crowd Melody's own track, that Trigger goes to 5 %, a stray
//     note here and there; when the clip stops it comes back. A Trigger he
//     turns meanwhile is the level for his clips on that track, not home.
//   - AUTO off: the bridge never touches Trigger.
//   - Off with the conductor (2026-12-22): STOP switches the devices off,
//     START switches them on; starting the Host alone does not.
//   - Off with the Host (his ask 2026-12-11): when the bridge stops (the
//     Host switched Off, deleted, or Live quits), sleep() turns every Crowd
//     Melody's Device On off; the next START wakes the ones it put to sleep
//     (asleep = their parts, kept in a file by the bridge). One he switched
//     off himself stays off.
//
// Over AbletonOSC's nested commands (Crowd Melody sits inside each synth
// rack): /live/xcelon/nested/tree finds it, /nested/params reads Trigger,
// /nested/set turns it, so the knob in Live moves. Which part a device plays
// is read from its own Part menu, and every MIDI track is looked at, so track
// names do not matter (2026-12-22: LEAD SYNTH had become a group, and the
// devices on SAWWAVE, ACID SYNTH and LOW were never found). Two devices may
// play the same part: the first is 'lead', the next 'lead ACID SYNTH'.

export const HOLD_BARS = 8; // his hand keeps a Trigger until it is still this long
export const GROW_BARS = 8; // a new melody reaches home over this many bars
export const GROW_FROM = 0.25; // ... starting at this fraction of home
const GROWS = ['lead', 'cine', 'acid', 'keys']; // the bass is the floor: it does not fade in
const RECENT_MS = 2500; // a read that matches a value sent this recently is the bridge's own
const SEND_MS = 120; // at most one send per part this often (the crowd glides)
export const CROWD_LOW = 0.4; // the room all the way down: this fraction of home
export const BREATH = [0.8, 0.65]; // the lead in bars 7 and 8 of each 8-bar phrase
export const CLIP_SETTLE_MS = 8000; // a Trigger that changes this soon after his clip starts came with it
export const CLIP_TRIGGER = 5; // % while his own clip plays on the track
// A device that plays the same Part as another gets no notes of its own. On a
// track with one of these names it takes the Part the name says, once (his
// new tracks, 2026-12-23); a Part he picks himself after that stays.
const BY_NAME = [[/key/i, 'keys'], [/ambien/i, 'amb'], [/cinematic|effect|\bs?fx\b/i, 'fx'], [/pad/i, 'cine'], [/acid/i, 'acid']];
const PARTS = ['lead', 'cine', 'bass', 'acid', 'sub', 'keys', 'amb', 'fx']; // Crowd Melody's Part menu, in order

export function crowdTrigger({ live, tracks = ['BASS SYNTH', 'LEAD SYNTH', 'CINE SYNTH'], log = console.log, now = () => Date.now(), asleep = new Set(), onWake = () => {}, skip = [], low = {}, onLow = () => {} }) {
  // low = { track: { home, sent } }: the Triggers turned down for a clip, kept
  // in a file so a restart does not take 5 % for his own level
  const parts = new Map(); // part (or 'part TRACK' for a second device) -> { part, track, t, path, index, home, sent, sentAt, handBar }
  let auto = true;
  let bar = null; // Live's bar, from the melody player
  let songs = null; // the melody player's song count
  let growFrom = null; // the bar the newest melody came in
  let busy = false;
  let error = '';

  // The tracks to look at: [{ track, t }]. The first time every MIDI track (not
  // a group, not the drums); after that the ones with a device, any new name,
  // and one other in turn, so the look costs Live little.
  const named = new Set(); // tracks whose Part was set from the name
  const looked = new Set();
  let turn = 0;
  async function places() {
    const data = await live.ask('/live/song/get/track_data', [0, -1, 'track.name', 'track.is_foldable', 'track.has_midi_input']);
    if (!data) return Promise.all(tracks.map(async (track) => ({ track, t: await live.trackIndex(track) })));
    const all = [];
    for (let i = 0; i + 2 < data.length; i += 3) all.push({ track: String(data[i]), t: i / 3, group: !!data[i + 1], midi: !!data[i + 2] });
    const midi = all.filter((x) => x.midi && !x.group && !skip.includes(x.track));
    const known = new Set([...parts.values()].map((p) => p.track));
    const rest = midi.filter((x) => looked.has(x.track) && !known.has(x.track));
    const one = rest.length ? rest[turn++ % rest.length] : null;
    for (const [key, p] of parts) if (!midi.some((x) => x.track === p.track)) parts.delete(key); // its track is gone
    return midi.filter((x) => known.has(x.track) || !looked.has(x.track) || x === one);
  }

  // Find every Crowd Melody and its Trigger (again every 20 s: he may move devices).
  async function resolve() {
    if (busy) return;
    busy = true;
    try {
      for (const { track, t } of await places()) {
        const tree = await live.ask('/live/xcelon/nested/tree', [t]);
        if (!tree) throw new Error('Live did not answer');
        const line = tree.map(String).find((l) => /^crowd melody/i.test(l.slice(l.indexOf(' ') + 1)));
        looked.add(track);
        const had = [...parts].find(([, p]) => p.track === track)?.[0];
        if (!line) {
          if (had) parts.delete(had); // he took the device out
          continue;
        }
        const path = line.slice(0, line.indexOf(' '));
        const params = await live.ask('/live/xcelon/nested/params', [t, path, 0]);
        if (!params) throw new Error('Live did not answer');
        let index = null;
        let value = null;
        let part = null;
        let onIndex = null;
        let on = null;
        let menu = null; // the Part menu: { i, max }
        let octave = null;
        for (const row of params.slice(1)) {
          const [i, name, v, , max] = String(row).split('|');
          if (name === 'Part') menu = { i: Number(i), max: Number(max) };
          if (name === 'Octave') octave = { i: Number(i), v: Number(v) };
          if (name === 'Trigger') [index, value] = [Number(i), Number(v)];
          if (name === 'Part') part = PARTS[Math.round(Number(v))] ?? null;
          if (/^device on$/i.test(name)) [onIndex, on] = [Number(i), Number(v)];
        }
        if (index === null || !part) continue;
        const should = BY_NAME.find(([re]) => re.test(track))?.[1];
        const twin = [...parts.values()].some((p) => p.part === part && p.track !== track);
        if (twin && should && should !== part && !named.has(track) && menu.max >= PARTS.indexOf(should)) {
          named.add(track);
          live.send('/live/xcelon/nested/set', [t, path, menu.i, PARTS.indexOf(should)]);
          if (should === 'keys' && octave?.v === 0) live.send('/live/xcelon/nested/set', [t, path, octave.i, 1]); // the top end
          log(`[trigger] ${track}: another track plays ${part}, so this one is ${should} now`);
          if (asleep.delete(`${part} ${track}`)) asleep.add(should);
          part = should;
        }
        if (had && parts.get(had).part !== part) parts.delete(had); // he changed its Part menu
        const other = parts.get(part);
        const key = other && other.track !== track ? `${part} ${track}` : part;
        const old = parts.get(key);
        const kept = !old && low[track] && Math.abs(low[track].sent - value) < 1.5 ? low[track].home : null; // it was down for a clip when the bridge stopped
        if (!old || old.t !== t || old.path !== path) {
          log(`[trigger] ${key}: Crowd Melody on ${track} (${path}), Trigger ${value} %`);
          parts.set(key, { part, track, t, path, index, clip: old?.clip ?? false, clipLevel: old?.clipLevel ?? CLIP_TRIGGER, slot: null, home: old?.home ?? kept ?? value, sent: value, sentAt: -Infinity, handBar: old?.handBar ?? null, seen: value });
        }
        Object.assign(parts.get(key), { onIndex, on });
        if (playing && allowed(parts.get(key))) wake(key, parts.get(key));
      }
      error = '';
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
    }
  }

  // Read each Trigger: a value the bridge did not send is his hand.
  async function poll() {
    for (const [part, p] of parts) {
      const answer = await live.ask('/live/xcelon/nested/params', [p.t, p.path, 0]);
      const rows = (answer ?? []).slice(1).map((r) => String(r).split('|'));
      const lamp = rows.find((r) => /^device on$/i.test(r[1]));
      if (lamp) p.on = Number(lamp[2]);
      const row = rows.find((r) => r[1] === 'Trigger');
      if (!row) continue; // no answer or a moved device: next time
      seen(part, Number(row[2]));
    }
  }

  // Does a clip of his with notes play on each device's own track? (Session
  // clips. An empty or switched-off clip does not count.) Asked about once a
  // second; the notes again every 5 looks, he may be recording them.
  let looks = 0;
  async function pollClips() {
    looks += 1;
    for (const [key, p] of parts) {
      const mute = await live.ask('/live/track/get/mute', [p.t]);
      if (mute && Number(mute[0]) === p.t) p.mute = !!Number(mute[1]);
      const a = await live.ask('/live/track/get/playing_slot_index', [p.t]);
      if (!a || Number(a[0]) !== p.t) continue; // no answer: as it was
      const slot = Number(a[1]);
      let plays = false;
      if (slot >= 0) {
        if (slot === p.slot && looks % 5) continue;
        const muted = await live.ask('/live/clip/get/muted', [p.t, slot]);
        const notes = await live.ask('/live/clip/get/notes', [p.t, slot]);
        if (!muted || !notes) continue;
        // [track, slot, then pitch, start, length, velocity, mute per note]
        for (let i = 2; i + 4 < notes.length; i += 5) if (!Number(notes[i + 4])) plays = true;
        if (Number(muted[2])) plays = false;
      }
      p.slot = slot;
      if (plays === p.clip) continue;
      p.clip = plays;
      if (plays) p.handBar = null; // the clip decides now
      if (plays) p.clipAt = now();
      log(`[trigger] ${key}: ${plays ? `your clip plays on ${p.track}: Trigger to ${Math.min(p.clipLevel, p.home)} %` : `your clip on ${p.track} stopped: Trigger comes back`}`);
      saveLow();
    }
  }
  function saveLow() {
    onLow(Object.fromEntries([...parts.values()].filter((p) => p.clip && auto).map((p) => [p.track, { home: p.home, sent: Math.min(p.clipLevel, p.home) }])));
  }

  function seen(part, v) {
    const p = parts.get(part);
    if (!p || !Number.isFinite(v)) return;
    p.seen = v;
    // the bridge's own value (now or a moment ago: a reading can lag a send)?
    const t = now();
    p.recent = (p.recent ?? []).filter((r) => t - r.at < RECENT_MS);
    if (Math.abs(v - p.sent) < 1.5 || p.recent.some((r) => Math.abs(v - r.v) < 1.5)) return;
    const riding = p.clip && auto && !stopped;
    if (riding && t - p.clipAt < CLIP_SETTLE_MS) {
      // a Selfie preset launched with the clip brings its own Trigger: that is
      // home, and the clip still turns it down
      p.home = v;
      p.sent = v;
      p.recent = [];
      saveLow();
      return log(`[trigger] ${part}: ${Math.round(v)} % came in with the clip (a preset?): kept for after it`);
    }
    if (riding) {
      // his hand while his clip plays: that is how much he wants under his clips
      p.clipLevel = v;
      p.sent = v;
      p.recent = [];
      saveLow();
      return log(`[trigger] ${part}: your hand, ${Math.round(v)} % while your clip plays`);
    }
    // his hand: this is home now, and the bridge holds off
    p.home = v;
    p.sent = v;
    p.recent = [];
    p.handBar = bar ?? 0;
    log(`[trigger] ${part}: your hand, ${Math.round(v)} % (the bridge waits ${HOLD_BARS} still bars)`);
  }

  const held = (p) => p.handBar !== null && bar !== null && bar - p.handBar < HOLD_BARS;
  let crowd = 0.5; // the room's energy and complexity, 0-1 (0.5 = neutral)
  let fade = 1; // EVOLVE's thin-out, 1 = none
  let frozen = false; // FREEZE ALL (conductor.js)
  let thick = 0; // THIN / THICKEN, -6..6
  let move = {}; // the move that plays (conductor/band.js): part -> { to, amt }
  // Where a part's Trigger goes now: home, moved by the room, times the
  // grow-in, the phrase's breath and EVOLVE's thin-out.
  function targetOf(p) {
    if (p.clip) return Math.round(p.clipLevel === CLIP_TRIGGER ? Math.min(CLIP_TRIGGER, p.home) : p.clipLevel); // his own notes first: no room, no move
    // FREEZE ALL: home and nothing else (no room, no grow-in, no breath, no
    // EVOLVE, no move). THIN / THICKEN steps lead and cine from there.
    const step = (v) => (thick ? (thick < 0 ? v * (1 + thick * 0.15) : v + (100 - v) * (thick / 6)) : v);
    if (frozen) return Math.round(Math.max(0, Math.min(100, step(p.home))));
    const m = move[p.part] ?? move[{ acid: 'lead', keys: 'lead', sub: 'bass', amb: 'cine', fx: 'cine' }[p.part]];
    const moved = (v) => Math.round(Math.max(0, Math.min(100, m ? v + (m.to - v) * m.amt : v)));
    if (!GROWS.includes(p.part)) return moved(step(p.home)); // the bass is the floor (only a move, THIN or THICKEN changes it)
    const x = Math.max(0, Math.min(1, crowd));
    let v = x >= 0.5 ? p.home + (100 - p.home) * (x - 0.5) * 2 : p.home * (1 - (1 - CROWD_LOW) * (0.5 - x) * 2);
    if (growFrom !== null && bar !== null) {
      const k = (bar - growFrom) / GROW_BARS;
      if (k < 1) v *= GROW_FROM + (1 - GROW_FROM) * Math.max(0, k);
    }
    if (p.part === 'lead' && bar !== null) {
      const inPhrase = (((bar - 1) % 8) + 8) % 8;
      if (inPhrase >= 6) v *= BREATH[inPhrase - 6];
    }
    v *= fade;
    return moved(step(v));
  }

  // Every tick: the melody player's bar and song count, the room (crowd,
  // 0-1) and EVOLVE's thin-out (fade, 0-1), then the knobs.
  function tick(info = {}) {
    if (info.bar !== undefined && info.bar !== null) bar = info.bar;
    if (info.songs !== undefined) {
      if (songs !== null && info.songs !== songs && bar !== null) growFrom = bar; // a new melody came in
      songs = info.songs;
    }
    if (Number.isFinite(info.crowd)) crowd = info.crowd;
    if (Number.isFinite(info.fade)) fade = info.fade;
    if (info.move !== undefined) move = info.move ?? {};
    if (info.frozen !== undefined) frozen = !!info.frozen;
    if (Number.isFinite(info.thick)) thick = info.thick;
    awake = info.awake ?? null;
    if (info.playing !== undefined) play(info.playing);
    if (playing && awake && info.leaving) off((p) => !allowed(p)); // STOP in layers
    stopped = info.playing === false;
    if (!auto || info.playing === false) return; // the devices are off: nothing to ride
    const t = now();
    for (const p of parts.values()) {
      if (held(p) || !allowed(p)) continue;
      const target = targetOf(p);
      if (Math.abs(target - p.sent) < 1 || t - p.sentAt < SEND_MS) continue;
      live.send('/live/xcelon/nested/set', [p.t, p.path, p.index, target]);
      p.recent = [...(p.recent ?? []).filter((r) => t - r.at < RECENT_MS), { v: p.sent, at: t }];
      p.sent = target;
      p.sentAt = t;
    }
  }

  // The conductor starts or stops (his report 2026-12-22: "some of the crowd
  // melodies are still on, even though the crowd control has stopped"). It
  // stops: every Crowd Melody that is on goes off, at once, and is noted. It
  // starts: the noted ones come on. In between his own switch stays as he puts it.
  let playing = false;
  let stopped = false; // told so: a Trigger he turns now is home, clip or not
  // awake = the parts that may be on (START and STOP in layers,
  // conductor/layers.js); null = all.
  let awake = null;
  const allowed = (p) => !awake || awake.has(p.part);
  function play(on) {
    const was = playing;
    playing = !!on;
    if (playing) {
      for (const [key, p] of parts) if (allowed(p)) wake(key, p);
    } else if (was) off();
  }
  function wake(key, p) {
    if (!asleep.has(key)) return;
    if (p.onIndex !== null && p.onIndex !== undefined && p.on === 0) {
      live.send('/live/xcelon/nested/set', [p.t, p.path, p.onIndex, 1]);
      p.on = 1;
      log(`[trigger] ${key}: Crowd Melody on ${p.track} on again (the conductor plays)`);
    }
    asleep.delete(key);
    onWake([...asleep]);
  }
  // Switch off every Crowd Melody that is on, as read in the last second or
  // so (one he switched off himself is not counted). Returns their keys.
  function off(which = () => true) {
    const gone = [];
    for (const [key, p] of parts) {
      if (!which(p)) continue;
      if (auto && Math.abs(p.sent - p.home) >= 1) {
        live.send('/live/xcelon/nested/set', [p.t, p.path, p.index, p.home]); // his level back: not the 5 % of a clip, not half a grow-in
        p.recent = [{ v: p.sent, at: now() }];
        p.sent = p.home;
      }
      if (p.onIndex === null || p.onIndex === undefined || p.on === 0) continue;
      live.send('/live/xcelon/nested/set', [p.t, p.path, p.onIndex, 0]);
      p.on = 0;
      asleep.add(key);
      gone.push(key);
    }
    if (gone.length) {
      log(`[trigger] Crowd Melody off: ${gone.join(', ')}`);
      onWake([...asleep]);
    }
    return gone;
  }
  // The bridge is stopping: the same, whether the conductor played or not.
  async function sleep() {
    playing = false;
    return off();
  }

  function setAuto(on = !auto) {
    // AUTO off while his clip plays: his level comes back once, then it is his
    if (!on && auto) for (const p of parts.values()) if (p.clip) {
      live.send('/live/xcelon/nested/set', [p.t, p.path, p.index, p.home]);
      p.recent = [{ v: p.sent, at: now() }];
      p.sent = p.home;
    }
    auto = !!on;
    saveLow();
    if (auto) for (const p of parts.values()) p.handBar = null; // AUTO on: the bridge plays from where the knobs are
    return auto;
  }

  function state() {
    return {
      auto,
      error,
      bar,
      growing: growFrom !== null && bar !== null && bar - growFrom < GROW_BARS,
      crowd: Math.round(crowd * 100) / 100,
      fading: fade < 1,
      parts: Object.fromEntries(
        [...parts].map(([part, p]) => [part, { track: p.track, home: Math.round(p.home), now: Math.round(p.sent), clip: p.clip, who: !auto || held(p) ? 'you' : 'auto' }]),
      ),
    };
  }

  // parts nobody hears: every track that plays them is muted
  const muted = () => PARTS.filter((x) => {
    const all = [...parts.values()].filter((p) => p.part === x);
    return all.length && all.every((p) => p.mute);
  });

  return { muted, has: (part) => [...parts.values()].some((p) => p.part === part), resolve, poll, pollClips, tick, setAuto, state, seen, sleep, get auto() { return auto; } };
}
