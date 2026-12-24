# Playing the drums with Chronology

How the performer plays the FlowMaster drums through Chronology (Seeds 1.9),
read from the Seeds Reference Manual, the Chronology device file, the
`FM-CrowdControl_V1_5.als` set and the open set over OSC (2026-12-03).
The drums stay in Chronology: the performer only turns its knobs.

## What one Chronology does

Four lanes, each a step pattern that plays one MIDI note into its drum
track. The drum tracks' samplers (VRAC+) hold 16 sounds each.

| Control | Values | What it does |
|---|---|---|
| Main Clock | 1/32, 1/24, 1/20, **1/16**, 1/12, 1/10, 1/8, 1/6, 1/5, 1/4, 1/3, 1/2, 1/1 | The pulse every lane counts in. **Crowd Control keeps it on 1/32** (his call 2026-12-22, conductor/mainclock.js): half-time, 8ths and quarters come from each lane's Clock; only the triplet and quintuplet spices leave it. 1/12 and 1/24 are triplets, 1/10 and 1/20 quintuplets. One per drum. |
| Clock | / 1 to / 16 | A lane steps once every N pulses. /1 = every 16th, /2 = every 8th, /4 = every beat. |
| Steps | 1 to 8 | Pattern length in steps. Steps × Clock = how long one cycle lasts. |
| Fills | 1 to 8 | Hits in the pattern, spread as evenly as possible (Euclidean). 2 of 8 = `x...x...`, 3 of 8 = `x..x..x.`, 4 of 8 = `x.x.x.x.`. |
| Shift | 1 to 8 (1 = none) | Rotates the lane's pattern later by (Shift - 1) steps. One per lane. |
| Pitch | a note | Which of the track's sounds the lane plays. |
| Mode | Euclid / User | Euclid computes the pattern; User plays a hand-drawn grid. Kept on Euclid. |
| Trigger | 0 to 100 % | Chance each hit plays. One knob per drum, but each lane rolls its own dice. Below 100 % the pattern breathes. |
| Reset Interval | None, Bar, Rnd, 1 to 16 beats | Restarts every lane. Bar keeps odd lengths in line with the bar; 5 or 7 beats makes a 5/4 or 7/4 cycle over the 4/4. |
| Swing | -100 to 100 % | Swing for all four lanes. |
| Mute | on / off | Silences a lane. A muted lane also stops the synths it clocks. |

## How the set wires it (what the performer can reach)

Most Chronology knobs are tied to rack macros, so the performer turns the
macros:

| What | Where | Scope |
|---|---|---|
| Pitch | part rack (KIK V3, SNARE V3, ...) macros 1-4 | per lane, 16 pads (the drummer uses 4) |
| Clock | part rack macros 9-12 | per lane |
| Fills | part rack macros 13-16 (also the BeatStep, ch 12 CC 20-47) | per lane |
| Trigger | top rack DRM CHRONO V2.2 macros 1-4 | per drum |
| Shift | on each Chronology, Shift 1-4 (parameters 32-35), no macro | per lane (he unmapped the shared macro 2026-12-22; before that macro 5 moved all 16) |
| Steps | on each Chronology, Steps 1-4 (parameters 36-39), no macro | per lane (unmapped 2026-12-22) |
| Reset Interval | macro 6 on each part rack | per drum (unmapped from the top rack 2026-12-22) |
| Main Clock, Swing, Mode | on each Chronology | Main Clock and Swing per drum, Mode per lane |
| Silence a lane | its Mute (since 2026-12-22 the Hub ports are his: never sent, `CONDUCTOR_HUB` in shared/live.js) | per lane |

Since his rebuild of 2026-12 each lane has its own VRAC+ sampler with 16
pads (16 versions of one sound), and the lane's Pitch macro (0-127) turns
through all 16. Lane 1 plays notes 0-15, lane 2 16-31, lane 3 32-47, lane 4
48-63, the same on all four drum tracks. The drummer uses four of the 16
per lane (`shared/kit.js`).

Each lane has its own Steps, 1-8. The programs plan one Steps per drum;
`mainclock.js` turns that into each lane's own (`steps.perc.2`).

## Exactly how a lane plays (read from the Chronology patch)

