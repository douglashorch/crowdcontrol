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
| | Drums group | M7 Filter | 64 | 34–94 | 64 |
| **Energy** CC 21 | Drums group | M4 Drum Bus | 55 | 20–90 | 55 |
| | Drums group | M6 OTT | 30 | 0–60 | 30 |
| | Bass | M3 Movement | 82 | 52–112 | 82 |
| | Lead | M3 Movement | 74 | 44–104 | 74 |
| | Cine | M3 Movement | 54 | 24–84 | 54 |
| **Complexity** CC 22 | Bass | M2 Deviate | 62 | 32–92 | 62 |
| | Lead | M2 Deviate | 0 | 0–40 | 20 |
| | Cine | M2 Deviate | 0 | 0–40 | 20 |
| | Lead | M6 Rate | 8 | 0–40 | 20 |
| | Cine | M6 Rate | 45 | 15–75 | 45 |
| **Space** CC 23 | Lead | M8 Delay + Reverb | 38 | 8–68 | 38 |
| | Cine | M8 Delay + Reverb | 40 | 10–70 | 40 |
| | Drums group | M8 Delay | 0 | 0–30 | 15 |
| **Texture** CC 24 | Bass | M4 Saturation | 32 | 2–62 | 32 |
| | Lead | M4 Saturation | 62 | 32–92 | 62 |
| | Cine | M4 Saturation | 63 | 33–93 | 63 |
| | Drums group | M5 Roar | 23 | 0–46 | 23 |

The Auto Filter macros drive Live's DJ filter, which is neutral at 64: down
is a low-pass (darker), up a high-pass (lighter). That makes Colour's centre
"no filter", so Lead and Cine lose the slight high-pass they have today.

Bass is left out of Space on purpose: wet low end smears on a club system.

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
