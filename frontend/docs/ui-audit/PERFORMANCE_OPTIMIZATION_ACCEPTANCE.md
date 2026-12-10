# GreenTrip performance changes — acceptance record

Date: 2026-12-09 (Asia/Saigon)

Scope: implement the safe, high-impact fixes from the supplied eight-group performance investigation. Preserve the existing UI, Map providers, trip ownership, transport persistence, synchronization and acknowledged-save flow. No commits, resets, stashes, migrations or production data changes were made.

## Results supported by evidence

| Area | Implemented result | Verification and limits |
| --- | --- | --- |
| 1. POI loading | Explore loads one complete public catalogue; city, category and ordinary filters operate locally. Existing cards remain during replacement loads. | Source-dependency regression tests and production-browser city/category changes. Immediately after category change, 16 articles remained and refresh was not disabled. No request-count or zero-millisecond claim. |
| 2. JavaScript | Lazy route imports, separate React/Leaflet chunks, lazy Planner in both entry paths, local Suspense boundaries. | Production manifest and actual browser navigation: Landing sample, Planner list, itinerary, Map and Calendar loaded without console errors. Explore still has a large deferred chunk. |
| 3. Maps/routes | Leaflet keepBuffer 12 → 3. OSRM HTTPX timeout configuration 7 → 3.5 seconds. Shared route cache via the existing CacheBackend. | Browser rendered the preserved Map; automated cache/fallback/transport tests passed. keepBuffer controls tile retention after pans, not twelve rings of initial preloading. No claimed 75–85% request saving. HTTPX timeout is a phase timeout, not a hard total wall-clock bound. |
| 4. Images | Existing lazy-loading and fallback behavior preserved. | No image transformation or speculative source replacement. Transferred image MB, decode cost and thumbnail-size audit remain unmeasured. The immediate Explore evidence still shows image placeholders while card metadata is present. |
| 5. Backend/auth | Concurrent getMe calls share one in-flight request per token. Errors are not cached; subsequent calls still validate with the server. | Real auth-module test verifies concurrent requests, retries and account switching. The compute endpoint is synchronous def and FastAPI already offloads it; the proposed event-loop-blocking bug was not established for this endpoint. No unnecessary async rewrite. |
| 6. Database | Request-scoped batch opening-hours reads by POI ID; database-identity-scoped schema-probe TTL cache. | A test with 20 unique IDs repeated twice performs one hours query. Twenty repeated schema checks perform one probe; database identity and expiry are tested. Live PostgreSQL EXPLAIN/latency/index coverage was not performed. |
| 7. Algorithms | Ranking, scheduling and optimization semantics preserved. | Existing regression suites passed. React render durations, deep marker-hover cost and algorithm CPU percentiles remain unprofiled. No blind React.memo changes. |
| 8. Cache | Complete public POI snapshot in sessionStorage, TTL 10 minutes; shared with Landing. Route geometry can use Redis through CacheBackend with memory fallback. | Persistence, invalidation, corrupted/quota-denied storage and incomplete pagination tested. Redis sharing tested with a fake Redis client across two cache instances; a live multi-worker Redis deployment was not measured. |

## Important correctness decisions

- The local-authentic filter retains backend Knowledge Graph eligibility. Client isLocalBusiness alone cannot replace it. The server-qualified ID set is used for the filter and matching-count preview.
- Only a complete unfiltered public POI catalogue is persisted under `greentrip_public_pois_v1`. Private trips, profile data, saved places, auth tokens and personalized recommendations are not added to this snapshot. Manual refresh invalidates both memory and session snapshot. Public edits can remain stale for up to ten minutes without refresh.
- getMe deduplication is in-flight only and checks that the session token has not changed. It does not replace server authentication with a persistent profile cache.
- Landing still waits for server acknowledgement before navigating to a newly saved account trip. A failed save must not appear as an acknowledged success.
- Geometry keys contain provider URL and ordered coordinates. Transport/priority calculations continue after geometry retrieval. Successful routes use a 30-minute TTL; provider fallback uses 10 seconds so recovery is retried promptly.
- Existing nonzero Haversine fallback was already implemented before this task. The supplied report's zero-metre fallback description was stale.
- Actual route service: `backend/app/itineraries/routing_service.py`.
- Schema probe cache is bounded to 64 entries with 60-second positive / 5-second negative TTL, rather than a permanent startup-only result. SQLite schema checks retain their original behavior. Hours cache is request-scoped; legacy name/CSV fallback is retained.

## Build payload evidence

Baseline recorded entry: approximately 1,915 kB, 550.83 kB gzip.

Final artifact inspection:

- Entry: `assets/index-CEQHhYWF.js`, 279,972 file bytes / 77,954 gzip bytes.
- Landing static JS dependency closure: **517,725 bytes / 150,573 gzip bytes**, eight files including entry and React.
- Landing closure contains **no map-vendor**.
- Approximate gzip reduction versus the former monolithic entry: **73%**. This is a built-JavaScript comparison, not a measured improvement in browser load time or total transferred page bytes.
- Planner deferred chunk: approximately 277 kB; Explore deferred chunk: approximately 838 kB. The build still reports the large-chunk warning for Explore. CSS, fonts and images are excluded from these JS totals.

