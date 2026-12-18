# Viber 27 · System Design Architecture Observatory

An interactive 3D system design game built with Vite, TypeScript, and Three.js. Layered glass architecture panels hold physical 3D hardware models, live traffic streaks, and telemetry nameplates. It teaches architecture trade-offs through a staged 0 to 1M RPS campaign and a 28-scenario pool.

The default entry point is a PC-first 3D night studio: a designer sits at her desk in third person, and the live board is projected onto her monitor and played right there. The game itself is unchanged and still runs standalone.

## Features

- 3D architecture observatory: six layered glass columns on a glowing grid floor, PBR room environment lighting, bloom, stars, and a dark mission-control stage (with a light chrome option and a straight-on Front view).
- PC-first night studio: a third-person camera behind a rigged character typing at an oak desk, with the live board perspective-mapped onto the monitor and fully playable inside the room. TPS, Wide, and screen-focus cameras orbit and zoom.
- Physical 3D hardware models for every component: client capsule crew, CDN globe with orbit rings and POP satellites, rate-limiter funnel, load-balancer hub, API rack, Redis wafer stack, Kafka slab tray, consistent-hash ring, circuit-breaker coils, Postgres cylinder with replica, and read-replica sync bridge.
- Live telemetry nameplates anchored to each model show capacity, utilization, throughput, and health state; nameplates tuck under models when the column is crowded.
- Layered, direction-agnostic wiring: thick haloed cables with animated arrows, packets, and occupancy-aware throughput badges. Drag from either port to any target, click a cable or badge to reveal actions, and flip or delete connections.
- Case Solution Blueprints: every campaign stage and real-world scenario has a step-by-step blueprint that applies directly onto the live board (nodes, replicas, wiring, and scaling), with before/after pass-criteria checks.
- Six architecture layers and eleven core components.
- Eight-stage 0 to 1M RPS campaign plus 28 playable scenarios.
- Progressive hints that name the constraint, the trade-off, and the direction, never the component that solves it.
- Measurable pass criteria per level, shown in the task card.
- Component knowledge: what it is, when to use it, what it costs, fix suggestions, connection advice, and flow health checks.
- Top-right GODMODE control that disables the budget and forces 0% success for inspection. It never costs a life and toggles back safely.
- Budget enforcement, traffic simulation, p95 latency, success ratio, and Kafka queue state.
- Touch and mouse controls, Web Audio effects, pan/zoom/fit, and responsive HUD.
- Fast cable drawing: drag a port, drop near a model to snap, or tap source then target. Links chain until Esc.

## Night Studio (PC-first 3D room)

The room is the default view. The game runs in an iframe and is projected onto the monitor with a perspective `matrix3d` homography, so clicks, drags, and keys land on the real board. A `postMessage` bridge carries telemetry every 250 ms, pointer position, win/crash/place/lose events, and a ready handshake; the character reacts to the run (typing, lean-in, fist pump, crash slump) and tracks the pointer.

| Route | What opens |
| --- | --- |
| `/` | 3D room (redirects to `?screen=1` below 720 px) |
| `/?room=1` | 3D room even on a narrow viewport |
| `/?screen=1` | The game alone, full window |
| `/?screen=1&embed=1` | The compact game view used inside the monitor |

Room controls:

- Click the monitor to play; drag empty space to orbit; scroll to zoom.
- Press `1` for TPS, `2` for Wide, `3` for screen focus.
- In screen focus, press `Tab` inside the game (or use **Back to the room**) to return to the third-person camera.

## Scenario Pool

The pool adapts content from:

- `donnemartin/system-design-primer`
- `JoaoGeraldes/system-design-playground`
- `abhishekgoyal17/one-stop-system-design-resource`

Foundations: Start Simple, Too Many Users, Stay Up, The DB Is Melting, Reads vs Writes, Slow Tasks, Work Backlog, Cost Control.

Primer: URL Shortener, Twitter Timeline, Query Cache, Web Crawler, Search Results, Sales Rank, Social Graph, Scaling to Millions, Mint Financial Ingestion, Key-Value Store.

Playground templates: API Gateway, News Feed, Chat App, Video Upload, Global Scale, Ride Hailing, Payments, Observability Pipeline.

Atlas designs: Rate Limiter, Ticket Booking, Stock Order Book, File Sync. The study guide also has an "Inside the service" tab from `abhishekgoyal17/one-stop-low-level-design-resource` (classes, state, and concurrency). Existing primer and playground scenarios were left unchanged.