`shared/chronology.js` is an exact model, read from Chronology.amxd itself
("p euclidean_config", "p master_clock"):

- **Pattern.** A counter starts at Steps. Each step: if the counter is at
  least Steps, the step is a hit and the counter goes up by Fills - Steps;
  otherwise it goes up by Fills. The first step is always a hit.
- **Shift.** Rotates the pattern later by (knob - 1) steps. The knob shows
  1 for "no shift"; the performer's shift n is the knob's n + 1. Each lane
  has its own Shift knob.
- **Trigger.** One knob per drum. Each lane rolls its own dice for every
  hit (a "random 100" in each lane's output), so a hit that two lanes play
  together is lost only when both dice miss.
- **Clock.** One pulse counter for all four lanes. A lane steps when the
  counter divides by its Clock. So Clock /4 with Steps 8 is one pattern
  every 32 sixteenths.
- **Reset.** Reset Interval (and Play) sets the counter and every lane back
  to step 1. With Reset "Bar", every bar starts fresh on the downbeat, so a
  7-step pattern is cut off and restarted each bar.

## Drift and reset (read from the patch 2026-12-22)

Built for Minimal (`conductor/drift.js`): hand drum in 5, clave in 3, home at
every 16-bar line. Not heard in Live yet.


- With Reset Interval None a lane's cycle is Steps x Clock pulses and runs on
  over the bar line. With Bar every lane restarts on each downbeat, so a 3- or
  5-figure is cut every bar and never drifts (24 of 30 programs do this now).
- A change of Clock or Steps in mid-run keeps the lane's place, so where it
  lands depends on its history: change those only at a reset. Fills, Shift
  and Pitch keep the lane's place too and are safe.
- Reset button: note 1 on channel 12, all four Chronologies (V2.2). It acts
  when it arrives; the lanes then start on the next clock pulse. Not timed live.
- Reset without a message to time: set the Interval from None to Bar during
  the last bar of a phrase, back to None during the next bar. Chronology's
  own bar counter does the restart. To check in Live: that this counter
  still sits on the bar when Live was started in mid-bar.
- Cycles: a hit every 3 sixteenths 3 bars, every 5 5 bars, 7 steps 7 bars,
  3 and 5 together 15 bars. One bar longer (4, 8, 16) the last bar equals the
  first, so a reset there repeats a bar instead of jumping in the pattern.
- Silenced lanes, old varied programs: one Shift for 16 lanes 7.4 %, one
  Shift per drum 3.1 %, free lanes 0.

## Which lane is which sound (VRAC+)

Read from the names he gave the samplers in V2.2. `shared/kit.js` is the one
place in the code that says this; `test/kit.test.js` checks the patterns.

| Drum | Lane 1 | Lane 2 | Lane 3 | Lane 4 |
|---|---|---|---|---|
| Kick | main kick: the floor | long kick (808): second kick of a break, skip kicks | toms: fills, tribal gallops | rumble: between the kicks (techno) |
| Snare | snare: backbeat of breaks, rolls | **clap**: backbeat of techno and house | rim shot: off-beat groove | ghost snare: quiet hits between |
| Cymbals | closed hat: 8ths and 16ths | open hat: the offbeat pump | ride: on the beat, big sections | crash: first beat of a section |
| Perc | shaker: soft 16ths | hand drum: warmth, 3-3-2 | clave: accents, 3 and 5 against 4 | noise: stabs of colour |

Solid drums (his ask 2026-12-22): kicks, snares and cymbals play every hit
(Trigger 100 %), the evolution turns only percussion rhythms, swing leans only
the 16ths between the 8ths, and 1.2 s after a new groove the bridge reads the
drums back and sends again what Live did not take.

In sets saved before 2026-12-22 one macro (Shift Kick) turns the Shift of all
16 lanes together.
A rhythm that does not fit the bar's shared Shift rests (`mainclock.js`), so
the grids of a program are chosen to share one: see the top of `programs.js`.

## Grooves are written as grids

A lane can only play one evenly spaced rhythm. So each groove is written as
a grid per lane, one character per sixteenth (`x` = hit), and
`compileDrum` finds the Steps (per drum) and each lane's Shift, Clock and
Fills that play exactly those grids. Everything stays in Euclid mode: the
grids are only the target, Chronology gets plain Euclid knob values. A rhythm that one lane cannot play is built from two or more
lanes. Example: the four kicks of the Amen are the main kick
(`x..........x....`) plus the long kick (`..x.......x.....`). The style library is `conductor/grooves.js`; the tests check
every bar of every style, energy and complexity on the exact model.

Percussion moves by turning one percussion lane's Shift knob at a time.
Each style keeps a short list of turns that sound right (techno 0 3 4 6 7,
breaks 0 2 4 6, house 0 1, progressive all 8).

## Trigger chance

Trigger is how the drums thin out and lock in:

- **Kick:** always 100 %. The floor never gambles.
- **Hats and percussion:** a chance per style and energy, for example
  techno hats 70 % at energy 0 up to 100 % at 5, percussion 60 % to 100 %.
  Above complexity 2 the percussion gambles 5 % more per step.
- **Breakdown:** hats 10 % lower, percussion 15 % lower.
- **Into a drop:** during the 4-bar roll the hats and percussion rise to at
  least 70, 80, 90, then 100 %.
- **Always 100 %:** the drop bar (every drum), a bar with the crash (hats),
  a fill (the drums that play it).
- **Breaks, from energy 3 and complexity 2:** the snare gambles at 85 %.
  Lane 2 plays dense ghosts (`.x.x..x..x.x..x.`) that come out different
  every bar, and the clap (lane 4) doubles the hard snare on 2 and 4, so a
  backbeat hit is lost only when both lanes miss (about 2 in 100).

## Styles

- **Techno** (home): kick on every beat, clap (snare 4) on 2 and 4,
  offbeat open hat, 16th closed hats; eighth hats, percussion and ghost
  snares join as energy rises; the hard snare doubles the clap at the peak.
- **Breaks**: kick `x.........x.....` plus a punch or boom that changes
  every other bar, hard snare on 2 and 4, ghost snares, swung hats. From
  complexity 2 the percussion restarts every 5 beats (5/4 over the 4/4),
  from 3 on triplets every 7 beats, from 4 on quintuplets.
- **House**: kick on every beat, clap on 2 and 4, offbeat open hat, swung
  16th hats and shaker, a perc clap on 2 and 4.
- **Progressive**: kick on every beat, no swing, a rolling shaker, the clap
  only from energy 3, layers added one at a time.

The style changes on its own after each drop (techno, techno, techno,
breaks, breaks, techno, house, progressive), or by the panel's Drums
buttons or a steer word (techno, breakbeat, house, progressive, auto).
A chosen style starts on the next 4-bar line.

## Rolls and drops

The roll is snare lane 1, in the 4 bars before a drop: quarters, eighths,
sixteenths, then thirty-seconds (Main Clock 1/32) with the kick out. Its
sound rises each bar. The drop bar is one hard bar: kick on every beat,
the long 808 and the crash on the downbeat, the open hat, no snare and
no percussion. The roll never runs past the drop.

## Not used yet

- User mode (hand-drawn grids) and the 64 preset slots Selfie recalls.

## The drummer (the Drum Lab page)

His layout (2026-12-03), top to bottom:

- **Genre row:** Techno, Melodic Techno, House, Trance, Breaks, Drum & Bass
  (`GENRES` in `conductor/programs.js`). A press turns the variation row over
  to that genre at once and starts its first variation at Live's launch point.
- **Variation row:** six programs per genre (Techno: Berlin, minimal, rolling,
  hardgroove, hard techno, dub; Melodic Techno: dark melodic, hypnotic, peak
  melodic, organic, indie dance, cinematic; House: classic, deep, tech house,
  garage, progressive, hard house; Trance: uplifting, progressive, tech
  trance, psy, hard trance, 90s; Breaks: nu-skool, Amen, big beat, Florida,
  broken, electro; Drum & Bass: two-step, jungle, roller, liquid, neurofunk,
  half-time). Each starts from a standard pattern for its style and sets
  Live's tempo (GROOVE OFF puts it back). A press waits for Live's launch
  quantization, like a clip.
- **The genre picks the melody too.** While the Drum Lab plays, the melody
  player (`conductor/melody.js`) plays lead, cine and bass in the genre's
  style (each genre's `melody`, changed per program; `melodyOf`). Techno is
  not melodic: no lead, no chords, the bass on the key's home note (dub
  techno adds one stabbed chord). Melodic Techno: an arpeggio, pads, a
  rolling bass. Trance: a 16th arpeggio, pulsing chords, a rolling bass.
  House: chord stabs and an offbeat bass. MORE / LESS thin or fill the
  melody with the drums; Build climbs and leaves a silent bar before the
  crash; Breakdown floats the lead up; Lighter / Darker add to the genre's
  tone. The key stays Live's.
- **Move row** (`conductor/moves.js`). Green = plays the same every time,
  yellow = different every press. One-shots wait for their place in the
  phrase: Fill (green, last bar of the 4), Big Fill (yellow, last bar of the
  8), Build (yellow, a roll speeding up to the end of the 8, then a crash),
  Breakdown (green, from the next 8-bar line: 8 bars, kick muted), Drop
  (green, kick muted on the last bar of the 8, then a crash and one level up),
  Switch (yellow, a new cycle on the next 8-bar line). Toggles stay on until
  pressed again: Open Hats, Hats 16ths, Ride, Thin, Crunch, Clean (green);
  Ghost Snares, Kick Skip, Perc Shuffle (yellow); and the spices
  (`conductor/spices.js`).
- **Controls:** LESS / MORE (base level 0-4), YOURS, HOLD (repeat this bar so
  you can save it in Selfie).

Phrases count from the bar the groove started, not from Live's bar numbers,
so a groove started on a djay phrase stays on djay's phrases when Live's
bars drift over Link.

`conductor/drummer.js` plays a program in 32-bar cycles: the level rises by
8-bar blocks (base, +1, +1, +2), one move comes in per block, a small fill
ends every 4th bar, a big one every 8th, a turn (kick out, a roll, a chop)
the 32nd, and a crash opens each 8 from level 2. Nothing stands still: on top
of that, one small change every 4 bars (a rotation, a hit more or less, a
sound, a Trigger chance) on the hats, percussion and ghost lanes, adding up
through the cycle. The kick floor and the backbeat never move and never
gamble.

A silent lane is MUTED and keeps a pattern (the last one it played, or the
core's); the Hub stays open. Unmute it on the Beatstep and it plays.

The room (the Crowd Control app) steers the drums: energy = the level and
the hats' and percussion's Trigger %; complexity = how often the groove
changes (every 8, 4 or 2 bars); texture = Pitch of kick, snare and
percussion (smoother = cleaner, grittier = boom and crunch); colour = the hat
sound (darker = closed, lighter = open) and the ride (out when darker, in
when lighter); space = the effect macros, as before.

YOURS reads the four Chronology devices as they are now (say, a Selfie
preset you just recalled) and evolves that: one knob turns per 8 bars, the
anchors stay, and every 32 bars it comes home to your preset.

Steer words: "groove genre <id>", "groove var <1-6>", "groove move <id>",
"groove <program id>", "groove yours", "groove more|less|hold|off".

TouchOSC: `FM-CrowdControl_V1_1 Project/Crowd Drum Lab.tosc`, built by
`~/dev/touchosc-ableton/scripts/build_crowd_lab.py` (buttons read from
programs.js, moves.js and spices.js). Its OSC connection: host = the Mac,
send port 9110, receive port 9111.

The drummer writes Chronology's own knobs, like Selfie does, so a rack macro
on Push can show a value the device no longer has.

## Macro sync (after a Selfie recall)

Selfie sets the Chronology knobs directly, so the macros that drive them
(and Push, which shows the macros) can be left showing old values. The
bridge watches for this about twice a second (bridge/macro-sync.js). When a
macro no longer matches its knobs, and nothing is moving, it moves the macro
to the value that matches. The sound does not change: the knobs are already
there.

- The links (which macro drives which knob) come from the newest saved set
  in the project folder. Link a knob to a macro, save a new version, and the
  bridge picks it up within 30 seconds.
- It leaves a macro alone, and says so in the bridge log, when its knobs
  disagree, or when the same macro also drives a synth knob (matching it
  would change that sound).
- It pauses while the conductor plays, because the conductor writes the
  macros itself. Start the bridge with `--no-macro-sync` to switch it off.

## The melody on the drum lanes (2026-12-22)

`conductor/melodyclock.js` plans which lane each Crowd Melody device follows,
bar by bar, from the exact hits of every lane. A part leaves a lane on the
same bar line that lane goes quiet, and its phrase is written again for the
new lane's hits (nearest hit; same 4 bars, same chords). Lanes with Trigger
under 100 % are used only when nothing else runs. On the device the grid sits
one column early: the bar's first note is the loop's last column.

## The melodies' own Chronology (2026-12-23)

A rack named "Crowd Melody" on the CHRONOLOGY track clocks the Crowd Melody
devices; the drums no longer do. `conductor/melodylanes.js` picks the rhythms,
`bridge/melody-chrono.js` turns the knobs.

The four lanes are a palette of pulses; any device may take any of them.

| Lane | Hub | Pulse | Who takes it |
|---|---|---|---|
| 1 | J | quarters | bass and sub; pads, ambience and effects |
| 2 | I | 8ths | lead; keys; a cine line; bass when Harder, or between the beats when Looser |
| 3 | H | 16ths | acid |
| 4 | G | broken: 3-3-2, 5 of 8, or dotted 8ths | lead, acid, keys or cine when the melody asks (Looser: lead and acid) |

- A part changes its pulse on a 16-bar line, one part at a time, and keeps its tune; a new melody may choose again at once, and brings its own broken rhythm.
- With KEYS in the set, saw, acid and keys play in 8-bar scenes of one or two voices, never three: saw, saw + keys, keys + acid, acid, saw + acid. Each scene shares a voice with the next. Darker leaves the keys out, Brighter gives them more. A muted track gets no scene of its own.
- Keys (`conductor/keyswriter.js`): the high line, in the saw's rests. Beside another voice the acid rests where that one strikes, except on the downbeat.
- Pads: one held chord every second bar, silent when two voices play. Ambience: 4 of every 8 bars. Effects (track CINEMATICS): one hit every 16 bars. Bigger, Harder and Dirtier bring more, Smaller and Softer less.
- Part menu of Crowd Melody: Lead, Pads, Bass, Acid, Sub, Keys, Amb, FX (UDP 9131-9138). Only one device per Part gets notes, so a device that shares its Part takes the one its track name says (`bridge/crowd-trigger.js`, BY_NAME), once.
- No lane is ever muted while the conductor plays: rests are in the grids. Trigger 100, Swing 0, so no hit is lost.
- START notes his knob values, STOP puts them back. A Selfie recall is put right within about 2 seconds.
- Knobs held by a macro are turned on the "Crowd Melody" rack. Hub letters are read, never written.
- Each Part has its own port: Lead 9131, Cine 9132, Bass 9133, Acid 9134, Sub 9135. Two devices with one Part: only one is written.
- Without this rack the melodies follow the drum lanes as before (`conductor/melodyclock.js`).
- A device only ever gets one of these letters, or A while it rests. A lane mute would silence every device on that lane (LOW and BASS SYNTH share J).
- Notes stay in view: a resting part keeps its grid and its Clock menu goes to A (nothing sends on A). Every 8 bars each device counts again; the grid shifts by one column for a moment, it is never emptied.

## START and STOP in layers (2026-12-23)

`conductor/layers.js`. Everything at once gave a CPU spike, so the parts come
in one by one over 4 bars:

| Bar after START | Drums (on the bar line) | Melody devices on (mid-bar, silent) | Their notes |
|---|---|---|---|
| 1 | KICK | Bass, Sub | from bar 2 |
| 2 | SNARE | Lead, Acid | from bar 3 |
| 3 | CYMBALS | Keys, Pads | from bar 4 |
| 4 | PERCUSSION | Ambience, FX | from bar 5 |

- A drum track that is not in yet plays on as he left it.
- STOP goes the same way back: the last in goes out first, the kick last.
  Melody devices go off in the middle of a bar, drums go back on the bar line.
- The steps of a STOP wait for each other (300 ms at least), so a slow Live
  never gets them all at once.
- START in the middle of a STOP keeps the copy of his values from the first
  START. The Host off gives everything back at once, as before.
- Song standing still: a STOP step every 0.4 s.
