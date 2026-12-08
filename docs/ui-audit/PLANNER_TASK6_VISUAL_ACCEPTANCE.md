# Task 6 — Planner visual quality and design acceptance

Date: 2026-12-06. **IMPLEMENTED / BROWSER VERIFIED IN A BOUNDED GUEST WORKFLOW / NOT VISUALLY ACCEPTED AS A WHOLE.**

The Calendar and day toolbar are materially denser and clearer. Scope transitions, marker disclosure and shared Map presentation improved. **P1 tile-edge artifacts remain visible in some settled Map captures; their final rendering cause is unresolved.** Automated success does not override that failure. Very short Calendar events also retain a small touch target. No release-wide or user-acceptance claim is made.

## Scope and preservation

- Repository: `D:\ĐỒ ÁN\repo-develop`, branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`, unchanged.
- Started with 33 modified tracked files and existing untracked skills, documentation and Planner helpers. Saved the starting tracked diff/status outside the repo. Comparison shows only the five intended tracked Planner/Map file sections changed during Task 6; the other 28 tracked dirty-file diffs remain identical. Existing untracked helpers were extended, not recreated wholesale. [Validation](task6-evidence/baseline-and-calendar-validation.json).
- Read the existing UI auditor, Apple design reference, handoff, audit, design changelog and Task 5 report. Applied restraint, hierarchy, consistent interaction feedback and progressive disclosure. No component library installed.
- No backend, provider, tile URL, attribution, route service, API contract, dependency, unrelated-page, commit, reset, stash, merge, push or branch change.
- Browser: actual app at `http://127.0.0.1:5180/planner`, in-app Chromium, 100% zoom (`visualViewport.scale = 1`). Temporary viewport overrides were reset afterward. The user's Edge origin `localhost:5175` and authenticated state were not available in this browser.
- Main before/after fixture: **Đà Nẵng - Huế Trọn Vẹn**, 12–16 December, five days, two guests, 17 scheduled activities, 13 unique geocoded POIs. Its activities/times were not edited. Suggestions initially expose ten geocoded results; existing nearby-result loading can expand the Map set to sixteen. That is not a change to the 17 scheduled activities.
- Isolated local fixture: **Kiểm thử Task 6 — giao diện**, 15–19 December. Captured it genuinely empty, then added two custom test activities, 09:00–09:15 and 09:00–10:00. It remains a named Guest draft. No original trip was deleted. Existing twelve-day Task 5 draft was inspected without adding/removing activities.

## Critique of the four supplied screenshots

| Original | Observed problem | Required interpretation |
|---|---|---|
| 1, Detailed / All Days | A street-level viewport contains no visible pins despite the count of ten geocoded locations. Day row competes with primary tabs. Long road-model warning consumes a full line. | This is not a successful overview. A count alone cannot prove fit or visibility. |
| 2, Suggestions | Adjacent category/price pills overlap and are difficult to connect to cards. Floating Map title and rectangular water-color differences compete with content. | Cluster at overview scale; disclose identity/category/price when a POI is inspected. Investigate tiles independently of marker design. |
| 3, empty Calendar | A large empty banner and tall dates dominate the timeline. | Zero versus populated screenshots alone do not establish data loss. Check loaded trip identity and actual event state. |
| 4, populated Calendar | Oversized dates, sparse headers and tall hour cells show too little schedule. Long names collide with delete affordances. | Reduce the shared time scale and header, retain proportional durations, provide full event details, handle overlaps explicitly. |

## Diagnosis: confirmed facts versus hypotheses

### Camera and hydration

**Confirmed in source:** Planner point maps had two resize owners: the generic `PoiMap` resize listener and the Planner controller. Generic `invalidateSize()` can pan, while scope and visibility transitions also change dimensions. The point-map caller did not identify day/purpose as an explicit camera scope. The diagnostic `data-fitted-coordinate-key` previously reported current coordinates rather than the last actual fit.

**Changed:** one resize owner for Planner point maps; scope includes trip/purpose/day and coordinate identity. Hidden/zero-size containers do not fit. A real new frame size or new scope fits; same-scope re-renders only invalidate without pan. Explicit new POI selection can reveal the target. The diagnostic now records the actual last fit. Route generation guards, coordinate cache keys and routing services from earlier work remain intact.

