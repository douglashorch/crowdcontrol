#!/usr/bin/env python3
"""Build devices/Crowd Melody.amxd: a small Polymath-like melody sequencer
(one note grid) that the bridge can fill and he can edit.

    python3 tools/build_crowdmelody.py    # writes devices/Crowd Melody.amxd
                                          # and copies it to User Library/Crowd Control

What it is (a MIDI effect: put it on the LEAD synth track, before the synth):
- A note grid of 12 rows x 32 columns. Click a cell to add or remove a note;
  several cells in one column play together (a chord). Row 1 (bottom) = the
  home note of Live's key; each row up = the next note of Live's scale.
- Clocked by Chronology, like Polymath: "Clock" picks a Hub letter (A-Z).
  Every pulse on that letter plays the next column. Seeds' Hub letters are
  local UDP ports (A = 2001 ... Z = 2026) carrying "pv <note> <velocity>"
  (read from Chronology.amxd and Polymath.amxd), so the device listens to the
  same port Polymath would.
- Steps (loop length, 1-32), Gate (note length as % of the time to the next
  pulse: 100 = legato, more = overlapping, less = shorter), Octave, Velocity.
- Like Polymath's notes lane: Position (the loop's first column), Shift (where
  in the loop it starts), Trigger (the chance a column with notes plays).
- Scale (on: each row is the next note of Live's scale; off: each row is the
  next semitone up from the key's home) and Invert (the tune upside down,
  still in the key: a step up becomes a step down, mirrored around the home
  note an octave up, so it stays in the same range).
- Hold: the bridge can not change the grid while it is on.
- The grid is stored in 32 hidden parameters (one per column), so it is
  saved with the set and in Live presets of the device.
- The bridge writes a whole grid in ONE message (no per-cell cost): OSC on
  UDP 9131 (Part = Lead), 9132 (Pads), 9133 (Bass), 9134 (Acid), 9135 (Sub),
  9136 (Keys), 9137 (Amb), 9138 (FX):
      /grid m1 ... m32    each column as a 12-bit number (bit 0 = row 1)
      /steps n            loop length
      /clock n            Hub letter, 1 = A ... 26 = Z
      /gate n             note length, % (10-400): pads hold, arps are short
  (all four are ignored while Hold is on)
- MIDI coming in passes through, so the bridge's live notes still reach the synth.
- Selfie (Seeds) saves and recalls it, like a Seeds device (the protocol read
  from Selfie.amxd and Polymath.amxd, Seeds 1.9): Selfie sends the slot on
  "selected_preset", a bang on "crowd_melody_save" when its Crowd Melody
  filter is on (tools/patch_selfie.py adds that filter), the slot to recall on
  "preset", and "copy 0/1" / "delete 0/1" for its copy and delete modes. The
  64 slots (grid, Steps, Clock, Gate, Octave, Velocity) live in a dict that is
  saved with the set ("Selfie Slots"). A recall works even with Hold on (Hold
  only keeps the bridge out).
"""
import json, os, shutil, struct

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = 'Crowd Melody'
OUT = os.path.join(HERE, '..', 'devices', f'{NAME}.amxd')
LIBRARY = os.path.expanduser(f'~/Music/Ableton/User Library/Crowd Control/{NAME}.amxd')
COLS, ROWS = 32, 12
LETTERS = [chr(65 + i) for i in range(26)]

