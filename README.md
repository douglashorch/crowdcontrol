# Crowd Control

Let an audience steer a live Ableton set from their phones. People press
five mood pairs, each with a − and a + button: Darker ↔ Lighter,
Calmer ↔ More intense, Simpler ↔ Busier, Intimate ↔ Vast, Smoother ↔ Grittier.
− pushes toward the first word, + toward the second. Every 8 bars
the conductor moves the song a small step the room's way, as far as the
artist's Crowd amount allows.

```
phones ──▶ relay (web page + votes) ──▶ bridge (your laptop) ──▶ MIDI CC ──▶ Ableton Live
```

All five are sent on MIDI channel 15.

| Axis | Crowd sees | MIDI CC |
|---|---|---|
| Colour | Darker ↔ Lighter | 20 |
| Energy | Calmer ↔ More intense | 21 |
| Complexity | Simpler ↔ Busier | 22 |
| Space | Intimate ↔ Vast | 23 |
| Texture | Smoother ↔ Grittier | 24 |

Every axis rests at the centre (CC value 64). Build the set so that the
centre is your default sound. See [docs/set-design.md](docs/set-design.md)
for what each axis should control on each instrument, and
[docs/flowmaster-mapping.md](docs/flowmaster-mapping.md) for the mapping
proposed for the FlowMaster set.

## Setting up on your Mac

The repo is meant to live in the Ableton folder that holds the project, so
the sets in it open with their samples. One time, in Terminal:

```sh
cd ~/Music/Ableton/FlowMaster/CrowdControl
cp "FM-CrowdControl_V1_1 Project/FM-CrowdControl_V1_1.als" ~/Desktop/FM-CrowdControl_V1_1-backup.als
git init
git remote add origin https://github.com/douglashorch/crowdcontrol.git
git fetch origin
git checkout -f -t origin/claude/crowd-control-v1
```

Then turn on auto-sync, so every save in Live uploads to GitHub:

```sh
sh scripts/install-autosync.sh
```

It asks for your name and email the first time, installs a background job
that watches the project folder, and runs a first sync. A notification
confirms each upload. Log: `~/Library/Logs/crowdcontrol-sync.log`. Remove it
with `sh scripts/install-autosync.sh --remove`.

To sync by hand instead, run `sh scripts/sync.sh`. Changes pushed from
GitHub arrive on the next save or manual sync. New versions of a set are
written as new files (V1_3, V1_4, ...) so a pull never changes the set you
have open.

## Try it on one laptop (macOS)

Needs Node 20 or newer.

```sh
npm install
npm run relay      # terminal 1: audience page + vote API on http://localhost:8080, votes in memory
npm run bridge     # terminal 2: MIDI port "Crowd Control" + panel on http://localhost:4747
```

1. In Live: Settings → Link, Tempo & MIDI → find the input **Crowd Control**
   and switch **Remote** on.
2. Open the artist panel at http://localhost:4747 and click
   **MIDI mapping mode**. This pauses normal output so Live hears one
   controller at a time.
3. In Live press Cmd+M, click a macro, then click **Send CC … for mapping**
   for the axis you want on it. Repeat for every macro. One axis can be
   mapped to as many macros as you like, each with its own min/max in Live's
   mapping browser.
4. Leave MIDI map mode in Live, then click **MIDI mapping mode** again in
   the panel to resume output.
5. Open http://localhost:8080 and tap. To test from a phone on the same
   wifi, use your laptop's IP address instead of `localhost`.

`npm run bridge:dry` prints the controller values instead of opening a MIDI
port, for testing without Live.

## Run it from inside Live: Crowd Control Host

`devices/Crowd Control Host.amxd` starts everything from inside Live, with
no Terminal. Drop it on any track (it passes the sound through untouched;
the master track is a good home) and click **On**.

- **On** starts the bridge (votes in, the conductor's drums and melodies
  out) and, in Local mode, the phone page server. **Off**, deleting the
  device or closing the set stops them. The switch is saved with the set,
  so a set saved On starts Crowd Control when it opens.
- **Online | Local**: Online = phones use https://shapethemusic.vercel.app
  (needs `.crowd-key`, as for `scripts/bridge-vercel.sh`). Local = phones
  use this laptop on the same wifi (the status line shows the address).
