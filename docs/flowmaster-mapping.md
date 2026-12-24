# Crowd Control on the FlowMaster set

Analysis of `FM-CrowdControl_V1_1.als` (Live 12.4, 129 BPM, root F, Scale
mode on) and a proposed mapping of the five axes onto macros that already
exist. Regenerate the raw inventory with:

```sh
python3 tools/als_inspect.py FM-CrowdControl_V1_1.als
```

## What the set is

- **A played instrument, not a clip set.** There are no named clips and no
  arrangement. Drums come from step sequencers (Chronology, SQ Sequencer)
  through VRAC+; Bass, Lead and Cine synths are played from Push; Syndicate,
  DRUW and Scaler are generative or assistive. So Complexity can drive
  generative devices (Deviate, arpeggiators, Note Echo) directly. No clip
  ladders are needed.
- **The three synths share one macro layout**: Sound, Deviate, Movement,
  Saturation, Rhythm Filter, Rate, Auto Filter, Delay (+ Reverb). Each one
  fans out to a dozen or more inner parameters, so a single mapping per macro
  already moves a lot.
- **The drum group rack** has EQ Low/Mid/High, Drum Bus, Roar, OTT, Filter
  and Delay.
- **Returns A to D are instrument buses.** Drums, Bass, Lead and Cine run
  "Sends Only" into them. Their META FX racks are switched off and mapped to
  channel 3 CC 1 to 8.
- **All three synths follow the set's scale** (each has a Scale device set
  to "use current scale"). Changing Live's scale changes all three at once.

## Existing MIDI mappings

249 hardware mappings on channels 1, 3, 4, 9, 12 and 16. Live matches on
channel and CC regardless of which input they arrive on, so Crowd Control
now sends on **channel 15**, which nothing uses.

Live allows only one external MIDI mapping per parameter. None of the macros
below is mapped today, so nothing has to be unmapped. Return E (Feedback)
macros are already on channel 1 CC 48 to 50 and are left alone.

## Proposed mapping

With Live's linear mapping, the crowd's centre lands halfway between a
mapping's min and max. The ranges below put that centre on the macro's
current value where they can. Where a macro sits at 0 today, the centre (the
"home" column) lands a little above it.

| Axis (ch 15) | Track | Macro | Now | Min–Max | Home |
|---|---|---|---|---|---|
| **Colour** CC 20 | Bass | M7 Auto Filter | 58 | 40–88 | 64 |
| | Lead | M7 Auto Filter | 75 | 24–104 | 64 |
| | Cine | M7 Auto Filter | 76 | 24–104 | 64 |
| **Energy** CC 21 | Bass | M3 Movement | 82 | 52–112 | 82 |
| | Lead | M3 Movement | 74 | 44–104 | 74 |
| | Cine | M3 Movement | 54 | 24–84 | 54 |
| **Complexity** CC 22 | Bass | M2 Deviate | 62 | 32–92 | 62 |
| | Lead | M2 Deviate | 0 | 0–40 | 20 |
| | Cine | M2 Deviate | 0 | 0–40 | 20 |
| | Lead | M6 Rate | 8 | 0–40 | 20 |
| | Cine | M6 Rate | 45 | 15–75 | 45 |
| **Space** CC 23 | Lead | M8 Delay + Reverb | 38 | 8–68 | 38 |
| | Cine | M8 Delay + Reverb | 40 | 10–70 | 40 |
| **Texture** CC 24 | Bass | M4 Saturation | 32 | 2–62 | 32 |
| | Lead | M4 Saturation | 62 | 32–92 | 62 |
| | Cine | M4 Saturation | 63 | 33–93 | 63 |

The Auto Filter macros drive Live's DJ filter, which is neutral at 64: down
is a low-pass (darker), up a high-pass (lighter). That makes Colour's centre
"no filter", so Lead and Cine lose the slight high-pass they have today.

Bass is left out of Space on purpose: wet low end smears on a club system.

## The drums: the crowd's own effects (V1_9 on)

Out of date: since 2026-12-23 these are macros 1 to 8 of the drums' own Crowd
FX rack, see docs/crowd-fx.md.

Macros 1–8 of the DRUMS rack are the artist's alone: the crowd no longer
moves Filter, Drum Bus, Roar, OTT or Delay. The crowd has macros 9–16, each on
its own "Crowd ..." device after his chain, before the rack's Limiter
(`tools/drum_crowd_fx.py`). Bipolar macros rest at 64, where they do nothing;
one-sided macros rest at 0 (off) and the crowd's steps raise them.

| Macro | Category (phone) | CC | Device: what it moves | Rest |
|---|---|---|---|---|
| M9 Crowd Tone | Tone | 20 | EQ Three: high band −8 dB … +4 dB | 64 = flat |
| M10 Crowd Filter | Tone | 20 | Auto Filter DJ: low-pass … off … high-pass | 64 = off |
| M11 Crowd Punch | Intensity | 21 | Drum Buss transients: softer … sharper hits | 64 = as is |
| M12 Crowd Glue | Intensity | 21 | Glue Compressor: threshold 0 … −20 dB, makeup 0 … +6 dB | 0 = off |
| M13 Crowd Drive | Grit | 24 | Drum Buss drive + crunch 0 … 50 % | 0 = clean |
| M14 Crowd Repeat | Motion | 22 | Beat Repeat chance 0 … 50 % (mixed in) | 0 = off |
| M15 Crowd Room | Space | 23 | Reverb dry/wet 0 … 30 %, decay 0.9 … 4 s | 0 = dry |
| M16 Crowd Width | Space | 23 | Utility width 20 % … 180 % (bass kept mono) | 64 = as is |

## Things to check by ear

- **Saturation is not only saturation** on Lead and Cine. It also moves gate
  length and the duration and bend chances in Deviate, so Texture will
  change rhythm a little too. If that blurs it with Complexity, drop those
  inner mappings from the Saturation macro.
- **Movement** is a mixed macro (saturation drive, body and envelope on
  Bass). Confirm it reads as "intensity" before giving it to Energy.
- **Deviate at home 20** on Lead and Cine adds some randomness compared with
  now. Use 0–20 instead if the default sound should stay as it is.

## What macros cannot do

These need a Max for Live device listening to the same CCs:

- **Mode for Colour.** Switching Live's scale (for example Lydian down to
  Phrygian on root F) recolours all three synths at once. The scale is not a
  mappable parameter, but a Max device can set it through the Live API, on
  the bar line.
- **Stepped choices.** Rhythm Filter (M5) and Sound (M1) select between
  chains. Crossing a threshold and switching on the next bar sounds
  deliberate; sweeping them continuously would not.
- **Drum density.** The Chronology rack's Trig and Steps macros look like
  the right Complexity and Energy controls for drums, but their effect needs
  hearing first.

## Building the mapped set

`FM-CrowdControl_V1_1 Project/FM-CrowdControl_V1_2.als` is `V1_1` with the table above written in,
from `sets/flowmaster-mapping.json`:

```sh
python3 tools/als_map.py "FM-CrowdControl_V1_1 Project/FM-CrowdControl_V1_1.als" sets/flowmaster-mapping.json "FM-CrowdControl_V1_1 Project/FM-CrowdControl_V1_2.als"
```

The script adds Live's own mapping entries to those 21 macros and sets their
min/max; nothing else in the file changes. To change a range, edit the JSON
and run it again. The sets live in the project folder itself, so Live finds
the project's samples when the repo is cloned into the CrowdControl folder.
