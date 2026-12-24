#!/usr/bin/env python3
"""Build devices/Crowd Control Host.amxd: one device that runs Crowd Control
from inside Live. Put it on any track (it is an audio effect that passes the
sound through untouched; the master track is a good home).

    python3 tools/build_host.py               # writes devices/Crowd Control Host.amxd
                                              # and copies it to User Library/Crowd Control
    python3 tools/build_host.py --repo PATH   # the repo is somewhere else on the Mac

The face:
- On: starts the bridge (votes in, the conductor's drums and melodies out to
  Live) and, in Local mode, the phone page server. Off, Live's own switch on
  the device (top left of its title bar), deleting the device
  or closing the set stops them. Saved with the set: a set saved On starts
  Crowd Control when it opens.
- Online | Local: Online = the phones use shapethemusic.vercel.app (needs
  .crowd-key in the repo). Local = the phones use this laptop on the same wifi.
- Lamps: Bridge (running), Votes (talking to the vote server), Relay (the
  laptop's phone server, Local only).
- Conductor: starts / stops the conductor that plays the drums and melodies.
- Eight knobs, also the device's first page on Push (shared/crowdknobs.js):
  Crowd (the most the crowd can move any mood), Reaction (taps to push a mood
  all the way), Fade (how long a push takes to drift back), and one limit per
  mood: Colour, Energy, Complexity, Space, Texture. They set how much of the
  crowd's push gets through; they map to nothing in Live, so they lock nothing.
- The bar beside each mood: where the crowd has it now, from the middle.

The work happens in devices/host/crowd-host.js (node.script, Max's Node),
which starts the services on the Mac's own Node: see that file.
"""
import json, os, shutil, struct, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = 'Crowd Control Host'
OUT = os.path.join(HERE, '..', 'devices', f'{NAME}.amxd')
KNOBS = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    f"import {{ KNOBS }} from '{os.path.abspath(os.path.join(HERE, '..', 'shared', 'crowdknobs.js'))}'; console.log(JSON.stringify(KNOBS));"], text=True))
LEFT = 262  # the status block; the knobs stand right of it
COL = 58
WIDTH = LEFT + COL * len(KNOBS) + 6
LIBRARY = os.path.expanduser(f'~/Music/Ableton/User Library/Crowd Control/{NAME}.amxd')

boxes, lines, params = [], [], {}


def box(id, text=None, maxclass='newobj', ni=1, no=1, rect=(0, 0, 100, 22), prect=None, **kw):
    b = {'id': id, 'maxclass': maxclass, 'numinlets': ni, 'numoutlets': no, 'outlettype': [''] * no,
         'patching_rect': list(rect)}
    if text is not None:
        b['text'] = text
    if prect:
        b.update(presentation=1, presentation_rect=list(prect))
    b.update(kw)
    boxes.append({'box': b})
    return id


def obj(id, text, ni, no, x, y):
    return box(id, text, ni=ni, no=no, rect=(x, y, 9 + 6.5 * len(text), 22))


def msg(id, text, x, y):
    return box(id, text, maxclass='message', ni=2, no=1, rect=(x, y, 9 + 6.5 * len(text), 22))


def wire(a, ao, b, bi=0):
    lines.append({'patchline': {'source': [a, ao], 'destination': [b, bi]}})


def param(id, maxclass, long, short, rect, prect, valueof, ni=1, no=2, **kw):
    v = {'parameter_longname': long, 'parameter_shortname': short, 'parameter_modmode': 0, **valueof}
    box(id, maxclass=maxclass, ni=ni, no=no, rect=rect, prect=prect, parameter_enable=1, varname=id,
        saved_attribute_attributes={'valueof': v}, **kw)
    params[id] = [long, short, 0]


def text(id, s, prect, size=10.0, **kw):
    box(id, maxclass='comment', ni=1, no=0, rect=(700, 20 + 24 * len(boxes), 200, 18), prect=prect,
        text=s, fontsize=size, **kw)


def lamp(id, prect):
    box(id, maxclass='led', ni=1, no=1, rect=(700, 20 + 24 * len(boxes), 18, 18), prect=prect,
        ignoreclick=1, oncolor=[0.36, 0.85, 0.42, 1.0], offcolor=[0.25, 0.25, 0.25, 1.0])


