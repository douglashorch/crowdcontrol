#!/usr/bin/env python3
"""Write notes into Polymath sequencers (and set some of its parameters) in a
copy of a Live set.

    python3 tools/poly_notes.py input.als sets/v1_4-notes.json output.als

Spec: { "TRACK NAME": { "notes":  { "I": { "step": row or [rows], ... }, ... },
                        "params": { "I - Out": 0, ... } } }
A step is 0-31 (one clock pulse each), a row is 0-11, 0 = the bottom row,
the lowest note of Polymath's scale. A list of rows is a chord (the
sequencer must be in Poly mode). Only sequencers that are empty in the
input can be written, so nothing the user drew is replaced. The set is edited
as text: only the named Note Seq arrays (inside the device's saved state) and
the named parameter values change.
"""
import binascii, gzip, json, re, sys, xml.etree.ElementTree as ET

STEPS, ROWS = 32, 12


def read_als(path):
    data = open(path, 'rb').read()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def amxd(d):
    for e in d.iter():
        v = e.get('Value') or ''
        if v.endswith('.amxd'):
            return v.rsplit('/', 1)[-1].replace('%20', ' ')
    return ''


def polymath(tracks, name):
    hits = [d for t in tracks if t.find('Name/EffectiveName').get('Value') == name
            for d in t.iter() if d.tag.startswith('MxDevice') and amxd(d).startswith('Polymath')]
    if len(hits) != 1:
        raise SystemExit(f'Expected one Polymath on {name!r}, found {len(hits)}')
    return hits[0]


def param(dev, name):
    for p in dev.iter():
        if p.tag.startswith('MxD') and p.tag.endswith('Parameter') and p.find('Name') is not None \
                and p.find('Name').get('Value') == name:
            return p
    raise SystemExit(f'No parameter {name!r}')


def note_seq(cells):
    """Polymath's Note Seq array: [3, 32, 12, 0, count, step*1000+row..., 2 x 32]."""
    pairs = sorted({(int(s), int(r)) for s, rows in cells.items()
                    for r in (rows if isinstance(rows, list) else [rows])})
    flat = []
    for step, row in pairs:
        if not (0 <= step < STEPS and 0 <= row < ROWS):
            raise SystemExit(f'step {step} row {row} is outside {STEPS} x {ROWS}')
        flat.append(step * 1000 + row)
    return [3, STEPS, ROWS, 0, len(flat), *flat, *[2] * STEPS]


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    src, spec_path, dst = sys.argv[1:]
    spec = json.load(open(spec_path))
    raw = read_als(src)
    text = raw.decode('utf-8')
    tracks = ET.fromstring(raw).find('LiveSet/Tracks')
    edits = []

    for track, want in spec.items():
        dev = polymath(tracks, track)
        # parameter values: the <Manual> in the parameter's <Timeable>
        for name, value in want.get('params', {}).items():
            p = param(dev, name)
            lo, hi = float(p.find('MinValue').get('Value')), float(p.find('MaxValue').get('Value'))
            if not lo <= value <= hi:
                raise SystemExit(f'{track} / {name}: {value} is outside {lo:g}-{hi:g}')
            anchor = text.index(f'<AutomationTarget Id="{p.find("Timeable/AutomationTarget").get("Id")}">')
            s = text.rindex('<Manual Value="', text.rindex('<Timeable>', 0, anchor), anchor)
            e = text.index('/>', s) + 2
            edits.append((s, e, f'<Manual Value="{value:g}" />'))
            print(f'{track} / {name} = {value:g}')
        if not want.get('notes'):
            continue
        # notes: the Note Seq arrays inside the device's saved state (hex JSON)
        anchor = text.index(f'<AutomationTarget Id="{param(dev, "Main - Play").find("Timeable/AutomationTarget").get("Id")}">')
        bs = text.index('<Blob>', anchor) + len('<Blob>')
        be = text.index('</Blob>', bs)
        lines = text[bs:be].split('\n')
        ind, close_ind = lines[1][:len(lines[1]) - len(lines[1].lstrip('\t'))], lines[-1]
        state = binascii.unhexlify(re.sub(r'\s', '', text[bs:be])).decode('utf-8')
        for seq, cells in want['notes'].items():
            key = f'"{seq} - Note Seq": ['
            i = state.index(key) + len(key) - 1
            j = state.index(']', i) + 1
            old = json.loads(state[i:j])
            if old[4] != 0:
                raise SystemExit(f'{track} sequencer {seq} already has {old[4]} notes; not replacing them')
            state = state[:i] + '[ ' + ', '.join(map(str, note_seq(cells))) + ' ]' + state[j:]
            print(f'{track} sequencer {seq}: {note_seq(cells)[4]} notes on {len(cells)} steps')
        hx = binascii.hexlify(state.encode('utf-8')).decode().upper()
        body = ''.join(f'\n{ind}{hx[k:k + 80]}' for k in range(0, len(hx), 80)) + f'\n{close_ind}'
        edits.append((bs, be, body))

    edits.sort()
    out, pos = [], 0
    for s, e, new in edits:
        if s < pos:
            raise SystemExit('Two edits overlap')
        out += [text[pos:s], new]
        pos = e
    out.append(text[pos:])
    result = ''.join(out).encode('utf-8')
    ET.fromstring(result)  # must still be well-formed
    with gzip.open(dst, 'wb') as f:
        f.write(result)
    print(f'Wrote {dst}')


if __name__ == '__main__':
    main()
