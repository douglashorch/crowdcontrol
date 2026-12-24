// Keep the macros honest after a Selfie recall.
//
// Selfie (and the drummer, and his hand on a device) can change a Seeds
// device's knob (Chronology, Deviate, Hub, Polymath ...) without moving the
// macro that drives it, so Push shows a stale macro. This watches Live about
// twice a second. When a macro's knobs no longer sit where the macro says,
// and stay there for two looks in a row (so a recall or a turn has finished),
// it moves that macro to the value that puts its knobs exactly where they
// are. The sound does not change: the knobs are already there.
//
// It moves a macro only when ONE macro value fits every knob it drives.
// It leaves a macro alone, and says so once, when:
//   - its knobs disagree (e.g. Steps 1-4 of one drum at different values),
//   - it also drives something that is not a Seeds knob (a synth macro):
//     matching it would change that sound,
//   - a macro above it drives it, but the saved set does not show which.
//
// The links (which macro drives which knob, with what range) come from his
// newest saved set (macro-map.js). Live itself says which knobs a macro
// drives right now (AbletonOSC reports them LOCKED): a saved link whose knob
// is no longer LOCKED was removed since the save, so it is dropped.
import { linksOfNewest, newestSet } from './macro-map.js';
import { f } from './osc.js';

export const SEEDS = new Set(['Chronology', 'Deviate', 'Hub', 'Polymath', 'Model', 'Relay', 'Sweet 16']);
const PAGE = 60;
const id = (track, path, index) => `${track}|${path}|${index}`;

// ---------- the model (pure, tested in test/macro-sync.test.js) ----------

// links -> trees: { nodes: Map(id -> node), roots: [id], unknown: [id] }.
// A node is a knob or a macro: { id, track, path, index, kind, device, name,
// parent, kids: [{ id, min, max }], seed, onPath }. `locked(id)` says whether
// Live reports that knob as driven by a macro now (true when unknown).
export function buildTrees(links, locked = (kidId, asRoot) => !asRoot) {
  const nodes = new Map();
  const node = (track, path, index, extra = {}) => {
    const k = id(track, path, index);
    if (!nodes.has(k)) nodes.set(k, { id: k, track, path, index, kids: [], parent: null, kind: 'macro', name: `Macro ${index}`, device: 'rack' });
    return Object.assign(nodes.get(k), extra);
  };
  for (const l of links) {
    const index = l.kind === 'native' ? `n:${l.name}` : l.index;
    const kidId = id(l.track, l.target, index);
    if (!locked(kidId)) continue; // the link was removed since the save
    const parent = node(l.track, l.rack, l.macro, { rackName: l.rackName });
    node(l.track, l.target, index, { kind: l.kind, device: l.device, name: l.name, deviceName: l.targetName, parent: parent.id, seed: SEEDS.has(l.device) });
    parent.kids.push({ id: kidId, min: l.min, max: l.max });
  }
  const onPath = (n) => (n.onPath ??= n.seed || n.kids.some((k) => onPath(nodes.get(k.id))));
  const roots = [];
  const unknown = [];
  for (const n of nodes.values()) {
    if (n.parent || !onPath(n)) continue;
    // a macro that Live says is LOCKED but whose driver the save does not show
    if (n.kind === 'macro' && locked(n.id, true)) unknown.push(n.id);
    else roots.push(n.id);
  }
  return { nodes, roots, unknown };
}

// What a link makes of its macro's value. min/max null = the knob's full range.
export const ahead = (v, k, knob) => {
  const lo = k.min ?? knob.min;
  const hi = k.max ?? knob.max;
  return lo + (v / 127) * (hi - lo);
};
const back = (value, k, knob) => {
  const lo = k.min ?? knob.min;
  const hi = k.max ?? knob.max;
  return hi === lo ? null : ((value - lo) / (hi - lo)) * 127;
};

// How far a knob may sit from the predicted value and still count as there.
export function slack(n, k, knob) {
  const lo = k.min ?? knob.min;
  const hi = k.max ?? knob.max;
  const step = Math.abs(hi - lo) / 127; // one macro step
  const stepped = n.kind === 'max' && knob.max - knob.min <= 24 && Number.isInteger(knob.min) && Number.isInteger(knob.max);
  return Math.max(stepped ? 0.5 : 0, step * 0.75, Math.abs(knob.max - knob.min) * 0.005);
}

