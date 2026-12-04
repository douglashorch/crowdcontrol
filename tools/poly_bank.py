#!/usr/bin/env python3
"""Build the Polymath player's phrase bank from the Scaler library.

    python3 tools/scaler_library.py     # once: sets/scaler-library.json
    python3 tools/poly_bank.py [--show] # writes sets/poly-bank.json

One "idea" = what one synth's Polymath plays on its four sequencers, from
simple (I) to busy (IV), so switching sequencers on one by one builds the
part up (the same plan as tools/poly_slots.py):
  lead  I empty  II a Scaler Motif or Theme  III its answer  IV empty
        (the lead plays ONE sequencer; its rests are kept, see timed())
  cine  I chords (Scaler phrase)   II a chord progression in Scaler's voicing
        III an arpeggio            IV a slow theme on top
  bass  I root, root, octave, root      II-IV three Scaler bass lines

Each sequencer is a list of steps; a step is the rows that sound on it
(stacked rows = a chord, [] = a rest). Row 0 = the home note of Live's
current scale, row 1 = the next scale note, up to row 11. No rhythm is
copied: Polymath moves one step per pulse of the Chronology lane that
clocks it. The player writes these rows into the grids live (PolyWrite).

The bank is made from Scaler's content, so it stays on this Mac
(gitignored), like the library.
"""
import json, os, random, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from poly_slots import onsets, anchors, by, darkness, family_parts, PROGRESSIONS  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, '..', 'sets', 'scaler-library.json')
OUT = os.path.join(HERE, '..', 'sets', 'poly-bank.json')
ROWS, STEPS = 12, 32