CODE = r'''
// Crowd Melody: keeps the grid, its stored copy (32 column numbers) and the
// note table (row -> MIDI note in Live's key) in step. Timing does not run
// here: the patch plays the notes; this only prepares the lists it reads.
inlets = 1;
outlets = 16; // 0 grid, 1 masks list, 2 note table, 3 "k value" to the stored columns, 4 steps, 5 clock (0 = A),
              // 6 the slots dict, 7 gate, 8 octave, 9 velocity, 10 status text,
              // 11 position, 12 shift, 13 trigger, 14 invert, 15 scale
var COLS = 32, ROWS = 12;
var masks = []; for (var i = 0; i < COLS; i++) masks.push(0);
var root = 0, intervals = [0, 2, 3, 5, 7, 8, 10], octave = 0, hold = 0, loaded = false;
var invert = 0, inKey = 1; // the Invert and Scale switches
var reading = -1; // columns still to read back from the grid

function sendMasks() { outlet(1, masks); }
function table() {
    var t = [], n = intervals.length || 7;
    for (var r = 0; r < ROWS; r++) {
        var semi;
        if (inKey) {
            var deg = invert ? n - r : r; // inverted: mirrored around home an octave up
            var oct = Math.floor(deg / n), i = ((deg % n) + n) % n;
            semi = 12 * oct + (intervals[i] || 0);
        } else semi = invert ? 12 - r : r; // chromatic: one semitone a row
        t.push(Math.max(0, Math.min(127, 48 + root + 12 * octave + semi)));
    }
    outlet(2, t);
}
var drawing = false; // while the grid is redrawn, its own echoes are ignored
function draw() {
    drawing = true;
    outlet(0, 'clear');
    for (var c = 0; c < COLS; c++)
        for (var r = 0; r < ROWS; r++)
            if ((masks[c] >> r) & 1) outlet(0, 'setcell', c + 1, r + 1, 1);
    drawing = false;
}
function store() { for (var c = 0; c < COLS; c++) outlet(3, c + 1, masks[c]); }

// the stored columns, as Live restores them when the set loads
function col(k, v) {
    if (k < 1 || k > COLS) return;
    masks[k - 1] = v | 0;
    if (loaded) { draw(); sendMasks(); }
}
function loadbang() {}
function ready() { loaded = true; draw(); sendMasks(); table(); }

// he clicked the grid: read every column back
function changed() {
    if (drawing) return;
    for (var c = 1; c <= COLS; c++) outlet(0, 'getcolumn', c);
}
function column() {
    if (drawing) return;
    var a = arrayfromargs(arguments), k = a[0], vals = a.slice(1), m = 0;
    if (k < 1 || k > COLS) return;
    var bits = vals.length === ROWS && vals.every(function (v) { return v === 0 || v === 1; });
    for (var i = 0; i < vals.length; i++) {
        if (bits) { if (vals[i]) m |= 1 << i; }
        else if (vals[i] >= 1 && vals[i] <= ROWS) m |= 1 << (vals[i] - 1); // a list of selected rows
    }
    if (masks[k - 1] !== m) { masks[k - 1] = m; outlet(3, k, m); sendMasks(); }
}

// the bridge
function grid() {
    if (hold) return;
    var a = arrayfromargs(arguments);
    for (var c = 0; c < COLS; c++) masks[c] = (a[c] | 0) & 4095;
    draw(); store(); sendMasks();
}
function steps(n) { if (!hold) outlet(4, Math.max(1, Math.min(COLS, n | 0))); }
function clock(n) { if (!hold && n >= 1 && n <= 26) outlet(5, (n | 0) - 1); }
function gate(n) { if (!hold && n > 0) outlet(7, Math.max(10, Math.min(400, n))); }

// Live's key, and the knobs
function rootnote(n) { root = n | 0; table(); }
function scale() { var a = arrayfromargs(arguments); if (a.length) intervals = a; table(); }
function oct(v) { octave = v | 0; table(); }
function holdon(v) { hold = v | 0; }
function invertv(v) { invert = v | 0; table(); }
function scalev(v) { inKey = v | 0; table(); }
function anything() {} // other grid reports (mouse-over, ...)

// --- Selfie: 64 slots, saved with the set (the dict "Selfie Slots") ---
var gateV = 90, velV = 100, stepsV = COLS, clockV = 25, posV = 1, shiftV = 0, trigV = 100;
var dname = null, sel = 1, last = 1, copyMode = 0, delMode = 0;
function dictionary(n) { dname = n; }
function gatev(v) { gateV = v; }
function velv(v) { velV = v | 0; }
function stepsv(v) { stepsV = v | 0; }
function clockv(v) { clockV = v | 0; }
function posv(v) { posV = v | 0; }
function shiftv(v) { shiftV = v | 0; }
function trigv(v) { trigV = v; }
function status(t) { outlet(10, 'set', t); }
function slot(n) {
    if (!dname) return null;
    var d = new Dict(dname), k = 's' + n;
    if (!d.contains(k)) return null;
    var a = d.get(k);
    return a && a.length >= COLS + 5 ? a : null;
}
function saveTo(n) {
    var a = masks.slice(0);
    a.push(stepsV, clockV, gateV, octave, velV, posV, shiftV, trigV, invert, inKey);
    outlet(6, ['replace', 's' + n].concat(a));
    status('Selfie ' + n + ': saved');
}
function recall(n) {
    var a = slot(n);
    if (!a) { status('Selfie ' + n + ': empty'); return; }
    for (var c = 0; c < COLS; c++) masks[c] = (a[c] | 0) & 4095;
    draw(); store(); sendMasks();
    outlet(4, a[COLS]); outlet(5, a[COLS + 1]); outlet(7, a[COLS + 2]); outlet(8, a[COLS + 3]); outlet(9, a[COLS + 4]);
    if (a.length >= COLS + 10) { outlet(11, a[COLS + 5]); outlet(12, a[COLS + 6]); outlet(13, a[COLS + 7]); outlet(14, a[COLS + 8]); outlet(15, a[COLS + 9]); }
    status('Selfie ' + n);
}
function selfiesel(n) { sel = n | 0; }
function selfiesave() { saveTo(sel); }
function selfiecopy(v) { copyMode = v | 0; }
function selfiedelete(v) { delMode = v | 0; }
function selfiepreset(n) {
    n = n | 0; sel = n;
    if (delMode) { outlet(6, 'remove', 's' + n); status('Selfie ' + n + ': deleted'); return; }
    if (copyMode) {
        var a = slot(last);
        if (a) { outlet(6, ['replace', 's' + n].concat(a)); status('Selfie ' + last + ' copied to ' + n); }
        return;
    }
    last = n;
    recall(n);
}
'''

