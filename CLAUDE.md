# Crowd Control

An audience steers a live Ableton set from their phones. Phones press
five mood pairs, each with a − and a + button (`shared/buttons.js`, no sliders, no Drop button: drops are the
artist's only) → vote API (`relay/api.js`; Vercel Functions in `api/`, or
`relay/server.js` on the laptop) → bridge on the Mac (`bridge/`) polls it →
the conductor (`conductor/`) turns each phrase's votes into small steps,
scaled by the artist's Crowd amount → drum mutes, Polymath controls and the
crowd macros (ch 15 CC 20–24, `shared/axes.js`) in Live.

This repo is cloned into `~/Music/Ableton/FlowMaster/CrowdControl`, the
folder that holds the Ableton project, so the sets in
`FM-CrowdControl_V1_1 Project/` open with their samples. Samples, backups
and project info are gitignored.

## The set

- Read `docs/flowmaster-mapping.md` (what the crowd axes drive, and why)
  and `docs/drum-engine.md` (how Chronology feeds the drums) before
  changing a set.
- In scope: CHRONOLOGY, KICK, SNARE, CYMBALS, PERCUSSION (via the DRUMS
  group), BASS SYNTH, LEAD SYNTH (the "melodic" part), CINE SYNTH, and
  returns A–E. Everything to the right of CINE SYNTH (audio stem groups,
  cue triggers, Syndicate, DRUW, Scaler, recording) is out of scope for now.
- Each MIDI track has a Polymath instance (Seeds). Seeds devices store their
  state as hex-encoded JSON in the set's `<Blob>` elements.
- The set has 249 hardware MIDI mappings on channels 1, 3, 4, 9, 12 and 16.
  Never map anything new to those channels; Crowd Control uses channel 15.

## Working on a set

- Reloading the set in Live takes several minutes, so prefer editing the
  set that is already open: drive Live on screen (computer use, with the
  user's OK) and let the user save. Cut a new version file only after a
  batch of changes or at a clear milestone, not for each small change.
- When a change must be made on disk, Live must not have that file open.
  Write it as a new version (`FM-CrowdControl_V1_4.als`, ...), never over
  the file the user has open.
- Edit `.als` files as text with minimal insertions (see `tools/als_map.py`)
  so everything else stays byte for byte identical, and check the result
  with `tools/als_inspect.py` and `tools/seeds_inspect.py`.
- Crowd mappings come from `sets/flowmaster-mapping.json` via
  `tools/als_map.py`; change the JSON and rebuild rather than hand-editing.
- The user is the only one who can hear the result. Make one audible change
  per version and say what to listen for.

## The Host device

`devices/Crowd Control Host.amxd` (built by `tools/build_host.py`) runs the
bridge, and in Local mode the relay, from inside Live via node.script
(`devices/host/crowd-host.js`, CommonJS for Max's Node). Services run as
children through `devices/host/run.mjs` on the Mac's Node 20+, and end when
the device does. Its eight set-agnostic macros (Map any parameter, Mood
for the crowd, Min/Max) live in `devices/host/mapper.js`, embedded as a
v8.codebox at build time and tested in `test/mapper.test.js`; edit that file
and rebuild. The device holds an absolute path to the script: rebuild
it if the repo moves.

## Sync

`scripts/install-autosync.sh` installs a launchd job that runs
`scripts/sync.sh` on every save (commit sets, pull, push). Work happens on
branch `claude/crowd-control-v1` (draft PR #1).

## Checks

`npm test` (Node 20+). `npm run bridge:dry` prints CCs without MIDI.
