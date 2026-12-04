#!/usr/bin/env python3
"""Fill Polymath preset slots with melodies made from the Scaler library, in
a copy of a Live set.

    python3 tools/scaler_library.py      # once: builds sets/scaler-library.json
    python3 tools/poly_slots.py input.als output.als [--slots 8] [--seed 1] [--show]

Each slot is one musical idea for one synth, spread over Polymath's four
sequencers from simple to complex, so turning sequencers on one by one
builds the part up:
  LEAD   I  the riff's anchor notes      II  the riff
         III the answer (another part of the same Scaler family)
         IV  the riff's busiest part
  CINE   I  chords (a Scaler chord phrase, stacked notes)
         II chord stabs (a Scaler rhythm pattern)
         III an arpeggio (a Scaler synth sequence)
         IV a slow theme on top
  BASS   I  root and octave          II-IV three Scaler bass lines, busier each time

No rhythm is copied: Polymath moves one step per pulse of the Chronology
lane that clocks the sequencer, so each step holds the next note (or chord)
of the Scaler pattern, in order.

Nothing is in a key. Every note is a scale position (row 0 = the home note
of Live's current scale, row 1 = the next scale note...), so all of it
follows Live's global key and scale ("Use Current Scale" is on). Octave
jumps of single notes go in the Octave lane, not the rows, so a root ->
octave move stays a root -> octave move in 5-, 6- or 8-note scales too.

Polymath needs FULL slots (it empties any setting a slot leaves out), so
each slot is a copy of a real slot the user stored (slot 1), with only each
sequencer's notes, octave lane and length replaced. Duration, velocity,
clocks, octave offset and scale morph come from that real slot; the bridge
plays them live afterwards. Slots go in 2-9 (--first), slot 1 stays his,
and Selfie's slot list is marked so those slots recall Polymath too.

The set is edited as text: only each Polymath's preset bank and Selfie's
slot list change.
"""
import binascii, gzip, json, os, random, re, sys, xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(__file__))
from poly_notes import STEPS, ROWS, polymath, read_als  # noqa: E402

LIB = os.path.join(os.path.dirname(__file__), '..', 'sets', 'scaler-library.json')
SEQS = ['I', 'II', 'III', 'IV']
TRACKS = {'lead': 'LEAD SYNTH', 'cine': 'CINE SYNTH', 'bass': 'BASS SYNTH'}
DARK = {'Dark', 'Ominous', 'Tense', 'Eerie', 'Suspenseful', 'Driving', 'Intense', 'Mysterious', 'Serious', 'Sombre'}
# chord roots as scale positions, darkest first (0 = home, 1 = the step above, 5/6 = below home)
PROGRESSIONS = [[0, 1, 0, 6], [0, 5, 6, 0], [0, 3, 1, 0], [0, 1, 3, 1], [0, 6, 5, 6], [0, 2, 5, 6], [0, 0, 1, 1], [0, 5, 3, 6]]
NEAR = 3  # pulses (of 24 per beat): notes this close together sound as one chord


# --- a Scaler pattern -> Polymath steps ---

def onsets(p, voice):
    """The pattern's notes grouped into steps, in order. voice: 'top', 'low' or 'all'."""
    out, cur, at = [], [], None
    for start, _len, step, _vel in sorted(p['notes'], key=lambda n: (n[0], n[2])):
        if at is not None and start - at > NEAR:
            out.append(cur)
            cur = []
        if not cur:
            at = start
        cur.append(step)
    if cur:
        out.append(cur)
    if voice == 'top':
        return [[max(s)] for s in out]
    if voice == 'low':
        return [[min(s)] for s in out]
    return [sorted(set(s)) for s in out]