def shared(seqs):
    """The four sequencers of one idea -> grid rows, in ONE register: the
    lowest octave any of them uses becomes row 0, so sequencer I's anchors
    sit on the same rows as the riff they come from."""
    seqs = [[s for s in q][:lim] for q, lim in seqs]
    notes = [d for q in seqs for s in q for d in s]
    if not notes:
        return [[] for _ in seqs]
    # the octave (a multiple of 7, so row 0 stays the home note) that keeps
    # the most notes where they are; the rest move by whole octaves
    bases = range(7 * (min(notes) // 7), max(notes) + 1, 7)
    base = min(bases, key=lambda b: (sum(not b <= d < b + ROWS for d in notes), -b))
    return [rows(q, base) for q in seqs]


def rows(steps, base):
    """Scale positions per step -> grid rows 0-11 above `base`; a note outside
    moves by octaves (7 scale steps) until it fits."""
    out = []
    for s in steps:
        r = set()
        for d in s:
            d -= base
            while d >= ROWS:
                d -= 7
            while d < 0:
                d += 7
            r.add(d)
        out.append(sorted(r))
    return out


def moods(p):
    return sorted(set(p['moods']))


def timed(p, voice='top', grid=6):
    """A Scaler pattern laid on the grid WITH its rests: one column per 16th
    note (grid = 6 pulses of 24 per beat), [] where Scaler rests. Up to 32
    columns (2 bars); a longer pattern goes on an 8th-note grid instead."""
    if p['bars'] > 2:
        grid = 12
    cols = min(STEPS, p['bars'] * 96 // grid)
    out = [[] for _ in range(cols)]
    for start, _len, step, _vel in p['notes']:
        c = round(start / grid)
        if c < cols:
            out[c].append(step)
    pick = {'top': lambda s: [max(s)], 'low': lambda s: [min(s)], 'all': lambda s: sorted(set(s))}[voice]
    return [pick(s) if s else [] for s in out]


def filled(steps):
    return sum(1 for s in steps if s) / max(1, len(steps))


def lead_ideas(lib):
    """The lead: Scaler's Motifs and Themes (sparse melodies, mostly rests),
    never the Riffs (16th-note runs). II = the melody, III = its answer (another
    part of the same family). I and IV stay EMPTY: the lead plays one sequencer."""
    ideas = []
    for fam in sorted({p['sub'] for p in by(lib, 'Melody', r'(Motif|Theme) [A-Z]')}):
        parts = family_parts(lib, fam)
        tunes = [(k, timed(parts[k])) for k in sorted(parts) if parts[k]['meter'] == [4, 4]]
        tunes = [(k, t) for k, t in tunes if 0 < filled(t) <= 0.4 and sum(1 for s in t if s) >= 3]
        if len(tunes) < 2:
            continue
        (ka, tune), (kb, answer) = tunes[0], tunes[1]
        if tune == answer:
            continue
        p = parts[ka]
        two = shared([(tune, STEPS), (answer, STEPS)])
        ideas.append({'name': fam, 'from': [parts[ka]['name'], parts[kb]['name']], 'moods': moods(p), 'dark': darkness(p),
                      'mode': p['mode'], 'seqs': [[], two[0], two[1], []]})
    return ideas


def cine_ideas(lib, n, rng):
    chords = by(lib, test=lambda p: p['cat'] in ('Phrases', 'Performances') and p['meter'] == [4, 4] and p['bars'] <= 4)
    stabs = by(lib, 'Rhythms', test=lambda p: p['meter'] == [4, 4])
    arps = by(lib, 'Sequences', 'Synth Sequences') + by(lib, 'Sequences', 'Common Sequences')
    themes = by(lib, 'Melody', r'Theme [A-Z]', test=lambda p: p['name'][-1].isdigit())
    chords.sort(key=lambda p: -darkness(p))
    ideas = []
    for k in range(n):
        ch, st, ar, th = chords[k * 3 % len(chords)], stabs[k * 2 % len(stabs)], rng.choice(arps), rng.choice(themes)
        prog = PROGRESSIONS[k % len(PROGRESSIONS)]
        wide = len(onsets(st, 'all')[0]) >= 4  # Scaler's voicing: triad + octave, or close triad
        low = [r - 7 if r > 3 else r for r in prog]  # roots above the 4th sit below home
        prog_steps = [[r, r + 2, r + 4, r + 7] if wide else [r, r + 2, r + 4] for r in low]
        ideas.append({'name': ch['name'], 'from': [ch['name'], f"{st['name']} voicing on chords {prog}", ar['name'], th['name']],
                      'moods': moods(ch), 'dark': darkness(ch), 'mode': ch['mode'],
                      'seqs': shared([([c[:4] for c in onsets(ch, 'all')], 16), (prog_steps, STEPS),
                                      (onsets(ar, 'top'), STEPS), (onsets(th, 'top'), STEPS)])})
    return ideas


def bass_ideas(lib, n, rng):
    lines = by(lib, 'Bass', r'.*(Trance|Synthwave|House|Sidechain|EDM|Drum & Bass|Techno).*')
    pool = lines[:]
    rng.shuffle(pool)
    ideas = []
    for k in range(min(n, len(pool) // 3)):
        three = sorted(pool[k * 3:k * 3 + 3], key=lambda p: len(p['notes']))
        ideas.append({'name': three[1]['name'], 'from': ['root and octave'] + [p['name'] for p in three],
                      'moods': moods(three[1]), 'dark': max(darkness(p) for p in three), 'mode': three[1]['mode'],
                      # I: root, root, octave, root on the grid's lowest home row
                      'seqs': [[[0], [0], [7], [0]]] + shared([(onsets(p, 'low'), STEPS) for p in three])})
    return ideas


def show(part, idea):
    print(f"  {part} {idea['name']}  dark {idea['dark']}  ({', '.join(idea['from'])})")
    for name, seq in zip(['I', 'II', 'III', 'IV'], idea['seqs']):
        print(f"    {name:>3} [{len(seq):2}] " + ' '.join('+'.join(map(str, s)) if s else '.' for s in seq))


def main():
    lib = json.load(open(LIB))['patterns']
    rng = random.Random(1)
    bank = {'lead': lead_ideas(lib), 'cine': cine_ideas(lib, 40, rng), 'bass': bass_ideas(lib, 40, rng)}
    for part, ideas in bank.items():
        bank[part] = [i for i in ideas if all(i['seqs'][1:3] if part == 'lead' else i['seqs'])]
    with open(OUT, 'w') as f:
        json.dump({'about': 'Polymath phrase bank from Scaler (tools/poly_bank.py); rows = scale positions, 0 = home', **bank}, f)
    print('poly bank: ' + ', '.join(f'{p} {len(v)} ideas' for p, v in bank.items()) + f' -> {os.path.normpath(OUT)}')
    if '--show' in sys.argv:
        for part, ideas in bank.items():
            for idea in ideas[:3]:
                show(part, idea)


if __name__ == '__main__':
    main()
