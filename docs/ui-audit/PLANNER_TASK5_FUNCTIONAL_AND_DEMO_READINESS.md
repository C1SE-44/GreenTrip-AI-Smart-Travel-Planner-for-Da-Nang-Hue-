# Task 5 — Functional verification and demo readiness

Verified 2026-12-06, Asia/Saigon. This report records actual browser observations and separates them from automated contracts. Task 5 is functional QA, not another visual redesign.

## 1. Executive summary

**CONDITIONAL GO for a rehearsed Guest/local Planner demonstration. NO-GO for claiming verified authenticated transport persistence or a working live-AI edit/apply demonstration.**

The tested local journey works: select suggestions, explicitly schedule, edit time and note, preview/cancel/confirm optimization, inspect synchronized Calendar/Map, refresh and reopen the same draft. All ten scheduled activities retained their text/order/times after reload. Extending four days to twelve preserved dates and existing activities; twelve day options survived another reload.

One reproducible P1 touch-navigation defect was fixed: standalone AI drawers opened from Suggestions or Calendar had no visible close control. On a 390px screen the drawer fills the viewport, leaving no backdrop to tap. Escape worked, but a touch-only user had no clear return action. Both drawers now have a visible, keyboard-focusable **Đóng** button. Browser retests passed for both entry points; desktop close also passed.

Final checks: **214/214 unit tests**, **69/69 additional targeted contract tests**, TypeScript, lint and production build passed. Lint still has **91 warnings / 0 errors**; build still warns about chunks over 500kB. These checks do not substitute for the browser results below.

## 2. Actual environment and Git revision

| Item | Observed value |
|---|---|
| Worktree | `D:\ĐỒ ÁN\repo-develop` |
| Branch / HEAD | `develop` / `cd71e3a1dda12aa538e134aadc21dece955a301e` |
| Initial dirty state | 32 modified tracked files, plus pre-existing untracked skills/docs/components/tests |
| Browser | ChatGPT in-app Chromium browser; actual application, not a static mockup |
| Origin | `http://127.0.0.1:5180/planner` |
| Frontend / backend | Vite from this worktree, port 5180 / existing local uvicorn service on port 8000 |
| Session | Guest. Native Edge showed a login page, not evidence of an authenticated Planner session. No credentials invented or extracted. |
| Viewports | 1536×864, 1280×800, 768×1024, 390×844; temporary viewport override reset afterward |
| Disposable data | `Kiểm thử Task 5 E2E — bản nháp riêng`; originally 11–14 December 2026, extended through 22 December |
| Original samples | Inspected, not intentionally edited/deleted |

Startup was initially blocked by unavailable local services/network permission. After network access was granted, frontend and backend HEAD checks returned HTTP 200 and real browser verification proceeded. This initial infrastructure problem is not classified as a Planner defect.

Baseline copies were captured before edits at `C:\Users\ngoho\Documents\Codex\task5-baseline`. [Git preservation comparison](task5-evidence/git-preservation.json) confirms all 32 prior tracked diff sections remain; only `ExplorePage.tsx` differs from its starting diff. A new regression addition makes the final tracked modified-file count 33. No reset, stash, clean, revert, commit, merge, push, branch switch, backend change, dependency change or Map engine change was performed.

## 3. End-to-end scenario results

PASS = observed working in the named scope. FAIL = reproducible defect. BLOCKED = required credentials/service/data unavailable. NOT TESTED = not completed. A contract-test PASS never upgrades a blocked live flow to PASS.