**Observed:** day bar 1→2→3→All produced 3/3, 3/3, 3/3, 13/13 coordinates in bounds. Map selector 2→3→All also restored the full trip. Manual zoom bounds were identical before/after Customization and AI return. At mobile, hidden-map diagnostics can temporarily show 0 in view; once the Map is shown, resized and settled, All contains 13/13. [Scope/restoration evidence](task6-evidence/browser/scope-and-restoration.json).

**Limit:** the exact empty All Days state in original image 1 was not reproduced on the five-day Guest sample before editing. The source conflict is removed, but it is not proven to be the sole cause of the user's screenshot. Historical Leaflet `_leaflet_pos` / zoom-transition reliability is not declared fixed. Final bounded browser warnings/errors log was empty. [Runtime](task6-evidence/browser/runtime.json).

### Tiles — OPEN, visual acceptance FAIL

Observed settled Google tiles are loaded, have natural width 256, use the same `lyrs=m`/Vietnamese/style parameters within each view, opacity 1 and no CSS color filter. DPR/zoom were recorded. No provider was swapped and no colored cover was added.

Native assets exported through the browser's observed asset inventory do not contain the conspicuous white grid visible in some rendered views. However, asset export may fetch a fresh response; this is not byte-for-byte proof of the original decoded resource. Fractional split-pane origins, compositor layers and tile transitions were investigated. Disabling fade/zoom transitions removes cross-zoom blending from Planner presentation, but **does not prove the seams fixed**.

Temporary normal-blend, removed `will-change`, and integer split-width experiments did not eliminate the visible grid. Those experiments were removed. Thus fractional positioning or Leaflet's `plus-lighter` blend is **not established as the sole root cause**. No unsupported CSS workaround is presented as a cure. [Tile diagnostics](task6-evidence/browser/tile-render-diagnostics.json), [settled diagnostic capture](task6-evidence/browser/tile-seams-normal-compositing.jpg).

Remaining work: reproduce in the user's Edge/origin with the same data, compare decoded tile edges and compositor output, then verify at all four sizes and zoom levels. Existing engine/provider/attribution must remain. **Map visual sign-off stays blocked.**

### Calendar

Confirmed prior geometry: 72px/hour, 77px day header, 28px date numerals, and a 44px minimum event height that exaggerated short durations. Events sharing a time column had no overlap lanes. Empty messaging was not gated on matching loaded trip identity.

Now 64px/hour and a 61px measured header with 21px date numerals. A 60-minute activity occupies 60px plus a 4px slot inset; a 195-minute activity occupies 204px plus the same inset. The 15-minute fixture is 12px plus 4px inset, not an inflated 44px block. Overlap groups get independent horizontal lanes, without changing stored times. Same event texts/times and all 17 duration heights matched at all four viewports. [Before](task6-evidence/browser/before-calendar.json), [after](task6-evidence/browser/after-calendar.json), [comparison](task6-evidence/baseline-and-calendar-validation.json).

The empty banner/count is rendered only once `loadedTripId === trip.id`; loading has its own text. A genuinely empty five-day draft showed zero events; the populated comparison trip showed 17. No reproduced data-loss claim is made.

## Visual system and implemented changes

| Area | Rule / resulting behavior |
|---|---|
| Hierarchy | Existing compact trip identity and mode tabs retained. Chapter title, scope row and actions use different visual weights. No new dashboard summary cards. |
| Color/surfaces | White content surfaces, muted green for selection/actions, thin neutral separators, restrained food/stay/other event accents. No decorative glass layer. |
| Day toolbar | Content-width row; 36px desktop controls, 40px on narrow screens; compact padding; secondary Add Day; 8px lower rhythm. Twelve-day strip scrolls internally and retains its day jump picker. |
| Calendar | 64px/hour, 61px sticky day header, 8px normal event padding, two-line names, full title/time/category on interaction, visible focus feedback, proportional short/long appointments and overlap lanes. |
| Calendar details | Selection opens a restrained detail surface with full name, time, Map and existing delete action. Enter opens; Escape closes from the event or details. Contextual Map still tracks the selected day/POI. |
| Map chrome | Suggestions now has a stationary toolbar matching Itinerary. Shared Layers/Fit/Zoom utilities remain. Verbose road-model disclosure is behind an accessible info affordance, including Escape dismissal. |
| Map markers | City/count overview, screen-space clustering at closer zooms, individual 36×36 targets, separate selected/hovered identity. Full name/category/price retained in accessible titles and detail/preview interactions. Active labels honor left/right clearance. Broad-city cluster clicks now progress to a detailed zoom rather than refitting the same cluster indefinitely. |
| Responsive | Existing adaptive grid retained; no forced column count. Desktop can show three POI columns, narrower panes fewer. Suggestions now exposes the existing List/Map workspace picker on tablet/mobile. Itinerary retains List/Map/Transport. |

