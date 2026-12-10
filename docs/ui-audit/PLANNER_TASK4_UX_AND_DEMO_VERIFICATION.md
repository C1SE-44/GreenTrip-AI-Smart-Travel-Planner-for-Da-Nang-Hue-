# Task 4 revised — contextual transport and Map orchestration

2026-12-05 · `D:\ĐỒ ÁN\repo-develop` · `develop` · HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`.

**Transport save demo: NO-GO — authenticated browser journey BLOCKED.** Compact Guest interaction is browser-verified, but a real supported-mode save/reload has not been demonstrated with a legitimate authenticated account.

**Map demo: GO for the rehearsed sample workflow below.** All/day/Points/Route, overview grouping, utilities and restoration were exercised. This is not certification of provider availability, mixed-mode aggregation or universal lifecycle reliability. Historical rapid-transition Leaflet P1 is not closed.

No commit, push, merge, reset, stash or branch switch. Existing uncommitted work preserved. Planner only; backend, dependency manifests and routing/provider contracts unchanged in this iteration.

## Root causes and exact corrections

### Contextual editing

The rejected connector embedded `TransportOptionsPanel`, the full advanced management component. Its expanded section took normal document space and rendered headings, estimates, warnings and trip-wide controls inside one connection.

It is now a separate body-portal dialog:360px desktop/tablet popover positioned from the clicked connector; controlled480px/viewport maximum height and scrollable body; compact bottom sheet below640px. Overlay tier3000 stays above Leaflet. No management panel is imported or rendered in the connector. It shows the exact A→B, a short heading, supported choices when available, valid metrics, expandable data explanation and Cancel/Save footer. The default connector is one concise, truncating row; missing CO₂/fare explanation moves behind disclosure rather than repeating long warnings.

Choice is local to the dialog. Cancel/outside/Escape discard it without modifying shared transport draft or persisted selections. Focus returns to the trigger; keyboard Tab wraps within the dialog. Save calls the shared scoped action with exact leg ID and chosen API mode, merges other confirmed legs and awaits server confirmation before closing. Unsupported choices are rejected before persistence. Stale selection says **Cần chọn lại phương tiện**. Existing advanced comparison stays behind Customization → Mở bảng so sánh phương tiện chi tiết.

API-supported persisted modes remain CAR/PRIVATE_CAR/TRAIN. Motorcycle/bus/walking remain session estimates; no fake capability or missing-value-as-zero added. Guest shows a short login state and disabled Save, not a false success. Provider choices and save errors still require authenticated browser QA.

### Map scope and camera ownership

Several independent behaviors could defeat a scope fit:

1. `DynamicMarkersLayer` had city-follow camera behavior triggered by selected/hovered POI. In Planner this could override the intended whole-trip overview or move the camera while using the list. Planner now keeps scope framing; marker selection/highlight/preview handlers remain. Non-Planner callers retain the existing behavior.
2. Route engine visibility restoration called another recenter after shared controls had fitted the Map. Planner now invalidates size there and lets the shared fitter own scope/size fitting. Non-Planner legacy controls retain recenter behavior.
3. Route requests could finish after the user changed day. Added request generation/abort checks before writing route/cache/loading state; old-day data is not rendered under a new day label. Cache identity includes coordinates as well as POI IDs. Unit test resolves Day2 before Day1 with a provider that ignores abort and confirms only Day2 reaches rendered state/cache.
4. Shared fitter reinstalled its resize observer for each coordinate order change and fitted on every observer callback. It now uses a sorted coordinate-set key, a data-change fit, and size/visibility checks. Reopening an unchanged same-size panel preserves its bounds; real scope/geometry/size changes still fit. Zero-size hidden containers do not overwrite the last visible size.
5. Overview price pins visually overlapped even when all coordinates were mathematically inside bounds. At overview zoom, opted-in screen-space grouping replaces overlapping symbols with honest count clusters; underlying POIs remain intact. Click fits actual member coordinates. Existing engine, tiles, marker contracts and route services remain. No clustering library added; Explore's viewport cap/selection behavior is unchanged.

`ItineraryMapPanel` filters nonfinite/out-of-range coordinates and duplicate POI IDs before rendering/counting. All-days never receives a connected polyline. Route button remains in the same toolbar position but is disabled with an explanatory title while All is selected; day selection is the single navigation mechanism. The redundant Xem ngày1 shortcut is removed. Shared layer/Fit/zoom/expand controls remain in the same positions. Map/global-default metrics stay explicitly distinct from confirmed per-leg provider values.

## Actual browser validation

Localhost:5175, browser viewport at100% zoom. Populated sample: Hành trình Xanh Đà Nẵng–Huế,3days/11scheduled events/9unique valid mapped POIs. All=6Đà Nẵng+3Huế. A separate Guest trip **Kiểm thử Task 4 — chuyến tạm**,10–13December2026,4empty days, was created through the normal UI for empty-state checks. It remains as an explicitly named test draft; existing trips were not rebuilt or deleted.

|Viewport|Editor actual measurements|Layout result|Map result|
|---|---|---|---|
|1536×864|360×258px Guest popover|Inside viewport; no inline management section; card positions unchanged|9/9inside bounds; two clusters6+3; no overview paths|
|1280×800|360×258px Guest popover|Inside viewport; no page overflow; card positions unchanged|9/9inside bounds; two clusters6+3; no overview paths|
|768×1024|360×258px Guest popover|Inside viewport; no page overflow; card positions unchanged|9/9inside bounds; two clusters6+3; no overview paths|
|390×844|390×238px Guest sheet|Bottom aligned, no page overflow; native-tap retest preserves card positions|9/9inside bounds; two clusters6+3; no overview paths|

These measured heights describe the **Guest state**, not an authenticated provider-options state. The latter has the controlled maximum in source but was not browser-verified. Initial locator click on mobile auto-scrolled the list; a visible-coordinate native-tap retest distinguished that harness behavior from layout movement. Raw record retains the initial result and the retest note: [editor measurements](task4-evidence/editor-qa.json).

### Transport interaction results

- Day1 connector → one portaled editor; exact A→B heading, Guest login and disabled Save. No full `TransportOptionsPanel` inside the list.
- Cancel closes; Escape closes and restores the exact trigger; outside click closes. The list geometry remains unchanged. Keyboard/native controls retained; full screen-reader/200%zoom audit not performed.
- Advanced comparison opened separately; returning to Map preserves All scope and bounds. It does not appear concurrently with a contextual editor.
- **Supported-option selection → Save → connector → day switch → refresh: BLOCKED live**, because no legitimate authenticated session/account was available. Existing production service/hook tests plus the new local-choice save regression cover exact-leg merging and rejection, but are not browser proof.

### Map interaction results

- All→Day1→Day2→All→Day1 at all4sizes, without manual Fit clicks: All9/9; Day1 all209route coordinates within bounds; Day2 all430route coordinates within bounds.209/430are **polyline vertices plus stops, not POI counts**. Settled route URLs distinguished Day1 origin16.0603/108.2233 and Day2 origin16.0041/108.2643. Cold requests show loading before metrics; no claim of instant network completion. [20scope records](task4-evidence/map-qa.json).
- Overview after final grouping: counts6+3, all9valid coordinates represented, zero SVG route paths and no document overflow at all4sizes. [Final cluster records](task4-evidence/cluster-qa.json). Click cluster6 →6points in view; Fit →9points and whole-trip overview. No fabricated intercity route.
- Points→satellite/markers off→Route retained actual satellite tile URLs and hidden marker pane. Street/visible markers were restored after QA.
- Fresh stable-source tab exercised rapid scope changes, contextual editor, AI open/return and advanced Transport open/return. All scope retained; actual bounds were identical before/after both panels. Fresh console warning/error log empty. [Proof](task4-evidence/fresh-final-proof.json). Earlier development log retains an intermediate missing-prop/HMR error that was fixed before this final check; it is not disguised as a historical engine defect.
- Empty disposable trip: scopes Day1, Day4 and All show0markers/0paths and disabled Fit. No sample route substituted. [Raw empty-state results](task4-evidence/empty-qa.json), [actual image](task4-evidence/empty-disposable-four-day.jpg).
- Calendar retains11events. Selected sample train without coordinates shows “Chưa có tọa độ…” and other valid day points, never a fabricated train marker. [Image](task4-evidence/calendar-missing-coordinate.jpg).

### Functional preservation boundaries

Pacing, default transport, priority optimization, budget/CO₂/green analysis and route optimization remain in Customization. Existing proposal confirmation and undo logic were not replaced. Actual drawer/menu discovery was checked; priority/pacing/scheduling behavioral suites pass. No new live optimization was applied to an existing populated user itinerary during this task. AI panel integration was checked through open/return; no AI proposal-apply journey certified. Trip menu retains budget, preferences, packing, optimization, PDF/ICS/print/share; actual output downloads were not repeated. Calendar synchronization is browser-checked as above. Authenticated persistence, provider failures, mixed-mode totals and full assistive-technology coverage are not certified.

## Before / after evidence

Actual screenshots, not mockups. Before captured at1536only; no invented mobile before images.

- Editor: [Before](task4-evidence/before-editor-1536.jpg) → [After desktop](task4-evidence/after-editor-1536.jpg), [laptop](task4-evidence/after-editor-1280.jpg), [tablet](task4-evidence/after-editor-768.jpg), [mobile sheet](task4-evidence/after-editor-390.jpg).
- Overview: [Before](task4-evidence/before-all-1536.jpg) → [After desktop](task4-evidence/after-clusters-1536.jpg), [laptop](task4-evidence/after-clusters-1280.jpg), [tablet](task4-evidence/after-clusters-768.jpg), [mobile](task4-evidence/after-clusters-390.jpg).
- Day2: [desktop](task4-evidence/after-map-2-1536.jpg), [laptop](task4-evidence/after-map-2-1280.jpg), [tablet](task4-evidence/after-map-2-768.jpg), [mobile](task4-evidence/after-map-2-390.jpg).
- `after-map-all-*` images predate the final count-cluster addition; use `after-clusters-*` as final overview evidence.

## Files changed

- `TransportSegmentRow.tsx`: replace inline management panel with concise row and portaled local-draft editor/sheet.
- `TransportOptionsPanel.tsx`: shared exact-leg save accepts local choice, validates availability/readiness, preserves confirmed other legs and returns success only after acknowledgement.
- `TripItineraryView.tsx`: passes actual endpoint names to the connector; scheduling/optimization behavior preserved from preceding task.
- `ItineraryMapPanel.tsx`: valid/deduplicated POIs, consistent Route/Points toolbar without Day1 shortcut, opt-in count grouping, no all-scope connecting geometry.
- `PlannerMapControls.tsx`: scope-key and visibility/resize fit ownership.
- `ItineraryRouteMap.tsx`: scoped response guard/cache coordinates and Planner camera orchestration. Non-Planner engine day controls still use their own active day.
- `poi/PoiMap.tsx`: opted-in Planner camera/marker presentation and overview symbols; default non-Planner behavior retained.
- New `plannerMapScope.ts`: pure coordinate validation/deduplication and deterministic symbol grouping.
- `plannerVisual.css`: portal/sheet/focus and cluster styling, scoped to Planner.
- `frontend/tests/g43-transport-persistence.test.mjs`: local-choice save, grouping/filtering and late-route-result behavioral regressions. Existing suites preserved.
- `PRD.md`, this report, `PLANNER_UX_AUDIT.md`, evidence. No dependency/backend changes; prior dirty files not overwritten.

## Automated gates and independent UX disposition

**213/213unit tests PASS; TypeScript PASS; lint:ci PASS (0errors/91existing warnings); production build PASS** with existing large-bundle warning. `git diff --check` passes with line-ending notices only. [Unit transcript](task4-evidence/unit-tests.txt), [typecheck](task4-evidence/typecheck.txt), [lint](task4-evidence/lint.txt), [build](task4-evidence/build.txt). Targeted regressions execute production functions/actual callback code; they do not merely assert labels.

Using the existing UX auditor criteria: hierarchy/density improve because default connectors carry no nested management screen; spatial/component consistency has measured4viewport evidence; wayfinding uses one scope selector; disclosure preserves advanced tools; coordination has settled route/bounds checks; feedback is truthful for Guest, missing coordinates and stale state; focus/Escape/outside behavior tested. No fresh full-product numeric score or universal WCAG certification is inferred from this bounded task.

### Remaining blockers and demo decision

1. **Transport demo NO-GO:** authenticate a disposable account/trip and verify real supported option save, exact row, advanced comparison, Day1→2→1, refresh, errors and revision conflict. Guest-only evidence cannot satisfy this acceptance step.
2. **Map demo GO for the rehearsed sample:** four viewport overview/day scopes, valid count clusters, scope restoration and empty/missing-coordinate states verified. Depend on network/provider availability; do not describe Map/global estimates as mixed-mode saved transport totals. Historical rapid-transition Leaflet P1 remains open despite final bounded non-reproduction.
3. Unsupported per-leg motorcycle/bus/walk, lack of mixed-mode aggregation, old CO₂ rounding drift and catalogue gaps remain disclosed. No fabricated data added.
4. Temporary4day Guest test trip remains explicitly named in this browser's local drafts. No user trip deletion/cleanup performed.

Task4 implementation and bounded verification complete. **Authenticated transport acceptance remains BLOCKED; USER ACCEPTANCE PENDING.** No release, commit or push. Stop here.
