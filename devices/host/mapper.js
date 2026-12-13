// Crowd Control Host: the eight macros. Embedded in the device as a
// v8.codebox by tools/build_host.py (this file is the source; edit it here
// and rebuild).
//
// Each macro is a knob on the device that drives ONE parameter anywhere in
// the set: press Map, then click any knob in Live. The device holds that
// parameter (live.remote~: no undo steps, no automation written) and sets it
// from:
//   your hand    the Macro knob (automatable, shows on Push), and
//   the crowd    the macro's Mood (Colour, Energy, Complexity, Space,
//                Texture): a mood all the way up or down moves the macro
//                up to half its travel from where your hand put it.
// Min and Max (0-100 %) limit the part of the parameter's range the macro
// covers. Min above Max turns it upside down, as in Live's own macros.
//
// Messages in:  init | stored k id | map k | clear k | dial k 0-100 |
//               mood k 0-5 | lo k 0-100 | hi k 0-100 | axes c e x s t (0-127)
// Outlets:      0 "k id N" / "k value" to the k-th live.remote~
//               1 "k text"  the k-th label
//               2 "k id"    the k-th stored target (saved with the set)
//               3 "k 0-100" where the k-th parameter sits now (in its Min-Max)
inlets = 1;
outlets = 4;

var N = 8;
var GLIDE = 0.02; // the most the crowd moves a macro per tick (0-1): ~1.5 s for the whole way
var slots = [];
for (var i = 0; i < N; i++) slots.push({ id: 0, min: 0, max: 1, quant: false, name: '', dial: 0, mood: 0, lo: 0, hi: 100, now: -1, goal: 0, sent: null });
var crowd = [64, 64, 64, 64, 64]; // the crowd's five moods, 0-127, 64 = centre
var listening = -1;
var started = false;
var me = 0;
var view = null;
var task = null;

function clampUnit(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}
function str(v) {
    return (Array.isArray(v) ? v.join(' ') : String(v)).replace(/^"|"$/g, '');
}
function num(v) {
    return Number(Array.isArray(v) ? v[v.length - 1] : v);
}
function label(k, text) {
    outlet(1, k + 1, text);
}
function idle(k) {
    var s = slots[k];
    label(k, s.id ? s.name : 'not mapped');
}

// --- loading ----------------------------------------------------------------

function init() {
    if (started) return;
    started = true;
    me = num(new LiveAPI('this_device').id);
    view = new LiveAPI(selected, 'live_set view');
    view.property = 'selected_parameter';
    for (var k = 0; k < N; k++) {
        if (slots[k].id) attach(k, slots[k].id, false);
        else idle(k);
    }
    task = new Task(tick, this);
    task.interval = 30;
    task.repeat();
}

// the target saved with the set (Live keeps ids across save and reload)
function stored(k, id) {
    k = (k | 0) - 1;
    if (k < 0 || k >= N) return;
    id = id | 0;
    if (!started) {
        slots[k].id = id;
        return;
    }
    if (id !== slots[k].id) {
        if (id) attach(k, id, false);
        else release(k, false);
    }
}

// --- mapping ----------------------------------------------------------------

function map(k) {
    k = (k | 0) - 1;
    if (k < 0 || k >= N) return;
    if (listening === k) {
        listening = -1; // pressed again: keep what it had
        idle(k);
        return;
    }
    if (listening >= 0) idle(listening);
    listening = k;
    label(k, 'click a knob in Live ...');
}

function clear(k) {
    k = (k | 0) - 1;
    if (k < 0 || k >= N) return;
    if (listening === k) listening = -1;
    release(k, true);
}

