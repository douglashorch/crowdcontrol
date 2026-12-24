# Crowd FX: build sheet

Locked 2026-12-10 (his ruling): the crowd's macros are named after the five
categories. The phone's button words are placeholders for now.

| Macro | Category | What it changes | Effect family | Phone buttons (placeholders) |
|---|---|---|---|---|
| 11 | **Tone** | how bright or dark | EQ and filters | Darker · Brighter |
| 12 | **Intensity** | how hard it hits | dynamics | Softer · Harder |
| 13 | **Space** | how near or far | reverb, delay, width | Smaller · Bigger |
| 14 | **Motion** | how much it moves | modulation | Tighter · Looser |
| 15 | **Grit** | how clean or dirty | distortion, crush, detune | Cleaner · Dirtier |
| 16 | the track's second macro for one category | | | |

On the Push 2 that is the second row. The drums get the whole second row: 9
and 10 are for the moves only (Sweep and Kick).

## Where the macros are now (his ruling, 2026-12-23)

Each Crowd FX rack is on its own. The bridge turns the macros on the front of
that rack and nothing else. He removed the macros on the outer racks (DRUMS 9
to 16, LOW 10 to 16, SAWWAVE 11 to 16) that used to drive them. The bridge
finds the rack by its name, "Crowd FX...", on the track or inside another
rack, so keep that name. If an outer macro is mapped to one of these macros
again, Live locks it: the bridge leaves it alone and the log names it. The
plan table above is the first plan, from before the racks.

## The rules for every track

- **64 is your sound.** Map every knob so the macro's middle is the track as
  it sounds now. Left of 64 = the left button's side, right = the right
  button's side.
- **Build the crowd's effects as their own group** ("Crowd FX", an Audio
  Effect Rack) near the end of the chain, just before the Limiter. Map its
  knobs to that rack's own macros, never to the rack around it.
- **Use new devices, or knobs your macros do not own.** Live lets only one
  macro own a knob. Where a crowd macro shares one of your devices below, it
  turns a different knob on it.
- **Your hand wins.** Turn any crowd macro and the bridge leaves it alone
  until your hand has been still for 8 bars. Then the crowd moves it from
  where you left it. "crowd fx home" puts every macro back on the room.
- **Tone at 0 must nearly filter the part out** (a low-pass at about 150 to
  200 Hz). That is how a breakdown takes a whole part out, your clips
  included.

## Every synth track has its own (2026-12-23)

| Track | Rack | Macros |
|---|---|---|
| DRUMS | Crowd FX inside DRUM Group Rack V1 | its own 1 to 8 |
| LOW | Crowd FX inside BASS Rack V1.3 | its own 1 to 7 |
| SAWWAVE | Crowd FX Synth inside LEAD SYNTH Rack V1.2 | its own 1 to 7 |
| BASS SYNTH, ACID SYNTH, KEYS | **Crowd FX Synth**, dragged to the end of the track | 1 to 7 |
| CINEMATICS (the group track) | **Crowd FX Synth**: pads, ambience and effects share it | 1 to 7 |

Crowd FX Synth is in User Library > Crowd Control. Source:
`tools/build_crowdfx.py` (copies of the devices in his set). Macros: 1 Colour
Filter, 2 Energy Calm, 3 Energy Push, 4 Texture Grit, 5 Texture Smooth,
6 Complexity Motion, 7 Space Echo. Energy Push is a 1/4-note tremolo here, not
the Glue: a dragged rack loses its sidechain.

CPU: Roar, Chorus, Auto Pan, EQ Eight and Echo are switched off while their
macro is at 0. Only the Auto Filter always runs.

The rides (conductor/bandhands.js): at most three of the six parts ride in one
8-bar block, one of the two basses and two of the three leads at most. A muted
track takes no ride. The moves (Build, Drop, Breakdown, Fill) take a whole
group along. A track without its rack gets nothing; the log says so once.

The Bass, Lead and Cine sections below describe the racks as built on
2026-12-11; BASS SYNTH is now LOW, LEAD SYNTH is SAWWAVE, CINE SYNTH is gone.

