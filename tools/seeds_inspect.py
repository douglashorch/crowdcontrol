#!/usr/bin/env python3
"""Read the state of Seeds Max for Live devices (Chronology, Hub, Selfie,
Polymath, ...) stored inside an Ableton Live set.

    python3 tools/seeds_inspect.py path/to/set.als

Seeds devices save their patterns and preset slots as JSON, hex-encoded in
the set's <Blob> elements, so they can be read (and written) without Live.
Prints, per track: each device's live parameters, and for devices with
stored state, the current step grids and how many preset slots are filled.
Also prints Hub routing: which letters each Chronology lane sends on and
which tracks receive them.
"""
import binascii, gzip, json, re, sys, xml.etree.ElementTree as ET

LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'


def load(path):
    data = open(path, 'rb').read()
    return ET.fromstring(gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data)


def amxd(d):
    for e in d.iter():
        v = e.get('Value') or ''
        if v.endswith('.amxd'):
            return v.rsplit(':', 1)[-1].rsplit('#', 1)[-1].rsplit('/', 1)[-1].replace('%20', ' ')
    return d.tag


def params(d):
    out = {}
    for p in d.iter():
        if p.tag.startswith('MxD') and p.tag.endswith('Parameter') and p.find('Name') is not None:
            m = p.find('Timeable/Manual')
            if m is not None:
                out[p.find('Name').get('Value')] = float(m.get('Value'))
    return out


def blob(d):
    b = d.find('.//Blob')
    if b is None or not (b.text or '').strip():
        return None
    try:
        text = binascii.unhexlify(re.sub(r'\s', '', b.text)).decode('utf-8', 'replace')
        return json.JSONDecoder().raw_decode(text)[0]
    except ValueError:
        return None


def grid(g):
    g = g[0] if isinstance(g, list) else g
    return ''.join('x' if g[str(k)] else '.' for k in range(len(g)))


def main():
    root = load(sys.argv[1])
    sends, receives = {}, {}
    for t in root.find('LiveSet/Tracks'):
        tname = t.find('Name/EffectiveName').get('Value')
        devs = [d for d in t.iter() if d.tag.startswith('MxDevice')]
        if not devs:
            continue
        print(f'\n## {tname}')
        for d in devs:
            name, p, state = amxd(d), params(d), blob(d)
            print(f'  {name}')
            if name.startswith('Hub'):
                rx = [L for L in LETTERS if p.get(f'Receive {L}') == 1]
                tx = [L for L in LETTERS if p.get(f'Send {L}') == 1]
                for L in rx:
                    receives.setdefault(L, []).append(tname)
                print(f'    receives {rx or "-"}  sends {tx or "-"}')
                continue
            if name.startswith('Chronology'):
                lanes = []
                for k in range(1, 5):
                    out = int(p.get(f'Output {k}', 0))
                    L = LETTERS[out - 1] if 1 <= out <= 26 else '-'
                    sends.setdefault(L, []).append(f'{tname}/{name} lane {k}')
                    g = grid(state[f'grid_{k}']) if state and f'grid_{k}' in state else '?'
                    lanes.append(f"lane {k}: {g} steps {int(p.get(f'Steps {k}', 0))} fills {int(p.get(f'Fills {k}', 0))} "
                                 f"shift {int(p.get(f'Shift {k}', 0))} clock {int(p.get(f'Clock {k}', 0))} "
                                 f"pitch {p.get(f'Pitch {k}', 0):.0f} {'MUTED' if p.get(f'Mute {k}') else 'on'} -> Hub {L}")
                print('    ' + '\n    '.join(lanes))
                if state and 'chronology_presets' in state:
                    slots = state['chronology_presets'][0]['pattrstorage']['slots']
                    print(f'    preset slots stored: {len(slots)}')
                continue
            shown = {k: v for k, v in p.items() if not k.startswith(('Receive', 'Send', 'live.'))}
            print('    ' + ', '.join(f'{k}={v:g}' for k, v in list(shown.items())[:40]))
            if state:
                keys = list(state)
                print(f'    stored state keys: {keys[:12]}{" ..." if len(keys) > 12 else ""}')
    print('\n## Hub routing')
    for L in sorted(set(sends) | set(receives)):
        if L == '-':
            continue
        print(f"  {L}: {', '.join(sends.get(L, ['(no sender)']))}  ->  {', '.join(receives.get(L, ['(nobody)']))}")


if __name__ == '__main__':
    main()