| Scenario | Status | Actual evidence / limit |
|---|---|---|
| Open existing sample and switch all three modes | PASS | Three-day sample, 11 Calendar activities; Suggestions / Detailed / Calendar inspected |
| Empty four-day trip | PASS | Created a separate Guest draft; four empty days, zero markers/path, Fit disabled; [image](task5-evidence/browser/empty-four-day.jpg) |
| Add suggested POIs | PASS | Added Nhất Lâm Thủy Trang Trà, Roots Plant-based Cafe, An Nhiên Farm, Chèo SUP Sông Hương; Trip badge 4; scheduling remained separate |
| Recommendation explanation | PASS | Real explanation modal loaded location/category facts; [tablet](task5-evidence/browser/explanation-768.jpg) |
| Explicit smart scheduling | PASS | First apply produced 7 visits at Relaxed; Balanced selection alone left counts unchanged; next explicit apply produced 9 visits + 1 rest |
| Edit scheduled time and note | PASS | Nhất Lâm changed 08:30→09:30, retained 10:15 end; note saved; Calendar showed 09:30–10:15 / 45 minutes |
| Per-leg transport editor / cancel in Guest | PASS | Login notice, disabled save, no false success; Cancel returns to itinerary; [image](task5-evidence/browser/guest-transport-blocked.jpg) |
| Select, confirm, save and reload per-leg transport | BLOCKED | Guest cannot load/select/save authenticated choices; valid credentials unavailable |
| Optimizer preview and Cancel | PASS | Actual native confirmation lists proposed order/times; cancelling kept all ten card texts byte-for-byte identical |
| Optimizer confirm | PASS | Day 2 changed from Bồ Bản → Tà Lang → rest → An Nhiên to Bồ Bản → An Nhiên → rest → Tà Lang, with new times; manual 09:30 and note retained |
| Refresh and reopen four-day draft | PASS | Same ten activity texts/order/times; [before/after JSON](task5-evidence/browser/persistence.json) |
| Extend four→twelve days | PASS | Eight Add-day actions; end date advanced one day each time to 22/12; existing activities preserved, new days empty |
| Refresh and reopen twelve-day draft | PASS | Same title, 11/12–22/12 and twelve Map day options; [image](task5-evidence/browser/final-reopened.jpg) |
| Empty day 12 | PASS | Zero scheduled stops, empty Map explanation, Fit disabled; [image](task5-evidence/browser/empty-day12.jpg) |
| Missing-coordinate activities | PASS | Honest missing-coordinate notices for the two sample activities; no invented coordinates; classification in §5 |
| One-stop/no-travel day | FAIL (P2) | No travel leg exists, but route summary displays `0 m · 1p`, then `0 g`; misleading precision; [image](task5-evidence/browser/single-stop-no-route.jpg) |
| Live AI preview / confirm / apply | BLOCKED | Submitted an actual itinerary-change request; service returned “Không thể xử lý yêu cầu Copilot lúc này. Vui lòng thử lại.” No proposal/apply claimed; [image](task5-evidence/browser/ai-live-blocked.jpg) |
| AI open / close / Planner restoration | PASS after fix | Inline Map return works; standalone touch close fixed and retested in Ideas + Calendar |
| ICS export | PASS | Real browser download; file inspected: valid VCALENDAR wrapper, 10 VEVENT records; [file](task5-evidence/export.ics) |
| Packing checklist access | PASS | Opened and closed actual checklist; isolation/persistence covered separately by contract tests; [image](task5-evidence/browser/packing-accessible.jpg) |
| PDF, print, share end-to-end | NOT TESTED | Menu access observed; PDF contract tests passed; no claim about actual printed/PDF visual output or sharing |
| Backend failure during authenticated save / mixed-mode totals | BLOCKED | No authenticated session; controlled persistence and transport contracts tested, not live server write |

Four-size evidence (all captures are the running UI):

| Viewport | Suggestions | Detailed itinerary | Calendar | Map |
|---|---|---|---|---|
| 1536×864 | [image](task5-evidence/browser/suggestions-1536.jpg) | [image](task5-evidence/browser/itinerary-twelve-day-1536.jpg) | [12 days](task5-evidence/browser/calendar-twelve-day-1536.jpg), [4 days](task5-evidence/browser/calendar-four-day-1536.jpg) | [day 2](task5-evidence/browser/itinerary-day2-1536.jpg) |
| 1280×800 | [image](task5-evidence/browser/suggestions-1280.jpg) | [image](task5-evidence/browser/itinerary-1280.jpg) | [image](task5-evidence/browser/calendar-1280.jpg) | Visible split pane in itinerary capture |
| 768×1024 | [image](task5-evidence/browser/suggestions-768.jpg) | [image](task5-evidence/browser/itinerary-768.jpg) | [image](task5-evidence/browser/calendar-768.jpg) | [settled tiles](task5-evidence/browser/map-768.jpg) |
| 390×844 | [image](task5-evidence/browser/suggestions-390.jpg) | [image](task5-evidence/browser/itinerary-390.jpg) | [image](task5-evidence/browser/calendar-390.jpg) | [image](task5-evidence/browser/map-390.jpg) |