// For one root macro, given every knob's value now (read(id) -> { value, min,
// max } or undefined), decide: { ok } (already honest), { set: v } (move the
// root to v), or { skip: reason }.
export function solve(trees, rootId, read) {
  const { nodes } = trees;
  const root = nodes.get(rootId);
  const r = read(rootId);
  if (!r) return { skip: 'cannot read it' };
  const checks = []; // [{ node, path: [links from root] }]
  const walk = (n, path) => {
    for (const k of n.kids) {
      const kid = nodes.get(k.id);
      const p = [...path, { k, kid }];
      if (kid.seed) checks.push({ kid, path: p, seed: true });
      else if (kid.onPath) walk(kid, p);
      else checks.push({ kid, path: p, seed: false });
    }
  };
  walk(root, []);
  // predict along the path
  const predict = (v, path) => {
    let x = v;
    for (const { k, kid } of path) {
      const knob = read(kid.id);
      x = ahead(x, k, knob);
    }
    return x;
  };
  const off = (v) => {
    let worst = 0;
    let who = null;
    for (const c of checks) {
      const knob = read(c.kid.id);
      if (!knob) continue; // a knob that cannot be read is judged below
      const last = c.path[c.path.length - 1];
      const e = Math.abs(predict(v, c.path) - knob.value) / slack(c.kid, last.k, knob);
      if (e > worst) {
        worst = e;
        who = c.kid;
      }
    }
    return { worst, who };
  };
  const now = off(r.value);
  if (now.worst <= 1) return { ok: true };
  const blind = checks.find((c) => !read(c.kid.id));
  if (blind) return { skip: `it also drives ${describe(blind.kid)}, a knob I cannot read, so matching it could change that sound` };
  // candidates: the root value that puts each Seeds knob exactly where it is
  const candidates = [];
  for (const c of checks.filter((c) => c.seed)) {
    let x = read(c.kid.id).value;
    for (let i = c.path.length - 1; i >= 0 && x !== null; i--) {
      const { k, kid } = c.path[i];
      x = back(x, k, read(kid.id));
    }
    if (x !== null && x >= -0.5 && x <= 127.5) candidates.push(Math.min(127, Math.max(0, x)));
  }
  let best = null;
  for (const v of candidates) {
    const o = off(v);
    if (!best || o.worst < best.worst) best = { v, ...o };
  }
  if (best && best.worst <= 1) return { set: best.v, was: r.value };
  if (checks.some((c) => !c.seed)) {
    const other = checks.find((c) => !c.seed).kid;
    return { skip: `it also drives ${describe(other)}, so matching it would change that sound` };
  }
  if (!candidates.length) return { skip: 'its knobs are outside what the macro can reach' };
  return { skip: `its knobs disagree (no single macro value fits ${describe(best.who)} and the rest)` };
}

export function describe(n) {
  if (!n) return '?';
  const where = n.kind === 'macro' ? n.rackName ?? n.deviceName ?? n.path : n.deviceName ?? n.device;
  return `${n.track} ${where} "${(n.label ?? n.name).trim()}"`;
}

// ---------- the watcher ----------