## Regression checks

| Check | Final result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run test:unit` | 256 passed, 0 failed |
| Broad frontend Node logic selection | 587 passed, 0 failed |
| `npm run lint:ci` | PASS; 0 errors, 90 warnings |
| `npm run build` | PASS; Explore large-chunk warning remains |
| Backend main suite | 1,114 passed, 14 skipped |
| Nine backend isolated groups | 288 passed |

Frontend unit and broad selections overlap; they must not be added together as unique coverage. Broad selection excludes the three browser-launcher files `account-settings.test.mjs`, `explanation.test.mjs`, `saved-places.test.mjs`; their full browser flows are not covered by the 587 count. Five live-PostgreSQL cases were not run. The 14 backend skips are reported as skips, not passes. These results do not prove every external provider or deployment configuration works.

The isolated transport fixture was updated for CacheBackend.reset and explicitly disables Redis configuration lookup in its network-forbidden test environment. The new cache-specific test separately covers sharing with fake Redis. Other updated fixtures now expect preserved cards during load and server-qualified local-authentic IDs.

New focused tests:

- `frontend/tests/performance-paths.test.mjs`
- `frontend/tests/poi-cache.test.mjs` additions
- `backend/tests/test_performance_paths.py`

## Actual browser verification

Production build served on `http://127.0.0.1:5190`, using the existing backend API on port 8000. Tested Explore city/category filters, local-authentic filter preview/application, reload, Landing sample catalogue, guest sample itinerary opening, Map and Calendar. A separate production-preview origin was used; the existing account session at localhost was not logged out or altered.

Explore evidence was captured at 1280 × 720; final Planner/Calendar desktop evidence at 1280 × 800. Sample dialog was also inspected at the browser's default 720 × 713 before desktop verification. No iPad/phone redesign was performed. Temporary viewport override was reset.

Console errors returned an empty list in these checked flows. Planner events and route metrics remained rendered after the lazy imports. No user trip was created, deleted or resaved during these performance smoke checks.

Browser tooling did not expose Performance/Network timing data or React DevTools Profiler. Therefore **TTFB, request p50/p95, image transfer MB, render durations and controlled before/after tile-request counts are not verified**. Backend source tests passed, but the existing port-8000 process's hot-reload state could not be established with the available process-inspection permission. Do not treat browser smoke checks as proof that the live Redis/DB optimizations have been deployed.

Evidence directory:
`C:\Users\ngoho\Documents\Codex\performance-2026-12-09`

- `bundle-comparison.json`, `browser-before.json`, `browser-after-filter.json`
- `explore-after.jpg`, `sample-after.png`, `planner-desktop-after.png`, `calendar-desktop-after.png`
- `unit-final.log`, `all-logic.log`, `backend-main.log`, `isolated-results.json`, individual isolated logs
- `typecheck.log`, `lint.log`, `build-final.log`
- `baseline/`: copies of affected source before this task

## Files changed in this task

Frontend production: `src/App.tsx`, `vite.config.ts`, `src/pages/ExplorePage.tsx`, `src/components/poi/ExploreFilterModal.tsx`, `src/components/poi/PoiMap.tsx`, `src/components/planner/ItineraryRouteMap.tsx`, `src/components/planner/TripOverviewView.tsx`, `src/services/poi.ts`, `src/services/landingCatalogue.ts`, `src/services/auth.ts`, `package.json`.

Frontend tests: `tests/performance-paths.test.mjs`, `tests/poi-cache.test.mjs`, `tests/c21-explore-safety.test.mjs`, `tests/c22-poi-consistency.test.mjs`, `tests/g3-workflows.test.mjs`.

Backend production: `app/itineraries/routing_service.py`, `app/trips/itinerary_constraints.py`, `app/trips/itinerary_repository.py`.

Backend tests: `tests/test_performance_paths.py`, `tests/test_g42_segment_transport.py`, `tests/isolated_t062/test_transport_reorder.py`.

This document is the task acceptance record. Earlier uncommitted work was preserved. Git inspection still returned “this operation must be run in a work tree” in this execution environment; no clean-tree claim is made.

## Remaining work requiring further measurement

1. Profile the deferred Explore chunk and hover/render path before splitting or memoizing more components.
2. Measure image transfer/decode sizes and introduce appropriate thumbnails only from verified source support.
3. Measure real PostgreSQL queries using EXPLAIN ANALYZE and real multi-worker Redis behavior. No indexes/migrations were guessed from mocks.
4. Measure the account login → save → Planner waterfall with browser Network timings while retaining acknowledged-save correctness.
5. Measure public OSRM availability and timeout behavior under actual network conditions. No fixed end-to-end latency guarantee is made.