Calendar has intentional internal horizontal overflow for twelve days; at 390px document width remained 390px while Calendar content was 2744px inside its 383px viewport. Actual horizontal/vertical gestures changed scroll offsets. Suggestions use two columns on narrow screens; readable but dense. The Guest warning consumes substantial mobile height until dismissed. These are presentation limits, not redesigned in Task 5.

## 4. Transport and optimization behavior matrix

| Control / data | Status | Scope, persistence and limitations |
|---|---|---|
| Global motorcycle→car estimate | PASS | Connector changes to Ô tô; whole-trip CO₂ changes in session. After reload it returns to Xe máy, consistent with “Mặc định ước tính trong phiên” |
| Confirmed per-leg CAR / PRIVATE_CAR / TRAIN | BLOCKED live / PASS contracts | Backend-supported modes; authenticated option load, acknowledgement and reload not browser-verified |
| Per-leg motorcycle / bus / walking | BLOCKED as saved feature | Backend does not support saved choices for these; global controls are estimates |
| Guest save gating | PASS | Disabled exact-leg Save and login message; no UI-only save reported as server persistence |
| Changed but unconfirmed exact-leg choice | BLOCKED live | Guest has no selectable options; draft/cancel/no-write behavior covered by existing transport contract tests |
| Relaxed / Balanced pacing | PASS | Actual applied counts differ; Balanced saved setting survived reload. Selection does not immediately re-plan; next explicit schedule applies it |
| Fast pacing applied in browser | NOT TESTED | Target/cap logic covered by scheduler tests; no live Fast apply claim |
| Optimization cancel / accept | PASS | Cancel leaves state identical; confirmation changes actual Day 2 order/times; accepted result survives reload |
| Opening-hours feasibility | FAIL (P2) | Scheduling and optimization can place An Nhiên outside the displayed 15:00–22:00 opening interval. Warning is visible; optimization is not proof of a visit-feasible route |
| Road route vs connector estimates | PASS as explicitly different estimates | Day 1 Map 32.4km / 1h13 differs from approximate connector legs; Map uses road geometry, connectors use adjusted straight-line estimate. No claim of one identical distance model |
| Mixed-mode Map/whole-trip aggregation | BLOCKED / unsupported | Labels explicitly say default road model, not confirmed per-leg aggregation. This remains a backend/product limitation |

## 5. Cross-view and Map synchronization

| Check | Status | Evidence |
|---|---|---|
| Points All→1→2→All | PASS | 9→3→3→9 valid coordinates; all in bounds, fitted coordinate key matches; [JSON](task5-evidence/browser/point-scopes.json) |
| Route geometry / recenter | PASS for tested days | Actual road path and road distance shown; Fit/Zoom+/- operated; no fabricated continuous All-days route |
| List→Map selection | PASS | An Nhiên card selected; Map pin label updated to An Nhiên; [JSON](task5-evidence/browser/bidirectional-selection.json) |
| Map→list selection | PASS | Bồ Bản pin selected corresponding Bồ Bản card; [image](task5-evidence/browser/map-to-list-1536.jpg) |
| AI / advanced Transport return | PASS | Day 2 Points Map restored with all 3 locations; no trip/activity loss |
| Map layers / pin visibility | PASS controls | Street/satellite and show-pins switches operated and restored; no provider replacement; [mobile options](task5-evidence/browser/map-options-mobile.jpg) |
| Calendar activity→day/Map | PASS | Chèo SUP selects day 3 and shows two mapped POIs; returning Detailed opens day 3 |
| Calendar time/count agreement | PASS | Four-day draft: 10 Calendar activities = 9 mapped visits + 1 rest; edited 09:30–10:15 agrees |
| Calendar scroll / Map close | PASS desktop | Actual wheel scroll; before and after closing Map both 551px; [JSON](task5-evidence/browser/calendar-scroll-restore.json) |
| Calendar twelve-day scrolling | PASS | Internal horizontal offset reached 1283px desktop; mobile reached 1512px; vertical gestures moved timeline |
| Repeated mode switches | PASS bounded run | Three cycles of Suggestions→Calendar→Detailed (9 transitions), in addition to normal journey; no exceptions captured |
| Historical `_leaflet_pos` | NOT TESTED root-cause closure | Not reproduced in this bounded run. [Fresh warning/error log is empty](task5-evidence/browser/console-after-reload.json). Historical P1 remains open; no catch/swallow or claimed root-cause fix |