// paused(): true while something else is writing these macros (the conductor
// playing): its own writes keep them right, and a sync could race them.
export function startMacroSync({ live, projectDir, cacheFile, log = console.log, every = 500, paused = () => false, dryRun = false }) {
  let map = null; // { file, mtimeMs, links }
  let trees = null;
  let devices = []; // [{ track, path }]
  let lastRead = null; // id -> { value, min, max, locked }
  let waiting = new Map(); // root id -> fingerprint seen once
  let quietUntil = 0;
  let busy = false;
  const said = new Map(); // root id -> last thing we said about it
  const status = { on: true, set: null, synced: 0, skipped: {}, unknown: [], last: null, error: null };

  const say = (rootId, text) => {
    if (said.get(rootId) === text) return;
    said.set(rootId, text);
    log(`[macros] ${text}`);
  };

  async function loadMap() {
    map = await linksOfNewest(projectDir, cacheFile, log);
    status.set = map.file.split('/').pop();
    trees = null;
  }

  // Every device the watch needs: the racks and knobs under each macro that
  // (through any number of racks) drives a Seeds knob, as saved.
  function devicesOf(links) {
    const all = buildTrees(links, (k, asRoot) => !asRoot);
    const set = new Map();
    const add = (n) => {
      if (!/\|n:/.test(n.id)) set.set(`${n.track}|${n.path}`, { track: n.track, path: n.path });
    };
    const walk = (n) => {
      add(n);
      if (n.onPath) for (const k of n.kids) walk(all.nodes.get(k.id));
    };
    for (const r of [...all.roots, ...all.unknown]) walk(all.nodes.get(r));
    return [...set.values()];
  }

  // Read every device's knobs in one batch: id -> { value, min, max, locked }.
  async function readAll() {
    const pages = [];
    for (const d of devices) {
      const t = await live.trackIndex(d.track);
      for (let start = 0; start < (d.pages ?? 1) * PAGE; start += PAGE) pages.push({ d, t, start });
    }
    let answers = [];
    // another program may hold the answer port for a moment: try again
    for (let k = 0; k < 4; k++) {
      answers = await live.askMany(pages.map((p) => ['/live/xcelon/nested/params', [p.t, p.d.path, p.start]]), 3000);
      if (answers.some(Boolean)) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const out = new Map();
    let missing = 0;
    pages.forEach((p, i) => {
      const a = answers[i];
      if (!a) return missing++;
      // the same device must answer every time (a moved device = look again)
      p.d.name ??= String(a[0]);
      if (p.d.name !== String(a[0])) throw new Error(`${p.d.track} ${p.d.path} is now "${a[0]}", was "${p.d.name}": reading the set again`);
      for (const line of a.slice(1)) {
        const [index, name, value, min, max, state] = String(line).split('|');
        out.set(id(p.d.track, p.d.path, Number(index)), { name, value: Number(value), min: Number(min), max: Number(max), locked: state === 'LOCKED' });
      }
    });
    if (missing) throw new Error(`${missing} of ${pages.length} reads got no answer`);
    return out;
  }

  async function setUp() {
    if (!map) await loadMap();
    devices = devicesOf(map.links);
    // how many pages each device needs: the highest knob index a link names
    for (const d of devices) {
      const top = Math.max(0, ...map.links.filter((l) => l.track === d.track && (l.target === d.path || l.rack === d.path)).map((l) => (l.target === d.path && l.kind !== 'native' ? l.index : l.macro)));
      d.pages = Math.floor(top / PAGE) + 1;
    }
    const values = await readAll();
    trees = buildTrees(map.links, (kidId, asRoot) => {
      const v = values.get(kidId);
      if (asRoot) return v?.locked === true;
      return v ? v.locked : !/\|n:/.test(kidId) ? false : true; // native knobs: cannot tell, trust the save
    });
    for (const n of trees.nodes.values()) n.label = values.get(n.id)?.name;
    status.unknown = trees.unknown.map((u) => describe(trees.nodes.get(u)));
    for (const u of trees.unknown) {
      // the 16 lane Pitch macros: a Mapr16x2 device holds them, not a macro (shared/drums.js); nothing to save
      if (/ "Pitch [1-4]"$/.test(describe(trees.nodes.get(u)))) continue;
      say(u, `${describe(trees.nodes.get(u))} is driven by a macro I cannot see (linked after ${status.set} was saved). Save a new version of the set and I will keep it in sync too.`);
    }
    log(`[macros] watching ${trees.roots.length} macros on ${new Set(devices.map((d) => d.track)).size} tracks (links from ${status.set})`);
  }

  async function tick() {
    if (busy || !status.on) return;
    if (paused()) {
      waiting.clear();
      return;
    }
    busy = true;
    try {
      if (!trees) await setUp();
      const values = await readAll();
      const read = (k) => values.get(k);
      const quiet = Date.now() < quietUntil;
      const writes = new Map(); // "track|path" -> { track, path, sets: [[i, v]] }
      for (const rootId of trees.roots) {
        const root = trees.nodes.get(rootId);
        const verdict = solve(trees, rootId, read);
        if (verdict.ok) {
          waiting.delete(rootId);
          if (said.has(rootId)) said.delete(rootId);
          delete status.skipped[rootId];
          continue;
        }
        if (verdict.skip) {
          status.skipped[rootId] = `${describe(root)}: ${verdict.skip}`;
          say(rootId, `left ${describe(root)} alone: ${verdict.skip}`);
          continue;
        }
        // stale: act only when the same picture holds on two looks in a row
        const print = `${verdict.set.toFixed(2)}`;
        if (quiet || waiting.get(rootId) !== print) {
          waiting.set(rootId, print);
          continue;
        }
        waiting.delete(rootId);
        const key = `${root.track}|${root.path}`;
        if (!writes.has(key)) writes.set(key, { track: root.track, path: root.path, sets: [] });
        writes.get(key).sets.push([root.index, verdict.set]);
        status.synced++;
        status.last = { at: new Date().toISOString(), macro: describe(root), from: verdict.was, to: verdict.set };
        log(`[macros] ${dryRun ? '(dry run, not sent) ' : ''}${describe(root)} ${Math.round(verdict.was)} -> ${Math.round(verdict.set)} (matches its knobs again)`);
      }
      for (const w of writes.values()) {
        const args = [await live.trackIndex(w.track), w.path];
        for (const [i, v] of w.sets) args.push(i, f(v));
        if (!dryRun) live.send('/live/xcelon/nested/setmany', args);
      }
      if (writes.size) quietUntil = Date.now() + 2 * every; // let Live settle before judging again
      status.error = null;
    } catch (err) {
      if (status.error !== err.message) log(`[macros] ${err.message}`);
      status.error = err.message;
      if (!/got no answer/.test(err.message)) trees = null; // tracks or devices may have moved: look again next time
    } finally {
      busy = false;
    }
  }

  // a newer saved set: read its links (he saves a new version at milestones)
  async function checkSet() {
    try {
      const set = await newestSet(projectDir);
      if (set && map && (set.file !== map.file || set.mtimeMs !== map.mtimeMs)) {
        await loadMap();
        said.clear();
      }
    } catch (err) {
      log(`[macros] ${err.message}`);
    }
  }

  const timer = setInterval(tick, every);
  const setTimer = setInterval(checkSet, 30000);
  timer.unref();
  setTimer.unref();
  tick();
  return {
    state: () => ({ ...status, skipped: Object.values(status.skipped) }),
    toggle: (on) => {
      status.on = on ?? !status.on;
      log(`[macros] sync ${status.on ? 'on' : 'off'}`);
      return status.on;
    },
    close: () => (clearInterval(timer), clearInterval(setTimer)),
  };
}