boxes, lines = [], []
params = {}


def box(id, text=None, maxclass='newobj', ni=1, no=1, rect=(0, 0, 100, 22), **kw):
    b = {'id': id, 'maxclass': maxclass, 'numinlets': ni, 'numoutlets': no, 'outlettype': [''] * no, 'patching_rect': list(rect)}
    if text is not None:
        b['text'] = text
    b.update(kw)
    boxes.append({'box': b})
    return id


def obj(id, text, ni, no, x, y):
    return box(id, text, ni=ni, no=no, rect=(x, y, 9 + 6.5 * len(text), 22))


def wire(a, ao, b, bi=0):
    lines.append({'patchline': {'source': [a, ao], 'destination': [b, bi]}})


def param(id, maxclass, long, short, rect, prect, valueof, ni=1, no=2, **kw):
    v = {'parameter_longname': long, 'parameter_shortname': short, 'parameter_modmode': 0, **valueof}
    b = box(id, maxclass=maxclass, ni=ni, no=no, rect=rect, parameter_enable=1, varname=id,
            saved_attribute_attributes={'valueof': v}, **kw)
    if prect:
        boxes[-1]['box'].update(presentation=1, presentation_rect=list(prect))
    params[id] = [long, short, 0]
    return b


def label(id, text, prect):
    box(id, maxclass='live.comment', ni=1, no=0, rect=(900, 20 + 20 * len(boxes), 80, 18), text=text,
        presentation=1, presentation_rect=list(prect))