### Exact explanation of the earlier 6 Đà Nẵng + 3 Huế clusters

The sample **Hành trình Xanh Đà Nẵng–Huế (3 Ngày)** has eleven scheduled activities and nine resolved, unique coordinate-bearing locations:

| Day | Scheduled activities | Valid mapped locations |
|---|---|---|
| 1 / Đà Nẵng | Bảo Tàng Điêu Khắc Chăm; **Mì Quảng Bà Mua**; Cầu Rồng; Bánh Xèo Tôm Nhảy Năm Hiền | 3 |
| 2 / Đà Nẵng | Chùa Linh Ứng Non Nước; Nhà Hàng Bếp Cuốn; Chùa Linh Ứng Bãi Bụt | 3 |
| 3 / Huế | **Tàu di sản Đà Nẵng–Huế**; Bún Bò Huế Bà Tuyết; Đại Nội Huế; Bánh Khoái Hồng Mai | 3 |

- **Mì Quảng Bà Mua:** scheduled POI without resolved coordinates in this sample's current Planner plan/loaded catalogue. Calendar selecting it shows an explicit missing-coordinate notice. This is a catalogue/entity-resolution gap, **not an intentional rest/non-POI exclusion**. A separate curated home-package JSON contains a record for the same name; that does not establish which branch/address/ID the live sample should resolve to. No coordinates were copied or invented. [Actual notice](task5-evidence/browser/missing-mi-quang.jpg).
- **Tàu di sản:** timed transport activity. The template currently materializes it as `stop_type: 'poi'` with no fixed coordinate/linked catalogue POI; it is semantically transport, not one stationary attraction. It is absent from coordinate pins for that reason, not a silent marker cap. [Actual notice](task5-evidence/browser/missing-train.jpg).
- No rest event accounts for these two missing activities; no duplicate/cap was needed to explain 11−2=9. Six Đà Nẵng pins and three Huế pins are therefore consistent with the currently resolved coordinates, while the sample data still has the above limitations. [Overview](task5-evidence/browser/sample-overview.jpg).

Diagnostic caution: raw `scope-cycle.json` also contains route-geometry vertex counts. Those are not POI counts. The authoritative POI count test is `point-scopes.json` in Points mode.

## 6. Persistence: Guest versus authenticated

**Guest/local PASS:** actual UI edits, optimizer confirmation, refresh to trip list, reopening exact named trip, comparing ten card texts/order/times, retained dates and note. Twelve-day date expansion also survived reload. This proves storage on this browser/origin, not another device, browser, localhost origin, account or server.

**Authenticated/server BLOCKED:** no valid authenticated session supplied/available. No server-save, per-leg mode acknowledgement, cross-device reopen or account reload PASS is claimed. Account isolation/concurrency/failure contract tests were run with controlled doubles and are labeled as contracts only.

Global transport model resets after refresh by design; it is not a saved exact-leg mode. Active workspace/day selection was tested across mode switches; a page reload returns to the trip list and reopening defaults to day 1. The report does not claim the selected day survives a full reload.

The named disposable draft remains local and was not deleted. Its original four-day phase and final twelve-day phase are recorded separately. No sample trip was deliberately overwritten.

## 7. Identified defects and root causes

