# Drums, melodies and filters together

Status: built 2026-12-10 (conductor/band.js). His set is listed in full in
`docs/set-inventory.txt` (from FM-V4_PLAY_V2.als, 10:34).

## The goal, in his words

The crowd gives him feedback he can hear. It does not overwhelm what he is
doing. He hears what the room chose, then takes it further by hand: a
handoff from the crowd to him.

## Who owns which knobs (his ruling, 2026-12-10)

| Knobs | Who turns them |
|---|---|
| Every macro on each track's main rack | him only |
| The front macros of each track's Crowd FX rack (since 2026-12-23) | the crowd, the moves, and his hand when he wants |
| The return tracks A to D (META FX) and the feedback channel | him only: his dramatic effects |
| Crowd Melody Trigger (lead, cine, bass) | the bridge and his hand (crowd-trigger.js) |

He builds a group of effects on each track that fits that track's sound,
and maps it to the Crowd FX rack's own macros. The build sheet is `docs/crowd-fx.md`.

## The handoff

1. The crowd moves the Crowd FX macros toward its mood (64 = neutral).
2. He grabs one and pushes it further. His hand wins: the bridge leaves it
   alone until it has been still for 8 bars.
3. The crowd then moves it from where he left it. "crowd fx home" forgets
   his settings.

## The moves: one plan for the whole band

A move-row button on the Drum Lab now plays on the whole band, on the same
bars as the drums. It pulls Trigger and the crowd macros, and lets go when
the move ends.

| Move | Drums | Trigger | Crowd macros |
|---|---|---|---|
| Fill, Big Fill | the roll | the lead breathes out (65 %) | the lead's last beat throws into the echo (14) |
| Build | the roll speeds up to the crash | lead and cine rise to 100 % | colour (11) opens on all four tracks; space (14) washes up on lead and cine; all snap back on the crash |
| Drop | 2 bars: no kick, a roll, silence, the impact | the crowd's bass thins out | bass and drums sink into the low-pass (11 toward 0); the impact opens everything |
| Breakdown | 4 bars hats and percussion, 4 bars rising snare, 4 bars top | the parts that go out drop to 0, and come back over the rise | the same parts filter out (11 toward 0); the part that stays gets space |
| EVOLVE's ending | a Fill as the old melody hands over | thins out, then a new melody grows in | as Fill |

### The four breakdown textures

Each press of Breakdown takes the next one. The iPad line under the button
says which one is next, waiting, or playing.

1. **Bass alone:** lead and cine out.
2. **Melody alone:** the bass out; more reverb on the lead and space on the cine.
3. **Pads only:** bass and lead out; the cine gets more space.
4. **Strip down:** every part half thinned and half filtered.

The drums' colour also closes half way in every texture.

## Not built yet

- Switch: a new melody on the same line as the new drum cycle.
- The six crowd controls on the phone (sound first, names later).