- Lamps: **Bridge** running, **Votes** reaching the vote server, **Relay**
  (the laptop's phone server, Local only). The status line shows how many
  phones are voting.
- **Conductor** starts or stops the drums and melodies; **Crowd** is the
  Crowd amount; the five bars show where the room has each mood.
- **Panel** and **Phones** open the artist panel and the phone page.

### Macros 1–8: works on any set

Eight macro knobs on the Host drive any parameter in any set, with no MIDI
mapping:

1. Press **Map** on a macro (its label says "click a knob in Live ...").
2. Click any knob, slider or switch in Live: a synth's filter, a send, a
   rack macro, a drum device. The label shows `Track > Device > Parameter`
   and that parameter now follows the macro (it shows as remote-controlled
   in Live; no automation or undo steps are written).
3. Turn the **Macro** knob by hand, automate it or put it on Push.
4. Pick its **Mood** (Colour, Energy, Complexity, Space, Texture) to let the
   crowd nudge it: a mood all the way up or down moves the macro up to half
   its travel from where your hand put it, gliding. **Hand only** keeps the
   crowd off it. The thin bar shows where the parameter sits now.
5. **Min / Max** set the part of the parameter's range the macro covers;
   Min above Max turns it upside down. **x** lets go of the parameter.

Targets are saved with the set. If one was deleted since, its label says
"lost: press Map again". Press Map twice to cancel. A parameter can belong
to one macro only. When the Host is Off, the crowd lets go and each macro
sits where your hand put it.

On the FlowMaster set the moods also arrive as MIDI CC on channel 15 for
the 21 macros mapped in the set; don't map a Host macro to one of those
too, or the two will fight.

One time: `npm install` in the repo, and Node 20+ on the Mac
(`brew install node`); the device uses that Node because the MIDI library
is built for it. If the bridge is already running in Terminal, the device
uses that one instead of starting a second. Build or rebuild the device
with `python3 tools/build_host.py` (it points the device at this repo's
`devices/host/crowd-host.js`; pass `--repo PATH` if the repo moves).

## The artist panel

- **Influence**: how far the crowd can push an axis away from centre.
- **Min / Max**: hard limits on what Ableton receives for that axis.
- **Freeze**: hold an axis where it is; the crowd keeps voting but nothing moves.
- **Glide**: how slowly the output follows the crowd (default 4 seconds).
- **Reset crowd to centre**: returns every axis to the middle for everyone.

Settings are saved to `bridge-settings.json` next to the code.

## Hosting on Vercel

The phone page (`web/`) and its API (`api/`, `relay/api.js`) deploy to
Vercel; `.vercelignore` keeps the sets and samples out. Phones and the bridge
use plain requests (phones ask for the state every 2 seconds, the bridge
every second), so no connection has to stay open. Votes live in Upstash
Redis from the Vercel Marketplace, which sets `KV_REST_API_URL` and
`KV_REST_API_TOKEN`. It is live at **https://shapethemusic.vercel.app** (Vercel project
`crowdcontrol` on douglashorch's account, built from this branch). Without a
Redis store it keeps the presses in memory, which works for one phone but not
for a room: connect Upstash Redis before a real audience. The bridge's key is
in `.crowd-key` (gitignored); the same value must be `CROWD_KEY` on the
Vercel project. Start the bridge against Vercel with:

```sh
sh scripts/bridge-vercel.sh
```

The five moods drive 21 rack macros on DRUMS, BASS SYNTH, LEAD SYNTH and
CINE SYNTH (channel 15, CC 20–24, already mapped in V1_5; table in
[docs/flowmaster-mapping.md](docs/flowmaster-mapping.md)). Live's Takeover
Mode is Value Scaling, so a crowd step never makes a macro jump: it nudges
the macro from wherever it is, including where you left it by hand. Turn a
knob on Push and your setting stands; the room only nudges from there.
Add `--hold-axes` to start with the macros paused.

The bridge only makes outbound requests, so venue wifi or a phone hotspot
is enough. If the connection drops, the song keeps playing and the bridge
retries by itself.

## The crowd and the conductor

The audience gets five mood pairs, each with a − and a + button:
**Darker ↔ Lighter**, **Calmer ↔ More intense**, **Simpler ↔ Busier**,
**Intimate ↔ Vast**, **Smoother ↔ Grittier** (`shared/buttons.js`). − pushes
toward the first word, + toward the second. There are no sliders. Each press
is a signal, and each pair moves only its own thing: tone (octaves and the
Colour macro), energy (drum layers and the Energy macro), complexity
(sequencer variation and the Complexity macro), space (the Space macro
only) and texture (the Texture macro only).

- The conductor (`conductor/`) plays the set in bars and counts the votes
  of each 8-bar phrase. At each phrase line, each button gains pressure
  equal to its share of the votes times your **Crowd amount**. A press on
  one side of a pair also takes pressure off the other side. Buttons
  nobody pressed lose half their pressure.
- When a button's pressure reaches 1, the song moves **one step** that way,
  from where it is now.
  At the darkest shade, Darker changes nothing more. One step per phrase at most.
- **Crowd amount** (artist panel): at 100% a room that all presses one
  button moves the song one step every 8 bars; at 25% (the default), one
  step every 32 bars; at 0, the votes do nothing.
- The room's steps also move the five crowd macros (CC 20–24) by 0.1 per
  step, gliding. Space and Texture move only their macros.
- **Drops are the artist's only.** The phones show the section, the bar,
  "Drop in N bars", how close each button is to a step, and the room's
  last step.

In the artist panel, the Conductor box starts and stops it, takes steering
words (darker, fuller, simpler, more complex, techno, melodic, new chapter,
home), calls a drop and sets the Crowd amount.

## How votes are counted

- One vote per phone per second, on any button. A "phone" is one browser
  (an id kept in its local storage).
- "Voting" counts phones that voted in the last 60 seconds.

## Layout

- `shared/axes.js`: the five axes and their CC numbers
- `shared/buttons.js`: the five buttons and what each one steers
- `relay/api.js`: the vote API (Redis on Vercel, memory on the laptop); `api/`: Vercel Functions; `relay/server.js`: the laptop server
- `web/`: the audience page
- `bridge/`: MIDI output, shaping and the artist panel
- `FM-CrowdControl_V1_1 Project/`: the Live sets (samples are not in git)
- `sets/flowmaster-mapping.json` and `tools/als_map.py`: which macros each axis drives, and the script that writes it into a set
- `scripts/sync.sh`, `scripts/install-autosync.sh`: two-way sync with GitHub, by hand or on every save
- `tools/als_inspect.py`: prints the tracks, racks, macros and MIDI mappings in a `.als`
- `test/`: `npm test`

## Not built yet

- Bar-quantised jumps (launching clip variants, switching mode) when an axis
  crosses a threshold. This needs a Max for Live device.
- Changing Live's global scale (and with it every synth's mode) from the
  Colour axis. This also needs a Max for Live device.
