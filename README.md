# Buen Camino: Plaza Tacubaya Pedestrian ABM

Developed under the **Norman Foster Institute (NFI)** as part of the Buen Camino
project. The official repository is
[Norman-Foster-Institute/buen-camino-abm](https://github.com/Norman-Foster-Institute/buen-camino-abm).
A [public simulation preview](https://georginakinuthia.github.io/city-science-research/)
is hosted on the personal mirror.

The agent-based model compares two layouts at the Plaza Tacubaya transit hub in
Mexico City. **Scenario A** represents the baseline. **Scenario B** represents a
proposed redesign with shared-access corridors, transit connections, organized
market stalls, and off-spine spaces for waiting and recreation.

The current release uses the Tacubaya palette, layered vegetation canopies, and
live counts of crowd-activated exposure to mapped crime risk. The Scenario A
exporter produces a one-minute 1080p zoom from the plaza to Cerrada Rufina and
Calle Arquitecto Carlos Lazo.

### Model assumptions and limitations

Both scenarios use the same demand controls. Agents make local route choices,
slow in dense crowds, and use reciprocal collision avoidance. Scenario B adds
design-specific corridor steering, dwell locations, and changes to walking pace
and local capacity. The simulation simplifies geometry, demand, and pedestrian
behavior. Its results support comparison under the chosen inputs. The crime-risk
metric records simulated exposure to mapped risk areas after crowding activates
it. It does not estimate observed incidents or predict individual safety.

### Crime data

The crime layer uses 732 reported records inside the study area, from cases opened between January 2019
and September 2024 (Mexico City prosecutor, FGJ). They are published only as counts in small hexagons.
INEGI estimates that 92.6–94.7% of crime in Mexico City is never reported or never investigated
(ENVIPE 2026, table 3.3, 90% interval). That estimate covers the whole city, not Tacubaya. Sources,
filters, and known gaps are listed in [data/README.md](data/README.md).

## Getting Started

```bash
npm ci
npm run dev        # start dev server
```

Other commands:

```bash
npm run build      # type-check + production build
npm run preview    # preview production build
npm run test       # run tests (Vitest)
npm run typecheck  # vue-tsc type checking
npm run lint:check # ESLint and Stylelint without changing files
npm run lint       # ESLint + auto-fix
npm run format     # Prettier check
```

## Export Scenario A video

Install the Node dependencies, install the Playwright Chromium version pinned by this project,
and make sure `ffmpeg` with `libx264` is available on your PATH.

```bash
npm ci
npx playwright install chromium
npm run export:scenario-a-zoom
```

The command starts its own local server and saves
`exports/scenario-a-rufina-carlos-lazo-0130.mp4`. It renders Scenario A full-screen at
1920×1080 with no sidebar, legend, or second panel. The camera eases in from the plaza
to the Cerrada Rufina and Calle Arquitecto Carlos Lazo junction. The capture uses a
fixed seed and the normal simulation timestep, interpolating agent positions
between steps for 30 fps. Every export covers simulated time 00:00:00–00:01:30.
The default 1.5× pace produces 60 seconds of video. Pass `-- --speed 2` for
45 seconds or `-- --speed 1` for 90 seconds of playback. From the same data and browser version, each run uses
the same camera and simulation sequence. Basemap tiles and street labels need
network access (Map data © OpenStreetMap contributors, tiles © MapTiler).
The opening frame has zero crime exposure. The heatmap comes from agents
whose crowding activates exposure in mapped risk areas. The comparison
sidebar reports current exposure, exposure per 100 agents, and cumulative
exposure entries. The fullscreen export omits the sidebar.

The exporter verifies the H.264 stream, dimensions, frame rate, and frame
count before saving the video. You can also inspect the stream with:

```bash
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames:format=duration -of json exports/scenario-a-rufina-carlos-lazo-0130.mp4
```

To trim an existing recording, pass its local path. This mode saves
`exports/scenario-a-0130.mp4`, uses the first 90 seconds (or the full input if
shorter), and fills the 16:9 frame with a centered crop at the original aspect ratio.
Use `--crop WIDTH:HEIGHT:X:Y` before scaling to select only the Scenario A region
from a split-screen recording.

```bash
npm run export:scenario-a-zoom -- --input recording.mp4
```

Set `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome` to use an installed Google Chrome, or
`FFMPEG=/path/to/ffmpeg` to select an FFmpeg executable outside PATH.
A completed export replaces an earlier file at the same path.

## CI and deployment

Pushes to `main` run type checking, ESLint, Stylelint, tests, and a production
build on Node 24. The public mirror deploys to GitHub Pages. Other repositories
can deploy by enabling GitHub Actions as their Pages source and setting the
repository variable `ENABLE_GITHUB_PAGES` to `true`.

## Tech Stack

- **Simulation** — Custom in-house SoA sim layer ([src/sim/](src/sim/)): flat `Float32Array` cell fields, parallel agent arrays, pre-baked cell color buffer, batched-path canvas renderer
- **Frontend** — Vue 3, Pinia, Vite, Tailwind CSS
- **Map** — MapLibre GL
- **Geospatial** — Turf.js, @thi.ng/distance-transform
- **Charts** — Chart.js, D3

### History

Early versions of this project used [AgentScript](https://github.com/backspaces/agentscript) as the ABM framework. AgentScript was removed in favour of a purpose-built sim layer because:

- **Not formally released.** The only publication channel was a pinned GitHub tarball (`github:backspaces/agentscript#<sha>`), not a semver npm package. That caused repeat build-tooling breakage and made reproducible installs fragile.
- **Not actively maintained.** The upstream repo hasn't had substantive updates in a long time, so bugs we hit had no path to a fix.
- **Bundled outdated three.js.** AgentScript carried a pinned version of three.js with known security advisories, which forced a transitive-dependency override on every install.
- **Shape mismatch.** Most of AgentScript's surface (breeds, links, NetLogo-flavoured lazy getters, flyweight `Patch` objects, sprite rotation, geometry modes) was dead weight for a pedestrian microsim — the only parts we actually used were a thin grid, an agent collection, a `setInterval` tick loop, and a canvas painter for maplibre-gl.

The replacement in [src/sim/](src/sim/) is a complete rewrite designed around **what this simulation actually needs**: cache-friendly SoA cell storage on `Float32Array`s, parallel agent arrays (also SoA), a pre-baked cell color buffer so per-frame cell draw is a single `Uint32Array.set()` memcpy, and a batched-path renderer so agents draw as ~12 fills per frame instead of hundreds of `drawImage` calls. Coordinate convention is `y=0 = north, y grows south` (matches maplibre's canvas-source orientation directly — no flips). Dropping AgentScript shrunk the app bundle by ~40 KB and removed the vulnerable bundled three.js entirely (the project now pins its own current three.js). The sim preserves the pre-existing scenario pipeline byte-for-byte; the baseline fixture test at [src/stores/**tests**/baseline.fixture.test.ts](src/stores/__tests__/baseline.fixture.test.ts) asserts that all Dijkstra distance-field summary statistics match the pre-refactor snapshot exactly.

## Project Structure

```text
src/
├── config.ts                  # all tunable constants (grouped by domain)
├── sim/
│   ├── Simulation.ts          # SoA sim monolith — grid + agent typed arrays, step pipeline
│   ├── colors.ts              # u32-packed RGBA helpers (no per-pixel allocation)
│   ├── tick.ts                # createLoop — fixed-interval free function (replaces Animator)
│   └── createMapRenderer.ts   # canvas renderer — pre-baked cell buffer + batched agent paths
├── models/
│   └── orca.ts                # ORCA collision avoidance solver (allocation-free)
├── stores/
│   ├── behavior.ts            # movement pipeline & MNL route choice (SoA, free functions)
│   ├── simulation.ts          # simulation loop & timing
│   ├── scenarios.ts           # scenario data loading (GeoJSON)
│   ├── geo.ts                 # distance fields, potentials, decay factors
│   ├── sandbox.ts             # sandbox test environment
│   └── sandboxTerrains.ts     # test terrain definitions
└── components/
    ├── MapView.vue            # main corridor visualisation
    ├── SandboxView.vue        # simplified test view
    ├── CentralControl.vue     # statistics display
    ├── ModeControl.vue        # weather / scenario controls
    ├── MovementControl.vue    # behaviour parameter sliders
    └── SpawnControl.vue       # persons-per-hour controls

public/
├── scenarioA/                 # GeoJSON: surfaces, structures, shade, stalls, furniture
├── scenarioB/
├── ft_before/ & ft_after/     # comparison scenarios
└── nodes.geojson              # spawn / destination nodes
```

## Movement Pipeline

Each tick, every agent runs through these stages in order:

1. **MNL route choice** — softmax over 8 neighbour patches with utility coefficients for distance, alignment, opposition-weighted density, obstacles, and shade (gated off at high density)
2. **Amenity engagement** — probabilistic triggering for shopping (stalls) or waiting (furniture), with progressive slowdown
3. **Surface recovery** — corrective steering back onto walkable surfaces
4. **Following** — position-based steering toward the nearest co-directional agent ahead, density-gated by oncoming traffic count
5. **Heading momentum** — temporal smoothing of heading changes (capped at 80%), applied before ORCA, so collision avoidance is never dampened
6. **Weidmann speed reduction** — density-dependent speed following Weidmann (1993), plus pinch-point slowdown from oncoming traffic
7. **ORCA collision avoidance** — velocity-space half-plane LP with direct heading authority; runs last, so collision avoidance is never overridden
8. **Barrier snap-back** — hard physical guarantee against wall/stall penetration (post-movement check)

## Simulation Parameters

| Parameter          | Value                                                                    |
| ------------------ | ------------------------------------------------------------------------ |
| Duration           | 1 hour (3600 s)                                                          |
| Frame rate         | 30 FPS                                                                   |
| Normal tick        | 0.25 s (total: 14,400 ticks)                                             |
| Fast tick          | 1.0 s (total: 3,600 ticks)                                               |
| Base walking speed | 1.34 m/s — Weidmann (1993) meta-analysis mean (configurable 0.8–2.0 m/s) |
| Arrival radius     | 2 m                                                                      |

Speed can be toggled between normal and fast during the simulation without affecting the countdown timer.

## Agent Behaviour

### Route Choice

Agents evaluate 8 neighbouring patches using a Multinomial Logit model (Antonini et al. 2006). Utility includes distance-to-target, forward alignment, opposition-weighted density (oncoming agents weighted 5× co-directional), obstacle proximity, and shade potential (gated off when local density exceeds 0.8 ped/m², so crowd avoidance dominates). Per-agent route-straightness, directional bias, and stable Gumbel-like hash noise introduce individuality, scaled by the Path Randomness parameter.

### Amenity Engagement

- **Furniture** (waiting) and **stalls** (shopping) each have a per-minute engagement probability
- Only triggers on walkable surfaces (potential > 0.1)
- Agents progressively slow to as low as 5% of cruising speed while engaged
- Duration sampled per agent, scaled by configurable max minutes

### Following & Queuing

When agents detect oncoming pedestrians ahead, they steer toward the nearest co-directional agent's position, forming single-file chains. This is density-gated: agents walk freely in open space and only queue when facing oncoming traffic (ramps from 0 to 3 oncoming agents). Speed also reduces at pinch points with heavy opposing flow (up to 50% slowdown).

### Collision Avoidance

ORCA-based velocity-space solver (van den Berg et al. 2011) that computes smooth lateral sidestepping:

- Neighbour search: up to 6 agents within 10 m
- Half-plane constraint LP with speed-disc clamp
- Head-on resolution: right-leg projection breaks symmetry (pass on right)
- Direct heading authority: ORCA output is used directly, not blended — runs last in the pipeline
- Deflection damping: large turns (90°+) reduce speed proportionally (20% floor) instead of sharp swerves
- Wall guard: if ORCA would push agent off walkable surface, falls back to pre-ORCA heading at 50% speed
- Engaged agents comply only 30% with ORCA, preserving amenity-seeking behaviour

### Speed & Surfaces

- Weidmann fundamental diagram: speed reduces automatically as local density increases (standstill at 5.4 ped/m²)
- Pinch-point slowdown: oncoming traffic further reduces speed (up to 50%)
- Surface recovery: agents on non-walkable patches (potential < 0) get a hard heading override back onto walkable area
- Shade is integrated into MNL route choice (not a separate steering force) — active only when sunny and uncrowded

## Metrics

The model tracks per-scenario:

- **Arrivals** — agents reaching their destination
- **Ease of movement** — proxemic zone distribution (Hall 1966), scaled by the Personal Space parameter: public (&gt;4.1×), social (1.35–4.1×), personal (1.0–1.35×), intimate (&lt;1.0×)
- **Shopping / resting minutes** — cumulative engagement time

## UI Controls

- **Play / Stop / Reset** — simulation lifecycle
- **Speed toggle** — normal vs 4x fast mode
- **Weather** — sunny / cloudy (toggles shade-seeking in MNL route choice)
- **Path Randomness** — per-agent variation in route preference and walking style
- **Personal Space** — minimum comfortable distance; maps to ORCA collision radius
- **Walking Speed** — free-flow speed before crowd effects (default 1.34 m/s)
- **Shopping / Resting Likelihood** — per-minute engagement probabilities for stalls and furniture
- **Spawn rates** — persons per hour, per entry node

## Literature

See [LITERATURE.md](LITERATURE.md) for the full literature review covering:

- Antonini, Bierlaire & Weber (2006) — discrete choice pedestrian models (MNL route choice)
- van den Berg et al. (2011) — ORCA collision avoidance
- Weidmann (1993) — speed-density fundamental diagram
- Hall (1966) — proxemic distance zones
- Moussaïd, Helbing & Theraulaz (2011) — simple rules for pedestrian behaviour (following)
- Reynolds (1987) — flocking / alignment / cohesion (following)
- Helbing & Molnár (1995) — social force model (momentum smoothing analogy)