## Measurements

| Measurement | Before | After |
|---|---:|---:|
| Desktop day button | 40px | 36px |
| Narrow day button | 40px | 40px |
| Calendar date header, all four sizes | 77px | 61px |
| Calendar date numeral | 28px | 21px |
| Calendar hour | 72px | 64px |
| 60-minute event painted height | 68px | 60px |
| 195-minute event painted height | 230px | 204px |
| 15-minute event painted height | minimum 44px | 12px; exact duration, small touch target remains |
| Five-day scheduled event count | 17 | 17 |
| All Days geocoded POIs | 13 | 13 |

Twelve-day row: 36px buttons, scroll area approximately 688–694px wide with 1007px scroll width; selecting Day 12 moved internal scroll to 190px. The extra jump picker makes the long-trip toolbar container taller than the individual controls; it was not removed to meet an arbitrary height target. [Long-trip capture](task6-evidence/browser/after-twelve-day-toolbar-1536.jpg).

Midday captures use settled keyboard scroll: desktop/laptop/mobile 320px, tablet capped at 269px because its taller viewport already exposes more hours. Sticky header remains aligned. Calendar Map open/close retained an observed 269px scroll position. Horizontal overflow is inside the Calendar grid, not the page.

## Actual screenshots and per-screen verdicts

PASS is scoped to the named presentation/interaction. A Map-bearing screen remains FAIL for whole-screen visual acceptance while tile artifacts are open, even though its scope and controls pass. The 15-minute target prevents an unqualified narrow-screen Calendar accessibility PASS.

| Screen | 1536×864 | 1280×800 | 768×1024 | 390×844 | Verdict |
|---|---|---|---|---|---|
| Suggestions/cards + Map | [image](task6-evidence/browser/after-suggestions-1536.jpg) | [image](task6-evidence/browser/after-suggestions-1280.jpg) | [cards](task6-evidence/browser/after-suggestions-768.jpg), [Map](task6-evidence/browser/after-suggestions-map-768.jpg) | [cards](task6-evidence/browser/after-suggestions-390.jpg), [Map](task6-evidence/browser/after-suggestions-map-390.jpg) | **FAIL whole screen:** tile P1; hierarchy/cluster coverage improved. Mobile metadata truncation remains. |
| All Days / toolbar / itinerary | [image](task6-evidence/browser/after-all-1536.jpg) | [image](task6-evidence/browser/after-all-1280.jpg) | [list](task6-evidence/browser/after-all-768.jpg), [Map](task6-evidence/browser/after-all-map-768.jpg) | [list](task6-evidence/browser/after-all-390.jpg), [Map](task6-evidence/browser/after-all-map-390.jpg) | **Scope PASS 13/13; toolbar PASS; whole screen FAIL** pending tiles. |
| Individual day route | [image](task6-evidence/browser/after-day-1536.jpg) | [image](task6-evidence/browser/after-day-1280.jpg) | [image](task6-evidence/browser/after-day-768.jpg) | [image](task6-evidence/browser/after-day-390.jpg) | **Scope/route PASS; whole screen FAIL** pending tiles. |
| Populated five-day Calendar, morning | [image](task6-evidence/browser/after-calendar-1536.jpg) | [image](task6-evidence/browser/after-calendar-1280.jpg) | [image](task6-evidence/browser/after-calendar-768.jpg) | [image](task6-evidence/browser/after-calendar-390.jpg) | **PASS** for this 17-event schedule at all sizes. Later days scroll internally on narrow screens. |
| Calendar, midday/afternoon | [image](task6-evidence/browser/after-calendar-midday-1536.jpg) | [image](task6-evidence/browser/after-calendar-midday-1280.jpg) | [image](task6-evidence/browser/after-calendar-midday-768.jpg) | [image](task6-evidence/browser/after-calendar-midday-390.jpg) | **PASS** for proportional layout, readable hours and sticky alignment. |
| Calendar + contextual Map | [image](task6-evidence/browser/after-calendar-map-1536.jpg) | [image](task6-evidence/browser/after-calendar-map-1280.jpg) | [image](task6-evidence/browser/after-calendar-map-768.jpg) | [image](task6-evidence/browser/after-calendar-map-390.jpg) | **Coordination PASS; whole screen FAIL** pending Map tile sign-off. |
| Genuine empty five-day Calendar | [image](task6-evidence/browser/after-empty-calendar-1536.jpg) | [image](task6-evidence/browser/after-empty-calendar-1280.jpg) | [image](task6-evidence/browser/after-empty-calendar-768.jpg) | [image](task6-evidence/browser/after-empty-calendar-390.jpg) | **PASS** for loaded zero-state/count. Final helper copy was subsequently corrected to describe the actual add/suggestion flow. |
| Short/overlap edge case | [image](task6-evidence/browser/after-short-overlap-1536.jpg) | Not separately captured | Not separately captured | [image/details](task6-evidence/browser/after-short-overlap-390.jpg) | **Geometry/lanes/details PASS; touch-size FAIL** for a 15-minute event. |

