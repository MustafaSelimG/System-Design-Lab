# System Test Report — System Design Lab

Date: 2026-12-20 · Branch: `main`

## Result: all checks passing

| Layer | Scope | Result |
| --- | --- | --- |
| Type check | `npx tsc -b` (src + tests) | pass |
| Production build | `npm run build` (vite) | pass, 2.13 s |
| Unit + integration + non-functional | `npx vitest run` | **346 / 346 passed**, 0 failed, 0 skipped (14 files) |
| End-to-end (browser, real UI controls) | 38 / 38 cases (8 campaign + 30 scenarios) | **38 / 38 won**, within budget, 0 console errors |
| Design Lab flow | select → telemetry → sandbox → stress → back | pass |
| Dark-only theme / view / zoom controls | light-mode switch removed; depth ↔ front, zoom in/out/fit | pass |
| UI polish | consistent 34 px toolbar controls, symmetric responsive toolbar, single pointer reflection, Free Mode in the right corner, enclosed solid-color Observatory | pass |
| Toolbar + layout viewports | 1920, 1536, 1440, 1366, 1280, 1200, 1199, 1024, 820, 390, 320 px, campaign + Free Mode | pass, no clipping or page overflow |

## Test suites (Vitest)

| File | Tests | Covers |
| --- | --- | --- |
| `tests/sim.test.ts` | 19 | Simulation rules per campaign stage |
| `tests/matrix.test.ts` | 152 | Every scenario + campaign stage: solution applies in budget, wins, meets every criterion while live, bare board does not win, complete learning payload |
| `tests/nonfunctional.test.ts` | 43 | Tick budget (< 2 ms/step), full solve time, lab interaction latency, packet bound, numeric stability, DOM id wiring, CSP-friendly markup, accessible names, dialog labels, logo assets, bundle budget |
| `tests/components.test.ts` | 30 | All 11 component types: definitions, brand accents, logo files, cost/unlock, scaling & lock/budget rules, Free Mode sandbox unlocks |
| `tests/lab.test.ts` | 17 | Design Lab engine: determinism, baseline failures, passing configurations, stress sensitivity, guide synthesis |
| `tests/study-tools.test.ts` | 14 | Capacity estimator math, glossary/highlighting, scenario links, copy fault injection |
| `tests/integration.test.ts` | 10 | Stage progression, win/fail paths, criteria, determinism, fault-injection collapse |
| `tests/playground.test.ts` | 7 | Component knowledge, bad connection advice, cable hit testing, Free Mode sandbox and retired God Mode API |
| `tests/scenarios.test.ts` | 7 | Scenario pool integrity, progressive hints, no-spoiler rule, Atlas wins |
| `tests/case-solutions.test.ts` | 5 | Auto-orienting wires, direction-agnostic chains, all solutions win |
| `tests/scaling.test.ts` | 5 | Horizontal vs vertical labels and `canScale` consistency |
| `tests/terminology.test.ts` | 25 | Layer names, component categories, palette groups, connection advice wording, glossary terms, manual flip removed |
| `tests/ui-polish.test.ts` | 10 | System Design Lab / SDL branding and favicon assets, dark-only theme, button sizing, Free Mode right corner / God Mode removal, top-bar responsiveness, telemetry labels, enclosed uniform backdrop, single pointer reflection |
| `tests/telemetry.test.ts` | 2 | Delivered throughput follows modeled success and capacity |
| **Total** | **346** | |

The machine-readable run is in `docs/.vitest-report.json`.

## End-to-end browser verification

Performed in headless Chrome against `http://127.0.0.1:5173/` (dev server):

- Loaded the Observatory, cleared storage, reloaded: no runtime, console or failed network errors; `favicon.ico`, PNG icons and `sdl-logo.svg` all return 200.
- Iterated all 38 case cards through the real UI: case picker → **Apply Solution** → **Start**. Every case stayed within budget and reached the win state (38/38).
- Opened the Design Lab: 3 case cards, telemetry, sandbox (3 selects, 2 live charts, results), stress gate, and returned to the Observatory; the 3D scene was intact.
- Verified dark-only UI (no theme toggle), stage view (depth → front → depth), and zoom (in / out / fit).
- Verified Free Mode from the right-corner button: toggles on/off, unlocks all components and unlimited budget, shows target traffic (1,000–500,000 RPS), hides the blueprint, and restores the campaign stage on exit.
- Verified 1440 × 900, 1920 × 1080, 1366, 1280, 1200, 1199, 1024, 820, 390 × 844 and 320 px layouts in both campaign and Free Mode; no clipping or page-level horizontal overflow.

