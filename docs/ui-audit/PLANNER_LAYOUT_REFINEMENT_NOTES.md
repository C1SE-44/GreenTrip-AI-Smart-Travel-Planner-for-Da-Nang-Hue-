# Planner — Layout Refinement Notes

> Latest: **Map / Calendar correction — 2026-12-05**, below. Earlier layout notes remain historical; their engine byte-preservation and control-equivalence statements do not describe this new correction.

Date: 2026-12-05. **BROWSER-VERIFIED for measured Guest flows; USER ACCEPTANCE PENDING.**

Scope: compact trip header, mode/day alignment and consistent Map presentation. This is a bounded layout refinement after the Apple-skills overhaul, not a new redesign. Existing uncommitted changes were preserved. Branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e` unchanged; no reset/revert/stash/merge/commit/push.

## What changed and why

1. **Header:** title and editable metadata now share one identity block beside the thumbnail. Reduced outer padding, tighter type leading and action alignment eliminate a separate metadata row beneath the image. Title moves up 10.5px on regular viewports and 6.5px mobile. Metadata never extends below the actual thumbnail bottom in the four measurements.
2. **Responsive header:** thumbnail remains present on tablet/mobile. Compact action icons keep accessible names, hover titles and count badges; the mobile return-to-list text becomes a labeled back icon. Date, duration and travelers remain visible; very narrow destination text can ellipsize, with full accessible label and editable control retained. Mobile metadata is two lines, not a three-line column competing with five actions.
3. **Tabs:** reduced regular tab height from48 to44px, removed wrap-row gap and kept the existing underline. Mobile keeps an intentional second row for schedule/customization actions, with40px action heights. No action removed to force a single row.
4. **Day toolbar:** starts12px below tabs, consistent40px day targets,4px internal gaps, one quiet separator and16px trailing spacing. Long-trip horizontal scrolling, fade and quick-picker remain. Day chapter and timeline move upward without shrinking POI text or deleting route/stop details.
5. **Map shell:** one persistent toolbar at top of both all-day points and single-day routes. Scope selector/previous-next left; Lộ trình/Điểm and expand/return right. Same structure, padding, bounds and button geometry across scopes. Existing day/expand controls inside engines are presentation-suppressed only where replaced by equivalent toolbar controls. Route distance/time/CO₂ and external directions remain visible in a lower-left chip; points scope shows honest geocoded counts in the same region. Engine-specific layer/visibility/weather controls remain available and are styled consistently, rather than deleted.
6. **Map surrounding geometry:** same outer panel,14px frame,40px utility targets and18px icons. Toolbar is opaque and stays outside the tile plane, avoiding multiple pills over geographic content. The two engines still differ in their actual capabilities; shared chrome does not falsely claim all-days route calculation.

## Measured before / after

Sample: existing Hành trình Xanh Đà Nẵng–Huế,3 days /11 scheduled stops /3 Ideas. Measurements are CSS pixels. Page-level horizontal overflow was false at all four sizes.

| Viewport | Header before→after | Tabs before→after | Title top before→after | Day title top before→after | Metadata within image bottom |
|---|---|---|---|---|---|
| 1536×864 | 88→64 | 49→45 | 19.5→9 | 243→194 | YES |
| 1280×800 | 88→64 | 49→45 | 19.5→9 | 243→194 | YES |
| 768×1024 | 88→64 | 49→45 | 19.5→9 | 243→194 | YES |
| 390×844 | 94→88 | 95→85 | 18.5→12 | 302→273 | YES |

Regular/tablet header shrinks24px (27%); mobile shrinks6px. Day title rises49px regular/tablet and29px mobile. Typography remains readable; this pass does not force desktop density onto mobile.

### All-days / Day1 shell equivalence

At each viewport, measured relative boxes for toolbar, scope, view toggle, expand and canvas are **identical** between scope `1` and `all`. Desktop toolbar53px high, compact57px; the intentional border accounts for the extra pixel. Scope text/selected view/counts and route/markers/bounds change; panel dimensions and action locations do not. See [raw shell measurements](planner-layout-evidence/map-shell-checks.json).

Engine-specific controls are intentionally contextual: points retain visibility/layers/weather, route retains routing metrics/directions. They use the same utility geometry. The requirement is satisfied for the shared shell; it is not an assertion that different underlying engines have identical features.

## Before / after evidence

Screenshots are actual renders from localhost:5175, not mockups. The original before session includes resize/fly animation errors and occasionally partial tile loading. These are recorded honestly; shell measurements are independent of tile download. Final desktop and mobile all-scope images were recaptured after settling. Other captures can include tile fade; they establish layout, not a network-performance guarantee.

| Viewport | Header / day toolbar | Day1 Map | All-days Map |
|---|---|---|---|
| 1536×864 | [Before](planner-layout-evidence/before-day1-1536.jpg) / [After](planner-layout-evidence/after-day1-1536.jpg) | [Before](planner-layout-evidence/before-map-day1-1536.jpg) / [After](planner-layout-evidence/after-map-day1-1536.jpg) | [Before](planner-layout-evidence/before-map-all-1536.jpg) / [After](planner-layout-evidence/after-map-all-1536.jpg) |
| 1280×800 | [Before](planner-layout-evidence/before-day1-1280.jpg) / [After](planner-layout-evidence/after-day1-1280.jpg) | [Before](planner-layout-evidence/before-map-day1-1280.jpg) / [After](planner-layout-evidence/after-map-day1-1280.jpg) | [Before](planner-layout-evidence/before-map-all-1280.jpg) / [After](planner-layout-evidence/after-map-all-1280.jpg) |
| 768×1024 | [Before](planner-layout-evidence/before-day1-768.jpg) / [After](planner-layout-evidence/after-day1-768.jpg) | [Before](planner-layout-evidence/before-map-day1-768.jpg) / [After](planner-layout-evidence/after-map-day1-768.jpg) | [Before](planner-layout-evidence/before-map-all-768.jpg) / [After](planner-layout-evidence/after-map-all-768.jpg) |
| 390×844 | [Before](planner-layout-evidence/before-day1-390.jpg) / [After](planner-layout-evidence/after-day1-390.jpg) | [Before](planner-layout-evidence/before-map-day1-390.jpg) / [After](planner-layout-evidence/after-map-day1-390.jpg) | [Before](planner-layout-evidence/before-map-all-390.jpg) / [After](planner-layout-evidence/after-map-all-390.jpg) |

Additional: [Huế route](planner-layout-evidence/after-hue-route-1536.jpg), [compact Suggestions](planner-layout-evidence/after-suggestions-390.jpg), [Calendar11 events](planner-layout-evidence/after-calendar-390.jpg), [before measurements](planner-layout-evidence/before-measurements.json), [after measurements](planner-layout-evidence/after-measurements.json), [preservation proof](planner-layout-evidence/verification-summary.json).

## Files edited this iteration

- `frontend/src/components/planner/TripHeader.tsx` — metadata moved into identity copy; same values and callbacks.
- `frontend/src/components/planner/plannerVisual.css` — compact rhythm, responsive identity/actions, stable scoped Map presentation.
- `frontend/src/components/planner/TripItineraryView.tsx` — day-toolbar presentation hook; mobile list-return icon with existing action/name.
- `frontend/src/components/planner/ItineraryMapPanel.tsx` — shared scope/view/expand toolbar and summary presentation; existing engine children/props unchanged.
- `PRD.md` — explicitly authorized bounded layout scope.
- This report, existing design changelog/audit pointers and `planner-layout-evidence/` — actual evidence and limitations.

No test source changed this iteration. `PlannerModeNavigation.tsx`, `TripCalendarView.tsx`, backend/API contracts, routing/calculation services, dependency manifests and engine source were not changed by this refinement. Existing Git modifications in those files belong to earlier work and were preserved.

## Intentionally preserved and verified

- The two actual engines, `ItineraryRouteMap.tsx` and `poi/PoiMap.tsx`, are byte-identical to this iteration's baseline (SHA256 in proof). `ItineraryMapPanel` is the presentation wrapper, explicitly changed here; do not confuse that with replacing the engine.
- All engine child props, providers, selected/hoveredPOI, favorites/Ideas handlers, routeCoordinates, numbered order, metrics callbacks, isVisible and data contracts retained.
- Existing all-days point overview semantics retained. Clicking Lộ trình while all-days selects the first day, equivalent to the previous overview Ngày1 shortcut; it does not invent an aggregate route. This is explained by its title. Scope select always offers All and each current day.
- New Map previous/next buttons selectedDay2 then3 and updated the list/daybar. Huế route showed real16.47/107.58 coordinates,3 geocoded markers/2 route paths; no Da Nang substitution.
- AI open/return retained Day3,3 markers and2 route paths. Persistent mounting and visibility handling unchanged.
- Map scope All/Day1, Route/Points, layers/visibility control presence and expand/return-to-list worked live. Counts remain9 geocoded all-scope POIs and11 scheduled Calendar events; missing coordinates are not fabricated.
- Ideas panel opened,3 selections and2 unscheduled remained; return-to-list still worked on mobile. No Idea or scheduled stop mutated in this iteration.
- Customization opened/closed with Escape, transit switch still true and local-authentic switch available. Transport, pacing, green analysis, budget callbacks not changed. Trip menu retained budget/preferences/packing/optimization/PDF/ICS/print/share in Itinerary; Calendar retained its existing packing/ICS/print subset.
- Header metadata controls, saving/error/retry and navigation callbacks unchanged. No documented feature destructively hidden; only duplicate engine chrome suppressed with clearly visible replacement in the common toolbar.

## Automated regression checks

From `frontend`: `npm run test:unit` **179 PASS /0 FAIL**; `npm run typecheck` PASS; `npm run lint:ci` PASS (**0 errors /91 existing warnings**, budget112); `npm run build` PASS (existing chunk>500kB warning). Root `git diff --check` PASS, CRLF notices only. No backend logic changed; backend/auth/API tests not run for this presentation-only pass.

## Audit / acceptance / limitations

Using the existing GreenTrip UX auditor: hierarchy improved by combining identity/facts; spatial consistency confirmed by measurements; navigation retained and tested; progressive disclosure not expanded; selected day and Map coordinates checked; responsive no page overflow; keyboard-native select and labeled actions retained. Full8-step AI/service journey was not repeated: no paid AI request, authenticated save/conflict test, actual export download or20-day stress test.

**No new Map regression was observed in the final fresh-tab walkthrough** (console error log empty at capture). This is bounded evidence, not a general zero-error guarantee. The BEFORE session already logged `Invalid LatLng object: (NaN, NaN)` during rapid viewport/scope changes, and the earlier P1 `_leaflet_pos`/zoom-transition issue remains open. HMR/rapid changes also reproduced pre-existing behavior during development. See [before log](planner-layout-evidence/before-errors.json), [fresh after log](planner-layout-evidence/after-errors.json). No engine lifecycle fix is claimed and counts from different sessions are not frequency comparisons.

Remaining: existing1–2g CO₂ rounding drift, catalogue/coordinate gaps, dense price pins, tile loading/fade, underlying point and route engine-specific utility differences. Very long trip titles/metadata can wrap or truncate; compact destination control retains full accessible label. Full AT/zoom/OS preference verification remains outside this pass.

The layout requirements are implemented and visually verified within the stated sample. Universal no-functional-loss/no-Map-regression certification and authenticated-service acceptance **cannot be claimed** from these checks. Historical Map reliability P1 is not closed. **USER-ACCEPTED remains PENDING; no release/push/merge performed.**

## Map / Calendar correction — 2026-12-05

Bounded user-authorized follow-up: functional shared Map controls, Calendar scrolling/context and accepted header hierarchy. Live localhost:5175 Guest sample; same `develop` / `cd71e3a1dda12aa538e134aadc21dece955a301e`. All pre-existing dirty entries preserved. No backend, routing-service, provider, dependency, test-source or saved itinerary changes this iteration. No Git history operations.

### Map Control Consistency

**Before:** common top chrome masked different lower utility banks; point layers/visibility buttons did not open useful options. Old point/route fit effects could compete. All-days route action silently selected Day 1. Mobile point-map touch guard could intercept the common controls.

**After:** one `PlannerMapControls` component runs inside the existing Leaflet maps, opted in only by Planner. The same lower-right sequence is Options → Fit → Zoom+ → Zoom−: 40×40px targets, 18px icons, 8px gaps, right inset14px; bottom offsets176/128/80/32px. Measured across All, individual days, Points/Route and Calendar. Native radios change the existing Google TileLayer between street/satellite; checkbox controls marker visibility. Preferences survive a point/route child change. Options close via close button, outside click or Escape with keyboard focus restoration. POI-only current-location action stays contextual and uses the existing geolocation callback; no geolocation permission requested during QA. Route summary/directions and point weather/counts remain contextual. Attribution remains visible. Loading, partial tile error and existing route error/retry share a quiet status area; network-failure recovery is source-reviewed, not fault-injected live.

There is one Planner fit owner using valid coordinates, `invalidateSize`, a stopped previous camera animation and nonanimated bounds fitting. Existing competing auto-fit components are bypassed **only in Planner**, not deleted or rewritten globally. Route fitting includes actual route geometry and stops. ResizeObserver fits after panel/scope changes. Mobile Planner maps use direct interaction, with the obsolete scroll-lock UI removed; Explore keeps its original guard. The All-days route shortcut now visibly says **Xem ngày 1**, so its scope change is explicit.

Actual automatic-fit test: All → Day1 → Day2 → All at every required viewport, **without pressing Fit**. All9/9 geocoded POIs (both Đà Nẵng/Huế) inside actual Leaflet bounds. Day1 and Day2 bounds differ and contain all209/430 route coordinates respectively. These numbers count route vertices plus stops, **not 209/430 places**. Settled payload URLs establish Day1 origin16.0603/108.2233, 5.4km/21p/388g; Day2 origin16.0041/108.2643, 16.1km/38p/1.16kg. [Automatic bounds](planner-correction-evidence/automatic-fit-qa.json), [settled route proof](planner-correction-evidence/map-qa-settled.json). The earlier `map-qa.json` is useful for control geometry only: early Day2 readings preceded the new payload; do not use it as settled route evidence.

Current sample has11 scheduled events and9 geocoded POIs. The user's earlier10-place screenshot was not reproduced; counts are not fabricated to match it. [All before](planner-correction-evidence/before-map-all-1536.jpg), [All after](planner-correction-evidence/after-map-all-1536.jpg), [Day1](planner-correction-evidence/after-map-1-1536.jpg), [Day2](planner-correction-evidence/after-map-2-1536.jpg), [mobile options](planner-correction-evidence/after-map-options-390.jpg).

### Calendar Scroll Correction

**Root causes:** sticky date header shared competing stacking levels with the independently sticky time gutter and positioned event layer; scrolling content could paint through the date area. `scrollIntoView` on the selected day could also scroll vertically when revealing a column.

**Correction:** one labeled, keyboard-focusable scroll owner; opaque date header/corner above an isolated timeline. Timeline clips its scrolled-away portion using the actual owner scrollTop, keeping events and hour labels below dates. Event geometry, timestamps, duration and hydration remain unchanged. Printing disables the clipping. Day reveal now adjusts only horizontal scroll; opening/closing/resizing the Map restores the stored vertical position in a layout effect. No window scroll hack or guessed event offset.

Real wheel scrolling checked the07:00 window, midday and late-day17:00/18:00 content. All11 events remain; event start/height geometry error0px; actual hit tests find date headers above events at all four sizes. Desktop/laptop early captures settled at5/11px rather than absolute0; tablet/mobile at0. These still show the07:00 window. Late-wheel offsets clamp to available scroll range, not always17:00 at viewport top. [Raw16 Calendar records](planner-correction-evidence/calendar-qa.json).

| Viewport | 07 window | Midday | Late-day content | Context after Map close |
|---|---|---|---|---|
|1536×864|[Image](planner-correction-evidence/after-calendar-07-1536.jpg)|[Image](planner-correction-evidence/after-calendar-12-1536.jpg)|[Image](planner-correction-evidence/after-calendar-17-1536.jpg)|[Image](planner-correction-evidence/after-calendar-restored-1536.jpg)|
|1280×800|[Image](planner-correction-evidence/after-calendar-07-1280.jpg)|[Image](planner-correction-evidence/after-calendar-12-1280.jpg)|[Image](planner-correction-evidence/after-calendar-17-1280.jpg)|[Image](planner-correction-evidence/after-calendar-restored-1280.jpg)|
|768×1024|[Image](planner-correction-evidence/after-calendar-07-768.jpg)|[Image](planner-correction-evidence/after-calendar-12-768.jpg)|[Image](planner-correction-evidence/after-calendar-17-768.jpg)|[Image](planner-correction-evidence/after-calendar-restored-768.jpg)|
|390×844|[Image](planner-correction-evidence/after-calendar-07-390.jpg)|[Image](planner-correction-evidence/after-calendar-12-390.jpg)|[Image](planner-correction-evidence/after-calendar-17-390.jpg)|[Image](planner-correction-evidence/after-calendar-restored-390.jpg)|

Five-day existing sample also checked: grid1176px inside874px desktop split owner;224px day columns with internal horizontal scrolling, no document overflow. Three-day layouts use available width without unnecessary tablet overflow. [Five-day render](planner-correction-evidence/after-calendar-five-day-1536.jpg), [measurement](planner-correction-evidence/five-day-qa.json).

### Calendar Map Interaction

**Before:** Show Map replaced Calendar with a full Map. **After:** opens a side panel desktop/laptop, a lower panel tablet/mobile, while the timetable remains visible and mounted. Expansion is a separately labeled secondary action; desktop and mobile expansion/restore checked. Mobile reserves84px for application navigation so Map controls stay clickable. Calendar opening/closing adds no cosmetic resize animation.

Native clicks at the visible dates/events verified the actual app behavior (locator auto-scroll can otherwise contaminate this test). At all four sizes: **scrollTop360 → open360 → select Day3 360 → select Bún Bò Huế Bà Tuyết360 → close360**. Selected day/event retained; horizontal reveal follows Day3. Day change clears only the old event selection. Selected POI appears in panel heading and the existing map selection behavior remains. A train event lacking coordinates shows an honest explanation and the other valid day points; no invented train marker. The missing-coordinate notice cannot cover utility controls. All four utility center hit tests passed even in the narrow panel.

|Viewport|Calendar with Map|Selected Day3 event|
|---|---|---|
|1536×864|[Final top render](planner-correction-evidence/after-calendar-map-final-1536.jpg), [midday](planner-correction-evidence/after-calendar-map-1536.jpg)|[Image](planner-correction-evidence/after-calendar-map-selected-1536.jpg)|
|1280×800|[Image](planner-correction-evidence/after-calendar-map-1280.jpg)|[Image](planner-correction-evidence/after-calendar-map-selected-1280.jpg)|
|768×1024|[Image](planner-correction-evidence/after-calendar-map-768.jpg)|[Image](planner-correction-evidence/after-calendar-map-selected-768.jpg)|
|390×844|[Final render](planner-correction-evidence/after-calendar-map-390.jpg)|[Image](planner-correction-evidence/after-calendar-map-selected-390.jpg)|

Some interaction captures precede the final removal of the obsolete mobile lock button; final mobile render above confirms it is absent. [Missing coordinates](planner-correction-evidence/after-unavailable-390.jpg), [explicit expansion](planner-correction-evidence/after-calendar-expanded-390.jpg), [old replacement behavior](planner-correction-evidence/before-calendar-map-1536.jpg). Before screenshots for this correction were captured at1536 only; earlier four-viewport layout evidence is historical, not a new before capture.

### Header Refinement

Accepted identity header stays **64px at1536/1280/768 and88px at390**. Date/duration/guests remain inside the thumbnail identity height. No further global shrink, new color system or dependency. The action-height selector is now scoped to `.planner-mode-actions`, avoiding accidental Calendar tab compression. Secondary schedule action is quieter; Calendar's Map toggle uses an accessible icon/tooltip on tablet when text would wrap metadata. No page horizontal overflow across the four tested sizes.

### Functional Preservation

**Observed:** all three modes; All/Day1/Day2/All automatic fit; Points/Route and manual fit; street/satellite actually changes tile URLs; marker visibility and preference retention; options dismissal; Calendar scroll/layering/day/event selection; contextual Map close/expand; AI open→return preserves Day1 route (2 SVG route paths); Customization still exposes pacing, transport, transit/local switches, budget and green analysis. Browser refresh returns to trip list; reopening the existing three-day trip retains11 Calendar events. This does **not** claim a deep-link automatically reopens the exact workspace. Ideas/scheduled semantics and the existing editing/export actions are retained in source; no user itinerary was mutated.

Final gates: **179/179 unit tests, typecheck, lint:ci and production build PASS**; lint0errors/91existing warnings, existing>500kB bundle warning. `git diff --check` passes with line-ending notices only. Final Guest-tab warning/error log is empty after scope/zoom/mode/Calendar/AI checks ([log](planner-correction-evidence/after-errors.json)); this correction's initial before log is also empty. Earlier audit artifacts still document `_leaflet_pos`/`_onZoomTransitionEnd` and InvalidLatLng under rapid resizing. They were not reproduced in this final bounded sequence, but the historical P1 is **not closed**. A development-only cleanup-stop error introduced while working was corrected before the final fresh-tab checks; no claim that all lifecycle defects are fixed.

**Source changed this correction:** new `PlannerMapControls.tsx`; `ItineraryMapPanel.tsx` opt-in/provider and honest All action; `ItineraryRouteMap.tsx` opt-in controls/status and fit coordination; `poi/PoiMap.tsx` opt-in controls/fit/mobile guard; `TripCalendarView.tsx` panel/scroll/context; `TripItineraryView.tsx` one action-class hook; `plannerVisual.css` scoped presentation. `TripHeader.tsx` is byte-identical to this correction's baseline. PRD and living audit/changelog updated. Unlike the preceding layout pass, the two Map TSX files **are edited**, limited to control integration/presentation and avoiding competing fit effects; engines/providers/routing algorithms/marker contracts are not replaced. Non-Planner callers retain default behavior.

**Remaining / unverified:** historical rapid-transition Leaflet P1; existing1–2g CO₂ rounding drift; coordinate/catalogue gaps and dense price pins; full authenticated save/conflict, live AI proposal/apply, actual export downloads, fault-injected network failure, geolocation permission/error,10–20-day stress and full AT/zoom checks. The required task's targeted flows were browser-verified; universal no-functional-loss, full end-to-end acceptance and release approval are not claimed. USER ACCEPTANCE PENDING. No unrelated redesign, reset, stash, commit, merge or push.
