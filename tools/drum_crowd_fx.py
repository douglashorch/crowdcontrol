#!/usr/bin/env python3
"""Give the crowd its own drum effects: macros 9-16 of the DRUMS rack.

    python3 tools/drum_crowd_fx.py IN.als OUT.als [--keep-top]

Macros 1-8 of the DRUMS rack are the artist's. This adds the crowd's own
effects after his chain (before the rack's Limiter), each on one of macros
9-16, and maps those macros to the crowd's moods (MIDI channel 15, CC 20-24,
shared/axes.js). By default it also takes the crowd off macros 1-8 (the
channel 15 mappings on Drum Bus, Roar, OTT, Filter and Delay), so his macros
only move when he moves them. --keep-top leaves those in place.

The new devices are copies of ones already in the set (so they are Live's own
devices, from this Live version), reset to neutral and renamed "Crowd ...".
Bipolar macros rest in the middle, where the effect does nothing; one-sided
macros rest at 0 (off). Live's takeover mode (Value Scaling) means a crowd
step nudges a macro from where it sits.

The set is edited as text: everything else stays byte for byte identical.
New parameter ids come from the set's NextPointeeId.
"""
import gzip, re, sys

AXIS_CC = {'tone': 20, 'intensity': 21, 'motion': 22, 'space': 23, 'grit': 24}  # shared/axes.js: colour, energy, complexity, space, texture
CHANNEL = 15

# Each crowd macro: name, mood, where it rests (0-127), and what it moves:
# (device key, parameter, value at macro 0, value at macro 127).
MACROS = [
    ('Crowd Tone', 'tone', 63.5, [('eq', 'GainHi', 0.4, 1.6)]),                     # -8 dB .. 0 .. +4 dB of top
    ('Crowd Filter', 'tone', 63.5, [('filter', 'Filter_DjControl', -0.6, 0.6)]),     # low-pass .. off .. high-pass
    ('Crowd Punch', 'intensity', 63.5, [('buss', 'TransientShaping', -0.6, 0.6)]),   # softer hits .. as is .. sharper hits
    ('Crowd Glue', 'intensity', 0, [('glue', 'Threshold', 0, -20), ('glue', 'Makeup', 0, 6)]),
    ('Crowd Drive', 'grit', 0, [('buss', 'DriveAmount', 0, 0.5), ('buss', 'CrunchAmount', 0, 0.5)]),
    ('Crowd Repeat', 'motion', 0, [('repeat', 'Chance', 0, 0.5)]),
    ('Crowd Room', 'space', 0, [('verb', 'MixDirect', 0, 0.3), ('verb', 'DecayTime', 900, 4000)]),
    ('Crowd Width', 'space', 63.5, [('width', 'StereoWidth', 0.2, 1.8)]),            # narrow .. as is .. wide
]

# Devices to add, in order (before the rack's Limiter): key, Live device tag,
# the device to copy (by its name in the set, or None = the first one), name,
# and parameter values to reset first (neutral).
DEVICES = [
    ('eq', 'FilterEQ3', None, 'Crowd Tone', {'GainLo': 1, 'GainMid': 1, 'GainHi': 1, 'FreqHi': 2500}),
    ('filter', 'AutoFilter2', 'DRUMS', 'Crowd Filter', {'Filter_DjControl': 0, 'Lfo_Amount': 0, 'Envelope_Amount': 0,
                                                       'Filter_Resonance': 0.2, 'Filter_Drive': 0, 'DryWet': 1}),
    ('buss', 'DrumBuss', None, 'Crowd Punch + Drive', {'DriveAmount': 0, 'CrunchAmount': 0, 'TransientShaping': 0,
                                                      'BoomAmount': 0, 'DampingFrequency': 20000, 'InputTrim': 1,
                                                      'OutputGain': 1, 'DryWet': 1, 'EnableCompression': 'false'}),
    ('glue', 'GlueCompressor', None, 'Crowd Glue', {'Threshold': 0, 'Makeup': 0, 'Ratio': 1, 'Attack': 3, 'Release': 6,
                                                   'DryWet': 1, 'OnOff': 'false'}),
    ('repeat', 'BeatRepeat', None, 'Crowd Repeat', {'Chance': 0, 'MixType': 0, 'WetLevel': 1, 'Interval': 5,
                                                   'Grid': 7, 'Gate': 7, 'DampVolume': 0.2, 'DampPitch': 0}),
    ('verb', 'Reverb', None, 'Crowd Room', {'MixDirect': 0, 'DecayTime': 900, 'PreDelay': 10, 'FreezeOn': 'false'}),
    ('width', 'StereoGain', None, 'Crowd Width', {'StereoWidth': 1, 'Gain': 1, 'Balance': 0, 'Mono': 'false',
                                                 'BassMono': 'true', 'BassMonoFrequency': 150, 'Mute': 'false'}),
]


