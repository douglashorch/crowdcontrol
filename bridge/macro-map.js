// Which macro drives which knob, read from his newest saved set (.als).
//
// Live keeps a macro link on the knob it drives, as a hidden MIDI mapping on
// channel 16: <KeyMidi><Channel Value="16"/><NoteOrController Value="N"/>
// means "macro N+1 of the rack above drives me", and <MidiControllerRange>
// is the knob's range across the macro's 0-127. AbletonOSC cannot read these
// links, so the bridge reads them from the file. The open set can differ from
// the file (he may have changed a link since he saved): macro-sync.js checks
// each link against what Live says is LOCKED (driven by a macro) right now.
//
// Paths are the Xcelon nested paths the bridge already uses: device / chain /
// device ..., counted from 0 inside each track.
import { createReadStream } from 'node:fs';
import { readdir, stat, readFile } from 'node:fs/promises';
import { saveFile } from './savefile.js';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import path from 'node:path';

const TRACKS = new Set(['AudioTrack', 'MidiTrack', 'GroupTrack', 'ReturnTrack', 'MainTrack']);
const RACKS = new Set(['AudioEffectGroupDevice', 'MidiEffectGroupDevice', 'InstrumentGroupDevice', 'DrumGroupDevice']);

// The newest set in the project folder (he saves a new version at milestones).
export async function newestSet(dir) {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.als'));
  let best = null;
  for (const n of names) {
    const file = path.join(dir, n);
    const { mtimeMs } = await stat(file);
    if (!best || mtimeMs > best.mtimeMs) best = { file, mtimeMs };
  }
  return best;
}

// Every macro link in the set: [{ track, rack, macro, target, targetName,
// device, kind, index, name, min, max }]. `rack`/`target` are nested paths;
// `macro` is 1-16 (= the rack's parameter index); for a target that is a
// rack macro, kind = 'macro' and index = its macro number; for a Max device
// knob, kind = 'max' and index = its parameter index in Live (Device On is 0);
// anything else is kind = 'native' (no index: the bridge cannot check it).
export async function readLinks(file) {
  const input = createReadStream(file).pipe(createGunzip());
  const stack = [];
  const links = [];
  for await (const raw of createInterface({ input, crlfDelay: Infinity })) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^<\/([\w.]+)>/))) {
      const node = stack.pop();
      if (node?.key && node.key.Channel === '16') links.push(linkOf(node));
      continue;
    }
    if (!(m = line.match(/^<([\w.]+)\b/))) continue;
    const tag = m[1];
    const parent = stack[stack.length - 1];
    if (line.endsWith('/>')) {
      const v = line.match(/Value="([^"]*)"/)?.[1];
      if (tag === 'EffectiveName' && parent?.tag === 'Name' && stack[stack.length - 2]?.kind === 'track') stack[stack.length - 2].name ??= v;
      else if (tag === 'UserName' && parent?.kind === 'device' && v) parent.dev.name = v;
      else if ((tag === 'Path' || tag === 'Name') && v && /\.amxd$/.test(v)) {
        const d = stack.findLast((s) => s.kind === 'device');
        if (d && !d.dev.file) d.dev.file = path.basename(v, '.amxd');
      } else if (parent?.tag === 'KeyMidi') parent[tag] = v;
      else if (/Parameter$/.test(parent?.tag ?? '') && (tag === 'ShortName' || tag === 'Index')) parent[tag] = v;
      else if ((tag === 'Min' || tag === 'Max') && parent?.tag === 'MidiControllerRange') {
        const p = stack.findLast((s) => s.holder);
        if (p) p[tag] = Number(v);
      }
      continue;
    }
    const node = { tag };
    if (TRACKS.has(tag)) node.kind = 'track';
    else if (parent?.tag === 'Devices') {
      parent.n = (parent.n ?? -1) + 1;
      const up = stack.findLast((s) => s.kind === 'branch' || s.kind === 'track');
      node.kind = 'device';
      node.dev = { type: tag, name: '', file: '', path: (up?.kind === 'branch' ? `${up.path}/` : '') + parent.n, rack: RACKS.has(tag) };
    } else if (parent?.tag === 'Branches') {
      parent.n = (parent.n ?? -1) + 1;
      node.kind = 'branch';
      node.path = `${stack.findLast((s) => s.kind === 'device').dev.path}/${parent.n}`;
    }
    stack.push(node);
    if (tag === 'KeyMidi') {
      const holder = parent?.tag === 'Timeable' ? stack[stack.length - 3] : parent;
      const devices = stack.filter((s) => s.kind === 'device').map((s) => s.dev);
      if (!holder || !devices.length) continue;
      holder.holder = true;
      holder.key = node;
      holder.devices = devices;
      holder.track = stack.findLast((s) => s.kind === 'track')?.name;
      // the link is written when the holder closes (its range comes after)
    }
  }
  return links.filter(Boolean);
}

function linkOf(h) {
  const devices = h.devices;
  const owner = devices[devices.length - 1];
  const racks = devices.filter((d) => d.rack);
  const macroOf = h.tag.match(/^MacroControls\.(\d+)$/);
  // the macro's rack: for a rack's own macro, the rack above it; else the
  // innermost rack holding the knob's device
  const rackList = macroOf || owner.rack ? racks.slice(0, -1) : racks;
  const rack = rackList[rackList.length - 1];
  if (!rack) return null;
  let kind = 'native';
  let index = null;
  if (macroOf) {
    kind = 'macro';
    index = Number(macroOf[1]) + 1;
  } else if (/^MxD\w*Parameter$/.test(h.tag) && h.Index !== undefined) {
    kind = 'max';
    index = Number(h.Index) + 1;
  }
  return {
    track: h.track,
    rack: rack.path,
    rackName: rack.name || rack.file,
    macro: Number(h.key.NoteOrController) + 1,
    target: owner.path,
    targetName: owner.name || owner.file || owner.type,
    device: owner.file || (owner.rack ? 'rack' : owner.type),
    kind,
    index,
    name: kind === 'macro' ? `Macro ${index}` : h.ShortName ?? h.tag,
    min: Number.isFinite(h.Min) ? h.Min : null,
    max: Number.isFinite(h.Max) ? h.Max : null,
  };
}

// Read the links once per saved file; keep them next to the bridge so a
// restart does not read the whole set again.
export async function linksOfNewest(dir, cacheFile, log = () => {}) {
  const set = await newestSet(dir);
  if (!set) throw new Error(`no .als in ${dir}`);
  const cached = await readFile(cacheFile, 'utf8').then(JSON.parse).catch(() => null);
  if (cached?.file === set.file && cached?.mtimeMs === set.mtimeMs) return cached;
  log(`[macros] reading the macro links in ${path.basename(set.file)} ...`);
  const links = await readLinks(set.file);
  const out = { file: set.file, mtimeMs: set.mtimeMs, links };
  await saveFile(cacheFile, JSON.stringify(out)).catch(() => {});
  log(`[macros] ${links.length} macro links in ${path.basename(set.file)}`);
  return out;
}
