#!/usr/bin/env python3
"""Build devices/Crowd Control Host.amxd: one device that runs Crowd Control
from inside Live. Put it on any track (it is an audio effect that passes the
sound through untouched; the master track is a good home).

    python3 tools/build_host.py               # writes devices/Crowd Control Host.amxd
                                              # and copies it to User Library/Crowd Control
    python3 tools/build_host.py --repo PATH   # the repo is somewhere else on the Mac

The face:
- On: starts the bridge (votes in, the conductor's drums and melodies out to
  Live) and, in Local mode, the phone page server. Off, deleting the device
  or closing the set stops them. Saved with the set: a set saved On starts
  Crowd Control when it opens.
- Online | Local: Online = the phones use shapethemusic.vercel.app (needs
  .crowd-key in the repo). Local = the phones use this laptop on the same wifi.
- Lamps: Bridge (running), Votes (talking to the vote server), Relay (the
  laptop's phone server, Local only).
- Conductor: starts / stops the conductor that plays the drums and melodies.
- Crowd: how far the room's votes can move the song (0-100 %).
- The five bars: where the crowd has the five moods right now (Colour,
  Energy, Complexity, Space, Texture), middle = centre.
- Panel / Phones: open the artist panel or the phone page in the browser.
- Macros 1-8 (works on any set): press Map, then click any knob in Live.
  The Macro knob now drives it (automatable, shows on Push), and its Mood
  (Colour, Energy, Complexity, Space, Texture) lets the crowd nudge it, up
  to half its travel from where your hand put it. Min / Max limit the range
  (Min above Max = upside down). x clears. Logic: devices/host/mapper.js.

The work happens in devices/host/crowd-host.js (node.script, Max's Node),
which starts the services on the Mac's own Node: see that file.
"""
import json, os, shutil, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = 'Crowd Control Host'
OUT = os.path.join(HERE, '..', 'devices', f'{NAME}.amxd')
MAPPER = os.path.join(HERE, '..', 'devices', 'host', 'mapper.js')
MACROS = 8
MOODS = ['Hand only', 'Colour', 'Energy', 'Complexity', 'Space', 'Texture']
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
    text('status', 'off', (158, 4, 200, 20), 10.5)
    lamp('lamp_bridge', (6, 30, 12, 12))
    text('l_bridge', 'Bridge', (20, 27, 44, 18))
    lamp('lamp_online', (66, 30, 12, 12))
    text('l_online', 'Votes', (80, 27, 40, 18))
    lamp('lamp_relay', (122, 30, 12, 12))
    text('l_relay', 'Relay (Local)', (136, 27, 80, 18))
    text('section', '-', (222, 27, 136, 18))

    param('conductor', 'live.text', 'Conductor', 'Conductor', (200, 140, 64, 20), (4, 52, 64, 20),
          {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1,
           'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Starts or stops the conductor that plays the drums and melodies.'},
          text='Conductor', texton='Conductor', mode=1)
    param('amount', 'live.dial', 'Crowd Amount', 'Crowd', (280, 140, 41, 48), (4, 78, 44, 48),
          {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 100,
           'parameter_initial': [25.0], 'parameter_initial_enable': 1, 'parameter_unitstyle': 5,
           'parameter_info': 'How far the room\'s votes can move the song.'})
    box('axes', maxclass='multislider', ni=1, no=2, rect=(340, 140, 150, 60), prect=(76, 54, 150, 64),
        size=5, setminmax=[0.0, 127.0], ignoreclick=1, setstyle=1, orientation=0, spacing=4,
        slidercolor=[0.36, 0.85, 0.42, 1.0], candicane2=[0.36, 0.85, 0.42, 1.0])
    for i, s in enumerate(['Col', 'Ene', 'Cpx', 'Spc', 'Tex']):
        text(f'l_ax{i}', s, (76 + 30 * i, 118, 30, 16), 8.5)
    param('b_panel', 'live.text', 'Open Panel', 'Panel', (500, 140, 56, 20), (234, 54, 60, 20),
          {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1, 'parameter_invisible': 2,
           'parameter_info': 'Opens the artist panel in the browser.'}, text='Panel', mode=0)
    param('b_phones', 'live.text', 'Open Phone Page', 'Phones', (560, 140, 56, 20), (298, 54, 60, 20),
          {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1, 'parameter_invisible': 2,
           'parameter_info': 'Opens the phone page the audience uses.'}, text='Phones', mode=0)
    text('log', '', (234, 80, 124, 50), 8.5, linecount=4)

    # --- the script ---
    box('node', f'node.script "{script}" @autostart 1 @watch 0', ni=1, no=2, rect=(20, 260, 480, 22))
    obj('route', 'route ready status log lamp axes running section', 1, 8, 20, 300)
    wire('node', 0, 'route')
    # ready: send every knob again (right to left: mode, amount, conductor, then power)
    obj('t_ready', 't b b b b', 1, 4, 20, 340)
    wire('route', 0, 't_ready')
    wire('t_ready', 3, 'mode')
    wire('t_ready', 2, 'amount')
    wire('t_ready', 1, 'conductor')
    wire('t_ready', 0, 'power')
    for i, id in enumerate(('power', 'mode', 'conductor', 'amount')):
        obj(f'p_{id}', f'prepend {id}', 1, 1, 20 + 110 * i, 220)
        wire(id, 0, f'p_{id}')
        wire(f'p_{id}', 0, 'node')
    for id, word in (('b_panel', 'panel'), ('b_phones', 'phones')):
        obj(f's_{id}', 'sel 1', 2, 2, 500, 200 + (30 if word == 'phones' else 0))
        msg(f'm_{id}', f'open {word}', 560, 200 + (30 if word == 'phones' else 0))
        wire(id, 0, f's_{id}')
        wire(f's_{id}', 0, f'm_{id}')
        wire(f'm_{id}', 0, 'node')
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
    wire('route', 4, 'axes')
    # the conductor started or stopped elsewhere (panel, iPad): show it without sending it back
    obj('set_running', 'prepend set', 1, 1, 520, 420)
    wire('route', 5, 'set_running')
    wire('set_running', 0, 'conductor')