def span(t, start):
    """[start, end) of the element whose start tag begins at `start`."""
    tag = re.match(r'<([\w.]+)', t[start:]).group(1)
    pat = re.compile(r'<(/?)' + re.escape(tag) + r'(?=[\s>/])([^>]*)>')
    depth = 0
    for m in pat.finditer(t, start):
        if m.group(1):
            depth -= 1
        elif not m.group(2).rstrip().endswith('/'):
            depth += 1
        if depth == 0:
            return start, m.end()
    raise ValueError('unclosed ' + tag)


def children(t, start, end):
    """Start offsets of the direct child elements of the element at [start, end)."""
    inner = t.index('>', start) + 1
    out, i = [], inner
    while True:
        m = re.compile(r'<([\w.]+)').search(t, i, end)
        if not m or t[m.start() + 1] == '/':
            return out
        out.append(m.start())
        i = span(t, m.start())[1]


def child(t, start, end, tag):
    for c in children(t, start, end):
        if re.match(r'<' + re.escape(tag) + r'[\s>/]', t[c:]):
            return c
    raise KeyError(tag)


def set_value(x, tag, value):
    """Set <tag><...><Manual Value="..."/> (a parameter) or <tag Value="..."/> (a setting)."""
    m = re.search(r'(<' + tag + r'>\s*<LomId Value="\d+" />\s*<Manual Value=")[^"]*(")', x)
    if m:
        return x[:m.start()] + m.group(1) + str(value) + m.group(2) + x[m.end():]
    m = re.search(r'(<' + tag + r' Value=")[^"]*(" />)', x)
    if not m:
        raise KeyError(tag)
    return x[:m.start()] + m.group(1) + str(value) + m.group(2) + x[m.end():]


def key_midi(ind, channel_value, number):
    return (f'\n{ind}<KeyMidi>'
            f'\n{ind}\t<PersistentKeyString Value="" />'
            f'\n{ind}\t<IsNote Value="false" />'
            f'\n{ind}\t<Channel Value="{channel_value}" />'
            f'\n{ind}\t<NoteOrController Value="{number}" />'
            f'\n{ind}\t<LowerRangeNote Value="-1" />'
            f'\n{ind}\t<UpperRangeNote Value="-1" />'
            f'\n{ind}\t<ControllerMapMode Value="0" />'
            f'\n{ind}</KeyMidi>')


def map_param(x, tag, channel_value, number, lo=None, hi=None):
    """Add a KeyMidi to parameter `tag` in x (channel_value 16 = a macro of the rack)."""
    m = re.search(r'<' + tag + r'>(\s*)<LomId Value="\d+" />', x)
    if not m:
        raise KeyError(tag)
    ind = m.group(1).replace('\n', '')
    x = x[:m.end()] + key_midi(ind, channel_value, number) + x[m.end():]
    if lo is not None:
        s, e = span(x, m.start())
        block = x[s:e]
        block = re.sub(r'(<MidiControllerRange>\s*<Min Value=")[^"]*(" />\s*<Max Value=")[^"]*(")',
                       lambda r: f'{r.group(1)}{lo}{r.group(2)}{hi}{r.group(3)}', block, count=1)
        x = x[:s] + block + x[e:]
    return x


def find_device(t, tag, owner):
    """The first <tag Id=...> device, or the first one on the track named `owner`."""
    pos = 0
    if owner:
        pos = t.index(f'<EffectiveName Value="{owner}" />')
    return t.index(f'<{tag} Id=', pos)


