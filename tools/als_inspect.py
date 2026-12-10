#!/usr/bin/env python3
"""Inspect an Ableton Live set (.als) and print what Crowd Control can reach.

    python3 tools/als_inspect.py path/to/set.als [--json out.json]

Reads the gzipped XML directly; Live does not need to be running.
Lists tracks, device chains (racks nested), rack macros and what each macro
drives, external MIDI mappings, clips and sends.
"""
import gzip, json, sys, xml.etree.ElementTree as ET

RACKS = {'AudioEffectGroupDevice', 'InstrumentGroupDevice', 'MidiEffectGroupDevice', 'DrumGroupDevice'}
MACRO_CHANNEL = '16'  # KeyMidi channel Live uses for "mapped to a rack macro"


def val(el, path, default=None):
    x = el.find(path)
    return x.get('Value') if x is not None else default


def load(path):
    with open(path, 'rb') as f:
        data = f.read()
    if data[:2] == b'\x1f\x8b':
        data = gzip.decompress(data)
    return ET.fromstring(data)


def device_name(d):
    user = val(d, 'UserName', '')
    if user:
        return user
    if d.tag == 'PluginDevice':
        for p in ('PluginDesc/VstPluginInfo/PlugName', 'PluginDesc/Vst3PluginInfo/Name', 'PluginDesc/AuPluginInfo/Name'):
            if val(d, p):
                return val(d, p)
    if d.tag.startswith('MxDevice'):
        for e in d.iter():
            v = e.get('Value') or ''
            if v.endswith('.amxd'):
                return v.rsplit(':', 1)[-1].rsplit('#', 1)[-1].rsplit('/', 1)[-1].replace('%20', ' ')
    return d.tag


def device_kind(d):
    if d.tag == 'PluginDevice':
        for k, p in (('VST', 'PluginDesc/VstPluginInfo'), ('VST3', 'PluginDesc/Vst3PluginInfo'), ('AU', 'PluginDesc/AuPluginInfo')):
            if d.find(p) is not None:
                return k
    if d.tag.startswith('MxDevice'):
        return 'M4L'
    if d.tag in RACKS:
        return 'Rack'
    return 'Live'


def param_name(el, parent_of):
    """Best human name for a parameter element that holds a KeyMidi."""
    if el.tag in ('PluginFloatParameter', 'PluginEnumParameter', 'PluginIntParameter'):
        return val(el, 'ParameterName', el.tag)
    if el.tag == 'ParameterValue':  # plugin param wrapper
        p = parent_of.get(el)
        return val(p, 'ParameterName', p.tag) if p is not None else el.tag
    if el.tag == 'Timeable':  # Max for Live parameter
        p = parent_of.get(el)
        return val(p, 'Name', 'param') if p is not None else 'param'
    if el.tag.startswith('MacroControls.'):
        return 'Macro ' + str(int(el.tag.split('.')[1]) + 1)
    return el.tag