Core Map captures were checked for completed tile resources before saving; incomplete captures were retried rather than accepted. Settled capture diagnostics are in [capture validation](task6-evidence/browser/final-capture-validation.json). Entries for hidden Map containers are not interpreted as visibility failures; final mobile Suggestions recapture supersedes its earlier transient 9/16 entry. Route-map diagnostic count 209 describes fitted route vertices plus stops, **not 209 POIs**; its real day has three geocoded stops. Nearby Suggestion results can change counts while the scheduled trip remains unchanged.

Evidence was captured during the iteration: some narrow contextual images precede the final individual-marker target adjustment 32→36px. Final desktop contextual capture and [measured targets](task6-evidence/browser/final-marker-geometry.json) verify 36×36. Empty images precede the helper-copy correction. No unsupported claim that every pixel in every stored image is from the final edit is made.

Before references: [Suggestions desktop](task6-evidence/browser/before-suggestions-1536.jpg), [All](task6-evidence/browser/before-all-1536.jpg), [day](task6-evidence/browser/before-day-1536.jpg), [Calendar desktop](task6-evidence/browser/before-calendar-1536.jpg), [laptop](task6-evidence/browser/before-calendar-1280.jpg), [tablet](task6-evidence/browser/before-calendar-768.jpg), [mobile](task6-evidence/browser/before-calendar-390.jpg). These compare the same five-day sample, not the unavailable account/origin from the supplied images.

## Auditor rubric — bounded observed subset

Strict 1–10 judgments, not measured accessibility certification. Map artifacts cap the affected screens below a shippable visual score.

| Dimension | Suggestions | Detailed | Calendar | Evidence / limitation |
|---|---:|---:|---:|---|
| A Hierarchy | 7 | 8 | 8 | Shared header/modes; smaller scope/date hierarchy |
| B Density | 7 | 7 | 8 | Adaptive photos; concise scope; 64px hours |
| C Spatial consistency | 7 | 7 | 8 | Shared chrome and aligned timeline; mobile metadata tight |
| D Components | 7 | 7 | 7 | Utility family retained; legacy route pins deliberately retained |
| E Wayfinding | 7 | 8 | 7 | Explicit narrow List/Map picker, twelve-day scroll; Calendar later-day horizontal navigation |
| F Mental model | 7 | 7 | 7 | Overview/count/day fit; exact short durations need detail disclosure |
| G Disclosure | 8 | 8 | 8 | Map info, settings, full event names and existing tools accessible |
| H Coordination | 7 | 8 | 8 | 13/13 All; active day and contextual Map agree; manual bounds restored |
| I Recovery | 6 | 6 | 7 | Honest loading/empty; tile issue remains, Guest warnings persist |
| J Responsive | 7 | 7 | 7 | Four sizes; no page overflow; fixed-width Calendar columns scroll |
| K Accessibility subset | 6 | 7 | 5 | Focus/Enter/Escape; 36px pins; 15-minute target too small; no full AT/contrast certification |
| L Visual craft | 6 | 6 | 8 | Map seams block acceptance; calmer Calendar and day chapter |