def to_cells(steps):
    """Steps of scale positions -> (rows per step, octave per step), rows 0-11.
    A single note: row = position within the octave, the octave in the lane.
    A chord: the lowest note's octave in the lane, the chord in the rows."""
    if not steps:
        return [], []
    lo = min(min(s) for s in steps)
    base = 7 * (lo // 7)  # lift everything so the lowest octave is row 0
    rows, octs = [], []
    for s in steps:
        s = [d - base for d in s]
        o = min(s) // 7
        r = sorted({d - 7 * o for d in s if d - 7 * o < ROWS})
        rows.append(r)
        octs.append(o)
    while octs and max(octs) > 2:  # keep the line within three octaves
        top = max(octs)
        octs = [o - 1 if o == top else o for o in octs]
    return rows, octs


def anchors(steps, every=2):
    """A simpler version: every other note, held over the gap."""
    return steps[::every]


def seq_from(steps, limit=STEPS):
    steps = [s for s in steps if s][:limit]
    rows, octs = to_cells(steps)
    return {'rows': rows, 'octs': octs, 'len': len(rows)}


# --- choosing patterns ---

def by(lib, cat=None, sub=None, name=None, test=None):
    out = [p for p in lib if (cat is None or p['cat'] == cat)
           and (sub is None or re.fullmatch(sub, p['sub']))
           and (name is None or re.fullmatch(name, p['name']))
           and (test is None or test(p))]
    return out


def darkness(p):
    return len(DARK & set(p['moods']))


def family_parts(lib, fam):
    parts = {}
    for p in by(lib, 'Melody', re.escape(fam)):
        tail = p['name'][len(fam):].strip()
        if tail.isdigit():
            parts[int(tail)] = p
    return parts


def lead_slots(lib, n, rng):
    fams = sorted({p['sub'] for p in by(lib, 'Melody', r'(Riff|Motif) [A-Z]')})
    rng.shuffle(fams)
    slots = []
    for fam in fams:
        parts = family_parts(lib, fam)
        if not all(k in parts for k in (1, 2, 3, 4)):
            continue
        riff = onsets(parts[1], 'top')
        others = [(k, onsets(parts[k], 'top')) for k in (2, 3, 4)]
        others = [(k, o) for k, o in others if o != riff]
        if len(riff) < 4 or len(others) < 2:
            continue
        ka, answer = others[0]
        kb, busy = max(others[1:], key=lambda x: len(x[1]))
        if busy == answer:
            continue
        slots.append({'name': f'lead {fam}', 'from': [parts[k]['name'] for k in (1, ka, kb)],
                      'I': seq_from(anchors(riff)), 'II': seq_from(riff), 'III': seq_from(answer), 'IV': seq_from(busy)})
        if len(slots) == n:
            break
    return slots


def cine_slots(lib, n, rng):
    chords = by(lib, test=lambda p: p['cat'] in ('Phrases', 'Performances') and p['meter'] == [4, 4] and p['bars'] <= 4)
    stabs = by(lib, 'Rhythms', test=lambda p: p['meter'] == [4, 4])
    arps = by(lib, 'Sequences', 'Synth Sequences') + by(lib, 'Sequences', 'Common Sequences')
    themes = by(lib, 'Melody', r'Theme [A-Z]', test=lambda p: p['name'][-1].isdigit())
    for pool in (chords, stabs):
        pool.sort(key=lambda p: -darkness(p))
    slots = []
    for k in range(n):
        ch = chords[k * 3 % len(chords)]
        st = stabs[k * 2 % len(stabs)]
        ar = rng.choice(arps)
        th = rng.choice(themes)
        # chords: at most 4 notes, 16 steps (a chord per pulse would be too fast)
        cs = [c[:4] for c in onsets(ch, 'all')]
        prog = PROGRESSIONS[k % len(PROGRESSIONS)]
        wide = len(onsets(st, 'all')[0]) >= 4  # the Scaler voicing: triad + octave root, or close triad
        low = [r - 7 if r > 3 else r for r in prog]  # roots above the 4th sit below home
        ss = [[r, r + 2, r + 4, r + 7] if wide else [r, r + 2, r + 4] for r in low]
        slots.append({'name': f'cine {ch["name"]}', 'from': [ch['name'], f"{st['name']} voicing on chords {prog}", ar['name'], th['name']],
                      'I': seq_from(cs, 16), 'II': seq_from(ss), 'III': seq_from(onsets(ar, 'top')), 'IV': seq_from(onsets(th, 'top'))})
    return slots


def bass_slots(lib, n, rng):
    lines = by(lib, 'Bass', r'(Trance|Synthwave|House|Sidechain|EDM|Drum & Bass) Bass|Trance Bass|House Bass')
    lines.sort(key=lambda p: (-darkness(p), p['name']))
    pool = lines[:]
    rng.shuffle(pool)
    slots = []
    for k in range(n):
        three = sorted(pool[k * 3:k * 3 + 3], key=lambda p: len(p['notes']))
        if len(three) < 3:
            break
        low = [onsets(p, 'low') for p in three]
        root = [[-7], [-7], [0], [-7]]  # root, root, octave, root
        slots.append({'name': f'bass {three[1]["name"]}', 'from': [p['name'] for p in three],
                      'I': seq_from(root), 'II': seq_from(low[0]), 'III': seq_from(low[1]), 'IV': seq_from(low[2])})
    return slots


# --- writing ---

def note_seq(rows):
    """Polymath's Note Seq array: [3, 32, 12, 0, count, step*1000+row..., 2 x 32]."""
    cells = [st * 1000 + r for st, rs in enumerate(rows) for r in rs]
    return [3, STEPS, ROWS, 0, len(cells), *cells, *[2] * STEPS]


def slot_data(slot, template):
    """A full Polymath slot: a copy of a real slot the user stored (so every
    setting in it is a real value), with each sequencer's notes, octave lane
    and length replaced. Recalling it also sets the template's other values
    (clocks, octave offsets, scale morph...), which are the user's own."""
    data = json.loads(json.dumps(template))
    for n, s in enumerate(SEQS, 1):
        q, k = slot[s], f'seq_{n}::'
        steps = max(1, q['len'])
        data[k + 'note_seq'] = note_seq(q['rows'])
        data[k + 'octave_seq'] = q['octs'] + [0] * (STEPS - len(q['octs']))
        loop = k + 'sequencer_loops::'
        data[loop + 'notes_steps'] = [float(steps)]
        data[loop + 'notes_shift'] = [1.0]
        data[loop + 'notes_position'] = [1.0]
        count = data[loop + 'note_count']
        count[5], count[6] = 0, steps  # the loop window the grid shows: first step, last step + 1
    return data


def json_span(text, at):
    """Start and end of the JSON value that begins at or after index `at`."""
    start = min(i for i in (text.find('{', at), text.find('[', at)) if i >= 0)
    _, end = json.JSONDecoder().raw_decode(text, start)
    return start, end


def show(slot):
    print(f"  {slot['name']}   (from {', '.join(slot['from'])})")
    for s in SEQS:
        q = slot[s]
        cells = ' '.join(('+'.join(map(str, r)) if r else '.') + (f"^{o}" if o else '') for r, o in zip(q['rows'], q['octs']))
        print(f'    {s:>3} [{q["len"]:2}] {cells}')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opt = lambda k, d: int(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
    n, seed = opt('--slots', 8), opt('--seed', 1)
    lib = json.load(open(LIB))['patterns']
    rng = random.Random(seed)
    plan = {'lead': lead_slots(lib, n, rng), 'cine': cine_slots(lib, n, rng), 'bass': bass_slots(lib, n, rng)}
    if '--show' in sys.argv or len(args) < 2:
        for part, slots in plan.items():
            print(f'== {TRACKS[part]}: {len(slots)} slots (row = scale position, ^n = octave lane)')
            for slot in slots:
                show(slot)
        if len(args) < 2:
            return
    src, dst = args[:2]
    if os.path.abspath(src) == os.path.abspath(dst) or os.path.exists(dst):
        raise SystemExit(f'{dst} exists: write a new version')
    raw = read_als(src)
    text = raw.decode('utf-8')
    tracks = ET.fromstring(raw).find('LiveSet/Tracks')
    first = opt('--first', 2)  # slot 1 keeps the user's own preset
    edits = []

    def rewrite(dev, change):
        blob = dev.find('.//Blob')
        hx_old = re.sub(r'\s', '', blob.text)
        state = binascii.unhexlify(hx_old).decode('utf-8')
        state = change(state)
        anchor = text.index(f'<AutomationTarget Id="{dev.find(".//AutomationTarget").get("Id")}">')
        bs = text.index('<Blob>', anchor) + len('<Blob>')
        be = text.index('</Blob>', bs)
        if re.sub(r'\s', '', text[bs:be]) != hx_old:
            raise SystemExit('could not find a device state in the file')
        lines = text[bs:be].split('\n')
        ind, close_ind = lines[1][:len(lines[1]) - len(lines[1].lstrip('\t'))], lines[-1]
        hx = binascii.hexlify(state.encode('utf-8')).decode().upper()
        edits.append((bs, be, ''.join(f'\n{ind}{hx[k:k + 80]}' for k in range(0, len(hx), 80)) + f'\n{close_ind}'))

    used = range(first, first + n)
    for part, slots in plan.items():
        dev = polymath(tracks, TRACKS[part])

        def change(state, slots=slots, part=part):
            i = state.index('"polymath_presets"')
            ss, se = json_span(state, state.index('"slots"', i) + len('"slots"'))
            bank = json.loads(state[ss:se])
            template = next((v['data'] for v in bank.values() if v.get('data', {}).get('seq_1::note_seq')), None)
            if template is None:
                raise SystemExit(f'{TRACKS[part]}: no real Polymath slot to copy; store one first')
            for k, slot in zip(used, slots):
                bank[str(k)] = {'id': k, 'data': slot_data(slot, template)}
            # drop empty leftovers (slots Polymath emptied when it loaded unknown names)
            bank = {k: v for k, v in bank.items() if v['data'].get('seq_1::note_seq')}
            bank = dict(sorted(bank.items(), key=lambda kv: int(kv[0])))
            print(f'{TRACKS[part]}: slots {sorted(map(int, bank))}')
            return state[:ss] + json.dumps(bank) + state[se:]
        rewrite(dev, change)

    # Selfie: each slot lists the device kinds it recalls ([used, Chronology, ..., Polymath at 5, ...]).
    selfie = [d for t in tracks for d in t.iter() if d.tag.startswith('MxDevice')
              and any((e.get('Value') or '').endswith('/Selfie.amxd') for e in d.iter())]
    chrono = [d for t in tracks for d in t.iter() if d.tag.startswith('MxDevice')
              and any((e.get('Value') or '').endswith('/Chronology.amxd') for e in d.iter())]
    if len(selfie) == 1:
        def flags(state):
            i = state.index('"Stored Presets"')
            ss, se = json_span(state, i + len('"Stored Presets"'))
            stored = json.loads(state[ss:se])
            table = stored[0]
            for k in sorted(set(used) | {1}):
                f = table.setdefault(str(k), [1, 0, 0, 0, 0, 0, 0, 0])
                f[0] = 1
                if chrono:
                    f[1] = 1  # every slot already holds a Chronology preset (64 stored)
                if k in used:
                    f[5] = 1
            print('Selfie: ' + ', '.join(f'{k}={table[str(k)]}' for k in sorted(set(used) | {1})))
            return state[:ss] + json.dumps(stored) + state[se:]
        rewrite(selfie[0], flags)

    edits.sort()
    out, pos = [], 0
    for s, e, new in edits:
        out += [text[pos:s], new]
        pos = e
    out.append(text[pos:])
    result = ''.join(out).encode('utf-8')
    ET.fromstring(result)
    with gzip.open(dst, 'wb') as f:
        f.write(result)
    print(f'Wrote {dst}')


if __name__ == '__main__':
    main()
