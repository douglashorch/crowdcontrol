# The drum engine

How the drums in the FlowMaster set are generated, as read from
`FM-CrowdControl_V1_2.als`. Regenerate with:

```sh
python3 tools/seeds_inspect.py "FM-CrowdControl_V1_1 Project/FM-CrowdControl_V1_2.als"
```

## Signal path

```
CHRONOLOGY track
  DRM CHRONO V2.2 rack
    KIK V3       -> Chronology (4 lanes) -> Hub Z Y X W -> KICK
    SNARE V3     -> Chronology (4 lanes) -> Hub V U T S -> SNARE
    CYMBALS V3   -> Chronology (4 lanes) -> Hub R Q P O -> CYMBALS
    PERCUSSION V3-> Chronology (4 lanes) -> Hub N M L K -> PERCUSSION

KICK / SNARE / CYMBALS / PERCUSSION tracks
  Hub (receives its 4 letters) -> [SQ Sequencer on snare, cymbals, perc]
  -> VRAC+ (sampler) -> Mapr16x2 rack (ch 1 CC 32-47) -> DRM UTIL rack
  -> DRUMS group (Drum Bus, Roar, OTT, Filter, Delay) -> Return A
```

Each Chronology lane is a Euclidean step pattern (Steps, Fills, Shift, Clock
division) that plays one MIDI note (Pitch) into the drum track's sampler, so
each drum track has up to four voices, e.g. four kick sounds.

## State that can be edited outside Live

Chronology saves its step grids and 64 preset slots as JSON inside the set.
Each slot holds every lane's Steps, Fills, Shift, Clock, Pitch, Mute and
grid. Selfie (PRESETS track) recalls those slots across devices; SelfiePlayer
steps through slots 1 to 64 automatically when active.

The slots read as an arrangement: in slot 1 only one kick lane plays, and
later slots unmute snare, cymbal and percussion lanes and densify grids.

## As saved

Only kick lane 1 is unmuted (`x...x...`); every snare, cymbal and
percussion lane is muted. Opening the set without recalling a preset plays
a kick alone.
