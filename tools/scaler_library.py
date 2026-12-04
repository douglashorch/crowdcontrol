#!/usr/bin/env python3
"""Read the patterns inside Scaler 3 (Plugin Boutique) and turn them into a
pattern library the conductor and the Polymath writer can use.

    python3 tools/scaler_library.py            # writes sets/scaler-library.json
    python3 tools/scaler_library.py --list     # also prints a summary

Where the patterns are: Scaler 3 keeps every built-in pattern, notes
included, in one cache file:
    /Users/Shared/Scaler Music/Scaler 3/Cache
The file has three JUCE value trees (MainTree = the browser folders,
MoodTree, GenreTree: names and ids only), then one record per pattern:
    count (int32), then per record:
    str uuid, str name, str category, str sub-category,
    str group, str moods ("Dark, Driving, ..."), str genre,
    int32 ticks per beat (96 or 480), int32 beats per bar, int32 beat unit,
    int32 n, n x int32 pitch table (sorted MIDI notes the pattern uses),
    a few bytes, int32 note count, then per note 32 bytes:
    int32 index, int32 table index, int32 MIDI note, int32 velocity,
    int64 start tick, int64 length in ticks.
(str = int32 length + UTF-8 bytes.) All patterns are written in C: C major
or C minor.

What the library holds, per pattern: category, sub-category, moods, genre,
mode (maj/min), meter, length in bars, and the notes as
[start, length, step, velocity], with start and length in clock pulses
(24 per beat, as in conductor/melody.js) and step = scale step above C in
the pattern's own scale (0 = C, 7 = C an octave up, -7 = an octave down).
"chord": true means the pattern is meant to play on a chord (Performances,
Phrases, Rhythms, Sequences, Passages, Strummed): its steps are then counted
from the chord's root, so step 0/2/4/6 = root/third/fifth/seventh.

The library is Scaler's content: it stays on this Mac (gitignored), and this
script rebuilds it from his own Scaler install.
"""
import json, os, re, struct, sys

CACHE = '/Users/Shared/Scaler Music/Scaler 3/Cache'
OUT = os.path.join(os.path.dirname(__file__), '..', 'sets', 'scaler-library.json')
MAJ = [0, 2, 4, 5, 7, 9, 11]
MIN = [0, 2, 3, 5, 7, 8, 10]
CHORD_CATS = {'Performances', 'Phrases', 'Rhythms', 'Sequences', 'Passages', 'StrummedSequences'}
PULSES_PER_BEAT = 24


def read_records(d):
    I = lambda o: struct.unpack_from('<i', d, o)[0]
    Q = lambda o: struct.unpack_from('<q', d, o)[0]

    def S(o):
        n = I(o)
        return d[o + 4:o + 4 + n].decode('utf8', 'replace'), o + 4 + n

    # a record starts with a 32-character hex uuid string
    starts = [m.start() for m in re.finditer(rb'\x20\x00\x00\x00[0-9a-f]{32}(?=[\x01-\x7f]\x00\x00\x00)', d)]
    out, seen = [], set()
    for k, o in enumerate(starts):
        end = starts[k + 1] if k + 1 < len(starts) else len(d)
        try:
            uuid, o = S(o)
            name, o = S(o)
            cat, o = S(o)
            sub, o = S(o)
            strs = []
            while I(o) not in (96, 480, 960) or not (1 <= I(o + 4) <= 16 and I(o + 8) in (2, 4, 8, 16)):
                t, o = S(o)
                strs.append(t)
                if len(strs) > 5:
                    raise ValueError('not a record')
        except (ValueError, struct.error):
            continue  # a uuid-looking string inside another record
        if uuid in seen or len(strs) != 3:
            continue
        ppq, beats, unit = I(o), I(o + 4), I(o + 8)
        o += 12
        n = I(o)
        o += 4
        table = [I(o + 4 * i) for i in range(n)]
        o += 4 * n
        notes = None
        for skip in range(40):  # the note count sits a few bytes after the table
            c = I(o + skip)
            q = o + skip + 4
            if 0 < c < 5000 and q + 32 * c <= end and all(I(q + 32 * i) == i for i in range(min(c, 6))):
                notes = [(I(q + 32 * i + 8), I(q + 32 * i + 12), Q(q + 32 * i + 16), Q(q + 32 * i + 24)) for i in range(c)]
                break
        if not notes:
            continue
        seen.add(uuid)
        out.append(dict(uuid=uuid, name=name, cat=cat, sub=sub, group=strs[0], moods=strs[1], genre=strs[2].strip(),
                        ppq=ppq, beats=beats, unit=unit, table=table, notes=notes))
    return out


def mode_of(table):
    pcs = {p % 12 for p in table}
    off_maj, off_min = len(pcs - set(MAJ)), len(pcs - set(MIN))
    if off_min != off_maj:
        return 'min' if off_min < off_maj else 'maj'
    return 'min' if 3 in pcs else 'maj'


def to_step(note, scale):
    octave, pc = divmod(note - 60, 12)
    degree = min(range(7), key=lambda i: abs(scale[i] - pc))
    return octave * 7 + degree, scale[degree] != pc


def convert(r):
    mode = mode_of(r['table'])
    scale = MIN if mode == 'min' else MAJ
    tick = r['ppq'] / PULSES_PER_BEAT
    bar = r['ppq'] * r['beats'] * 4 // r['unit']
    notes, outside = [], 0
    for midi, vel, start, length in sorted(r['notes'], key=lambda n: (n[2], n[0])):
        step, off = to_step(midi, scale)
        outside += off
        notes.append([round(start / tick), max(1, round(length / tick)), step, vel])
    end = max(s + l for _, _, s, l in r['notes'])
    bars = max(1, -(-end // bar) if end % bar > bar * 0.1 else end // bar)
    return dict(id=r['uuid'], cat=r['cat'], sub=r['sub'], name=r['name'],
                moods=[m.strip() for m in r['moods'].split(',') if m.strip()], genre=r['genre'],
                mode=mode, meter=[r['beats'], r['unit']], bars=int(bars), chord=r['cat'] in CHORD_CATS,
                outside=outside, notes=notes)


def main():
    d = open(CACHE, 'rb').read()
    version = d[:d.index(b'\0')].decode()
    lib = [convert(r) for r in read_records(d)]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump({'source': f'Scaler {version}', 'pulsesPerBeat': PULSES_PER_BEAT, 'patterns': lib}, f)
    print(f'{len(lib)} patterns, {sum(len(p["notes"]) for p in lib)} notes from Scaler {version} -> {os.path.normpath(OUT)}')
    if '--list' in sys.argv:
        from collections import Counter
        for cat, n in Counter(p['cat'] for p in lib).most_common():
            subs = Counter(p['sub'] for p in lib if p['cat'] == cat)
            print(f'  {cat} ({n}): ' + ', '.join(f'{s} {c}' for s, c in subs.most_common()))


if __name__ == '__main__':
    main()
