# System Test Report — Viber 27

Date: 2026-12-20 · Branch: `feat/modern-architecture-studio`

## Result: all checks passing

| Layer | Scope | Result |
| --- | --- | --- |
| Type check | `npx tsc -b` (src + tests) | pass |
| Production build | `npm run build` (vite) | pass, 2.90 s |
| Unit + integration + non-functional | `npx vitest run` | **334 / 334 passed**, 0 failed, 0 skipped (12 files) |
| End-to-end (browser, real UI controls) | 38 / 38 cases (8 campaign + 30 scenarios) | **38 / 38 won**, within budget, 0 console errors |
| Design Lab flow | select → telemetry → sandbox → stress → back | pass |
| Theme / view / zoom controls | dark ↔ light, depth ↔ front, zoom in/out/fit | pass |
| Narrow viewport (390 × 844) | no horizontal page overflow | pass |

## Test suites (Vitest)

| File | Tests | Covers |
| --- | --- | --- |
| `tests/sim.test.ts` | 19 | Simulation rules per campaign stage |
| `tests/matrix.test.ts` | 152 | Every scenario + campaign stage: solution applies in budget, wins, meets every criterion while live, bare board does not win, complete learning payload |
| `tests/nonfunctional.test.ts` | 43 | Tick budget (< 2 ms/step), full solve time, lab interaction latency, packet bound, numeric stability, DOM id wiring, CSP-friendly markup, accessible names, dialog labels, logo assets, bundle budget |
| `tests/components.test.ts` | 30 | All 11 component types: definitions, brand accents, logo files, cost/unlock, scaling & lock/budget rules |
| `tests/lab.test.ts` | 17 | Design Lab engine: determinism, baseline failures, passing configurations, stress sensitivity, guide synthesis |
| `tests/study-tools.test.ts` | 14 | Capacity estimator math, glossary/highlighting, scenario links, copy fault injection |
| `tests/integration.test.ts` | 10 | Stage progression, win/fail paths, criteria, determinism, fault-injection collapse |
| `tests/playground.test.ts` | 7 | Component knowledge, bad connection advice, cable hit testing |
| `tests/scenarios.test.ts` | 7 | Scenario pool integrity, progressive hints, no-spoiler rule, Atlas wins |
| `tests/case-solutions.test.ts` | 5 | Auto-orienting wires, direction-agnostic chains, all solutions win |
| `tests/scaling.test.ts` | 5 | Horizontal vs vertical labels and `canScale` consistency |
| `tests/terminology.test.ts` | 25 | Layer names, component categories, palette groups, connection advice wording, glossary terms, manual flip removed |
| **Total** | **334** | |

The machine-readable run is in `docs/.vitest-report.json`.

## End-to-end browser verification

Performed in headless Chrome against `http://127.0.0.1:5173/` (dev server):

- Loaded the Observatory, cleared storage, reloaded: no runtime or console errors (only the pre-existing `favicon.ico` 404).
- Iterated all 38 case cards through the real UI: case picker → **Apply Solution** → **Start**. Every case stayed within budget and reached the win state (38/38).
- Opened the Design Lab: 3 case cards, telemetry, sandbox (3 selects, 2 live charts, results), stress gate, and returned to the Observatory; the 3D scene was intact.
- Toggled theme (dark → light → dark), stage view (depth → front → depth), and zoom (in / out / fit).
- 1440 × 900, 1920 × 1080 and 390 × 844 viewports; no page-level horizontal overflow.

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

- `GET /favicon.ico` returns 404 in the dev server; it is the only browser console error and does not affect the app.
- `src/room*.ts` is the retired 3D room prototype; nothing imports it and `index.html` has no host element. It is excluded from the DOM-wiring test and noted here as dead code.
- At 390 px wide the top toolbar clips horizontally (pre-existing responsive behaviour); the page itself does not overflow.