def build(script):
    # --- sound passes straight through ---
    box('plugin', 'plugin~ 2', ni=2, no=2, rect=(20, 20, 70, 22), outlettype=['signal', 'signal'])
    box('plugout', 'plugout~ 2', ni=2, no=0, rect=(20, 70, 70, 22))
    wire('plugin', 0, 'plugout', 0)
    wire('plugin', 1, 'plugout', 1)

    # --- the face ---
    param('power', 'live.text', 'Crowd Control On', 'On', (20, 140, 44, 20), (4, 4, 44, 20),
          {'parameter_type': 2, 'parameter_enum': ['Off', 'On'], 'parameter_mmax': 1,
           'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Starts Crowd Control: the bridge (votes in, drums and melodies out) and, in Local mode, the phone page server.'},
          text='Off', texton='On', mode=1)
    param('mode', 'live.tab', 'Vote Server', 'Server', (80, 140, 100, 20), (52, 4, 100, 20),
          {'parameter_type': 2, 'parameter_enum': ['Online', 'Local'], 'parameter_mmax': 1,
           'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Online: phones use shapethemusic.vercel.app. Local: phones use this laptop on the same wifi.'},
          no=3, num_lines_patching=1, num_lines_presentation=1)
    param('conductor', 'live.text', 'Conductor', 'Conductor', (200, 140, 64, 20), (156, 4, 64, 20),
          {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1,
           'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Starts or stops the conductor that plays the drums and melodies.'},
          text='Conductor', texton='Conductor', mode=1)
    text('status', 'off', (4, 28, 252, 20), 10.0)
    lamp('lamp_bridge', (6, 53, 12, 12))
    text('l_bridge', 'Bridge', (20, 50, 44, 18))
    lamp('lamp_online', (66, 53, 12, 12))
    text('l_online', 'Votes', (80, 50, 40, 18))
    lamp('lamp_relay', (122, 53, 12, 12))
    text('l_relay', 'Relay (Local)', (136, 50, 80, 18))
    text('section', '-', (4, 72, 250, 18))
    text('log', '', (4, 94, 250, 44), 8.5, linecount=3)

    # --- the eight knobs, in KNOBS order; beside a mood: where the crowd is ---
    for i, k in enumerate(KNOBS):
        x = LEFT + COL * i
        v = ({'parameter_type': 2, 'parameter_enum': k['steps'], 'parameter_mmax': len(k['steps']) - 1,
              'parameter_initial': [float(k['start'])]} if 'steps' in k else
             {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 100, 'parameter_unitstyle': 5,
              'parameter_initial': [100.0]})
        param(f'k_{k["id"]}', 'live.dial', k['name'], k['name'], (20 + 100 * i, 500, 48, 48), (x, 40, 48, 48),
              {**v, 'parameter_initial_enable': 1, 'parameter_info': k['about']})
        if k.get('mood'):
            box(f'bar_{k["id"]}', maxclass='multislider', ni=1, no=2, rect=(70 + 100 * i, 500, 8, 60), prect=(x + 48, 34, 7, 62),
                size=1, setminmax=[-100.0, 100.0], settype=0, signed=1, setstyle=1, orientation=1, ignoreclick=1,
                slidercolor=[0.36, 0.85, 0.42, 1.0], candicane2=[0.36, 0.85, 0.42, 1.0])

    # --- the script ---
    box('node', f'node.script "{script}" @autostart 1 @watch 0', ni=1, no=2, rect=(20, 260, 480, 22))
    obj('route', 'route ready status log lamp axes running section knob', 1, 9, 20, 300)
    wire('node', 0, 'route')
    # ready: send every knob again (right to left: mode, the eight knobs, conductor, then power)
    obj('t_ready', 't b b b b b', 1, 5, 20, 340)
    # Live's own device switch, kept in `i` and sent before the knobs
    obj('dev_state', 'i 1', 2, 1, 560, 300)
    obj('p_device', 'prepend device', 1, 1, 560, 340)
    wire('t_ready', 4, 'dev_state')
    wire('dev_state', 0, 'p_device')
    wire('p_device', 0, 'node')
    wire('route', 0, 't_ready')
    wire('t_ready', 3, 'mode')
    for k in KNOBS:
        wire('t_ready', 2, f'k_{k["id"]}')
    wire('t_ready', 1, 'conductor')
    wire('t_ready', 0, 'power')
    for i, id in enumerate(('power', 'mode', 'conductor')):
        obj(f'p_{id}', f'prepend {id}', 1, 1, 20 + 110 * i, 220)
        wire(id, 0, f'p_{id}')
        wire(f'p_{id}', 0, 'node')
    # the knobs: out to the script; back from it (turned on the iPad) without sending again
    ids = [k['id'] for k in KNOBS]
    obj('route_knob', 'route ' + ' '.join(ids), 1, len(ids) + 1, 640, 420)
    wire('route', 7, 'route_knob')
    for i, id in enumerate(ids):
        obj(f'p_{id}', f'prepend knob {id}', 1, 1, 20 + 130 * i, 580)
        wire(f'k_{id}', 0, f'p_{id}')
        wire(f'p_{id}', 0, 'node')
        obj(f'set_{id}', 'prepend set', 1, 1, 20 + 130 * i, 460)
        wire('route_knob', i, f'set_{id}')
        wire(f'set_{id}', 0, f'k_{id}')
    # status / log / section lines
    for i, id in ((1, 'status'), (2, 'log'), (6, 'section')):
        obj(f'set_{id}', 'prepend set', 1, 1, 20 + 100 * i, 380)
        wire('route', i, f'set_{id}')
        wire(f'set_{id}', 0, id)
    # lamps
    obj('route_lamp', 'route bridge online relay', 1, 4, 320, 420)
    wire('route', 3, 'route_lamp')
    wire('route_lamp', 0, 'lamp_bridge')
    wire('route_lamp', 1, 'lamp_online')
    wire('route_lamp', 2, 'lamp_relay')
    # the crowd's place in each mood
    moods = [k['id'] for k in KNOBS if k.get('mood')]
    obj('un_axes', 'unpack ' + ' '.join(['0'] * len(moods)), 1, len(moods), 340, 450)
    wire('route', 4, 'un_axes')
    for i, id in enumerate(moods):
        wire('un_axes', i, f'bar_{id}')
    # the conductor started or stopped elsewhere (panel, iPad): show it without sending it back
    obj('set_running', 'prepend set', 1, 1, 520, 420)
    wire('route', 5, 'set_running')
    wire('set_running', 0, 'conductor')
    # Live's own switch on the device: 1 / 0
    obj('thisdev', 'live.thisdevice', 1, 3, 560, 260)
    wire('thisdev', 1, 'dev_state')


