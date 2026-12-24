#!/usr/bin/env python3
"""Build devices/PolyWrite.amxd: a tiny Max MIDI effect that lets the bridge
write notes into Polymath's note grids while the set plays.

    python3 tools/build_polywrite.py        # writes devices/PolyWrite.amxd
                                            # and copies it to User Library/Crowd Control

How it works. Inside Polymath, each sequencer's note grid listens on a named
Max channel, "<n>I_to_note_grid" ... "<n>IV_to_note_grid", where <n> is a
3-digit number Live gives each Polymath when it loads (seen in the set:
064 BASS, 068 LEAD, 075 CINE). Push pads write into the grid this way, with
"setcell <column> <row> <0|1>". Max channels are shared by every device in
Live, so this device can send on them too.

It listens for OSC on UDP 9120 (localhost):
    /to <channel>          pick the channel to write to
    /msg <message ...>     send one message there (setcell 16 1 1, clear, ...)
    /listen <channel>      report what is said on a channel ...
and sends what it hears back as OSC /heard <values> to UDP 9121.
MIDI passes straight through, so it can sit on any MIDI track.
"""
import json, os, shutil, struct

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'devices', 'PolyWrite.amxd')
# every Crowd Control device goes in this one folder, so it shows in Live's browser
LIBRARY = os.path.expanduser('~/Music/Ableton/User Library/Crowd Control/PolyWrite.amxd')

BOXES = [  # id, text, inlets, outlets, x, y
    ('midiin', 'midiin', 1, 1, 20, 20),
    ('midiout', 'midiout', 1, 0, 20, 60),
    ('udp', 'udpreceive 9120', 1, 1, 140, 20),
    ('route', 'route /to /msg /listen', 1, 4, 140, 60),
    ('pre_send', 'prepend send', 1, 1, 140, 100),
    ('forward', 'forward', 1, 0, 140, 140),
    ('pre_set', 'prepend set', 1, 1, 300, 100),
    ('receive', 'receive', 1, 1, 300, 140),
    ('pre_heard', 'prepend /heard', 1, 1, 300, 180),
    ('udpsend', 'udpsend 127.0.0.1 9121', 1, 0, 300, 220),
]
LINES = [('midiin', 0, 'midiout', 0), ('udp', 0, 'route', 0),
         ('route', 0, 'pre_send', 0), ('pre_send', 0, 'forward', 0), ('route', 1, 'forward', 0),
         ('route', 2, 'pre_set', 0), ('pre_set', 0, 'receive', 0),
         ('receive', 0, 'pre_heard', 0), ('pre_heard', 0, 'udpsend', 0)]


def patcher():
    boxes = [{'box': {'id': i, 'maxclass': 'newobj', 'text': t, 'numinlets': ni, 'numoutlets': no,
                      'outlettype': [''] * no, 'patching_rect': [x, y, 9 + 6.5 * len(t), 22]}}
             for i, t, ni, no, x, y in BOXES]
    boxes.append({'box': {'id': 'note', 'maxclass': 'live.comment', 'numinlets': 1, 'numoutlets': 0,
                          'patching_rect': [20, 260, 420, 18],
                          'text': 'Crowd Control: writes Polymath note grids (OSC in 9120, out 9121)'}})
    lines = [{'patchline': {'source': [a, ao], 'destination': [b, bi]}} for a, ao, b, bi in LINES]
    return {'patcher': {'fileversion': 1,
                        'appversion': {'major': 8, 'minor': 6, 'revision': 0, 'architecture': 'x64', 'modernui': 1},
                        'classnamespace': 'box', 'rect': [100, 100, 520, 320], 'openinpresentation': 0,
                        'title': 'PolyWrite', 'boxes': boxes, 'lines': lines}}


def main():
    body = json.dumps(patcher(), indent=1).encode() + b'\n\0'
    data = (b'ampf' + struct.pack('<I', 4) + b'mmmm' + b'meta' + struct.pack('<II', 4, 0)
            + b'ptch' + struct.pack('<I', len(body)) + body)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'wb').write(data)
    shutil.copy(OUT, LIBRARY)
    print('wrote', os.path.normpath(OUT), 'and', LIBRARY)


if __name__ == '__main__':
    main()
