#!/usr/bin/env python3
"""Build devices/Crowd FX Synth.adg: the crowd's effects for one track, as a
rack of its own (his ask 2026-12-23: "put your crowd control effects on each of
the tracks so they can all be controlled individually").

    python3 tools/build_crowdfx.py "<his set>.als"   # reads the set, never writes it

The devices are copies of the ones in his set: the Crowd FX rack of SAWWAVE
(his sound), with the tremolo pump of the DRUMS rack in place of the Glue
Compressor, because a sidechain is lost when a rack is dragged to a track.
Light on the CPU: every effect with a macro of its own is switched OFF while
that macro is at 0 (the macro turns its Device On from 1 up).
Macros: 1 Colour Filter, 2 Energy Calm, 3 Energy Push, 4 Texture Grit,
5 Texture Smooth, 6 Complexity Motion, 7 Space Echo.
"""
import copy, gzip, os, shutil, subprocess, sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'devices', 'Crowd FX Synth.adg')
LIBRARY = os.path.expanduser('~/Music/Ableton/User Library/Crowd Control/Crowd FX Synth.adg')
SHELL = os.path.expanduser('~/Music/Ableton/User Library/Presets/Audio Effects/Audio Effect Rack/Crowd FX.adg')
NAMES = ['Colour Filter', 'Energy Calm', 'Energy Push', 'Texture Grit', 'Texture Smooth', 'Complexity Motion', 'Space Echo']
# device, from the rack on, the macro that switches it on (None = always on)
CHAIN = [('AutoFilter2', 'SAWWAVE', None), ('Roar', 'SAWWAVE', 4), ('Chorus2', 'SAWWAVE', 2), ('AutoPan2', 'DRUMS', 3), ('Eq8', 'SAWWAVE', 5), ('Echo', 'SAWWAVE', 7)]


def racks(root):
    out = {}
    for t in root.iter():
        if t.tag not in ('MidiTrack', 'GroupTrack'):
            continue
        for d in t.iter('AudioEffectGroupDevice'):
            if d.find('UserName').get('Value') == 'Crowd FX':
                out.setdefault(t.find('Name/EffectiveName').get('Value'), d)
    return out


def key(macro):
    k = ET.Element('KeyMidi')
    for tag, v in (('PersistentKeyString', ''), ('IsNote', 'false'), ('Channel', '16'), ('NoteOrController', str(macro - 1)), ('LowerRangeNote', '-1'), ('UpperRangeNote', '-1'), ('ControllerMapMode', '0')):
        ET.SubElement(k, tag, {'Value': v})
    return k


def device(rack, tag, macro):
    d = copy.deepcopy(next(rack.iter(tag)))
    d.set('Id', '0')
    for p in d.iter():
        k = p.find('KeyMidi')
        if k is not None and tag == 'AutoPan2':
            k.find('NoteOrController').set('Value', '2')  # the drums have the pump on 4
    if macro:
        on = d.find('On')
        old = on.find('KeyMidi')
        if old is not None:
            on.remove(old)
        on.insert(1, key(macro))
        on.find('Manual').set('Value', 'false')
        on.find('MidiCCOnOffThresholds/Min').set('Value', '1')
        on.find('MidiCCOnOffThresholds/Max').set('Value', '127')
    # a preset carries no ids of the set it came from
    for x in d.iter():
        if x is not d and x.tag in ('AutomationTarget', 'ModulationTarget', 'Pointee') and x.get('Id'):
            x.set('Id', '0')
    # at rest: every macro but the filter's at 0
    for p in d.iter():
        k = p.find('KeyMidi')
        if k is None or p.tag == 'On' or p.find('MidiControllerRange') is None:
            continue
        r = p.find('MidiControllerRange')
        lo, hi = float(r.find('Min').get('Value')), float(r.find('Max').get('Value'))
        p.find('Manual').set('Value', repr((lo + hi) / 2 if k.find('NoteOrController').get('Value') == '0' else lo).removesuffix('.0'))
    return d


def main():
    root = ET.fromstring(gzip.open(sys.argv[1]).read())
    have = racks(root)
    doc = ET.fromstring(gzip.open(SHELL).read())
    for a in ('MajorVersion', 'MinorVersion', 'SchemaChangeCount', 'Creator', 'Revision'):
        doc.set(a, root.get(a))
    rack = next(doc.iter('AudioEffectGroupDevice'))
    rack.find('UserName').set('Value', 'Crowd FX')
    for i in range(16):
        rack.find(f'MacroDisplayNames.{i}').set('Value', NAMES[i] if i < len(NAMES) else f'Macro {i + 1}')
        rack.find(f'MacroControls.{i}/Manual').set('Value', '64' if i == 0 else '0')
    presets = next(p for p in doc.iter('DevicePresets') if len(p) > 1)
    wrap = copy.deepcopy(presets[0])
    for x in list(presets):
        presets.remove(x)
    for i, (tag, src, macro) in enumerate(CHAIN):
        w = copy.deepcopy(wrap)
        w.set('Id', str(i))
        box = w.find('Device')
        for x in list(box):
            box.remove(x)
        d = device(have[src], tag, macro)
        box.append(d)
        ref = w.find('PresetRef')
        for x in list(ref):
            ref.remove(x)
        for x in d.findall('LastPresetRef/Value/AbletonDefaultPresetRef'):
            x = copy.deepcopy(x)
            x.set('Id', '0')
            ref.append(x)
        presets.append(w)
    data = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(doc, encoding='unicode').encode('utf-8') + b'\n'
    ET.fromstring(data)  # it must read back
    # packed as Live packs it: no file name in the header, and Live's Finder
    # type, or Live's browser does not list it (2026-12-23)
    with open(OUT, 'wb') as raw, gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as f:
        f.write(data)
    if os.path.exists(LIBRARY):
        os.remove(LIBRARY)  # a new file: Live's browser reads the folder again
    shutil.copy(OUT, LIBRARY)
    info = subprocess.run(['xattr', '-px', 'com.apple.FinderInfo', SHELL], capture_output=True, text=True).stdout
    if info:
        subprocess.run(['xattr', '-wx', 'com.apple.FinderInfo', ''.join(info.split()), LIBRARY], check=True)
    print('wrote', os.path.normpath(OUT), 'and', LIBRARY)


if __name__ == '__main__':
    main()