def patcher(script):
    build(script)
    return {'patcher': {
        'fileversion': 1,
        'appversion': {'major': 9, 'minor': 1, 'revision': 5, 'architecture': 'x64', 'modernui': 1},
        'classnamespace': 'box', 'rect': [80, 80, 1000, 600], 'openinpresentation': 1,
        'devicewidth': float(WIDTH),
        'title': NAME, 'boxes': boxes, 'lines': lines,
        'parameters': {**params, 'parameterbanks': {'0': {'index': 0, 'name': 'Crowd', 'parameters': [k['name'] for k in KNOBS]}}, 'inherited_shortname': 1},
    }}


def main():
    repo = os.path.normpath(os.path.join(HERE, '..'))
    if '--repo' in sys.argv:
        repo = os.path.expanduser(sys.argv[sys.argv.index('--repo') + 1])
    script = os.path.join(repo, 'devices', 'host', 'crowd-host.js')
    body = json.dumps(patcher(script), indent=1).encode() + b'\n\0'
    # 'aaaa' = audio effect: it can go on any track, including the master
    data = (b'ampf' + struct.pack('<I', 4) + b'aaaa' + b'meta' + struct.pack('<II', 4, 0)
            + b'ptch' + struct.pack('<I', len(body)) + body)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'wb').write(data)
    print('wrote', os.path.normpath(OUT), '(script:', script + ')')
    if os.path.isdir(os.path.dirname(os.path.dirname(LIBRARY))):
        os.makedirs(os.path.dirname(LIBRARY), exist_ok=True)
        shutil.copy(OUT, LIBRARY)
        print('and', LIBRARY)


if __name__ == '__main__':
    main()
