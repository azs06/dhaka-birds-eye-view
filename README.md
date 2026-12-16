# Bird's Eye View — Fly over Dhaka

Take wing as a house crow, or another of the city's birds, over a stylised Greater Dhaka built from real
OpenStreetMap geometry, live weather, and the city's real solar clock.

Built on [vinext](https://github.com/cloudflare/vinext) and deployed as a
Cloudflare Worker.

## The flight

- **World** — OpenStreetMap buildings, roads, waterways, and the MRT Line 6
  alignment, fetched live from Overpass with a bundled snapshot
  (`public/dhaka-map.json`) as fallback. Procedural district tiles fill the gaps
  out to ±12 km, and sampled traffic runs on the real road network.
- **City life** — pigeons cross between rooftops while black kites circle overhead.
  Watch for laundry in the wind, paper kites over Old Dhaka, boats on Hatirjheel
  and the Buriganga, and fireflies along Hatirjheel and Dhanmondi Lake at dusk.
- **Sky** — driven by Dhaka's actual solar position and live Open-Meteo
  conditions, so rain, cloud, fog, and storms are whatever the city is having.
  After dark the whole city lights up: a procedural window grid evaluated in the
  fragment shader, plus glowing road markings.
- **Weather you can feel** — the live wind vector pushes the bird, gusting and
  strengthening with altitude, so a stiff breeze is a drift you correct for.
- **Above the clouds** — the cloud layer sits between about 750 m and 1,090 m
  and the ceiling is 1,200 m, so you can climb through it and cruise over the
  tops. Rain stops once you are out of the layer.
- **Landing** — fly at a landmark and the crow flares on its own, bleeding cruise
  speed down to a slow glide as the perch closes. Press `E` inside the capture
  ring to settle, or press it from up to 200 m out to commit: the bird then flies
  the approach itself and lands. `E` again waves off. Treetops still work as
  quick opportunistic perches, while neighbourhood names fade in gently as you
  pass nearby without mid-air perch bars cluttering the sky.

## Controls

| Keyboard | Touch | Action |
| --- | --- | --- |
| `W` / `S` | drag the pad | Climb / dive |
| `A` / `D` | drag the pad | Bank left / right |
| `Space` | `FLAP` | Flap for a burst of lift |
| `Ctrl` / `Q` | hold `BRAKE` | Air-brake into a slow glide |
| `Shift` | hold `BOOST` | High-speed surge |
| `C` | `CAM` | Switch chase / bird's-eye / isometric camera |
| `,` / `.` | `Turn 90°` | Rotate the isometric camera in 90° steps |
| `G` | `Scenic drift` | Hands-off soaring across rivers, parks, and landmarks |
| `L` | `SITES` | Tour the landmarks |
| `E` | `LAND` | Land, commit to a guided approach, or take off |
| `P` / `Esc` | pause button | Pause. `Esc` closes the topmost panel first |
| `R` / `[` `]` | radio panel | Radio power / tune station |
| `N` | flock button | Wild birds, Dhaka nests & Hero messages |
| `1`–`5` | flock panel | Hero bird calls (Gather, Soar, Share, Play, Roost) |

## The welcome screen

The camera orbits the skyline while the map loads, so the game opens on a moving
city under its Bengali name, পাখির চোখে ঢাকা. Pick where to take off from to fly
the camera there before you start, then press `Take off` or just `Enter`. The
status line reports whether the city came from the live map or the saved one.

Choose **Watch Dhaka** to start with Scenic Drift enabled. Press `G` to
switch between this guided route and free flight. Touch controls appear on
devices with no mouse.

In **More → Scenic drift**, choose **City** for the full circuit, **Lakes**
for Hatirjheel and the Gulshan approach, or **Old Dhaka** for Lalbagh,
the Buriganga and Sadarghat. Each route joins from the current position.
The chase camera eases sideways during hands-off flight. Steering takes
priority, and reduced motion keeps the standard camera framing.

Dawn brings low mist between the buildings. Look for sunbeams below clouds
during the day and reflected skylines on the water. Night bloom is skipped
on low-power devices.

Tap the scene or press `H` to hide or restore the controls. The toolbar
fades after four seconds of inactivity. Move the pointer or tap to bring
it back. Open the map from the toolbar or press `M`. Tap the speed and
altitude to see the flight readout and shortcuts.

Open the location name (`I`) to scrub through Dhaka time. Play advances the
sky by 1, 5 or 20 simulated minutes per second, even with the panel closed.
Dragging or selecting a preset stops playback. Live restores the city clock.
Dawn, golden hour and dusk track the solar arc for the current date. Share
this spot preserves a custom time (for example `?sky=16:45`). Save photo
downloads a PNG at the current render resolution without the flight controls.

**Seasons & weather** in the same panel lets you preview Bangladesh's six seasons.
Auto keeps observed weather and uses Dhaka's date for seasonal colour. Choosing
a season sets a typical temperature and weather preview. A weather tile can
override that preview. Wind speed and direction still follow the observation.
Share this spot includes both selections, for example
`?season=barsha&weather=drizzle&sky=dawn`.

**Photo mode** holds the flight while you pan, tilt, move, zoom and adjust
exposure. Save postcard adds a border, the neighbourhood name and a Dhaka
signature to the PNG. Close the panel to return to the flight camera.

Listen at low altitude for occasional station chimes, river horns, lake sounds,
park birds and Old Dhaka rickshaw bells. These use the game sound control.

## Birds

Six Bangladeshi birds can be flown, chosen on the welcome screen or from the
pause panel: the house crow (পাতিকাক), the Oriental magpie-robin (দোয়েল, the
national bird), the common myna (ভাত শালিক), the black kite (ভুবন চিল), the
rose-ringed parakeet (সবুজ টিয়া), and the white-throated kingfisher (সাদাবুক
মাছরাঙা). The choice is remembered, and `?bird=` in a link overrides it.

All six share one skeleton and one flight model. They differ in shape, plumage,
size, and how they move their wings: the kite soars with barely a beat, the
parakeet and the robin flap almost constantly.

The models are generated, not hand-made. `scripts/create-birds.mjs` describes
each species as proportions, feather shapes, colours and markings, and
`npm run assets:birds` rebuilds every file in `public/models/`. `app/flight/birds.ts`
lists them for the game.

## Wild birds, nests & server-side AI

Living flocks of all six Bangladeshi species—house crows, rose-ringed parakeets,
black kites, common mynas, white-throated kingfishers, and Oriental magpie-robins—fly
freely around you across Dhaka. Birds have full non-destructive freedom to
forage **food**, haul **twigs** to build and upgrade communal Dhaka **nests**
(marked in 3D, on the MiniMap, and in the **Nests & flock** tab), collect
**shinies**, trade and gift resources with each other and with you, ride
thermals, play in the air, or roost together.

- **Bird-to-bird communication**: NPCs emit real spatial bird calls and subtle
  expanding 3D acoustic rings to rally flockmates into shared activities.
- **Hero calls (`1`–`5`)**: Press `1` Gather, `2` Soar, `3` Share/Gift, `4` Play,
  or `5` Roost to signal nearby birds directly in the sky.
- **Hero text communication (`N`)**: Open **Wild birds (`N`)** to send messages
  to nearby flocks (propose a trade, rally a nest build, race to a landmark, or
  tell them to do whatever they want) and follow live flock activity and nest
  progress.
- **Server-side AI configuration (API-only, never exposed in the UI)**:
  Set `DEEPSEEK_API_KEY` (or `NPC_AI_API_KEY`, `OPENROUTER_API_KEY`,
  `GEMINI_API_KEY`, `OPENAI_API_KEY`) along with optional `NPC_AI_MODEL`,
  `NPC_AI_PROVIDER`, and `NPC_AI_BASE_URL` in `.env.local` (dev) or Cloudflare
  Worker secrets (`npx wrangler secret put DEEPSEEK_API_KEY`). Without a server
  key, `/api/npc` automatically runs the local flock brain.

## Sound

Game sound starts at 80% with wind at 60% of its own range. Open **…**
to adjust the overall level, change wind sound, or mute the game. All three settings
are remembered. The wind still affects flight even when its sound is off.

The radio is separate and optional. Turn it on with `◉` or `R` and it plays
over the world's sound, which drops back but does not stop. It has its own
volume in its panel.

The bird calls are real field recordings from Wikimedia Commons: house crow,
magpie-robin, common myna, black kite, rose-ringed parakeet and Asian koel. The
bird you are flying calls close by; the others are heard at a distance. Wind,
wingbeats, city, traffic, rain and thunder are synthesised in the browser, and
so are bird calls until the recordings have loaded.

`scripts/audio-sources.json` lists each recording with its author, licence and
the seconds used. `npm run assets:audio` (needs `ffmpeg`) cuts and levels the
clips into `public/audio/` and regenerates `public/audio/CREDITS.txt`, which the
game links to from the flight manual. Most of the recordings are CC BY-SA, so
the clips stay under that licence and the credits must ship with them.

## Languages

The interface is in English and Bengali (বাংলা). Switch with the `বাংলা / English`
control in the top bar at any time, including mid-flight; the choice is remembered
on that device. A first visit follows the browser's language, and `?lang=bn` or
`?lang=en` in the link overrides it.

All interface text lives in `app/i18n.ts`, alongside the Bengali names of every
landmark, neighbourhood, river, and metro station. Key caps (`W`, `Ctrl`, `Enter`)
and the three-letter minimap codes stay in Latin script in both languages.

## Deep links

`SHARE THIS SPOT` copies a link back to wherever you are. The parameters also
work by hand:

| Parameter | Meaning |
| --- | --- |
| `lat`, `lon` | Spawn coordinates |
| `alt` | Spawn altitude in metres, clamped to 10–1200 (the clouds sit at about 750–1,090) |
| `yaw` | Initial heading in radians |
| `sky` | `live`, `dawn`, `noon`, `golden`, `dusk`, or `night` |
| `cam` | `chase`, `eye`, or `iso` |
| `lang` | `en` or `bn` |
| `bird` | `crow`, `doel`, `shalik`, `chil`, `tiya`, or `machhranga` |
| `touch` | `1` forces the touch HUD on, `0` forces it off |

Example: `/?lat=23.7280&lon=90.4090&alt=190&yaw=2.4&sky=dusk` — dusk over the
Buriganga.

## Diagnostics

In the browser console, `__birdFlightDiagnostics()` returns draw calls, triangle
and geometry counts, procedural tile counts, frame timings, traffic state, and a
`landing` block (current speed, targeted perch, range, and whether an approach is
committed) for tuning the flare.
Call `__birdFlightDiagnostics().frames` for the latest 300 focused flight intervals,
including average FPS, median, 95th and 99th percentile frame times in milliseconds
and the number over 25 ms. Pauses, photo mode and unfocused intervals are excluded.
The canvas also reports draw calls, triangles, resources and traffic every 30 frames.

## Prerequisites

- Node.js `>=22.13.0`

## Quick Start

```bash
npm install
npm run dev
npm run build
```

## Deploying to Cloudflare

The app builds to a single Cloudflare Worker plus static assets. `wrangler.jsonc`
holds the Worker's name, entry point, and bindings.

```bash
npx wrangler login   # once per machine
npm run deploy       # vinext build, then wrangler deploy
```

The first deploy creates a Worker called `birds-eye-view` and prints its
`*.workers.dev` URL. Rename it by changing `name` in `wrangler.jsonc`. Attach a
custom domain from the Worker's **Settings → Domains & Routes** page, or add a
`routes` entry with `"custom_domain": true` to `wrangler.jsonc`.

To deploy on every push instead, connect the repository under **Workers & Pages
→ Create → Import a repository** (Workers Builds) with:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

Notes:

- `vinext build` writes the resolved config to `dist/server/wrangler.json`, and
  `wrangler deploy` picks it up automatically. Always build before deploying;
  `npx wrangler deploy --dry-run` shows what would be uploaded.
- `npx wrangler dev` (after a build) runs the built Worker in the real Workers
  runtime locally. `npx wrangler tail` streams production logs.
- `/api/osm` depends on ten live Overpass queries and reshapes several megabytes
  of data per request, so it is the route most likely to fail or run slowly on
  Workers. When it errors or takes longer than 35 s the game loads the bundled
  `public/dhaka-map.json` instead.
- If `npm install` fails building `sharp` on a Mac with Homebrew's `vips`
  installed, run it as `SHARP_IGNORE_GLOBAL_LIBVIPS=1 npm install`.

## Project Layout

Game code lives under `app/`, grouped by what it does:

- `app/BirdFlight.tsx` is the entry component: it owns the shared state and
  composes the hooks and panels below
- `app/flight/` is the flight itself: `useFlightScene.ts` (renderer, flight
  model and render loop), tuning constants, bird list, camera modes, and
  `flight-collision.mjs`, which is shared with the tests so collision behaviour
  is verified directly rather than through the renderer
- `app/world/` builds Dhaka: roads, traffic, foliage, the procedural districts
  (`procedural-districts/`), the fallback city (`city/`), the live
  OpenStreetMap world, and the built-in landmarks (`dhaka-landmarks/`, one file
  per landmark under `builders/`)
- `app/world/dhaka-landmark-footprints.ts` is a snapshot of real landmark
  outlines from OpenStreetMap, so hero buildings stay stable when the live map
  is unavailable
- `app/landmarks/` holds the self-contained landmark modules; `kit.ts` is the
  guide for adding one
- `app/atmosphere/` is sky, weather, cloud shadows and airflow effects
- `app/audio/` is the ambient sound engine and the radio
- `app/ui/` is the title screen, take-off menu, HUD panels, touch controls and
  their hooks
- `app/lib/` holds small shared helpers (maths, scheduling, fetch progress)
- `app/i18n.ts` holds the English and Bengali interface text and place names
- `app/api/osm`, `app/api/weather`, `app/api/radio` proxy Overpass, Open-Meteo,
  and the live radio streams
- `worker/index.ts` is the Cloudflare Worker entry point
- `wrangler.jsonc` configures the Worker; `vite.config.ts` wires vinext to it
- `scripts/create-birds.mjs` regenerates the bird models in `public/models/`

## Useful Commands

- `npm run dev`: start local development
- `npm run build`: produce the Worker and static assets in `dist/`
- `npm run start`: serve the production build locally
- `npm run deploy`: build and deploy to Cloudflare Workers
- `npm test`: build, then check the rendered shell, source invariants, flight
  collision, and the bundled map
- `npm run lint` / `npm run typecheck`: ESLint and `tsc --noEmit`
- `npm run assets:birds`: regenerate the bird models in `public/models/`

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Cloudflare Workers Documentation](https://developers.cloudflare.com/workers/)