def macros():
    """Eight macros, right of the status block: Map, label, knob, now, Mood, Min/Max."""
    box('mapper', maxclass='v8.codebox', ni=1, no=4, rect=(20, 480, 380, 200), code=open(MAPPER).read(),
        filename='none', fontname='<Monospaced>', fontsize=10.0, saved_object_attributes={'parameter_enable': 0})
    # load: the stored targets come out first, then init
    obj('thisdev', 'live.thisdevice', 1, 3, 420, 480)
    obj('defer_init', 'deferlow', 1, 1, 420, 510)
    msg('m_init', 'init', 420, 540)
    wire('thisdev', 0, 'defer_init')
    wire('defer_init', 0, 'm_init')
    wire('m_init', 0, 'mapper')
    # the crowd's five moods, from the script
    obj('p_axes', 'prepend axes', 1, 1, 340, 450)
    wire('route', 4, 'p_axes')
    wire('p_axes', 0, 'mapper')
    nums = ' '.join(str(k) for k in range(1, MACROS + 1))
    for o, name in ((0, 'remote'), (1, 'label'), (2, 'store'), (3, 'now')):
        obj(f'r_{name}', f'route {nums}', 1, MACROS + 1, 20 + 240 * o, 700)
        wire('mapper', o, f'r_{name}')
    for k in range(1, MACROS + 1):
        x = 370 + 62 * (k - 1)  # presentation column
        px = 20 + 120 * (k - 1)  # patching column
        param(f'map{k}', 'live.text', f'Map {k}', f'Map {k}', (px, 760, 40, 16), (x, 4, 44, 16),
              {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1, 'parameter_invisible': 2,
               'parameter_info': f'Macro {k}: press, then click any knob in Live to drive it.'}, text='Map', mode=0)
        param(f'clr{k}', 'live.text', f'Clear {k}', f'Clear {k}', (px + 44, 760, 16, 16), (x + 46, 4, 14, 16),
              {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1, 'parameter_invisible': 2,
               'parameter_info': f'Macro {k}: let go of its parameter.'}, text='x', mode=0)
        for b, word in ((f'map{k}', 'map'), (f'clr{k}', 'clear')):
            obj(f's_{b}', 'sel 1', 2, 2, px, 790 if word == 'map' else 820)
            msg(f'm_{b}', f'{word} {k}', px + 40, 790 if word == 'map' else 820)
            wire(b, 0, f's_{b}')
            wire(f's_{b}', 0, f'm_{b}')
            wire(f'm_{b}', 0, 'mapper')
        box(f'lbl{k}', maxclass='comment', ni=1, no=0, rect=(px, 850, 110, 30), prect=(x, 22, 60, 28),
            text='not mapped', fontsize=8.0, linecount=3)
        obj(f'set_lbl{k}', 'prepend set', 1, 1, px, 890)
        wire('r_label', k - 1, f'set_lbl{k}')
        wire(f'set_lbl{k}', 0, f'lbl{k}')
        param(f'macro{k}', 'live.dial', f'Macro {k}', f'Macro {k}', (px, 920, 41, 48), (x + 8, 50, 44, 48),
              {'parameter_type': 0, 'parameter_mmin': 0.0, 'parameter_mmax': 100.0, 'parameter_unitstyle': 5,
               'parameter_initial': [0.0], 'parameter_initial_enable': 1,
               'parameter_info': f'Macro {k}: your hand on its parameter. The crowd nudges from here.'})
        obj(f'p_dial{k}', f'prepend dial {k}', 1, 1, px, 975)
        wire(f'macro{k}', 0, f'p_dial{k}')
        wire(f'p_dial{k}', 0, 'mapper')
        box(f'now{k}', maxclass='slider', ni=1, no=1, rect=(px, 1005, 100, 8), prect=(x + 2, 100, 56, 5),
            size=101, ignoreclick=1, orientation=1, knobcolor=[0.36, 0.85, 0.42, 1.0])
        wire('r_now', k - 1, f'now{k}')
        param(f'mood{k}', 'live.menu', f'Mood {k}', f'Mood {k}', (px, 1020, 60, 15), (x, 108, 60, 15),
              {'parameter_type': 2, 'parameter_enum': MOODS, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
               'parameter_info': f'Macro {k}: which crowd mood nudges it (Hand only = the crowd leaves it alone).'}, no=3)
        obj(f'p_mood{k}', f'prepend mood {k}', 1, 1, px, 1045)
        wire(f'mood{k}', 0, f'p_mood{k}')
        wire(f'p_mood{k}', 0, 'mapper')
        for j, (word, init, px2) in enumerate((('lo', 0.0, x), ('hi', 100.0, x + 31))):
            long = f'Macro {k} {"Min" if word == "lo" else "Max"}'
            param(f'{word}{k}', 'live.numbox', long, f'{"Min" if word == "lo" else "Max"} {k}',
                  (px + 50 * j, 1075, 44, 15), (px2, 128, 29, 15),
                  {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 100, 'parameter_unitstyle': 5,
                   'parameter_initial': [init], 'parameter_initial_enable': 1,
                   'parameter_info': f'Macro {k}: {"bottom" if word == "lo" else "top"} of the parameter\'s range it covers (Min above Max = upside down).'})
            obj(f'p_{word}{k}', f'prepend {word} {k}', 1, 1, px + 50 * j, 1100)
            wire(f'{word}{k}', 0, f'p_{word}{k}')
            wire(f'p_{word}{k}', 0, 'mapper')
        # the target, saved with the set (hidden)
        param(f'tgt{k}', 'live.numbox', f'Macro {k} Target', f'Target {k}', (px, 1130, 60, 15), None,
              {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 2000000000, 'parameter_initial': [0.0],
               'parameter_initial_enable': 1, 'parameter_invisible': 1})
        obj(f'p_tgt{k}', f'prepend stored {k}', 1, 1, px, 1155)
        wire(f'tgt{k}', 0, f'p_tgt{k}')
        wire(f'p_tgt{k}', 0, 'mapper')
        obj(f'set_tgt{k}', 'prepend set', 1, 1, px, 1180)
        wire('r_store', k - 1, f'set_tgt{k}')
        wire(f'set_tgt{k}', 0, f'tgt{k}')
        # the parameter it drives
        obj(f'remote{k}', 'live.remote~', 1, 0, px, 1210)
        wire('r_remote', k - 1, f'remote{k}')


def patcher(script):
    build(script)
    macros()
    return {'patcher': {
        'fileversion': 1,
        'appversion': {'major': 9, 'minor': 1, 'revision': 5, 'architecture': 'x64', 'modernui': 1},
        'classnamespace': 'box', 'rect': [80, 80, 1000, 600], 'openinpresentation': 1,
        'devicewidth': 370.0 + 62 * MACROS,
        'title': NAME, 'boxes': boxes, 'lines': lines,
        'parameters': {**params, 'parameterbanks': {}, 'inherited_shortname': 1},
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
