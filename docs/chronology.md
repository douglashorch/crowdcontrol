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
| Main Clock | 1/32, 1/24, 1/20, **1/16**, 1/12, 1/10, 1/8, 1/6, 1/5, 1/4, 1/3, 1/2, 1/1 | The pulse every lane counts in. 1/12 and 1/24 are triplets, 1/10 and 1/20 quintuplets. One per drum. |
| Clock | / 1 to / 16 | A lane steps once every N pulses. /1 = every 16th, /2 = every 8th, /4 = every beat. |
| Steps | 1 to 8 | Pattern length in steps. Steps × Clock = how long one cycle lasts. |
| Fills | 1 to 8 | Hits in the pattern, spread as evenly as possible (Euclidean). 2 of 8 = `x...x...`, 3 of 8 = `x..x..x.`, 4 of 8 = `x.x.x.x.`. |
| Shift | 1 to 8 (1 = none) | Rotates the lane's pattern later by (Shift - 1) steps. One per lane. |
| Pitch | a note | Which of the track's sounds the lane plays. |
| Mode | Euclid / User | Euclid computes the pattern; User plays a hand-drawn grid. Kept on Euclid. |
| Trigger | 0 to 100 % | Chance each hit plays. One knob per drum, but each lane rolls its own dice. Below 100 % the pattern breathes. |
| Reset Interval | None, Bar, Rnd, 1 to 16 beats | Restarts every lane. Bar keeps odd lengths in line with the bar; 5 or 7 beats makes a 5/4 or 7/4 cycle over the 4/4. |
| Swing | -100 to 100 % | Swing for all four lanes. |
| Mute | on / off | Never used: the Hub silences a lane instead (see below). |

## How the set wires it (what the performer can reach)

Most Chronology knobs are tied to rack macros, so the performer turns the
macros:

| What | Where | Scope |
|---|---|---|
| Pitch | part rack (KIK V3, SNARE V3, ...) macros 1-4 | per lane, 4 sounds each |
| Clock | part rack macros 9-12 | per lane |
| Fills | part rack macros 13-16 (also the BeatStep, ch 12 CC 20-47) | per lane |
| Trigger | top rack DRM CHRONO V2.2 macros 1-4 | per drum |
| Shift | on each Chronology, Shift 1-4 (parameters 32-35), no macro | per lane (freed from the macros 2026-12-03) |
| Steps | top rack macros 9-12 | per drum: all four lanes together |
| Reset Interval | top rack macros 13-16 | per drum |
| Main Clock, Swing, Mode | on each Chronology | Main Clock and Swing per drum, Mode per lane |
| Silence a lane | the drum track's Hub, "Receive" of its letter | per lane |

Each lane's Pitch macro covers 4 neighbouring notes, so each lane chooses
between 4 sounds and the 4 lanes together cover all 16 of the track's pads:

| Drum | Lane 1 | Lane 2 | Lane 3 | Lane 4 |
|---|---|---|---|---|
| Kick | 24-27 | 28-31 | 32-35 | 36-39 |
| Snare | 36-39 | 40-43 | 44-47 | 48-51 |
| Perc | 48-51 | 52-55 | 56-59 | 60-63 |
| Cymbals | 60-63 | 64-67 | 68-71 | 72-75 |

Steps is one macro for a drum's four lanes, but each lane has its own
range. On the cymbals, at Steps 8 lane 2 runs 5 steps and lane 3 runs 6
(lane steps = round(1 + (Steps - 1) x (lane max - 1) / 7)).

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

## Which lane is which sound (VRAC+)

VRAC+ (the drum resynth in each track) holds 16 pads. Each lane's 4 pads
are 4 versions of one sound and share a choke group.

| Drum | Lane 1 | Lane 2 | Lane 3 | Lane 4 |
|---|---|---|---|---|
| Kick | main kick (his) | punchy kick | long low boom | impact kick |
| Snare | hard snare, and the roll | dark snare (ghost notes) | body / tom | **the clap** |
| Cymbals | hat: sound 1 closed to sound 4 open | tight hats | long hats / ride | crash |
| Perc | short perc | claps | short perc | snappy clap |

## Grooves are written as grids

A lane can only play one evenly spaced rhythm. So each groove is written as
a grid per lane, one character per sixteenth (`x` = hit), and
`compileDrum` finds the Steps (per drum) and each lane's Shift, Clock and
Fills that play exactly those grids. Everything stays in Euclid mode: the
grids are only the target, Chronology gets plain Euclid knob values. A rhythm that one lane cannot play is built from two or more
lanes. Example: the breakbeat kick is lane 1 (`x.........x.....`) plus
lane 2 (`..x.............`) on one bar and lane 3 (`.......x........`) on
the next. The style library is `conductor/grooves.js`; the tests check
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
  offbeat open hat, 16th tight hats; eighth hats, percussion and ghost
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
the impact kick and the crash on the downbeat, the open hat, no snare and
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
