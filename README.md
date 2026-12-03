# Crowd Control

Let an audience steer a live Ableton set from their phones. People tap
"darker / lighter", "calmer / more intense" and so on; the crowd's combined
push arrives in Live as five slowly gliding MIDI controllers that you map to
rack macros.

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
npm run relay      # terminal 1: audience page on http://localhost:8080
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

## The artist panel

- **Influence**: how far the crowd can push an axis away from centre.
- **Min / Max**: hard limits on what Ableton receives for that axis.
- **Freeze**: hold an axis where it is; the crowd keeps voting but nothing moves.
- **Glide**: how slowly the output follows the crowd (default 4 seconds).
- **Reset crowd to centre**: returns every axis to the middle for everyone.

Settings are saved to `bridge-settings.json` next to the code.

## Playing to a real audience

The relay has to be reachable from the audience's phones, so run it on any
host that supports WebSockets and long-running Node processes (Fly.io,
Render, Railway, a VPS). Serverless platforms such as Vercel will not hold
the connections open.

```sh
# on the host
CROWD_KEY=some-long-secret PORT=8080 npm run relay

# on your laptop
RELAY_URL=wss://your-relay.example.com CROWD_KEY=some-long-secret npm run bridge
```

`CROWD_KEY` stops anyone else from connecting as the bridge and resetting
the room. The bridge only makes an outbound connection, so venue wifi or a
phone hotspot is enough. If the connection drops, Live keeps the last values
and the bridge reconnects by itself.

## The crowd and the conductor

The conductor (`conductor/`) plays the set in bars: drum lanes, Polymath
sequencers and octaves, in an 8-bar phrase / 32-bar section song form. The
crowd reaches it as well as the macros:

- **Energy, Colour, Complexity** lean the music from the next phrase line
  when the crowd pushes clearly away from the centre (more than 0.15):
  one more or one fewer drum layer, darker or brighter octaves (Colour can
  go two steps), busier or calmer sequencers.
- Space and Texture stay on the macros only.
- **Drops are the artist's only.** The phones have no Drop button; they
  show the section, the bar, and "Drop in N bars" when one is coming.

In the artist panel, the Conductor box starts and stops it, takes steering
words (darker, fuller, simpler, more complex, techno, melodic, new chapter,
home) and calls a drop. "Crowd leans the music" switches the crowd's lean
off; the macros keep following the crowd either way.

To let phones on the same wifi in, open `http://<this Mac's IP>:8080`.

## How votes are counted

- Each tap nudges its axis by `0.06 / √(people voting in the last 30 s)`:
  one person alone can move things, a crowd has to agree to travel far.
- One tap per person per axis every 0.4 seconds; faster taps are ignored.
- The underline on each button shows which way the room has pushed over the
  last 8 seconds.

A "person" is one open page, so reloading counts as a new voter. That is
fine for a room; it is not abuse-proof for a public stream.

## Layout

- `shared/axes.js`: the five axes and their CC numbers
- `relay/`: web server, WebSocket relay and vote counting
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