Scenario definitions live in `src/scenarios.ts`. Each scenario includes a traffic target, budget, available components, three progressive hints, pass criteria, solution notes, and source mapping.

## Architecture

```text
index.html             # App entry and HUD
src/
  constants.ts         # Layers, components, campaign stages
  scenarios.ts         # Primer and Playground scenario pool
  case-solutions.ts    # Applied case-solution blueprints and criteria checks
  types.ts             # Shared domain types
  sim.ts               # Traffic, capacity, budget, stage and scenario state
  connection.ts        # Port hit testing
  connection-advice.ts # Known bad connection rules
  flow-check.ts        # App-style topology health checks
  input.ts             # 3D picking, port drag, node drag, wire and palette input
  ui.ts                # HUD, hints, scenario picker, inspector and modals
  observatory.ts       # Three.js observatory: layers, models, wires, camera, badges
  node-models.ts       # Physical 3D hardware models per component type
  logos.ts             # Component card rendering
  status.ts            # Shared status tone / labelling helpers
  knowledge.ts         # Component knowledge base
  vfx.ts               # Traffic packets, rings and spark effects
  audio.ts             # Web Audio effects
  main.ts              # Host/screen router and app bootstrap
  game.ts              # Game bootstrap + iframe bridge and telemetry
  room.ts              # Room host: cameras, monitor homography, HUD, bridge
  room-scene.ts        # Night studio, desk, monitor, props, lighting
  room-character.ts    # Procedural rigged character: IK arms, head tracking
  room-textures.ts     # Procedural wood, fabric, city, hair and screen textures
  room-types.ts        # Bridge message and telemetry types
  room.css             # Room chrome, projected monitor, focus layout
  style.css            # Responsive interface and animation styles
tests/
  sim.test.ts          # Campaign simulation, budget and progression
  scenarios.test.ts    # Pool, hint and criteria validation
  playground.test.ts   # Component knowledge, connection and flow checks
  case-solutions.test.ts # Blueprint validation across every stage and case
```

## Run

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

The development server defaults to `http://localhost:5173`. Open `/` for the 3D room, `/?screen=1` for the standalone game, or `/?screen=1&embed=1` for the compact embedded view.

## Controls

Room (default view):

- Click the monitor to play, drag the room to orbit, and scroll to zoom.
- `1` TPS, `2` Wide, `3` screen focus; `Tab` inside the focused game returns to the room.

Game:

- Drag a service from the palette onto a layer, or click it to place it in an open slot.
- Drag a 3D model to move it inside its layer.
- Drag from either port to draw a cable. Drop near a model to snap to it.
- Select a node and tap another node to link them. Links chain until you press Esc.
- Press C to start a link from the selected node, Delete to remove a node.
- Click a cable or its throughput badge to select it, then flip or delete it from the cable pill (Delete also removes the selected wire).
- Press Space to start/pause traffic, R to reset, F or 0 to fit the system, and Esc to cancel a draft or selection.
- Scroll to zoom, drag empty space to pan, and use the 3D / Front toggle and theme button in the top bar.

## Hint Rules

Hints are intentionally progressive and never name the answer:

1. Constraint: identify the target, ratio, or bottleneck.
2. Trade-off: compare competing architecture decisions.
3. Direction: point toward the right kind of layer or path.

A test checks every hint against a list of component answers. The full solution is kept in scenario solution notes and is not shown in hint text.

## Source Mapping

- Primer URL Shortener → `solutions/system_design/pastebin/README.md`
- Primer Twitter Timeline → `solutions/system_design/twitter/README.md`
- Primer Query Cache → `solutions/system_design/query_cache/README.md`
- Primer Web Crawler → `solutions/system_design/web_crawler/README.md`
- Primer Sales Rank → `solutions/system_design/sales_rank/README.md`
- Primer Social Graph → `solutions/system_design/social_graph/README.md`
- Primer Scaling AWS → `solutions/system_design/scaling_aws/README.md`
- Primer Mint → `solutions/system_design/mint/README.md`
- Primer Key-Value Store → `README.md`
- Atlas Rate Limiter → `README.md#design-a-rate-limiter`
- Atlas Ticket Booking → `README.md#design-ticketmaster-bookmyshow`
- Atlas Stock Order Book → `README.md#design-a-stock-trading-app`
- Atlas File Sync → `README.md#design-dropbox-google-drive`
- Playground foundations → `src/content/templates/foundations/*.json`
- Playground templates → `src/content/templates/*.json`