## UI and telemetry polish

- Renamed the app to **System Design Lab** with an **SDL** monogram logo in the header and as the browser favicon (SVG, PNG, ICO, and Apple touch icon). Below 1440 px the header keeps the SDL mark and hides the wordmark to avoid toolbar overflow; the case picker ellipsizes long titles.
- Removed the light-mode button, persisted theme switching, and light-only CSS tokens. The app now uses one dark palette.
- Removed God Mode entirely (UI, state, handlers, CSS, tests). Free Mode now sits in the right corner and covers unlimited budget, all components, target traffic selection, and no life loss or auto-win.
- Normalized standard top-bar controls to 34 px tall with centered labels, no wrapping, and symmetric gaps; `#rst`, `#tidyBtn` and `#freeModeBtn` use icon+label spans for even spacing. Desktop stays on one row down to 1200 px, switches to centered rows at 1199 px, and wraps inside full-width groups at 820 px and below. `minmax(0, 1fr)` on the studio shell plus a shrinkable case picker prevents long titles or state changes from widening the workspace.
- Pointer-follow glass reflection now activates only on the nearest glass surface. Every glass surface resets `--lg-hover`, `--mx`, and `--my` so values inherited from `.dock-right` cannot light nested panels; verified with pointer probes across the right panel (only one radial sheen active at a time).
- Removed the space skybox, starfield, and animated aurora. The Observatory now uses a uniform `#18202d` background with solid matching room walls and ceiling around the bounded architecture stage. The floor, deck, and base grid were removed so no base platform appears under the scene.
- Widened the Throughput and p95 Latency cards from 150 px to 166 px and added short visible descriptions.
- Throughput now reports estimated successfully served requests/sec (`offered traffic × modeled success rate`), rather than incorrectly charting offered traffic as throughput. The p95 chart auto-scales to its observed latency values.
- Did not add CPU/RAM figures: the simulation has component capacity/utilization but no CPU or memory resource model, so such values would be invented.

## Terminology audit and fixes

The support column (layer 5) holds four distinct roles: Redis (cache), Kafka (message broker / event log), a shard router using consistent hashing (Vitess), and a circuit breaker (Hystrix). It is no longer described as a cache layer.

- **Layer name:** `Middleware` / `Cache · Queue · CB` → **Support**, with a role summary displayed on the blueprint sheet and layer chip tooltip: `Cache · message broker · shard router · circuit breaker`. Other layers get the same role summary.
- **Palette groups** are now role-accurate and separate: Edge, Traffic Control (rate limiter, load balancer), Compute, **Cache** (Redis only), **Messaging** (Kafka only), **Sharding** (shard router), **Resilience** (circuit breaker), Data.
- **Component categories:** `routing`/`async` → precise values `traffic`, `cache`, `messaging`, `sharding`, `resilience` (plus `edge`, `compute`, `data`, `external`).
- **Node definitions:** `Consistent Hash` → **Shard Router** (what: routes keys with consistent hashing); Kafka described as a distributed event log / message broker (not a cache); circuit breaker described as a resilience guard that opens and fails fast; client/API notes now say "database, cache, or message broker" instead of "background layer".
- **Connection advice:** rewritten with the correct nouns (database, cache, message broker, load balancer, rate limiter). Rules match the new categories; auto-orientation behaviour is unchanged.
- **Flow check:** fix text names cache, shard router, circuit breaker, and database.
- **Solution blueprint steps:** `Add Consistent Hash Router` → `Add Shard Router`; pattern summaries aligned.
- **Knowledge base:** "Asynchronism" → **Asynchronous Messaging**; consistent hashing no longer claimed to prevent hot shards (it limits key movement on rebalance); added a bullet stating a message broker is not a cache.
- **Glossary:** added Message broker, Shard router, Replication lag (23 terms total).
- **Badge text:** campaign stage descriptions aligned with actual stage names.

### Manual flip

The wire flip control and `flipEdge` handler were already removed in an earlier commit. Verified: `index.html` has no `cableFlipBtn`; `ui.ts`, `game.ts` and `sim.ts` contain no `flipEdge` / `onFlipEdge`; the selected-wire pill only offers **Unplug**. Connections auto-orient left to right via `smartConnect`. `tests/terminology.test.ts` guards against reintroduction.

## Known non-blocking notes

- `src/room*.ts` is the retired 3D room prototype; nothing imports it and `index.html` has no host element. It is excluded from the DOM-wiring test and noted here as dead code.
- At 320 px wide the case-picker title truncates with an ellipsis while all buttons remain visible and reachable; there is no page-level horizontal overflow.