## Drums (the DRUMS group rack): BUILT in FM-V4_PLAY_V2, 2026-12-10

The bridge never touches a macro of DRUM Group Rack V1. The rack **Crowd FX**
sits inside it, after your Chorus and before the Limiter, with its own macros
1 to 8. Most of them rest at 0 (= clean) and move only one way, so each phone button has a
sound of its own.

| Macro | Name | Phone button | What it does, all the way | Rest |
|---|---|---|---|---|
| 1 | **Colour Filter** | Darker / Lighter | Darker: Auto Filter low-pass closing, the top EQ down 8 dB. Lighter: high-pass opening, the top EQ up 4 dB | 64, clean |
| 2 | **Energy Calm** | Calmer | Ensemble chorus up to 50 % wet, softer hits (Drum Buss Transients); no level drop | 0 |
| 3 | **Texture Smooth** | Smoother | Drum Buss damping rolls the top down to 2.5 kHz | 0 |
| 4 | **Energy Push** | More intense | Tremolo pump on every 1/4 note up to 60 %, Drum Buss Boom (50 Hz) up to 70 % | 0 |
| 5 | **Texture Grit** | Grittier | Drum Buss drive and crunch 80 %, Redux (6-bit, 11 kHz) 70 % | 0 |
| 6 | **Complexity Stutter** | Busier | Beat Repeat chance (the room takes it to 60 %, the moves to 100 %) | 0 |
| 7 | **Space Room** | Vaster | Reverb 50 % with an 8 s tail, a dotted-1/8 Echo 45 % | 0 |
| 8 | **Space Throw** | Vaster | Ping-pong Delay 3/16 up to 40 % wet, feedback 35 to 75 % (Utility width locked at 100 %) | 0 |

Crowd FX chain: Crowd Tone (EQ Three) → Crowd Filter (Auto Filter) → Crowd
Punch + Drive (Drum Buss) → Crowd Crush (Redux) → Crowd Glue → Chorus-Ensemble
→ Auto Pan-Tremolo → Crowd Repeat (Beat Repeat) → Crowd Echo → Crowd
Room (Reverb) → Delay (ping-pong) → Crowd Width (Utility). No macro lowers
the level (his rule 2026-12-10): the old 9 dB drop, the Glue squeeze and the
low EQ are locked at 0 dB in the mapping ranges.

The moves use them too (conductor/band.js): a fill stutters its last beat, a
build rises into high-pass and the room and stutters its last 2 bars, a drop
sinks into low-pass, washes its last bar into the room and hits harder on
the impact, a breakdown sinks into a low-passed hall, and a switch throws
the drums into the room.