| ID / severity | Reproduction / cause | Disposition |
|---|---|---|
| T5-01 / P1 / standalone AI touch exit | At 390×844 open AI from Suggestions or Calendar. Full-width drawer has no visible close action; backdrop is completely covered. `TripOverviewView` suppresses headers in `isCopilotDrawer` mode because inline AI already has a parent return bar; the two standalone parents did not supply a replacement. Escape exists but is insufficient for touch navigation. | **Fixed**, both parent wrappers, browser verified |
| T5-02 / P2 / one-stop route precision | Day 4 with one visit has no travel leg but displays 0m / 1p / 0g. `ItineraryRouteMap.calculateModeDuration` uses `Math.max(60, ...)` for motorcycle even when base duration is zero; the route summary renders this minimum with a zero-distance carbon aggregate rather than communicating “no travel leg”. | Open; outside P0/P1-only fix boundary |
| T5-03 / P2 / opening-hours feasibility | An Nhiên 09:45–11:45 after optimizer conflicts with displayed 15:00–22:00 opening hours. Route ordering/retiming does not enforce opening-hours feasibility as a hard constraint; warning is shown. | Open; do not present route optimization as guaranteed feasible planning |
| T5-04 / P2 / repeated Guest confirmation | Switching Planner tabs can trigger “Lịch chưa đồng bộ… Đóng lịch trình?” even with safe local storage. The same close guard is used on view transitions while Guest draft remains unsynced. | Open; no data loss observed |
| T5-05 / P2 / mobile warning density | Guest warning narrows text beside login action and occupies a large part of mobile workspace; dismiss restores usable space. | Open; no redesign authorized |
| T5-06 / P2 / sample linkage | Mì Quảng sample stop has no resolved coordinates despite a separate curated-package record; train is typed as a POI although it is transport. | Open data/model dependency; no invented pin |

An initial apparent “time Save reverted” was **not confirmed as a product defect**: automated `fill()` changed the displayed native input without committing the React change in this tool path. A real ArrowUp/Tab keyboard change saved correctly and survived reload. `time-save-reverted.jpg` is retained as a diagnostic artifact only, not evidence of an unresolved bug. The same input caution was applied when saving the note.

Historical Leaflet reliability remains open without a reproduced failure in this task. Live AI's generic service failure does not establish a frontend root cause, model-provider cause or credential cause.

## 8. Fix, tests and verification

Only application edit for Task 5: **`frontend/src/pages/ExplorePage.tsx`**. Added a compact stationary header with a 44px minimum-height, labeled close button to both standalone AI wrappers, plus a constrained flexible chat body. Inline AI return controls and chat logic were preserved. Both callbacks use the existing `setIsTripCopilotOpen(false)` path. No new feature, backend contract or Map behavior was introduced.

Regression: **`frontend/tests/for-you-and-planner-chat.test.mjs`** now renders the actual JSX for both standalone dialog entry points, checks for a real accessible close button, and invokes its existing state-close callback. It fails if either entry point lacks the control. Actual responsive placement and return behavior were then tested in the browser, not inferred from this test.

| Check | Exact result | Evidence |
|---|---|---|
| Focused chat regression | 8/8 PASS | Included in final unit run |
| `npm run test:unit` | 214 PASS, 0 fail/skip | [log](task5-evidence/unit-tests-final.txt) |
| Additional selected contracts | 69 PASS, 0 fail/skip | [log](task5-evidence/targeted-contracts.txt) |
| `npm run typecheck` | Exit 0 | [log](task5-evidence/typecheck-final.txt) |
| `npm run lint` | Exit 0, 0 errors, 91 warnings | [log](task5-evidence/lint-final.txt) |
| `npm run build` | Exit 0, existing large-chunk warning | [log](task5-evidence/build-final.txt) |
| `git diff --check` | Exit 0 | Existing line-ending notices only |
| Browser fix retest | PASS Ideas + Calendar at 390px; desktop close PASS | [Ideas fixed](task5-evidence/browser/ai-mobile-fixed.jpg), [Calendar fixed](task5-evidence/browser/calendar-ai-mobile-fixed.jpg), [desktop](task5-evidence/browser/ai-desktop-fixed.jpg) |

Additional contracts: `t080-copilot-apply`, `t079-copilot-poi-guard`, `route-co2-opening-hours`, `t097-pdf-export`, `t098-packing-isolation`, `g22-persistence`, `t026-guest-save`, `itinerary-user-upgrades`. Expected simulated timeout/offline/server errors appear in these logs; they are injected test inputs, not observed live service incidents. The entire legacy `npm test` browser-harness suite was not run.

Before / after the actual touch defect:

![Before: no visible touch exit](task5-evidence/browser/ai-390.jpg)

![After: stationary close control](task5-evidence/browser/ai-mobile-fixed.jpg)

## 9. Remaining issues and audit limits

Task 5 applied the existing auditor's evidence, coordination, overlay, responsive and error-recovery criteria. This is a bounded reassessment of observed Planner states, not a WCAG certification or a claim that every overlay/action was exhaustively tested.

