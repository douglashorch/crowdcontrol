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

## The note craft: fills, take-aways, answer bars (built 2026-12-12)

Code: `conductor/craft.js`, used by `programBar` in `conductor/drummer.js`. Tests: `test/craft.test.js`.

Before this, every variation played a small fill on every 4th bar and a big fill on every 8th bar: 4 small and 3 big fills per 32 bars. Now the genre sets how the drummer marks a phrase, and the variation leans it. Bar 32 is the turn, as before. A fill button plays at once, as before.

Three tools:

- **Fill**: the variation's own small or big fill (`programs.js`), less often.
- **Take-away**: a group of lanes is silent for the bar before the line. The groups: the hats, the percussion, hats and percussion, the second kick. Kick 1 (the floor) and the snares are in no group.
- **Answer bar**: bar 2 of a 4-bar phrase adds one hit on a lane that is silent in that bar (a ghost snare, a rim shot, a low kick, an open hat, a percussion hit), or takes the main hat out. A cycle keeps one answer, so the ear hears a call and its answer.

Measured over 40 cycles of 32 bars (count per cycle, room neutral):

| Genre | Variation | Small fills | Big fills | Take-aways | Answer bars |
|---|---|---|---|---|---|
| Techno | Berlin | 1.1 | 1 | 3.7 | 2 |
| Techno | Minimal | 0.6 | 0 | 5.4 | 2 |
| Techno | Rolling | 0.9 | 1 | 3.8 | 2 |
| Techno | Hardgroove | 1.6 | 2 | 2.5 | 4 |
| Techno | Peak | 1.4 | 2 | 2.6 | 2 |
| Techno | Dub | 1.0 | 0 | 4.1 | 2 |
| Melodic | Afterlife | 1.5 | 1 | 3.0 | 2 |
| Melodic | Hypnotic | 0.7 | 0 | 4.9 | 2 |
| Melodic | Peak melodic | 1.2 | 2 | 2.3 | 2 |
| Melodic | Organic | 1.4 | 0 | 4.0 | 4 |
| Melodic | Uplifting | 1.6 | 2 | 2.1 | 2 |
| Melodic | Prog trance | 1.6 | 1 | 3.0 | 2 |
| House | Classic | 2.3 | 2 | 1.4 | 4 |
| House | Deep | 1.7 | 1 | 2.7 | 4 |
| House | Tech house | 2.3 | 2 | 1.4 | 4 |
| House | Garage | 2.3 | 2 | 1.4 | 6 |
| House | Hard house | 2.5 | 3 | 0.6 | 4 |
| House | Progressive | 1.6 | 1 | 3.0 | 4 |
| Breaks | Nu skool | 3.6 | 3 | 0.1 | 4 |
| Breaks | Amen | 0 | 3 | 0.1 | 0 |
| Breaks | Big beat | 3.6 | 3 | 0.1 | 6 |
| Breaks | Florida | 2.5 | 3 | 0.8 | 6 |
| Breaks | Broken | 2.4 | 2 | 1.5 | 6 |
| Breaks | Electro | 2.5 | 2 | 0.9 | 6 |

Amen has no small fill of its own and no silent lane for an answer: its break already uses them.

The room: Busier raises the chance of a fill, Simpler lowers it (12 points per crowd step).

Limits: a take-away and an answer last a whole bar, because Chronology's lanes play whole bars. Nobody has heard this yet; every chance in the table is an estimate.