class Inspector:
    def __init__(self, root):
        self.root = root
        self.ls = root.find('LiveSet')
        self.parent_of = {c: p for p in root.iter() for c in p}
        self.ext_maps = []  # external MIDI mappings found anywhere

    def macros(self, rack):
        n = int(val(rack, 'NumVisibleMacroControls', '8') or 8)
        out = []
        for i in range(n):
            name = val(rack, f'MacroDisplayNames.{i}', '') or f'Macro {i + 1}'
            mc = rack.find(f'MacroControls.{i}')
            value = float(val(mc, 'Manual', '0')) if mc is not None else 0
            targets = []
            for chain_dev in self.iter_rack_contents(rack):
                for el in chain_dev.iter('KeyMidi'):
                    if el.find('Channel').get('Value') == MACRO_CHANNEL and el.find('NoteOrController').get('Value') == str(i):
                        param = self.parent_of[el]
                        if self.nearest_rack(param) is rack:
                            owner = self.parent_of[param] if param.tag.startswith('MacroControls.') else self.nearest_device(param)
                            label = param_name(param, self.parent_of)
                            if param.tag.startswith('MacroControls.'):
                                label = val(owner, f"MacroDisplayNames.{param.tag.split('.')[1]}", '') or label
                            targets.append(f"{device_name(owner)}: {label}")
            ext = mc.find('KeyMidi') if mc is not None else None
            out.append({'index': i + 1, 'name': name, 'value': round(value, 1), 'targets': sorted(set(targets)),
                        'midi': self.describe_keymidi(ext)})
        return out

    def iter_rack_contents(self, rack):
        for branches in ('Branches',):
            b = rack.find(branches)
            if b is None:
                continue
            for branch in b:
                for dv in branch.iter('Devices'):
                    yield from dv
                # mixer params of chains (volume, sends, chain selector) also mappable
                yield branch

    def nearest_rack(self, el):
        """The rack whose macro a mapped parameter belongs to. A rack's own
        macro knob mapped upward belongs to the rack around it."""
        p = self.parent_of.get(el)
        if el.tag.startswith('MacroControls.') and p is not None:
            p = self.parent_of.get(p)
        while p is not None:
            if p.tag in RACKS:
                return p
            p = self.parent_of.get(p)
        return None

    def nearest_device(self, el):
        p = self.parent_of.get(el)
        while p is not None:
            pp = self.parent_of.get(p)
            if pp is not None and pp.tag == 'Devices':
                return p
            if p.tag.endswith('Branch'):
                return p
            p = pp
        return el

    @staticmethod
    def describe_keymidi(k):
        if k is None or k.find('Channel') is None:
            return None
        ch = k.find('Channel').get('Value')
        if ch == MACRO_CHANNEL:
            return None
        num = k.find('NoteOrController').get('Value')
        kind = 'note' if k.find('IsNote').get('Value') == 'true' else 'CC'
        return f"ch {int(ch) + 1} {kind} {num}"

    def devices(self, devices_el, depth=0):
        out = []
        for d in devices_el:
            item = {'name': device_name(d), 'kind': device_kind(d), 'type': d.tag,
                    'on': val(d, 'On/Manual', 'true') == 'true'}
            if d.tag in RACKS:
                item['macros'] = [m for m in self.macros(d) if m['targets'] or m['midi'] or not m['name'].startswith('Macro ')]
                item['chains'] = []
                br = d.find('Branches')
                for branch in (br if br is not None else []):
                    dv = branch.find('DeviceChain/MidiToAudioDeviceChain/Devices')
                    if dv is None:
                        dv = branch.find('DeviceChain/AudioToAudioDeviceChain/Devices')
                    if dv is None:
                        dv = branch.find('DeviceChain/MidiToMidiDeviceChain/Devices')
                    if dv is None:
                        dv = next(branch.iter('Devices'), None)
                    item['chains'].append({'name': val(branch, 'Name', '') or val(branch, 'Name/EffectiveName', ''),
                                           'devices': self.devices(dv, depth + 1) if dv is not None else []})
            out.append(item)
        return out

    def track(self, t):
        info = {'type': t.tag.replace('Track', ''), 'name': val(t, 'Name/EffectiveName'), 'id': t.get('Id'),
                'group': t.find('TrackGroupId').get('Value')}
        dc = t.find('DeviceChain')
        info['devices'] = self.devices(dc.find('DeviceChain/Devices'))
        slots = dc.find('MainSequencer/ClipSlotList')
        clips = []
        for s in (slots if slots is not None else []):
            c = s.find('ClipSlot/Value/MidiClip')
            if c is None:
                c = s.find('ClipSlot/Value/AudioClip')
            clips.append(val(c, 'Name', '') or '(clip)' if c is not None else None)
        info['session_clips'] = clips
        arr = dc.find('MainSequencer/Sample/ArrangerAutomation/Events')
        if arr is None:
            arr = dc.find('MainSequencer/ClipTimeable/ArrangerAutomation/Events')
        info['arrangement_clips'] = len(arr) if arr is not None else 0
        sends = []
        for s in dc.findall('Mixer/Sends/TrackSendHolder'):
            sends.append(round(float(val(s, 'Send/Manual', '0')), 3))
        info['sends'] = sends
        info['input'] = val(dc, 'AudioInputRouting/UpperDisplayString') if t.tag == 'AudioTrack' else val(dc, 'MidiInputRouting/UpperDisplayString')
        info['output'] = val(dc, 'AudioOutputRouting/UpperDisplayString')
        return info

    def external_mappings(self):
        out = []
        for k in self.root.iter('KeyMidi'):
            d = self.describe_keymidi(k)
            if not d:
                continue
            param = self.parent_of[k]
            dev = self.nearest_device(param)
            trk = param
            while trk is not None and not trk.tag.endswith('Track'):
                trk = self.parent_of.get(trk)
            out.append({'midi': d, 'track': val(trk, 'Name/EffectiveName', 'Main') if trk is not None else '?',
                        'device': device_name(dev), 'param': param_name(param, self.parent_of)})
        return out

    def report(self):
        tracks = [self.track(t) for t in self.ls.find('Tracks')]
        return {
            'live_version': self.root.get('Creator'),
            'tempo': val(self.ls, 'MainTrack/DeviceChain/Mixer/Tempo/Manual'),
            'scenes': [val(s, 'Name', '') for s in self.ls.find('Scenes')],
            'tracks': tracks,
            'main': self.devices(self.ls.find('MainTrack/DeviceChain/DeviceChain/Devices')),
            'midi_mappings': self.external_mappings(),
        }


