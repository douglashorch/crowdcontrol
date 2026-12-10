#!/usr/bin/env python3
"""Build the Scaler player's bank (conductor/scalerplayer.js): Scaler patterns
kept WITH their own rhythm, played as live MIDI notes (no Polymath).

    python3 tools/scaler_library.py      # once: sets/scaler-library.json
    python3 tools/scaler_bank.py         # writes sets/scaler-bank.json

What it keeps, notes as [start, length, step, velocity] (start and length in
clock pulses, 24 per beat; step = scale step, 0 = the home note):
  lead  Scaler Motifs and Themes, the sparse ones (at most 40% of the 16th
        notes start a note), grouped by family: a tune and its answers.
  bass  Scaler bass lines (dance styles), with how many notes a bar.
  stab  Scaler Rhythms: chord rhythms, steps counted from the chord's root.
  arp   Scaler Sequences: arpeggios, steps counted from the chord's root.
The player puts the cine's chord on the bass line's note, so bass and cine
always agree.

The bank is Scaler's content: it stays on this Mac (gitignored).
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, '..', 'sets', 'scaler-library.json')
OUT = os.path.join(HERE, '..', 'sets', 'scaler-bank.json')
BAR = 96  # pulses per 4/4 bar
DARK = {'Dark', 'Sad', 'Tense', 'Mysterious', 'Melancholic', 'Moody', 'Ominous', 'Haunting', 'Sombre', 'Somber'}


def four(p):
    return p['meter'] == [4, 4] and 1 <= p['bars'] <= 4


def filled(p):
    cols = {round(n[0] / 6) for n in p['notes']}
    return len(cols) / (p['bars'] * 16)


def entry(p, **more):
    end = p['bars'] * BAR
    notes = [[s, max(1, min(l, end - s)), st, v] for s, l, st, v in p['notes'] if s < end]
    return {'name': p['name'], 'bars': p['bars'], 'mode': p['mode'], 'dark': len(DARK & set(p['moods'])), 'notes': notes, **more}


def main():
    lib = json.load(open(LIB))['patterns']
    lead = {}
    for p in lib:
        m = re.fullmatch(r'((Motif|Theme) [A-Z])', p['sub'])
        if p['cat'] == 'Melody' and m and four(p) and filled(p) <= 0.4 and len(p['notes']) >= 3:
            lead.setdefault(m.group(1), []).append(entry(p))
    lead = [{'name': fam, 'tunes': sorted(t, key=lambda e: e['name'])} for fam, t in sorted(lead.items()) if len(t) >= 2]
    bass = [entry(p, perBar=round(len(p['notes']) / p['bars'], 1)) for p in lib
            if p['cat'] == 'Bass' and four(p) and re.search(r'Trance|Synthwave|House|Sidechain|EDM|Drum & Bass|Techno', p['sub'])]
    stab = [entry(p) for p in lib if p['cat'] == 'Rhythms' and four(p)]
    arp = [entry(p) for p in lib if p['cat'] == 'Sequences' and four(p)]
    bank = {'about': 'Scaler player bank (tools/scaler_bank.py); pulses 24 per beat, steps = scale steps', 'lead': lead, 'bass': bass, 'stab': stab, 'arp': arp}
    with open(OUT, 'w') as f:
        json.dump(bank, f)
    print(f"scaler bank: lead {len(lead)} families, bass {len(bass)}, stab {len(stab)}, arp {len(arp)} -> {os.path.normpath(OUT)}")


if __name__ == '__main__':
    main()