**Each variation has its own sound** (conductor/sounds.js, his ask
2026-12-11). All 24 variations on the genre and variation rows set where
macros 1 to 8 of the drums' Crowd FX sit, and move some of them one step per 8-bar block through
the 32-bar cycle (block 4 is the peak; the next cycle starts back at the
variation's base). Techno is dry with grit, Melodic sits in halls and
shimmer, House in warm rooms, Breaks crunch and squash; within a genre
each variation differs (Dub techno: dark with deep echoes; Hard techno:
drive to the top). A change glides in over a few seconds. The crowd moves
each macro from the variation's place: 4 taps one way take it all the way
to that end (Intimate now also dries a variation's own room). The moves
pull on top for their few bars, and your hand wins for 8 still bars.
"Yours" has no sound of its own: the macros rest clean.
Busier also swings the hats, percussion and snare (drummer.js); Simpler plays
them straight.

**The Hands** (conductor/gestures.js, built 2026-12-12, all 24 variations).
Between your moves the drums' Crowd FX macros 1 to 8 are played through the regular
groove, like a drummer's free hand. Slow rides grow to the end of an 8-bar
block and snap back on the downbeat; short accents land on the fill bars;
every bar 32 has a turn. Every 32-bar cycle draws a new plan and some blocks
rest. Your hand wins as always, a move button takes the macros over while it
plays, and HOLD rests them. The bridge log says which gesture plays.

The rides:

| Ride | Bars | What you hear |
|---|---|---|
| Dark ride | 8 | the top end closes slowly (the hats go dull), snaps open |
| Drive ride | 8 | drive and crunch rise, drop back |
| Low sink | 4 | the low-pass closes, snaps open |
| Pump swell | 4 | the pump and the 50 Hz boom swell, let go |
| Filter lift | 2 | the high-pass rises (the kick thins but keeps the pulse), the full kick is back |
| Room wash | 4 | the reverb swells, cuts dry |
| Slow opening | 8 | the low-pass closes over the first bar, then opens over the other 7 |
| Shimmer | 8 | chorus and softer hits swell toward the middle, come back by the end (no snap) |
| Echo ride | 8 | the ping-pong echo grows, cuts |
| DJ filter | 8 | the low-pass closes like a DJ turning the filter down, snaps open |
| Low cut hold | 4 | the lows are cut at once and held, released on the downbeat |
| Filter chops | 2 | the low-pass cuts in on beats 2 and 4, like a DJ playing the isolator |
| Telephone | 1 | no lows and no top for the last bar, cut in at once |

The accents: Echo throw (the last beat into the ping-pong echo), Room throw
(the last beat into the reverb), Stutter flick (the last eighth), Crush (the
second half of the bar driven and bit-crushed). The turns on bar 32: throw
and room, room, or stutter; the first hit of the new cycle lands in the room.

Genre sets the vocabulary, the variation picks its moves (your hierarchy,
2026-12-12):

| Genre | Phrase ends | Turn | Variation: its rides |
|---|---|---|---|
| Techno: slow rides, sudden cuts, no risers | echo throws, a stutter now and then | throw and room | Berlin: Dark, Lift, Sink, Drive · Minimal: Echo ride, Dark, Sink (rests more) · Rolling: Pump, Lift, Dark, Sink · Hardgroove: Drive, Pump, Lift, Chops (stutter turn) · Hard techno: Drive, Lift, Pump, Low cut hold (crush) · Dub: Echo ride, Room wash, Dark, Sink (room turn) |
| Melodic techno: halls and long ramps, no stutter | echo and room throws, often plain | room | Dark melodic: Room wash, Slow opening, Lift, Dark · Hypnotic: Echo ride, Dark, Slow opening · Peak melodic: Pump, Lift, Room wash, Drive · Organic: Shimmer, Dark, Slow opening, Sink (rests more) · Prog trance: Lift, Room wash, Slow opening, Pump · Uplifting: Room wash, Lift, Pump, Slow opening |
| House: the DJ's filter | a room throw on the last clap, echo throws | room | Classic: DJ filter, Low cut hold, Slow opening, Pump · Deep: Dark, Slow opening, Shimmer, Sink (rests more) · Tech house: Low cut hold, Pump, Chops, Sink (stutters) · Garage: Chops, Sink, Shimmer (stutters) · Progressive: Slow opening, Lift, Room wash, DJ filter · Hard house: Drive, Low cut hold, Pump, Lift (stutter turn) |
| Breaks: edits | stutter, crush, room throw on the snare, echo throw | stutter | Nu-skool: Lift, Drive, Telephone, Pump · Amen: Telephone, Sink, Drive · Big beat: Drive, Pump, Lift, Telephone (crush) · Florida: Pump, Lift, Sink · Broken: Dark, Sink, Echo ride, Shimmer (room turn) · Electro: Drive, Lift, Telephone, Low cut hold |

**The interpreter** (your ruling 2026-12-12: the crowd does not touch the
knobs directly; built the same day, all 24 variations). While a variation
on the rows plays, the room's votes no longer turn the drums' Crowd FX
macros. The votes are a wish, and the hands play it:

- **Which gestures:** Darker = more Dark rides, Low sinks, DJ filters and
  Slow openings. Lighter = more Filter lifts, Low cut holds and Telephones.
  Grittier = more Drive rides and Crushes. More intense = more Pump swells,
  and every gesture deeper. Calmer = more Shimmer. Vaster = more and deeper
  echo throws, Room washes and Echo rides. Busier = fewer rests, more
  stutters and Filter chops.
- **Where the sound rests:** the variation's sound leans a little the room's
  way, from the next 8-bar line, gliding. The limits: the filter stays
  within 20 of clean, the room reverb under 45, the stutter under 10.
- **Each tap:** answered at once by a short pull in its direction, full for
  half a bar and gone after one bar. Intimate and Simpler dry the drums for
  that bar, so they are quiet answers.

"Yours", the programs that are not on the rows, and "hands off" keep the old
direct line (4 taps = all the way). The handover between the two fades over
3 seconds. "hands off" / "hands on" are typed on the bridge panel.

## Bass (BASS Rack V1.3): BUILT in FM-V4_PLAY_V2, 2026-12-11

Now on the LOW track. The bridge never touches a macro of the bass rack. The rack
**Crowd FX**, sits inside the bass chain after your Auto Filter and before
your Limiter, with its own macros 1 to 7. Everything rests clean, so the bass sounds as before
until the crowd moves it. No reverb; the sub stays dry and in mono.

| Macro | Name | Phone button | What it does, all the way | Rest |
|---|---|---|---|---|
| 1 | **Colour Filter** | Darker / Lighter | Auto Filter in DJ mode, Control −80 % (low-pass) to +80 % (high-pass) | 64, clean |
| 2 | **Energy Calm** | Calmer | Chorus-Ensemble (Ensemble mode, above 197 Hz) up to 40 % wet | 0 |
| 3 | **Energy Push** | More intense | Glue Compressor pumps from the KICK: threshold 0 → −24 dB, ratio 4 (sidechain = KICK, Post Mixer) | 0, no pump |
| 4 | **Texture Grit** | Grittier | Roar drive 0 → 18 dB and wet 0 → 70 % | 0 |
| 5 | **Texture Smooth** | Smoother | EQ Eight band 4 high shelf at 2 kHz, 0 → −15 dB | 0 |
| 6 | **Complexity Motion** | Busier | the same Auto Filter's LFO, synced 1/16, amount 0 → 49 % | 0 |
| 7 | **Space Echo** | Vaster | Echo dotted 1/8 ping-pong, low cut 199 Hz, 0 → 30 % wet | 0 |

Crowd FX chain: Auto Filter (1, 6) → Roar (4) → Chorus-Ensemble (2) →
Echo (7) → Glue Compressor (3, sidechain from KICK Post Mixer, so the
KICK fader at −8.8 dB keeps the kick under the 0 dB rest threshold) → Utility (Bass Mono at 120 Hz) → EQ
Eight (5).

The moves pull macro 1: a build thins the bass into high-pass (60 % of the
way), a drop sinks it into low-pass, a breakdown takes it out dark.

## Lead (LEAD SYNTH Rack V1.2, the SAWWAVE track)

Since 2026-12-23 the rack inside is **Crowd FX Synth**, the same as on the
other synths: its own macros 1 to 7, Energy Calm too. It replaced the copy of
the bass's rack.

## Cine (APARILLO Rack V1.1): BUILT in FM-V4_PLAY_V2, 2026-12-11, gone since

A copy of the bass's Crowd FX rack sits after your Ping Pong Wide, before
your Auto Filter and Limiter, on the bass's numbers. Your 1 to 8 stay yours;
9 is still free.

| Macro | Name | Phone button | What it does, all the way | Rest |
|---|---|---|---|---|
| 10 | **Colour Filter** | Darker / Lighter | Darker: low-pass closes the pads nearly out. Lighter: high-pass thins them | 64, clean |
| 11 | **Energy Calm** | Calmer | Chorus-Ensemble up to 40 % wet | 0 |
| 12 | **Energy Push** | More intense | Glue Compressor pumps from the KICK (sidechain = KICK, Post Mixer) | 0 |
| 13 | **Texture Grit** | Grittier | Roar up to 70 % wet with drive | 0 |
| 14 | **Texture Smooth** | Smoother | EQ Eight high shelf down to −15 dB | 0 |
| 15 | **Complexity Motion** | Busier | Auto Filter 1/16 LFO wobble up to 49 % | 0 |
| 16 | **Space Echo** | Vaster | Echo 3/16 ping-pong up to 30 % wet | 0 |

Copying Crowd FX between tracks loses the Glue Compressor's sidechain
source: set it again by hand (KICK, Post Mixer).

## The band's hands (bass, lead, cine): built 2026-12-12

conductor/bandhands.js. Between your moves the three parts play their crowd
macros through the regular groove, as the drums do. The drum genre sets each
part's vocabulary and the drum variation leans it. The crowd's votes go
through the interpreter here too: they pick the rides, lean where each part
rests from the next 8-bar line, and each tap gets a one-bar answer on every
part. "hands off" gives the old direct line back.

The parts work with the drums:

- **One filter at a time.** In a block where the drums ride their filter, no
  part rides its own. Only one part rides its filter per block.
- **Room.** At most two of the three parts ride in one block.
- **The bass keeps its low end.** Its filter rests within 10 of clean, its
  echo under 20, and it answers a colour or space tap half as far.

| Ride | Bars | What you hear |
|---|---|---|
| veil | 8 | the top end rolls off, back on the downbeat |
| filter close | 4 | the low-pass closes, snaps open |
| slow opening | 8 | the low-pass closes over the first bar, opens over the other 7 |
| thin out | 2 | the high-pass thins the part (lead and cine only in the pools) |
| growl | 8 | the drive rises, drops back |
| pump | 4 | the part ducks under the kick more and more, lets go |
| wobble | 4 | the 1/16 filter wobble grows, stops |
| echo ride | 8 | the ping-pong echo grows, cuts |
| shimmer | 8 | the chorus swells and comes back (every part has the macro) |

Accents: echo throw (the last beat into the echo), wobble flick, bite (the
second half of the bar driven).

| Genre | Bass | Lead | Cine | Phrase ends |
|---|---|---|---|---|
| Techno | growl, filter close, pump | veil, wobble, echo ride | veil, pump, filter close | lead echo throw, 1 time in 3 |
| Melodic techno | pump, veil | echo ride, slow opening, thin out | slow opening, shimmer, echo ride | lead and cine echo throws; the lead throws on bar 32 |
| House | pump, wobble, filter close | slow opening, echo ride, wobble | shimmer, pump, slow opening | lead echo throw; the lead throws on bar 32 |
| Breaks | growl, wobble, filter close | growl, thin out, echo ride | echo ride, veil, wobble | bass wobble flick, lead echo throw or bite |

Each variation adds its own lean (the VARIATION table in the file): Berlin
more bass growl and lead veil, Dub more echo on lead and cine, Rolling and
Peak melodic more pump, Organic and Deep more shimmer and more rests,
Electro more wobble on all three, and so on.

## What the moves do with these macros

| Move | Drums | Bass, lead, cine |
|---|---|---|
| Build | Sweep rises into high-pass; Kick fades out over the last 2 bars; everything snaps back on the crash | each Colour Filter rises 60 % toward high-pass; Space Echo washes up on lead and cine; Trigger fills in |
| Drop | Sweep sinks into low-pass; Kick out in the last bar; the impact opens everything | the bass's Colour Filter (10) sinks; the crowd's bass thins out |
| Breakdown | Sweep muffles | the parts it takes out: Colour Filter closes into low-pass and Trigger drops; the part that stays gets Space Echo |
| Fill | | the lead's last beat throws into its Space Echo (16) |

When a move ends, every macro goes back to the room, or to your setting.

## Change a macro

Edit `sets/crowd-fx.json`. Each entry has `macro`, `name`, `mood` (the
category the room moves it by; none = moves only), `home` (where it rests,
default 64) and `does` (a note for you). The bridge reads the file again
every 20 seconds.