def print_devices(devs, indent):
    for d in devs:
        flag = '' if d['on'] else ' (off)'
        print(f"{indent}- {d['name']} [{d['kind']}]{flag}")
        for m in d.get('macros', []):
            tgt = '; '.join(m['targets']) or 'unmapped'
            midi = f"  <- {m['midi']}" if m['midi'] else ''
            print(f"{indent}    M{m['index']} {m['name']} = {m['value']}{midi}: {tgt}")
        for ch in d.get('chains', []):
            if len(d['chains']) > 1 or ch['name']:
                print(f"{indent}    chain '{ch['name']}':")
                print_devices(ch['devices'], indent + '      ')
            else:
                print_devices(ch['devices'], indent + '    ')


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    rep = Inspector(load(sys.argv[1])).report()
    if '--json' in sys.argv:
        with open(sys.argv[sys.argv.index('--json') + 1], 'w') as f:
            json.dump(rep, f, indent=1)
    print(f"{rep['live_version']} · tempo {rep['tempo']} · {len(rep['scenes'])} scenes")
    for t in rep['tracks']:
        clips = [c for c in t['session_clips'] if c]
        print(f"\n## {t['type']} {t['name']}  (in: {t['input']}, out: {t['output']}, "
              f"session clips: {len(clips)}, arrangement clips: {t['arrangement_clips']}, sends: {t['sends']})")
        if clips:
            print('   clips: ' + ', '.join(clips[:12]) + (' …' if len(clips) > 12 else ''))
        print_devices(t['devices'], '  ')
    print('\n## Main')
    print_devices(rep['main'], '  ')
    print(f"\n## External MIDI mappings ({len(rep['midi_mappings'])})")
    by_ch = {}
    for m in rep['midi_mappings']:
        ch, kind, num = m['midi'].split(' ')[1], m['midi'].split(' ')[2], int(m['midi'].split(' ')[3])
        by_ch.setdefault((int(ch), kind), set()).add(num)
    for (ch, kind), nums in sorted(by_ch.items()):
        print(f"  ch {ch} {kind}: {sorted(nums)}")
    free = [ch for ch in range(1, 17) if not any(c == ch for c, _ in by_ch)]
    print(f"  channels with no mappings: {free}")
    if '--all-mappings' in sys.argv:
        for m in rep['midi_mappings']:
            print(f"  {m['midi']}: {m['track']} / {m['device']} / {m['param']}")


if __name__ == '__main__':
    main()
