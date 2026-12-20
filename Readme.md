# System Design Lab

**Learn system design by building it.** An interactive 3D observatory where you place real infrastructure components on six architecture layers, wire live traffic through them, and watch capacity, latency, success rate, budget, and failure modes respond in real time.

[![Live app](https://img.shields.io/badge/Live%20app-system--design--lab.web.app-2ea44f?style=flat-square&logo=firebase&logoColor=white)](https://system-design-lab.web.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-0.160-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org/)
[![Tests](https://img.shields.io/badge/tests-346%20passing-2ea44f?style=flat-square)](docs/TEST-REPORT.md)

> **Play now:** **[system-design-lab.web.app](https://system-design-lab.web.app)** — free, no account, no backend. Everything runs in your browser.

![System Design Lab live traffic simulation in the 3D observatory](docs/preview.png)

## Highlights

- **3D architecture observatory** — six layered glass columns hold physical hardware models for all eleven components: client fleet, CDN globe, rate-limiter funnel, load-balancer hub, API rack, Redis wafer stack, Kafka log tray, shard-router ring, circuit-breaker coils, Postgres database, and read replica. A solid dark stage, PBR lighting, bloom, live telemetry nameplates, and animated traffic streaks keep the board readable while it moves.
- **8-stage campaign + 30 real-world scenarios** — start at 0 RPS and scale to 1M RPS, then solve interview-classic designs from the System Design Primer, System Design Playground, and Atlas collections. Every case has its own traffic target, budget, unlocked components, pass criteria, hints, and blueprint.
- **Engineering Design Lab** — investigate three production-style incidents in a dedicated sandbox: server tick desync in a 100-player extraction shooter, hyper-inflation in an MMO economy, and frame-time spikes in an ECS physics loop. Tune parameters, inspect live charts, pass stress gates, and export an RFC-style design guide.
- **Free Mode sandbox** — the right-corner **∞ Free Mode** toggle unlocks all eleven components, removes the budget cap, and lets you choose a target traffic from 1,000 to 500,000 RPS. There is no life loss or auto-win; exiting restores your campaign state.
- **Learning tools built in** — three-step progressive hints that never name the answer, gated Case Solution Blueprints with **Apply Full Solution**, topology flow diagnostics, component knowledge cards ("Use when" / "Costs"), connection advice, an architecture inspector, capacity estimator, 23-term glossary, and a multi-tab Study Guide.
- **Simulation you can read** — offered traffic, modeled success rate, p95 latency, delivered throughput (offered traffic × success rate), budget, health, stability window, Kafka backlog, and occupancy-aware wire badges driven by the same capacity model.
- **Progress that stays local** — earned badges, architect profile, and saved Design Lab guides live in your browser storage. No sign-up, no server, no tracking scripts.

## Quick start

### Live app

Open **[https://system-design-lab.web.app](https://system-design-lab.web.app)** in a modern desktop browser with WebGL enabled.

### Run locally

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173`.

```bash
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build locally
npm test          # run the full Vitest suite
```

## How to play

1. Pick a campaign stage or scenario from the case picker in the top bar.
2. Drag components from the left palette onto the matching layer of the observatory.
3. Wire them from left to right. Drag from any node port to any target — the connection auto-orients — or select a node and tap another to chain links.
4. Press **Space** or **Start Traffic**. The simulation streams requests through your topology and grades it against the visible pass criteria: success ratio, budget, health, stability window, and topology requirements.
5. Stuck? Open **Hint** for a constraint → trade-off → direction nudge, then reveal the blueprint if you want to see the full solution.

### Architecture layers

`User → Edge → Gateway → Compute → Support → Data`

| Layer | Role | Components |
| --- | --- | --- |
| **User** | User & client apps | Users |
| **Edge** | CDN & rate limiting | CDN, Rate Limiter |
| **Gateway** | Load balancing | Load Balancer |
| **Compute** | API service | API Service |
| **Support** | Cache · message broker · shard router · circuit breaker | Redis Cache, Kafka, Shard Router, Circuit Breaker |
| **Data** | Primary database & read replicas | Postgres, Read Replica |

### Controls

| Action | How |
| --- | --- |
| Place a component | Drag from the palette onto a layer, or click it to fill an open slot |
| Move a component | Drag the 3D model inside its layer |
| Create a connection | Drag from either port and drop on a node, or select nodes to chain links |
| Start / pause traffic | `Space` or **Start Traffic** |
| Reset board | `R` or **Reset** |
| Fit system to view | `F` or `0` or **Fit** |
| Start link from selection | `C` |
| Delete node / selected wire | `Delete` (wire can also be removed from the cable pill) |
| Cancel draft or selection | `Esc` |
| Change view | **3D** / **Front** toggle in the top bar |
| Zoom / pan | Scroll, zoom buttons, drag empty canvas space |
| Free sandbox | **∞ Free Mode** in the top-right corner |

Hints follow a tested no-spoiler rule: first the constraint, then the trade-off, then the direction — never the component name.

## Design Lab

Open **Design Lab** from the top bar to work through production-style bottlenecks in five stages: **Case select → Telemetry → Sandbox → Stress test → Guide export**.

- Each case exposes model variables, baseline metric cards, and two live charts that update as you change the architecture parameters.
- Stress profiles re-run the model with edge-case conditions; the gate requires passing base metrics and an overall score of at least 60.
- Passing cases generate a downloadable RFC-style markdown guide, saved to your local library.

The three built-in cases are:

| Case | Domain | Failure mode |
| --- | --- | --- |
| Server tick desync in a 100-player extraction shooter | Netcode | Latency and reconciliation drift under load |
| Hyper-inflation in an MMO economy | Game economy | Reward faucets outpace sinks and destabilize prices |
| Frame-time spikes in an ECS physics loop | Engine | Tight-loop simulation misses frame budget |

## Scenario pool

| Set | Count | Scenarios |
| --- | --- | --- |
| **Foundations** (System Design Playground) | 8 | Start Simple, Too Many Users, Stay Up, The DB Is Melting, Reads vs Writes, Slow Tasks, Work Backlog, Cost Control |
| **Primer** (System Design Primer) | 10 | URL Shortener, Twitter Timeline, Query Cache, Web Crawler, Search Results, Sales Rank, Social Graph, Scaling to Millions, Mint Financial Ingestion, Key-Value Store |
| **Playground templates** | 8 | API Gateway, News Feed, Chat App, Video Upload, Global Scale, Ride Hailing, Payments, Observability Pipeline |
| **Atlas** | 4 | Rate Limiter, Ticket Booking, Stock Order Book, File Sync |

The Study Guide also includes an **Inside the service** tab covering classes, state, and concurrency from the One Stop Low-Level Design resource. Scenario definitions live in `src/scenarios.ts`; each includes a traffic target, budget, available components, three progressive hints, pass criteria, solution notes, and source mapping.

### Content sources

- [donnemartin/system-design-primer](https://github.com/donnemartin/system-design-primer)
- [JoaoGeraldes/system-design-playground](https://github.com/JoaoGeraldes/system-design-playground)
- [abhishekgoyal17/one-stop-system-design-resource](https://github.com/abhishekgoyal17/one-stop-system-design-resource)
- [abhishekgoyal17/one-stop-low-level-design-resource](https://github.com/abhishekgoyal17/one-stop-low-level-design-resource)

## Tech stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript 5.5 |
| Build tool | Vite 5.4 (`base: './'` for portable static output) |
| 3D rendering | Three.js 0.160 (WebGL) |
| UI | Semantic HTML, CSS custom properties and vanilla DOM — no UI framework |
| Audio | Web Audio API (mutable from the top bar) |
| Tests | Vitest 2 |
| Hosting | Firebase Hosting (Spark free plan) |

There is no backend, database, or authentication layer. The production bundle is a static `dist/` folder that can be deployed to any static host.

## Project structure

```text
index.html                 # App shell, top bar, telemetry HUD, panels, modals
public/
  sdl-logo.svg             # SDL monogram (header + favicon)
  favicon.ico              # Browser icons (ICO, 16/32 PNG, Apple touch icon)
  favicon-16.png
  favicon-32.png
  apple-touch-icon.png
  logos/                   # Component technology marks
src/
  main.ts                  # Boot: Design Lab, liquid glass, game
  game.ts                  # Game bootstrap and embed bridge
  sim.ts                   # Traffic, capacity, budget, latency, progress state
  constants.ts             # Layers, palette groups, component defs, campaign
  scenarios.ts             # 30-scenario pool
  case-solutions.ts        # Applied blueprints and criteria checks
  types.ts                 # Shared domain types
  connection.ts            # Port hit testing
  connection-advice.ts     # Bad-connection rules and guidance
  flow-check.ts            # Topology health checks
  input.ts                 # 3D picking, node drag, port wiring, palette input
  ui.ts                    # HUD, hints, case picker, inspector, modals, Free Mode
  observatory.ts           # Three.js scene: layers, wires, camera, badges
  node-models.ts           # Physical 3D hardware models per component
  vfx.ts / audio.ts        # Traffic packets, rings, spark FX, Web Audio
  knowledge.ts             # Component knowledge base
  glossary.ts              # 23-term glossary and highlighting
  estimator.ts             # Capacity / back-of-the-envelope estimator
  badges.ts                # Architect profile and badges
  liquid-glass.ts          # Nearest-surface pointer glass reflection
  liquid-glass.css
  style.css                # Dark-only responsive interface
  lab/                     # Engineering Design Lab
    cases/                 # Netcode, economy and engine cases
    engine.ts              # Deterministic case model and stress evaluation
    guide.ts               # RFC guide builder + local library
    view.ts                # Lab UI: select, telemetry, sandbox, stress, export
    rng.ts                 # Seeded RNG, percentiles, distribution helpers
tests/                     # 14 Vitest suites, 346 tests
docs/
  TEST-REPORT.md           # Full verification report
  TODO.md                  # Completed log and roadmap
  preview.png              # README screenshot
firebase.json              # Firebase Hosting config (dist/, cache headers)
.firebaserc                # Firebase project mapping
```

## Testing and quality

The project ships with strong guardrails around simulation correctness, content integrity, and UI layout.

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc -b` | pass (app + tests) |
| Production build | `npm run build` | pass |
| Unit / integration / non-functional | `npm test` | **346 / 346 tests passing** across 14 suites |
| End-to-end UI sweep | browser against live controls | **38 / 38 cases won** within budget, 0 console errors |
| Responsive layout | 1920 → 320 px | no clipping or page overflow |

Coverage highlights:

- Every campaign stage and scenario is validated by `tests/matrix.test.ts`: solutions apply within budget, meet all criteria while live, and bare boards do not win.
- `tests/nonfunctional.test.ts` checks tick performance, numeric stability, DOM wiring, accessible names, dialog labels, logo assets, and bundle size.
- `tests/ui-polish.test.ts` guards branding, dark-only styling, toolbar geometry, Free Mode placement, top-bar responsiveness, and the single pointer sheen.
- `tests/terminology.test.ts` keeps layer names, component categories, palette groups, and glossary wording consistent.

See [docs/TEST-REPORT.md](docs/TEST-REPORT.md) for the full report and the browser verification checklist.

## Deployment

The app is live on **Firebase Hosting**:

- **URL:** [https://system-design-lab.web.app](https://system-design-lab.web.app)
- **Firebase project:** `system-design-lab-app`
- **Hosting site:** `system-design-lab`
- **Public directory:** `dist/`
- **Caching:** `/assets/**` is immutable for one year; HTML is served with `no-cache`.

`firebase.json` and `.firebaserc` are committed, so redeploying takes two commands:

```bash
npx firebase-tools login    # first time only
npm run deploy              # runs the production build, then deploys hosting
```

You can also deploy manually:

```bash
npm run build
npx firebase-tools deploy --only hosting
```

Because Vite builds with relative asset paths (`base: './'`), the same `dist/` output also works on any other static host or subpath.

## Credits

Created by [Mustafa Selim G.](https://github.com/MustafaSelimG). Scenario content adapts material from the open-source system design repositories listed above.
