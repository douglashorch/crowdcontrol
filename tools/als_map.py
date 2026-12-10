#!/usr/bin/env python3
"""Write Crowd Control's MIDI mappings into a copy of an Ableton Live set.

    python3 tools/als_map.py input.als sets/flowmaster-mapping.json output.als

The spec names, for each CC, what to map and over what range:
  {"cc", "track", "macro", "min", "max"}  a macro of the track's first rack
  {"cc", "track", "param", ...}           a Max for Live device parameter
                                          found anywhere in the track (it must
                                          be the only one with that name);
                                          "min"/"max" set a float's CC range,
                                          "steps" checks a list's size
The set is edited as text, inserting only Live's own <KeyMidi> block and the
min/max, so everything else in the file stays byte for byte identical.
Refuses to overwrite anything that already has a MIDI mapping.
"""
import gzip, json, re, sys, xml.etree.ElementTree as ET

RACKS = {'AudioEffectGroupDevice', 'InstrumentGroupDevice', 'MidiEffectGroupDevice', 'DrumGroupDevice'}


def read_als(path):
    with open(path, 'rb') as f:
        data = f.read()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def find_tracks(tracks, track_name):
    return [t for t in tracks if t.find('Name/EffectiveName').get('Value') == track_name]


def find_rack(tracks, track_name):
    hits = []
    for t in find_tracks(tracks, track_name):
        devices = t.find('DeviceChain/DeviceChain/Devices')
        if devices is not None and len(devices) and devices[0].tag in RACKS:
            hits.append(devices[0])
    if len(hits) != 1:
        raise SystemExit(f'Expected one track named {track_name!r} starting with a rack, found {len(hits)}')
    return hits[0]


def key_midi(ind, channel, cc):
    return (f'\n{ind}<KeyMidi>'
            f'\n{ind}\t<PersistentKeyString Value="" />'
            f'\n{ind}\t<IsNote Value="false" />'
            f'\n{ind}\t<Channel Value="{channel - 1}" />'
            f'\n{ind}\t<NoteOrController Value="{int(cc)}" />'
            f'\n{ind}\t<LowerRangeNote Value="-1" />'
            f'\n{ind}\t<UpperRangeNote Value="-1" />'
            f'\n{ind}\t<ControllerMapMode Value="0" />'
            f'\n{ind}</KeyMidi>')


def insert_mapping(text, anchor, open_tag, close_tag, channel, m, what):
    """Add <KeyMidi> after the LomId line of the element around `anchor`,
    and set its MidiControllerRange when the spec gives min/max."""
    start = text.rindex(open_tag, 0, anchor)
    end = text.index(close_tag, anchor)
    block = text[start:end]
    if '<KeyMidi>' in block:
        raise SystemExit(f'{what} already has a MIDI mapping; unmap it in Live first')
    lom = re.search(r'\n(\t+)<LomId Value="[^"]*" />', block)
    new = block[:lom.end()] + key_midi(lom.group(1), channel, m['cc']) + block[lom.end():]
    if 'min' in m:
        new, n = re.subn(r'(<MidiControllerRange>\s*<Min Value=")[^"]*(" />\s*<Max Value=")[^"]*(" />)',
                         lambda g: f"{g.group(1)}{m['min']}{g.group(2)}{m['max']}{g.group(3)}", new, count=1)
        if n != 1:
            raise SystemExit(f'{what}: no MidiControllerRange found')
    return start, end, new


def map_param(text, tracks, m, channel):
    hits = []
    for t in find_tracks(tracks, m['track']):
        for p in t.iter():
            if p.tag.startswith('MxD') and p.tag.endswith('Parameter') and p.find('Name') is not None \
                    and p.find('Name').get('Value') == m['param']:
                hits.append(p)
    what = f"{m['track']} / {m['param']}"
    if len(hits) != 1:
        raise SystemExit(f'Expected one parameter {what}, found {len(hits)}')
    p = hits[0]
    lo, hi = float(p.find('MinValue').get('Value')), float(p.find('MaxValue').get('Value'))
    if 'steps' in m and hi - lo + 1 != m['steps']:
        raise SystemExit(f"{what} has {hi - lo + 1:g} steps, the spec says {m['steps']}")
    if 'min' in m and not (lo <= m['min'] < m['max'] <= hi):
        raise SystemExit(f"{what}: range {m['min']}-{m['max']} is outside {lo:g}-{hi:g}")
    target_id = p.find('Timeable/AutomationTarget').get('Id')
    anchor = text.index(f'<AutomationTarget Id="{target_id}">')
    edit = insert_mapping(text, anchor, '<Timeable>', '</Timeable>', channel, m, what)
    rng = f"{m['min']}-{m['max']}" if 'min' in m else f"{hi - lo + 1:g} steps"
    print(f"ch {channel} CC {m['cc']:>3} -> {what} ({rng})")
    return edit


def map_macro(text, tracks, m, channel):
    rack = find_rack(tracks, m['track'])
    idx = int(m['macro']) - 1
    mc = rack.find(f'MacroControls.{idx}')
    target_id = mc.find('AutomationTarget').get('Id')
    anchor = text.index(f'<AutomationTarget Id="{target_id}">')
    what = f"{m['track']} macro {m['macro']}"
    edit = insert_mapping(text, anchor, f'<MacroControls.{idx}>', f'</MacroControls.{idx}>', channel, m, what)
    name = rack.find(f'MacroDisplayNames.{idx}').get('Value')
    print(f"ch {channel} CC {m['cc']:>3} -> {m['track']} / M{m['macro']} {name} ({m['min']}-{m['max']})")
    return edit


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    src, spec_path, dst = sys.argv[1:]
    spec = json.load(open(spec_path))
    channel = int(spec['channel'])  # 1-16 as musicians count
    raw = read_als(src)
    text = raw.decode('utf-8')
    tracks = ET.fromstring(raw).find('LiveSet/Tracks')

    edits = [(map_param if 'param' in m else map_macro)(text, tracks, m, channel) for m in spec['mappings']]
    edits.sort()
    for (s1, e1, _), (s2, _, _) in zip(edits, edits[1:]):
        if s2 < e1:
            raise SystemExit('Two mappings target the same control')
    out = []
    pos = 0
    for s, e, new in edits:
        out.append(text[pos:s])
        out.append(new)
        pos = e
    out.append(text[pos:])
    result = ''.join(out).encode('utf-8')
    ET.fromstring(result)  # must still be well-formed
    with gzip.open(dst, 'wb') as f:
        f.write(result)
    print(f'Wrote {len(edits)} mappings to {dst}')


if __name__ == '__main__':
    main()