def main():
    src, out = sys.argv[1], sys.argv[2]
    keep_top = '--keep-top' in sys.argv
    t = gzip.decompress(open(src, 'rb').read()).decode('utf-8')
    if 'Crowd Room' in t:
        sys.exit('this set already has the crowd drum effects')
    m = re.search(r'<NextPointeeId Value="(\d+)" />', t)
    next_id = int(m.group(1))

    def fresh(x):
        nonlocal next_id
        def repl(r):
            nonlocal next_id
            next_id += 1
            return f'<{r.group(1)} Id="{next_id - 1}"'
        x = re.sub(r'<(AutomationTarget|ModulationTarget|Pointee) Id="\d+"', repl, x)
        x = re.sub(r'<LomId Value="\d+" />', '<LomId Value="0" />', x)
        x = re.sub(r'\s*<KeyMidi>.*?</KeyMidi>', '', x, flags=re.S)
        return x

    # copies of the devices, reset and renamed
    copies = {}
    for key, tag, owner, name, reset in DEVICES:
        s, e = span(t, find_device(t, tag, owner))
        x = fresh(t[s:e])
        x = re.sub(r'<UserName Value="[^"]*" />', f'<UserName Value="{name}" />', x, count=1)
        x = re.sub(r'<On>(\s*<LomId Value="0" />\s*<Manual Value=")false(")', r'<On>\1true\2', x, count=1)
        for p, v in reset.items():
            x = set_value(x, p, v)
        copies[key] = x

    # the crowd's macros drive them (KeyMidi channel 16 = this rack's macro)
    for n, (_, _, _, moves) in enumerate(MACROS):
        rest = MACROS[n][2]
        for key, p, lo, hi in moves:
            copies[key] = set_value(copies[key], p, round(lo + (hi - lo) * rest / 127, 6))
            copies[key] = map_param(copies[key], p, 16, 8 + n, lo, hi)

    # the DRUMS rack: its chain, and the place before its Limiter
    track = t.index('<EffectiveName Value="DRUMS" />')
    rs, re_ = span(t, t.index('<AudioEffectGroupDevice Id=', track))
    bs, be = span(t, child(t, rs, re_, 'Branches'))
    br = children(t, bs, be)
    if len(br) != 1:
        sys.exit(f'expected one chain in the DRUMS rack, found {len(br)}')
    cs, ce = span(t, br[0])
    dc = child(t, cs, ce, 'DeviceChain')
    dcs, dce = span(t, dc)
    inner = child(t, dcs, dce, 'AudioToAudioDeviceChain') if '<AudioToAudioDeviceChain' in t[dcs:dce] else dcs
    ds, de = span(t, t.index('<Devices>', inner))
    devs = children(t, ds, de)
    last = devs[-1]
    if not t.startswith('<Limiter', last):
        sys.exit('the DRUMS rack chain does not end with a Limiter')
    ids = [int(re.match(r'<\w+ Id="(\d+)"', t[d:]).group(1)) for d in devs]
    ind = t[t.rindex('\n', 0, last) + 1:last]
    block = ''
    for i, (key, tag, *_rest) in enumerate(DEVICES):
        x = re.sub(r'^<(\w+) Id="\d+"', lambda r: f'<{r.group(1)} Id="{max(ids) + 1 + i}"', copies[key])
        block += x + '\n' + ind
    edits = [(last, last, block)]

    # the rack's macros 9-16: names, resting values, crowd CCs; 16 macros shown
    head = t[be:re_]
    def macro_edit(h):
        h = re.sub(r'<NumVisibleMacroControls Value="\d+" />', '<NumVisibleMacroControls Value="16" />', h, count=1)
        for n, (name, mood, rest, _) in enumerate(MACROS):
            k = 8 + n
            h = re.sub(rf'<MacroDisplayNames\.{k} Value="[^"]*" />', f'<MacroDisplayNames.{k} Value="{name}" />', h, count=1)
            h = re.sub(rf'<MacroDefaults\.{k} Value="[^"]*" />', f'<MacroDefaults.{k} Value="{rest}" />', h, count=1)
            ms = h.index(f'<MacroControls.{k}>')
            s, e = span(h, ms)
            mc = h[s:e]
            if '<KeyMidi>' in mc:
                sys.exit(f'macro {k + 1} already has a MIDI mapping')
            mc = re.sub(r'(<Manual Value=")[^"]*(")', rf'\g<1>{rest}\2', mc, count=1)
            mc = map_param(mc, f'MacroControls.{k}', CHANNEL - 1, AXIS_CC[mood])
            h = h[:s] + mc + h[e:]
        if not keep_top:  # the crowd lets go of his macros 1-8
            for k in range(8):
                ms = h.index(f'<MacroControls.{k}>')
                s, e = span(h, ms)
                mc = h[s:e]
                km = re.search(r'\s*<KeyMidi>.*?<Channel Value="(\d+)" />.*?</KeyMidi>', mc, re.S)
                if km and int(km.group(1)) == CHANNEL - 1:
                    mc = mc[:km.start()] + mc[km.end():]
                    mc = re.sub(r'(<MidiControllerRange>\s*<Min Value=")[^"]*(" />\s*<Max Value=")[^"]*(")',
                                r'\g<1>0\g<2>127\3', mc, count=1)
                    h = h[:s] + mc + h[e:]
        return h
    edits.append((be, re_, macro_edit(head)))

    for s, e, new in sorted(edits, reverse=True):
        t = t[:s] + new + t[e:]
    t = re.sub(r'<NextPointeeId Value="\d+" />', f'<NextPointeeId Value="{next_id}" />', t, count=1)
    with open(out, 'wb') as f:
        f.write(gzip.compress(t.encode('utf-8')))
    print('wrote', out)


if __name__ == '__main__':
    main()