| Auditor dimension | Bounded score /10 | Observed basis |
|---|---:|---|
| A Visual hierarchy | 7 | Mode/day/route context clear; mobile warning competes |
| B Density | 6 | Readable desktop, tall warning and dense mobile POI grid |
| C Spatial consistency | 7 | Shared mode/header and constrained Calendar/Map panes |
| D Component consistency | 7 | Shared Map controls, restrained editor/drawer controls |
| E Wayfinding | 7 | Twelve-day picker/scroll works; Guest close confirmation friction |
| F Mental model | 6 | Ideas vs schedule clear; degenerate route totals and train POI type need work |
| G Disclosure | 7 | Settings, explanations, exports and checklist discoverable in menus |
| H Coordination | 7 | Day/selection/counts agree for tested coordinate-bearing stops; mixed-mode totals unsupported |
| I Recovery | 6 | Local recovery and disabled Guest save honest; live AI failure generic |
| J Responsive | 6 | Four sizes usable; mobile notification density remains |
| K Accessibility subset | 6 | Touch close fixed, labels and Escape tested; full focus trap/screen-reader/contrast audit not completed |
| L Craft | 7 | Restrained Calendar, readable event times; long-title truncation remains in narrow columns |

Mean 6.6/10 for this observed subset. It is not a release-wide score. Calendar readability is better than a squeezed twelve-column layout: comfortable fixed-width columns scroll internally. At narrow widths long event names truncate and require selection/context; this limitation remains.

Unverified: authenticated save/reopen, live AI accepted-change synchronization, live provider outage/route-error injection, missing-emissions network response, per-leg unsaved-choice interactions with real options, actual PDF print rendering, account/device persistence, full focus traversal/assistive technology. Empty and one-stop fallbacks are not a substitute for a provider-outage test. No such scenario is silently marked PASS.

No Task 6 or further visual changes were started. T5-02–06 and historical Leaflet risk deliberately remain open under the P0/P1-only scope. Authentication and live AI are demo dependencies, not bypassed with fake success.

## 10. Verified-only live demo walkthrough

1. Use the tested origin `127.0.0.1:5180` and explicitly say **Guest / local draft**. Open `Kiểm thử Task 5 E2E — bản nháp riêng` from the trip list. Its final state is twelve days; original sample remains available separately.
2. In Suggestions, open **Vì sao gợi ý?**; explain the Trip badge denotes selected ideas, not scheduled visit count. Add a POI only on the disposable draft if demonstrating a new mutation.
3. Open Detailed; show day 1, the saved **09:30–10:15** visit and test note. Show day 2 and its existing sequence. Do not claim opening-hours feasibility from route optimization.
4. In Map **Điểm**, switch All→1→2→All and use **Căn vừa**. On this draft counts are 9→3→3→9; rest is not a location pin. Click a card and a pin to show the matching selection.
5. Show the route for a multi-stop day; identify road-model values as estimates. Open a connector editor to show Guest login gating; do not claim a successful per-leg save.
6. Show Calendar with ten activities, the edited time, and horizontal scrolling to later empty days. Open/close Calendar Map; the scroll position is retained in the verified desktop path.
7. Open AI only to show the panel/close interaction. State that **live AI proposal/apply is unavailable in this verified environment**; do not rely on it during the demonstration.
8. Find the export menu and download ICS; open/close Hành trang xanh. Refresh, reopen the exact draft and show retained time/note/date range.

Avoid demonstrating one-stop travel totals as meaningful travel time/emissions. Do not silently substitute another origin's local storage or claim an untested authenticated session.

## 11. Final readiness recommendation

**CONDITIONAL GO** for the above bounded local workflow, with clear Guest/estimate labels and the AI touch-exit fix. The evidence supports local editing, recovery, cross-view counts, Map scope/selection, Calendar scrolling, twelve-day extension and ICS download.

**NO-GO for an unrestricted “all features verified end-to-end” demonstration.** Authenticated transport persistence and live AI preview/confirm/apply remain BLOCKED; one-stop metrics and opening-hours feasibility remain known failures; historical `_leaflet_pos` stability is not proven fixed. Rehearsing an authenticated server-save/reload and live-AI accepted-change path is required before expanding the demo claims.

Task 5 implementation, verification and reporting stop here.