def build():
    # --- the face ---
    box('grid', maxclass='live.grid', ni=1, no=6, rect=(20, 300, 560, 150), columns=COLS, rows=ROWS,
        matrixmode=1, direction=0, presentation=1, presentation_rect=[4, 4, 560, 160], varname='grid')
    x = 572
    label('l_clock', 'Clock', (x, 2, 40, 16))
    param('clock', 'live.menu', 'Clock', 'Clock', (620, 20, 50, 15), (x + 40, 2, 40, 15),
          {'parameter_enum': LETTERS, 'parameter_type': 2, 'parameter_initial': [25.0], 'parameter_initial_enable': 1,
           'parameter_info': 'The Hub letter whose pulses move the grid one column (a Chronology lane).'}, no=3)
    label('l_part', 'Part', (x, 20, 40, 16))
    param('part', 'live.menu', 'Part', 'Part', (680, 20, 50, 15), (x + 40, 20, 40, 15),
          {'parameter_enum': ['Lead', 'Pads', 'Bass', 'Acid', 'Sub', 'Keys', 'Amb', 'FX'], 'parameter_type': 2, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Which part the bridge writes here (OSC port 9131 Lead, 9132 Pads, 9133 Bass, 9134 Acid, 9135 Sub, 9136 Keys, 9137 Ambience, 9138 Effects). Two devices with the same Part: only one is written.'}, no=3)
    label('l_steps', 'Steps', (x, 38, 40, 16))
    param('steps', 'live.numbox', 'Steps', 'Steps', (740, 20, 40, 15), (x + 40, 38, 40, 15),
          {'parameter_type': 1, 'parameter_mmin': 1, 'parameter_mmax': COLS, 'parameter_initial': [float(COLS)], 'parameter_initial_enable': 1,
           'parameter_info': 'Loop length in columns.'})
    param('gate', 'live.dial', 'Gate', 'Gate', (800, 20, 41, 48), (x, 58, 44, 48),
          {'parameter_type': 1, 'parameter_mmin': 10, 'parameter_mmax': 400, 'parameter_initial': [90.0], 'parameter_initial_enable': 1,
           'parameter_unitstyle': 5, 'parameter_info': 'Note length: % of the time to the next pulse (100 = legato).'})
    param('octave', 'live.dial', 'Octave', 'Octave', (850, 20, 41, 48), (x + 44, 58, 44, 48),
          {'parameter_type': 1, 'parameter_mmin': -3, 'parameter_mmax': 3, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Octaves up or down (row 1 at 0 = the home note around C3).'})
    label('l_vel', 'Velocity', (x, 110, 50, 16))
    param('velocity', 'live.numbox', 'Velocity', 'Vel', (900, 20, 40, 15), (x + 48, 110, 36, 15),
          {'parameter_type': 1, 'parameter_mmin': 1, 'parameter_mmax': 127, 'parameter_initial': [100.0], 'parameter_initial_enable': 1})
    param('hold', 'live.toggle', 'Hold', 'Hold', (950, 20, 15, 15), (x, 132, 15, 15),
          {'parameter_type': 2, 'parameter_enum': ['off', 'on'], 'parameter_mmax': 1, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'On: the bridge can not change the grid.'}, no=1)
    label('l_hold', 'Hold', (x + 18, 130, 40, 16))
    # like Polymath's notes lane
    x2 = x + 110
    label('l_pos', 'Position', (x2, 2, 46, 16))
    param('position', 'live.numbox', 'Position', 'Pos', (1000, 20, 40, 15), (x2 + 50, 2, 34, 15),
          {'parameter_type': 1, 'parameter_mmin': 1, 'parameter_mmax': COLS, 'parameter_initial': [1.0], 'parameter_initial_enable': 1,
           'parameter_info': "The loop's first column."})
    label('l_shift', 'Shift', (x2, 20, 46, 16))
    param('shift', 'live.numbox', 'Shift', 'Shift', (1050, 20, 40, 15), (x2 + 50, 20, 34, 15),
          {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': COLS - 1, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
           'parameter_info': 'Where in the loop it starts (columns).'})
    param('trigger', 'live.dial', 'Trigger', 'Trigger', (1100, 20, 41, 48), (x2 + 20, 40, 44, 48),
          {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 100, 'parameter_initial': [100.0], 'parameter_initial_enable': 1,
           'parameter_unitstyle': 5, 'parameter_info': 'The chance that a column with notes plays.'})
    for i, (pid, long, txt, init, info) in enumerate((
            ('scaleon', 'Scale Aware', 'Scale', 1.0, "On: each row is the next note of Live's scale. Off: each row is the next semitone."),
            ('invert', 'Invert', 'Invert', 0.0, 'The tune upside down, still in the key.'))):
        param(pid, 'live.text', long, txt, (1150 + 60 * i, 20, 50, 15), (x2 + 10, 96 + 20 * i, 64, 16),
              {'parameter_type': 2, 'parameter_enum': ['Off', 'On'], 'parameter_mmax': 1, 'parameter_initial': [init], 'parameter_initial_enable': 1,
               'parameter_info': info}, no=2)
        boxes[-1]['box'].update(text=txt, texton=txt)
    # the stored grid: one hidden number per column (saved with the set and in presets)
    for c in range(1, COLS + 1):
        param(f'c{c}', 'live.numbox', f'Column {c}', f'Col {c}', (20 + 40 * ((c - 1) % 16), 520 + 24 * ((c - 1) // 16), 36, 15), None,
              {'parameter_type': 1, 'parameter_mmin': 0, 'parameter_mmax': 4095, 'parameter_initial': [0.0], 'parameter_initial_enable': 1,
               'parameter_invisible': 1})
        obj(f'pc{c}', f'prepend col {c}', 1, 1, 20 + 40 * ((c - 1) % 16), 580 + 24 * ((c - 1) // 16))
        wire(f'c{c}', 0, f'pc{c}')
        wire(f'pc{c}', 0, 'brain')
        obj(f'sc{c}', 'prepend set', 1, 1, 20 + 40 * ((c - 1) % 16), 640 + 24 * ((c - 1) // 16))
        wire(f'sc{c}', 0, f'c{c}')

    # --- the brain (lists only; no timing) ---
    box('brain', maxclass='v8.codebox', ni=1, no=16, rect=(600, 300, 380, 200), code=CODE, filename='none',
        fontname='<Monospaced>', fontsize=10.0, saved_object_attributes={'parameter_enable': 0})
    wire('brain', 0, 'grid')
    obj('route_store', 'route ' + ' '.join(str(c) for c in range(1, COLS + 1)), 1, COLS + 1, 600, 520)
    wire('brain', 3, 'route_store')
    for c in range(1, COLS + 1):
        wire('route_store', c - 1, f'sc{c}')
    wire('brain', 4, 'steps')
    # grid clicks -> read back; the grid's dumpout ("column k ...") -> brain
    obj('t_changed', 't b', 1, 1, 20, 470)
    wire('grid', 1, 't_changed')
    box('msg_changed', maxclass='message', ni=2, no=1, rect=(20, 500, 60, 22), text='changed')
    wire('t_changed', 0, 'msg_changed')
    wire('msg_changed', 0, 'brain')
    wire('grid', 4, 'brain')
    wire('grid', 3, 'brain')  # the reference calls dumpout 'the fourth outlet': listen to both
    # loading: the stored columns arrive first, then "ready"
    obj('thisdev', 'live.thisdevice', 1, 3, 1000, 20)
    obj('t_load', 't b b b', 1, 3, 1000, 50)
    obj('del_ready', 'deferlow', 1, 1, 1000, 80)
    box('msg_ready', maxclass='message', ni=2, no=1, rect=(1000, 110, 50, 22), text='ready')
    wire('thisdev', 0, 't_load')
    wire('t_load', 0, 'del_ready')
    wire('del_ready', 0, 'msg_ready')
    wire('msg_ready', 0, 'brain')
    # Live's key and scale
    box('msg_path', maxclass='message', ni=2, no=1, rect=(1100, 80, 90, 22), text='path live_set')
    wire('t_load', 2, 'msg_path')
    obj('lpath', 'live.path', 1, 3, 1100, 110)
    wire('msg_path', 0, 'lpath')
    obj('obs_root', 'live.observer @property root_note', 2, 2, 1100, 140)
    obj('obs_scale', 'live.observer @property scale_intervals', 2, 2, 1100, 170)
    obj('obs_play', 'live.observer @property is_playing', 2, 2, 1100, 200)
    for o in ('obs_root', 'obs_scale', 'obs_play'):
        wire('lpath', 0, o, 1)
    obj('p_root', 'prepend rootnote', 1, 1, 1300, 140)
    obj('p_scale', 'prepend scale', 1, 1, 1300, 170)
    wire('obs_root', 0, 'p_root')
    wire('obs_scale', 0, 'p_scale')
    wire('p_root', 0, 'brain')
    wire('p_scale', 0, 'brain')
    # knobs -> brain
    obj('p_oct', 'prepend oct', 1, 1, 850, 80)
    wire('octave', 0, 'p_oct')
    wire('p_oct', 0, 'brain')
    obj('p_hold', 'prepend holdon', 1, 1, 950, 50)
    wire('hold', 0, 'p_hold')
    wire('p_hold', 0, 'brain')

    # --- Selfie ---
    box('slots', 'dict ---cm_slots', ni=2, no=5, rect=(1200, 300, 120, 22),
        outlettype=['dictionary', '', '', '', ''], varname='slots',
        saved_object_attributes={'embed': 0, 'legacy': 1, 'parameter_enable': 1, 'parameter_mappable': 0},
        saved_attribute_attributes={'valueof': {'parameter_longname': 'Selfie Slots', 'parameter_shortname': 'Selfie Slots',
                                                'parameter_type': 3, 'parameter_invisible': 1, 'parameter_modmode': 0,
                                                'parameter_initial': [{}], 'parameter_initial_enable': 0}})
    params['slots'] = ['Selfie Slots', 'Selfie Slots', 0]
    wire('brain', 6, 'slots')
    wire('slots', 0, 'brain')
    for name, msg in (('selected_preset', 'selfiesel'), ('crowd_melody_save', 'selfiesave'), ('preset', 'selfiepreset'),
                      ('copy', 'selfiecopy'), ('delete', 'selfiedelete')):
        obj(f'r_{name}', f'r {name}', 0, 1, 1200, 340 + 30 * len(lines) % 200)
        obj(f'p_{name}', f'prepend {msg}', 1, 1, 1350, 340 + 30 * len(lines) % 200)
        wire(f'r_{name}', 0, f'p_{name}')
        wire(f'p_{name}', 0, 'brain')
    # the knobs' values -> brain (for saving), and recall -> the knobs
    for knob, msg in (('gate', 'gatev'), ('velocity', 'velv'), ('steps', 'stepsv'), ('clock', 'clockv'),
                      ('position', 'posv'), ('shift', 'shiftv'), ('trigger', 'trigv'), ('invert', 'invertv'), ('scaleon', 'scalev')):
        obj(f'pv_{knob}', f'prepend {msg}', 1, 1, 1450, 340 + 30 * len(lines) % 200)
        wire(knob, 0, f'pv_{knob}')
        wire(f'pv_{knob}', 0, 'brain')
    wire('brain', 7, 'gate')
    wire('brain', 8, 'octave')
    wire('brain', 9, 'velocity')
    for i, knob in enumerate(('position', 'shift', 'trigger', 'invert', 'scaleon')):
        wire('brain', 11 + i, knob)
    box('status', maxclass='comment', ni=1, no=0, rect=(1200, 560, 120, 20), text='Selfie',
        presentation=1, presentation_rect=[x, 150, 104, 16], fontsize=9.0, textcolor=[0.7, 0.7, 0.7, 1.0])
    wire('brain', 10, 'status')
    # on load: ask the dict for its name, and every knob for its value
    box('msg_bang', maxclass='message', ni=2, no=1, rect=(1200, 600, 40, 22), text='bang')
    wire('t_load', 1, 'msg_bang')
    for d in ('slots', 'gate', 'velocity', 'steps', 'clock', 'octave', 'position', 'shift', 'trigger'):
        wire('msg_bang', 0, d)
    # a bang FLIPS an on/off button: bang the switches twice (back where they were; the last output is their value)
    box('msg_bang2', maxclass='message', ni=2, no=1, rect=(1250, 600, 70, 22), text='bang, bang')
    wire('t_load', 1, 'msg_bang2')
    for d in ('invert', 'scaleon'):
        wire('msg_bang2', 0, d)

    # --- the bridge: OSC on 9131 + part ---
    obj('udp_ctl', 'udpreceive 9131 @quiet 1', 1, 1, 20, 760)
    obj('part_port', '+ 9131', 2, 1, 680, 50)
    obj('p_part_port', 'prepend port', 1, 1, 680, 80)
    wire('part', 0, 'part_port')
    wire('part_port', 0, 'p_part_port')
    wire('p_part_port', 0, 'udp_ctl')
    obj('route_ctl', 'route /grid /steps /clock /gate', 1, 5, 20, 790)
    wire('udp_ctl', 0, 'route_ctl')
    obj('p_grid', 'prepend grid', 1, 1, 20, 820)
    obj('p_steps', 'prepend steps', 1, 1, 120, 820)
    obj('p_clock', 'prepend clock', 1, 1, 220, 820)
    obj('p_gate', 'prepend gate', 1, 1, 320, 820)
    wire('route_ctl', 0, 'p_grid')
    wire('route_ctl', 1, 'p_steps')
    wire('route_ctl', 2, 'p_clock')
    wire('route_ctl', 3, 'p_gate')
    wire('p_gate', 0, 'brain')
    wire('p_grid', 0, 'brain')
    wire('p_steps', 0, 'brain')
    wire('p_clock', 0, 'brain')
    wire('brain', 5, 'clock')

    # --- the clock: Hub letter -> UDP port 2001-2026 ---
    obj('udp_hub', 'udpreceive 2026 @quiet 1', 1, 1, 20, 900)
    obj('clock_port', '+ 2001', 2, 1, 620, 50)
    obj('p_clock_port', 'prepend port', 1, 1, 620, 80)
    wire('clock', 0, 'clock_port')
    wire('clock_port', 0, 'p_clock_port')
    wire('p_clock_port', 0, 'udp_hub')
    obj('route_pv', 'route pv', 1, 2, 20, 930)
    obj('strip', 'stripnote', 2, 2, 20, 960)
    obj('t_pulse', 't b b b', 1, 3, 20, 990)
    wire('udp_hub', 0, 'route_pv')
    wire('route_pv', 0, 'strip')
    wire('strip', 0, 't_pulse')
    # note length: the time since the last pulse x Gate
    obj('timer', 'timer', 2, 2, 200, 1020)
    obj('clip_ms', 'clip 10. 4000.', 3, 1, 200, 1050)
    obj('gate_ms', 'expr $f1 * $f2 / 100.', 2, 1, 200, 1080)
    wire('t_pulse', 2, 'timer', 1)
    wire('t_pulse', 1, 'timer', 0)
    wire('timer', 0, 'clip_ms')
    wire('clip_ms', 0, 'gate_ms')
    wire('gate', 0, 'gate_ms', 1)
    # the step counter: 0 .. steps-1, back to 0 when Live starts playing
    obj('step', 'i', 2, 1, 20, 1020)
    obj('t_step', 't i i', 1, 2, 20, 1050)
    obj('plus1', '+ 1', 2, 1, 80, 1080)
    obj('wrap', '%', 2, 1, 80, 1110)
    wire('t_pulse', 0, 'step')
    wire('step', 0, 't_step')
    wire('t_step', 1, 'plus1')
    wire('plus1', 0, 'wrap')
    wire('wrap', 0, 'step', 1)
    wire('steps', 0, 'wrap', 1)
    obj('sel_play', 'sel 1', 2, 2, 1100, 230)
    box('msg_zero', maxclass='message', ni=2, no=1, rect=(1100, 260, 30, 22), text='0')
    wire('obs_play', 0, 'sel_play')
    wire('sel_play', 0, 'msg_zero')
    wire('msg_zero', 0, 'step', 1)
    # the loop step -> the grid column: Position (first column) and Shift (start inside the loop)
    obj('colx', 'expr (($i1 + $i2) % max($i3\\, 1) + max($i4\\, 1) - 1) % 32', 4, 1, 400, 1020)
    wire('t_step', 0, 'colx')
    wire('shift', 0, 'colx', 1)
    wire('steps', 0, 'colx', 2)
    wire('position', 0, 'colx', 3)
    obj('t_col', 't i i b', 1, 3, 400, 1050)
    wire('colx', 0, 't_col')
    # the trigger chance: a column plays when a roll of 0-99 is under Trigger
    obj('roll', 'random 100', 2, 1, 520, 1080)
    obj('under', '<', 2, 1, 520, 1110)
    obj('trig_gate', 'gate 1', 2, 1, 460, 1140)
    wire('t_col', 2, 'roll')
    wire('roll', 0, 'under')
    wire('trigger', 0, 'under', 1)
    wire('under', 0, 'trig_gate')
    wire('t_col', 1, 'trig_gate', 1)
    # the playhead on the grid (it moves on every pulse, played or not)
    obj('show1', '+ 1', 2, 1, 300, 1080)
    obj('p_show', 'prepend set', 1, 1, 300, 1110)
    wire('t_col', 0, 'show1')
    wire('show1', 0, 'p_show')
    wire('p_show', 0, 'grid')
    # the column's notes: its 12-bit number -> each row that is on
    obj('lookup_mask', 'zl.lookup', 2, 2, 20, 1140)
    wire('trig_gate', 0, 'lookup_mask')
    wire('brain', 1, 'lookup_mask', 1)
    obj('t_mask', 't b i', 1, 2, 20, 1170)
    wire('lookup_mask', 0, 't_mask')
    obj('bit', 'expr ($i2 >> $i1) & 1', 2, 1, 20, 1230)
    wire('t_mask', 1, 'bit', 1)
    obj('uzi', 'uzi 12 0', 2, 3, 20, 1200)
    wire('t_mask', 0, 'uzi')
    obj('t_row', 't i i', 1, 2, 120, 1230)
    wire('uzi', 2, 't_row')
    obj('row', 'i', 2, 1, 120, 1290)
    wire('t_row', 1, 'row', 1)
    wire('t_row', 0, 'bit')
    obj('sel_on', 'sel 1', 2, 2, 20, 1260)
    wire('bit', 0, 'sel_on')
    wire('sel_on', 0, 'row')
    obj('lookup_note', 'zl.lookup', 2, 2, 120, 1320)
    wire('row', 0, 'lookup_note')
    wire('brain', 2, 'lookup_note', 1)
    obj('mknote', 'makenote 100 125', 3, 2, 120, 1350)
    wire('lookup_note', 0, 'mknote')
    wire('velocity', 0, 'mknote', 1)
    wire('gate_ms', 0, 'mknote', 2)
    obj('pk', 'pack i i', 2, 1, 120, 1380)
    wire('mknote', 1, 'pk', 1)
    wire('mknote', 0, 'pk', 0)
    obj('mfmt', 'midiformat', 7, 1, 120, 1410)
    wire('pk', 0, 'mfmt')
    obj('midiin', 'midiin', 1, 1, 300, 1380)
    obj('midiout', 'midiout', 1, 0, 120, 1440)
    wire('mfmt', 0, 'midiout')
    wire('midiin', 0, 'midiout')


def patcher():
    build()
    return {'patcher': {
        'fileversion': 1,
        'appversion': {'major': 9, 'minor': 1, 'revision': 5, 'architecture': 'x64', 'modernui': 1},
        'classnamespace': 'box', 'rect': [80, 80, 1400, 900], 'openinpresentation': 1,
        'devicewidth': 790.0,
        'title': NAME, 'boxes': boxes, 'lines': lines,
        'parameters': {**params, 'parameterbanks': {}, 'inherited_shortname': 1},
    }}


def main():
    body = json.dumps(patcher(), indent=1).encode() + b'\n\0'
    data = (b'ampf' + struct.pack('<I', 4) + b'mmmm' + b'meta' + struct.pack('<II', 4, 0)
            + b'ptch' + struct.pack('<I', len(body)) + body)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'wb') as f:
        f.write(data)
    os.makedirs(os.path.dirname(LIBRARY), exist_ok=True)
    shutil.copy(OUT, LIBRARY)
    print('wrote', os.path.normpath(OUT), 'and', LIBRARY)


if __name__ == '__main__':
    main()