// Live's selected parameter changed: if a macro is waiting, that is its target
function selected() {
    if (listening < 0 || !view) return;
    var a = arrayfromargs(arguments);
    var raw = Array.isArray(a[0]) ? a[0] : a;
    if (raw[0] !== 'selected_parameter') return;
    var id = num(raw);
    if (!id) return;
    var p = new LiveAPI('id ' + id);
    // a knob on this device (the Map button itself, a Macro knob): keep waiting
    if (num(p.get('canonical_parent')) === me) return;
    for (var j = 0; j < N; j++) {
        if (j !== listening && slots[j].id === id) {
            label(listening, 'Macro ' + (j + 1) + ' has that one');
            return;
        }
    }
    var k = listening;
    listening = -1;
    attach(k, id, true);
}

function attach(k, id, fresh) {
    var s = slots[k];
    var p = new LiveAPI('id ' + id);
    if (!num(p.id) || p.type !== 'DeviceParameter') {
        s.id = 0;
        outlet(0, k + 1, 'id', 0);
        outlet(2, k + 1, 0);
        label(k, 'lost: press Map again');
        return;
    }
    s.id = num(p.id);
    s.min = num(p.get('min'));
    s.max = num(p.get('max'));
    s.quant = num(p.get('is_quantized')) === 1;
    var parts = [str(p.get('name'))];
    try {
        var dev = new LiveAPI(str(p.get('canonical_parent')));
        parts.unshift(str(dev.get('name')));
        var owner = new LiveAPI(str(dev.get('canonical_parent')));
        if (owner.type === 'Track' || owner.type === 'Chain') parts.unshift(str(owner.get('name')));
    } catch (e) {
        // the name is only for the label
    }
    s.name = parts.join(' > ');
    s.sent = null;
    s.now = -1; // take it straight to where the macro says
    outlet(0, k + 1, 'id', s.id);
    if (fresh) outlet(2, k + 1, s.id);
    idle(k);
}

function release(k, store) {
    var s = slots[k];
    s.id = 0;
    s.name = '';
    s.sent = null;
    outlet(0, k + 1, 'id', 0);
    if (store) outlet(2, k + 1, 0);
    idle(k);
}

// --- values -------------------------------------------------------------------

function goal(s) {
    var push = s.mood ? (crowd[s.mood - 1] - 64) / 127 : 0;
    return clampUnit(s.dial / 100 + push);
}

function dial(k, v) {
    k = (k | 0) - 1;
    if (k < 0 || k >= N) return;
    slots[k].dial = Number(v) || 0;
    slots[k].now = -1; // your hand: no glide
}
function mood(k, m) {
    k = (k | 0) - 1;
    if (k >= 0 && k < N) slots[k].mood = Math.max(0, Math.min(5, m | 0));
}
function lo(k, v) {
    k = (k | 0) - 1;
    if (k >= 0 && k < N) { slots[k].lo = Number(v) || 0; slots[k].sent = null; }
}
function hi(k, v) {
    k = (k | 0) - 1;
    if (k >= 0 && k < N) { slots[k].hi = Number(v) || 0; slots[k].sent = null; }
}
// "axes c e x s t": the crowd's five moods from the bridge
function axes() {
    var a = arrayfromargs(arguments);
    for (var i = 0; i < 5; i++) if (typeof a[i] === 'number') crowd[i] = a[i];
}

function tick() {
    for (var k = 0; k < N; k++) {
        var s = slots[k];
        var g = goal(s);
        if (s.now < 0) s.now = g;
        else s.now += Math.max(-GLIDE, Math.min(GLIDE, g - s.now));
        var pos = (s.lo + s.now * (s.hi - s.lo)) / 100; // 0-1 of the parameter's range
        var value = s.min + (s.max - s.min) * clampUnit(pos);
        if (s.quant) value = Math.round(value);
        if (s.sent !== null && Math.abs(value - s.sent) < 1e-5) continue;
        s.sent = value;
        outlet(3, k + 1, Math.round(s.now * 100));
        if (s.id) outlet(0, k + 1, value);
    }
}

// the patch's v8.codebox sends "bang" nowhere; keep Max quiet about it
function bang() {}