Overlay subset: Customization 7/10, AI shell 7/10, Map info 7/10, Calendar event detail 7/10. They use the existing white surface, restrained border and green feedback. Customization and info close with Escape; AI returns to identical Map bounds. Full overlay focus-trap/contrast/assistive-technology certification was not repeated.

## Ranked issue/disposition register

| ID | Priority/state | Where / impact / cause | Change or next verification | Preserve / effort |
|---|---|---|---|---|
| T6-01 | **P1 OPEN** | Map tile grid/color-edge artifacts remain in settled captures; final compositor cause unresolved. | Reproduce in user's Edge and compare decoded-resource edges against compositor; no overlay concealment. | Engine/provider/attribution, M |
| T6-02 | P0 original / mitigated, not reproduced | Empty All screenshot versus valid coordinates. Duplicate resize owners and missing explicit purpose/day camera identity confirmed in source. | One Planner owner; scope-aware actual fit; recorded 13/13, day changes and exact manual-bounds restoration. Do not close historical reliability based on this sample alone. | Real coordinates/routing, M |
| T6-03 | **P2 OPEN** | 15-minute painted block has a small touch target; density versus exact time representation. | Keyboard/tap full details works; future accessible short-event interaction must avoid covering adjacent appointments. | Accurate geometry/delete action, M |
| T6-04 | P1 FIXED | Calendar 77px headers/72px hours and inflated short appointments. | 61/64; compare unchanged 17 events and exact proportional heights at four sizes. | Stored times, S |
| T6-05 | P1 FIXED | Overlapping events occluded each other. | Stable overlap lanes; real 15/60-minute same-time fixture and cross-hour unit case. | Schedule semantics, M |
| T6-06 | P1 FIXED | Dense price symbols / weak card-to-pin identity. | Real-city counts, closer screen groups, 36px POIs, identity/category/price disclosure and edge-aware labels; broad-city drill-down verified. | POIs/prices/interaction, M |
| T6-07 | P1 FIXED | Day scope stretches and competes with modes. | Content-width 36px row, secondary Add, tighter chapter rhythm, twelve-day internal scroll verified. | Day names/summaries/management, S |
| T6-08 | P2 FIXED | Verbose technical Map line and inconsistent Suggestions title chrome. | Stationary shared toolbar and accessible info disclosure; mobile Escape/clearance checked. | Full limitation text, S |
| T6-09 | **P2 OPEN** | Mobile header facts truncate when Suggestions actions share limited width. | Keep compact trip header; investigate action placement without losing facts or enlarging primary chrome. | Metadata/Ideas/AI/notifications, M |
| T6-10 | **P1 historical / unverified** | Earlier Leaflet `_leaflet_pos` / zoom-transition exception. Not reproduced in this bounded run. | No zero-error stability guarantee or catch-and-ignore added. Repeat long/rapid mode and viewport stress on user's browser. | Lifecycle/routing, M |

## Functional regression and eight-step journey

