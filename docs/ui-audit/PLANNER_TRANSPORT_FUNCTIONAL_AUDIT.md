# Planner transport, pacing and optimization — functional audit

2026-12-05. Workspace `D:\ĐỒ ÁN\repo-develop`, branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`. Existing dirty work preserved. No commit, push, merge, reset, stash or branch switch. No backend/provider/Map-engine replacement.

**Disposition: IMPLEMENTED targeted corrections, TESTED with 210 unit tests, VERIFIED only for the Guest/browser states explicitly listed below. NOT DEMO READY for the full authenticated transport journey.** A successful unit suite is not evidence of a successful authenticated browser save.

## 1. Root cause: saved car versus displayed motorcycle

Two independent transportation models were presented as though they were one:

- `TransportOptionsPanel` previews authenticated `/api/transport/preview` options, then saves `transportPlan` through the authenticated `/trip-workspaces/:id` contract. Selections are keyed by an alternative, itinerary fingerprint and exact leg ID.
- The itinerary connector previously ignored that plan. It always rendered local `transportMode`, initialized to `motorcycle`, used coordinate distance ×1.18, assumed speeds32/28/20/4.5km/h and calculated emissions from the global mode.
- Map uses another existing road-route pipeline (`computeDynamicRoute` / `fetchDayRoute`) and adjusts time/CO₂ with the default mode. It does not consume the confirmed transport-preview alternatives. Changing a saved car choice could not update either independent model.

Therefore the save notification was not itself proof of an unsaved selection; the read/display path was disconnected. Source-level root cause confirmed. The original authenticated browser sequence could not be reproduced in this Guest session.

## 2. State ownership and persistence trace

|Field|Authority / actual behavior|
|---|---|
|Trip default mode|Local `TripItineraryView.transportMode`, motorcycle initially. Explicitly labeled a **session estimate**, not persistent per-leg selection. Changing it does not overwrite overrides.|
|Per-leg choice|Server-confirmed `TripTransportPlan.confirmedAlternatives`, version1. Alternative ID + SHA256 fingerprint + leg ID + selectedAt.|
|Leg identity|Backend hashes alternative/day/sequence/origin/destination. Frontend resolves returned legs by exact day and ordered POI point IDs, never array position or similar title. Rest placeholders are skipped when identifying the next physical destination.|
|Draft|Shared workspace provider state. Selecting an option changes draft only. Rows continue showing confirmed choice until save succeeds.|
|Save|`saveTripWorkspace(...,{transportOnly:true})`; awaits PUT and checks matching trip, positive revision and exact normalized transport acknowledgement. Preserves workspace-only metadata/progress, account scope and write ordering. No new storage contract.|
|Hydration|Existing authenticated GET restores workspace transport fields only. Preview must match the current request; `currentTransportSelections` accepts only the same fingerprint and selectable returned options. Stale itinerary/accommodation changes require review, not silent reuse.|
|Contextual save|Merges only that leg's draft into other **confirmed** legs. Other legs' unsaved drafts are not applied by this action. Advanced review still confirms multiple explicitly chosen legs.|
|Connector metrics|Confirmed option's distance/duration/emissions, with estimate label. Null/unavailable stays unavailable. No motorcycle-speed/time/emissions fallback attached to a confirmed car/train selection.|
|Map / totals|Existing road/default model remains; an adjacent Map notice and settings/summary text explicitly say it does not aggregate mixed per-leg modes. Geometry/providers/calculations unchanged.|

The fingerprint includes itinerary/date/ordered stop data, accommodations and explicit traveler breakdown. Editing that scope can invalidate choices. This is deliberately conservative and may require re-confirmation even if some legs appear unchanged. Authentication failures, stale responses, revision conflicts and incorrect acknowledgements do not produce success.

## 3. Feature verdicts — distinguish browser and automated evidence

|Feature|Status|Evidence / practical limit|
|---|---|---|
|Exact confirmed car choice reaches connector|IMPLEMENTED + unit TESTED; browser BLOCKED|One shared provider drives advanced panel and connector. Resolver test checks exact day/ordered endpoints,480s/6300m and absent emissions; another day/reversed leg/stale fingerprint cannot inherit it. No authenticated session available for real server/browser save.|
|Per-leg save/reload/account isolation|Automated PASS; live BLOCKED|Production workspace service tested against isolated in-memory server fixture, fresh-module reload, A/B/A scopes, metadata preservation, late responses and failures. Actual hook hydration/apply tested. This is not a live database confirmation.|
|Contextual editing|Guest browser VERIFIED; authenticated PARTIAL|Thay đổi appears between POIs, opens exact-leg inline controls when supported. Guest receives login state, never a fake save. Escape/outside/close available.|
|Car/private car/train availability|PARTIAL|Uses existing preview availability/route/fare/emissions statuses. No mode invented. Train requires usable timetable conditions; user-provided timing is not a confirmed ticket. Live authenticated preview not exercised.|
|Motorcycle/bus/walk per-leg persistence|UNAVAILABLE|Current transport API enum only CAR/PRIVATE_CAR/TRAIN. UI explicitly explains unsupported modes. No backend expansion or fabricated service capability.|
|Four default-mode controls|Guest browser VERIFIED as estimates|At~22.8model km: car3.90kg, motorcycle1.64kg, bus913g, walking0g operational-model CO₂. No claim of verified walking/bus geometry, fare, traffic or lifecycle emissions. Defaults restored to motorcycle after QA.|
|Mixed-mode Map/totals|LIMITED, not implemented|Clearly labeled existing road/default model. Confirmed per-leg metrics do not silently inherit these totals. Full mixed-mode routing remains a demo blocker.|
|Pacing selection|Guest browser VERIFIED|Relaxed/Balanced/Fast selection alone leaves visible stops unchanged; preference configures next explicit Xếp thêm địa điểm. Does not silently rebuild existing edits.|
|Pacing generation|Automated PASS; live mutation NOT RUN|Production scheduler with enough candidates produces14/21/35 visits over7days for2/3/5 daily targets;210/270/330minute capacity. Existing tests check opening times, city blocks, cafe constraints and manually edited notes/time preservation. No new scheduler algorithm.|
|Fast/budget/green priorities|Automated PASS; browser preview/cancel VERIFIED|Actual optimizer differs on competing fixture; details below. Live application on disposable populated4day trip not completed.|
|Route-order optimization|IMPLEMENTED confirmation protection|Nearest-neighbor/2-opt heuristic; can retime stops. Now exposes proposed order/time before applying, including single-day action. Not a global shortest-path guarantee.|
|Guest refresh / day cycle|Browser VERIFIED|Day1→2→1; refresh→reopen existing sample retains itinerary; Calendar11events retained. Guest saving transport is unsupported.|

## 4. Pacing and optimization truth

Pacing is a count/time-cap input to `selectAutomaticPois` and `optimizeDays`, not a route-speed setting. Targets2/3/5 and capacity210/270/330minutes are meaningful under adequate candidates. Existing visits exceeding a new target are not deleted. Choosing a preset now only updates preference; scheduling requires the explicit action. This supersedes the older PRD wording about immediate scheduling on preset click. No new inference of opening-hour data.

`optimizeItineraryRouteOrder` clusters coordinates with nearest-neighbor/2-opt and can rebuild existing start/end times. `optimizeItineraryWithTradeoff` invokes that ordering for every priority, then:

- **Fast:** no substitute POIs, current default transport retained. It is a road-distance heuristic, not measured quickest traffic-aware travel.
- **Budget:** may replace up to one expensive stop per day with a nearby cheaper candidate; recommends transit as a model default. Admission/activity costs are catalogue estimates, not verified tickets or bus fares.
- **Green/local:** may replace up to one crowded stop per day with a local alternative; recommends walking for compact trips, otherwise transit. Crowd/local scoring uses catalogue metadata, not live occupancy.

Regression fixture through the **actual optimizer**: Fast0substitutions/default driving; Budget1substitution, catalogue total1,890,000→90,000₫; Green1substitution, crowded stops1→0. These are intentionally competing synthetic test options, not real trip quotes. [Actual test transcript](transport-evidence/unit-tests.txt). Pacing fixture asserts14/21/35 visits, with existing manually selected visit retained. Tests are real function executions, not only string matching.

Before this correction, priority click could immediately replace manual POIs/default mode. Now the native confirmation previews proposed changes and modeled results; cancellation returns before persistence or preference changes. Ordinary route optimization also asks before reordering/retiming. Three priority dialogs were opened and canceled in browser; visible stop content remained unchanged after Budget cancel. Proposed changes were **not applied to the user's populated sample**. Native confirmation is functional protection, not a polished side-by-side proposal UI. Priority optimization is not newly claimed to solve feasibility/transport timetables; inspect opening/intercity warnings before demo.

## 5. Why totals and segment CO₂ differed

The global model can compute a number from coordinate/road distance × emission factor even when transport provider has no validated per-leg emissions source. Preview `emissions_status=UNAVAILABLE` and null emissions are therefore different data quality, not zero. Previous connector hid this difference by deriving its own motorcycle estimate. Corrected connector uses provider fields for confirmed selections; otherwise it identifies a default coordinate model and explicitly reports time/CO₂ unavailable **for the leg**.

Map's original time model is car base seconds; motorcycle×0.95; transit×1.5+400s; walking distance/1.25m/s. These are **not four provider-routed services**. Existing global estimates, optional research metrics and per-leg provider values must not be summed as though interchangeable. No fake fares/emissions/geometry added; missing data remains visible. Historical1–2g rounding drift is not fixed by this scope.

## 6. Exact files changed this iteration

- `frontend/src/components/planner/TransportOptionsPanel.tsx`: move existing load/draft/save state into one provider, single-leg save scope, collapsible advanced legs and grouped limitation disclosure. Existing save validation/race/error behavior retained.
- New `transportContext.ts` and `TransportSegmentRow.tsx`: shared state access; exact connector selection/metrics and contextual inline editor, labels, close/focus handling.
- `frontend/src/services/transport.ts`: pure `resolveTransportLeg` helper; API schemas/modes unchanged.
- `TripItineraryView.tsx`: provider integration, disconnected connector replacement, skip-rest next POI, pacing preference-only action and preview confirmation for optimization/reordering/retiming.
- `ItineraryCarbonBudgetPanel.tsx` and `ItineraryMapPanel.tsx`: disclose default-session estimates versus confirmed leg data. The actual two Map-engine TSX files are untouched by this task.
- `frontend/tests/g43-transport-persistence.test.mjs`: exact resolver and scoped-save behavioral regressions.
- `frontend/tests/planner-sync-logic.test.mjs`: executes actual pacing handler with edited trip, confirms no scheduling call; updates obsolete immediate-apply assertion.
- `frontend/tests/multi-objective-tradeoff.test.mjs`: competing fast/budget/green scenario and diagnostic results.
- `frontend/tests/transport.test.mjs`: align old presentation assertions with existing Vietnamese labels; no behavior weakened.
- `frontend/package.json`: adds previously excluded transport/g42/g43 suites to normal test:unit gate. No dependencies added.
- `PRD.md`, this report and evidence. Existing unrelated modifications preserved.

## 7. Browser evidence and gates

Real localhost:5175, Guest sample **Hành trình Xanh Đà Nẵng–Huế**,3days/11events. Available existing samples were3/5/7days, not the requested populated disposable4day trip. No authenticated account session was supplied/available in this browser; no auth bypass or fake token used. Four-day live mutation journey is **BLOCKED**, not PASS.

|Viewport|Contextual editor evidence|Observed|
|---|---|---|
|1536×864|[Final](transport-evidence/final-context-1536.jpg)|Visible exact connector and honest Guest/login state, no page horizontal overflow.|
|1280×800|[Final](transport-evidence/final-context-1280.jpg)|Same context workflow, no page horizontal overflow.|
|390×844|[Final](transport-evidence/final-context-390.jpg)|List workspace and inline editor usable, no page horizontal overflow.|

[Settings](transport-evidence/final-settings-1536.jpg), [Guest mode/pacing/cancel measurements](transport-evidence/guest-function-checks.json). Refresh/reopen preserved sample; Day1→Day2→Day1 returns correct scope; Calendar still11events.

Final source gates: **210/210 tests**, TypeScript, lint:ci and build pass; lint0errors/91existing warnings; existing large-chunk warning remains. [Unit](transport-evidence/unit-tests.txt), [TS](transport-evidence/typecheck.txt), [lint](transport-evidence/lint.txt), [build](transport-evidence/build.txt). `git diff --check` passes with line-ending notices only. Backend untouched; backend/auth/database tests not run in this frontend correction.

Runtime distinction: [development log](transport-evidence/runtime-final.json) includes a Context-required error during HMR while moving the context to a separate module; it is not concealed as an engine defect. Reload recovered. **A newly opened tab on the final stable source** exercised itinerary→context editor→Calendar without logged errors ([fresh log](transport-evidence/runtime-fresh-final.json)). Prior rapid-transition Leaflet reliability issue is not closed by this bounded check.

## 8. Remaining blockers / demo risks

1. **P1: authenticated E2E not VERIFIED.** Before demonstration, use a disposable authenticated trip, preview/save car for one leg, inspect exact left row, reopen panel, Day1→2→1, refresh and recheck persisted choice and revision. Then check conflicts/failure UI. Fixture tests cannot certify server deployment or a real session.
2. **Mixed-mode routing/aggregated emissions remain limited.** Main Map and global estimate model do not incorporate per-leg transport. UI discloses this, but do not demonstrate them as a mixed-mode optimizer. Requires a separately scoped integration, not fabricated geometry or changed contracts.
3. Motorcycle/bus/walking per-leg persistence is unsupported by current API; no promise that selecting global defaults creates provider-supported per-leg routes.
4. Generation and priority results are automated function-tested; applying/undoing proposals in a disposable4day live trip remains unverified. Native confirmation should be replaced only in a separately requested UX pass if needed; do not label this as a polished proposal editor.
5. Advanced authenticated review, train first/last-mile, fares/emission-source loading and error states need account-backed browser QA. No user itinerary was intentionally rebuilt for this test. Transport draft/global scopes must be explained during demonstration.

Stop after targeted implementation/testing/report. **IMPLEMENTED ≠ TESTED ≠ VERIFIED ≠ DEMO READY.**
