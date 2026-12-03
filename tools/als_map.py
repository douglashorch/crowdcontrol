#!/usr/bin/env python3
"""Write Crowd Control's MIDI mappings into a copy of an Ableton Live set.

    python3 tools/als_map.py input.als sets/flowmaster-mapping.json output.als

The spec names, for each axis CC, which rack macros to map and over what
range. Every mapping lands on the first rack of the named track. The set is
edited as text, inserting only Live's own <KeyMidi> block and the macro's
min/max, so everything else in the file stays byte for byte identical.
Refuses to overwrite a macro that already has a hardware mapping.
"""
import gzip, json, re, sys, xml.etree.ElementTree as ET

RACKS = {'AudioEffectGroupDevice', 'InstrumentGroupDevice', 'MidiEffectGroupDevice', 'DrumGroupDevice'}


def read_als(path):
    with open(path, 'rb') as f:
        data = f.read()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def find_rack(tracks, track_name):
    hits = []
    for t in tracks:
        if t.find('Name/EffectiveName').get('Value') != track_name:
            continue
        devices = t.find('DeviceChain/DeviceChain/Devices')
        if devices is not None and len(devices) and devices[0].tag in RACKS:
            hits.append(devices[0])
    if len(hits) != 1:
        raise SystemExit(f'Expected one track named {track_name!r} starting with a rack, found {len(hits)}')
    return hits[0]


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    src, spec_path, dst = sys.argv[1:]
    spec = json.load(open(spec_path))
    channel = int(spec['channel'])  # 1-16 as musicians count
    raw = read_als(src)
    text = raw.decode('utf-8')
    tracks = ET.fromstring(raw).find('LiveSet/Tracks')

    edits = []  # (start, end, replacement) in text
    for m in spec['mappings']:
        rack = find_rack(tracks, m['track'])
        idx = int(m['macro']) - 1
        mc = rack.find(f'MacroControls.{idx}')
        target_id = mc.find('AutomationTarget').get('Id')
        anchor = text.index(f'<AutomationTarget Id="{target_id}">')
        start = text.rindex(f'<MacroControls.{idx}>', 0, anchor)
        end = text.index(f'</MacroControls.{idx}>', anchor)
        block = text[start:end]
        if '<KeyMidi>' in block:
            raise SystemExit(f"{m['track']} macro {m['macro']} already has a MIDI mapping; unmap it in Live first")
        # Indentation: copy the LomId line's.
        lom = re.search(r'\n(\t+)<LomId Value="[^"]*" />', block)
        ind = lom.group(1)
        keymidi = (f'\n{ind}<KeyMidi>'
                   f'\n{ind}\t<PersistentKeyString Value="" />'
                   f'\n{ind}\t<IsNote Value="false" />'
                   f'\n{ind}\t<Channel Value="{channel - 1}" />'
                   f'\n{ind}\t<NoteOrController Value="{int(m["cc"])}" />'
                   f'\n{ind}\t<LowerRangeNote Value="-1" />'
                   f'\n{ind}\t<UpperRangeNote Value="-1" />'
                   f'\n{ind}\t<ControllerMapMode Value="0" />'
                   f'\n{ind}</KeyMidi>')
        new = block[:lom.end()] + keymidi + block[lom.end():]
        new, n = re.subn(r'(<MidiControllerRange>\s*<Min Value=")[^"]*(" />\s*<Max Value=")[^"]*(" />)',
                         lambda g: f"{g.group(1)}{m['min']}{g.group(2)}{m['max']}{g.group(3)}", new, count=1)
        if n != 1:
            raise SystemExit(f"{m['track']} macro {m['macro']}: no MidiControllerRange found")
        name = rack.find(f'MacroDisplayNames.{idx}').get('Value')
        edits.append((start, end, new))
        print(f"ch {channel} CC {m['cc']:>3} -> {m['track']} / M{m['macro']} {name} ({m['min']}-{m['max']})")

    edits.sort()
    for (s1, e1, _), (s2, _, _) in zip(edits, edits[1:]):
        if s2 < e1:
            raise SystemExit('Two mappings target the same macro')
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