1. **Choose a place:** recommendations, explanation control, cluster→marker→preview and retained category/price observed. Disposable custom activities were added through the existing Add-to-day modal. No sample activity edited.
2. **Day 3:** bar and Map selector choose real Huế scope; All returns to 13 scheduled locations. Day 1 road route rendered two SVG paths with existing 5.4km/18-minute estimate. No new route math.
3. **Transport preferences:** existing controls and comparison entry remain in Customization; source/contracts preserved and unit checks pass. Authenticated per-leg save/reload was not newly verified; Task 5 blocker remains.
4. **Modify activity:** disposable time fields saved 09:00–09:15 and 09:00–10:00; Calendar displayed exact geometry in separate lanes. Guest unsynced-leave confirmation appeared and was accepted only for the test workflow. It remains a documented UX friction point.
5. **Ask AI:** shell opened and returned to the same manual Map bounds. Live service request was not repeated after Task 5's service failure.
6. **Preview/apply proposal:** **BLOCKED / NOT VERIFIED**, no fabricated accepted-change path.
7. **Find exports:** trip menu still exposes PDF, ICS, print, sharing and packing. Actual downloads/print rendering were not repeated in Task 6; Task 5 ICS evidence remains separate.
8. **Return to context:** AI return preserved exact bounds; Calendar Map close preserved scroll; trip identity and 17 events remained intact. The twelve-day draft's later day remained reachable without wrapping the toolbar.

Map options, notifications, trip menu, Customization, AI shell, Add-to-day and marker preview were opened. Calendar event Enter/Escape and Map close were tested. No backend persistence or live-provider outage injection is claimed. Existing budget/CO₂, packing, export and scheduling functions were not deleted. Data-quality/one-stop/opening-hours limitations from Task 5 remain outside this visual task.

## Files changed in this task

Frontend, incremental to the dirty baseline:

- `src/components/planner/TripCalendarView.tsx`: loading/empty gate, overlap lanes, full event details/keyboard dismissal, explicit contextual Map scope.
- `src/components/planner/calendarPresentation.ts`: 64px time scale, proportional short geometry, pure overlap lanes.
- `src/components/planner/plannerVisual.css`: day/calendar rhythm, event/detail surfaces, shared Map title/info and marker styling; scoped tile transition presentation.
- `src/components/planner/PlannerMapControls.tsx`: one camera policy, visibility/size/scope checks, real fit diagnostics, explicit selection reveal.
- `src/components/planner/plannerMapScope.ts`: pure fit policy and real-city/zoom grouping; all POIs retained.
- `src/components/planner/TripItineraryView.tsx`: narrow Suggestions List/Map workspace access, correct mode-specific selected option.
- `src/components/planner/ItineraryMapPanel.tsx`: consistent stationary toolbar, accessible limitation disclosure, scope/visibility props.
- `src/components/planner/ItineraryRouteMap.tsx`: Planner fade/zoom presentation options only; route engine unchanged.
- `src/components/poi/PoiMap.tsx`: Planner-only 36px markers/groups, label clearance, explicit scope forwarding, no legacy second resize listener for Planner; other-page marker path retained.
- `tests/planner-calendar-presentation.test.mjs`: four added geometry/lane/camera/grouping cases; existing tests retained.

Documentation: this report, append-only entries in the design changelog and Planner audit, and `task6-evidence/`. No PRD scope change.

## Automated checks after final source edits

| Check | Result | Log |
|---|---|---|
| Unit | **218 PASS / 0 FAIL / 0 skipped** | [unit](task6-evidence/unit.txt) |
| TypeScript | **PASS** | [typecheck](task6-evidence/typecheck.txt) |
| Lint CI | **PASS: 0 errors, 91 warnings**; existing warning budget retained | [lint](task6-evidence/lint.txt) |
| Production build | **PASS**; existing >500kB chunk warning remains | [build](task6-evidence/build.txt) |
| Diff hygiene | **PASS**; line-ending notices only | `git diff --check` |
| Baseline / rendered Calendar comparison | **PASS**, only five intended tracked diffs changed; 17 identical event texts/times and exact heights at four sizes | [validation](task6-evidence/baseline-and-calendar-validation.json) |

## Acceptance decision and unfinished work

**NO-GO for whole-Planner visual acceptance.** Calendar standard schedule and day navigation pass the bounded checks; Map-bearing screens fail strict visual sign-off while the settled tile artifact is unresolved. Very short Calendar targets and tight mobile metadata remain explicit P2s. Authenticated persistence, live AI proposal/apply, actual PDF/print/share, provider-failure handling and full accessibility validation remain unverified. User acceptance is pending.

Task 6 implementation, verification and reporting stop here. No Task 7, commit, merge or deployment was started.
