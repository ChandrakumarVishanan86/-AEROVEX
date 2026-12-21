# AEROVEX

A browser-based 3D airport operations and aviation simulator. The airfield, terminal, control tower,
hangars and ground services are real Three.js geometry, lit with shadow-casting lights. Aircraft and
vehicles move along paths in a simulation clock, and the dashboard reads that same live state.

![Tower view](docs/screenshots/tower-view.png)

## Quick start

AEROVEX has no backend and no database. It runs from any static server.

```bash
# Option 1: the included zero-dependency server (Node 18+)
npm start            # then open http://localhost:8080

# Option 2: any static server
python3 -m http.server 8080    # then open http://localhost:8080
```

Opening `index.html` directly from disk will not work, because ES modules need to be served over HTTP.

Everything the app needs is vendored: Three.js r160 (`vendor/three`), GSAP 3.12 (`vendor/gsap`) and
self-hosted IBM Plex fonts (`fonts/`). No internet access is needed at run time.

## Features

- **3D airport.** Two runways with edge lights and centreline markings, taxiways, seven gate stands with
  labels, an international terminal with a central atrium and pier fingers, a control tower with a glazed
  cab, two arched hangars, a cargo warehouse, a fuel farm, roads, instanced perimeter trees and an
  undulating ground plane.
- **Aircraft.** Five types (A320, B738, B789, A388, C208) with procedural geometry from real-world
  dimensions. Each has a fuselage lathe, swept wings, tailplane, fin in airline livery, engines with
  pylons, landing gear with spinning wheels, navigation lights and a strobe. The prop on the turboprop spins.
- **Movements.** Each turnaround is an approach, landing, taxi-in, gate stay, pushback, taxi-out, takeoff
  and climb-out. Speeds come from per-waypoint values, so the rollout slows and the takeoff roll
  accelerates. Pushback drives tail-first.
- **Ground vehicles.** An apron bus, fuel bowser, two baggage tractors and a pushback tug follow fixed
  routes and turn smoothly. Beacons flicker.
- **Environment.** Sky dome with a sun glow, stars, sun or moon lighting, drifting cloud layer, rain
  particles, exponential fog, and smooth GSAP-driven transitions between day, dusk and night, and between
  clear, rain and fog.
- **Camera.** Drag to orbit, right-drag or Shift-drag to pan, scroll to zoom, W A S D to move (Shift for
  speed). Presets for Orbit, Tower, Follow and Apron, tweened with GSAP. Keys 1–4 switch presets.
- **Inspection.** Hover for a label. Click an aircraft, the terminal, the tower, a hangar or a vehicle for
  details. The terminal panel shows each gate's occupant. Aircraft details include phase, runway, gate,
  ground speed, altitude and type specification, plus a button to follow the aircraft.
- **Dashboard.** Active aircraft, on-time rate, runway utilisation, terminal occupancy, runway and terminal
  status, weather, a movements-per-hour chart and a live table of aircraft in the airspace.
- **Flights.** The 24-hour schedule with arrival and departure filters, search, delays and live status.
  Clicking a flight that is on the apron or in the air follows it in the simulation.
- **Fleet.** One card per type with live counts. Clicking a card follows an aircraft of that type.
- **Speed control.** Pause, 1×, 2×, 5×. Pressing `P` toggles pause.
- **Other.** Fullscreen (`F`), a staged loading screen with real progress, page transitions via a hash
  router, and responsive layouts down to 390 px.

## Controls

| Input | Action |
| --- | --- |
| Left-drag | Orbit the camera |
| Right-drag or Shift-drag | Pan |
| Scroll | Zoom |
| W A S D (Shift for speed) | Move across the apron |
| Click an object | Inspect it |
| 1 / 2 / 3 / 4 | Orbit / Tower / Follow / Apron camera |
| F | Fullscreen |
| P | Pause or resume |

## Project layout

```
index.html               Shell: loader, nav, HUD, page sections, import map
css/styles.css           Theme, glass surfaces, layout, responsive rules
js/main.js               Boot: loader progress, HUD wiring, shortcuts, page glue
js/app/viewer.js         Renderer, scene, lights, staged init, picking, inspector, render loop
js/world/layout.js       Airfield coordinates, gates, runway ends, tower, hangars
js/world/airport.js      Builds ground, runways, taxiways, terminal, tower, hangars, roads, trees
js/world/aircraft.js     Procedural airliners from specs, optional GLB override, GLB loader
js/world/vehicles.js     Ground service vehicles on paths
js/world/path.js         Polyline path follower (arc length, per-point speed, labels)
js/world/environment.js  Sky, stars, sun/moon, clouds, rain, fog, time and weather transitions
js/world/camera.js       Orbit rig, WASD, drag/zoom, GSAP presets, follow mode
js/world/materials.js    Shared materials and geometry cache (no leaks on despawn)
js/sim/schedule.js       Seeded 24-hour schedule of gate turnarounds
js/sim/simulation.js     Aircraft lifecycle, runway movements, stats
js/data/fleet.js         Aircraft specs, fictional airlines, destinations, weather presets
js/ui/router.js          Hash router with GSAP page transitions
js/ui/dashboard.js       Dashboard panels and movements chart
js/ui/flights.js         Schedule table with filter and search
js/ui/fleet.js           Fleet cards
js/util.js               Helpers (PRNG, clamps, angle maths, escaping)
vendor/                  Three.js, GLTFLoader, BufferGeometryUtils, GSAP (MIT licences)
fonts/                   IBM Plex, SIL Open Font License
assets/models/           Optional GLB models (see the README in that folder)
tests/smoke.mjs          Headless smoke test (puppeteer-core)
server.mjs               Zero-dependency static server
```

## Using real GLB models

The loader tries `assets/models/<TYPE>.glb` for each aircraft type at start-up. If a file exists it is
used, cloned for each aircraft, and given shadows. If not, the procedural model is used. Naming, axes and
size rules are in `assets/models/README.md`.

The loader logs a 404 in the browser console for each missing GLB. That is expected while only the
procedural models are present.

## Testing

```bash
npm start                                  # terminal 1
npm i -D puppeteer-core                    # once
CHROME_PATH=/path/to/chrome node tests/smoke.mjs   # terminal 2
```

The smoke test loads the app, checks that the viewer and aircraft are up, cycles every camera preset,
time of day, weather and speed control, visits each route, and opens a fleet card. It fails on any page
error or unexpected console error.

## Performance notes

- Shared geometry and materials are cached. Despawning an aircraft removes it from the scene and releases
  its instanced window buffers, without disposing shared assets.
- Pixel ratio is capped at 1.75. The sun shadow map is 2048². Only the simulation view renders; the
  schedule keeps running for the dashboard.
- Rain is a single point cloud updated on the CPU; reduce `RAIN_COUNT` in `environment.js` on weak devices.
- The depth buffer uses near 1 m and far 9000 m, with ground layers separated by at least 3 cm, so the
  apron, taxiways and markings do not flicker.

## Credits and licences

- Three.js (MIT), GSAP (GreenSock Standard License), IBM Plex (OFL-1.1).
- Airlines, destinations, airport layout and schedule are fictional.
- 
#Author
Chandrakumar Vishanan (SLIATE)
