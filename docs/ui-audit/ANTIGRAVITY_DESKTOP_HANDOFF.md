# GreenTrip — Antigravity desktop Planner handoff

Prepared **2026-12-06** for **`D:\ĐỒ ÁN\repo-develop`**. This is a document-only handoff. No functional source, tests, design-system files, packages or existing reports were edited. No skills installed, servers restarted, or Git history changed.

**Current whole-Planner visual acceptance: NO-GO.** There are useful completed improvements and bounded passing functional checks, but unresolved Map tile artifacts and other limitations. Do not equate implementation or passing compilation with user acceptance.

## 1. Current workspace

### Git state and preservation

- Branch: **`develop`**; `repo-develop` is a directory name, not a branch.
- HEAD: **`cd71e3a1dda12aa538e134aadc21dece955a301e`**.
- This checkout has a `.git` directory; do not assume a linked worktree or switch to sibling `D:\ĐỒ ÁN\repo`.
- Fresh snapshot: **33 modified tracked files, no staged changes, no tracked deletions, 12 collapsed untracked entries**. The new handoff is inside the already-untracked `docs/ui-audit/` directory.
- Inspection limitation: ordinary `git status` and `git diff-files` returned `fatal: this operation must be run in a work tree` in this restricted shell, while `rev-parse --show-toplevel` identified this checkout and `core.bare` was false. The snapshot below was freshly read using `git ls-files --modified`, `git ls-files --deleted`, `git diff-index --cached --name-status HEAD`, and `git ls-files --others --exclude-standard --directory`. Failed command output is not a clean tree. Recheck in Antigravity's host terminal; do not modify Git configuration merely to work around this handoff environment.

Exact modified tracked paths, relative to the checkout:

```text
 M PRD.md
 M frontend/package.json
 M frontend/src/components/explore/ExplorePoiCard.tsx
 M frontend/src/components/home/HomeDashboardView.tsx
 M frontend/src/components/planner/AccommodationRecommendationsPanel.tsx
 M frontend/src/components/planner/AiStreamingShell.tsx
 M frontend/src/components/planner/CentralVietnamAdvisoryBanner.tsx
 M frontend/src/components/planner/CreateTripCopilotModal.tsx
 M frontend/src/components/planner/IdeationChatView.tsx
 M frontend/src/components/planner/ItineraryCarbonBudgetPanel.tsx
 M frontend/src/components/planner/ItineraryMapPanel.tsx
 M frontend/src/components/planner/ItineraryRouteMap.tsx
 M frontend/src/components/planner/PlannerOutlineRail.tsx
 M frontend/src/components/planner/PlannerTripPanel.tsx
 M frontend/src/components/planner/RecommendationPoiCard.tsx
 M frontend/src/components/planner/TransportOptionsPanel.tsx
 M frontend/src/components/planner/TripCalendarView.tsx
 M frontend/src/components/planner/TripHeader.tsx
 M frontend/src/components/planner/TripItineraryView.tsx
 M frontend/src/components/planner/TripOverviewView.tsx
 M frontend/src/components/planner/TripParameterModals.tsx
 M frontend/src/components/poi/ExplanationModal.tsx
 M frontend/src/components/poi/PoiDetailSection.tsx
 M frontend/src/components/poi/PoiMap.tsx
 M frontend/src/pages/AdminDashboardPage.tsx
 M frontend/src/pages/ExplorePage.tsx
 M frontend/src/services/transport.ts
 M frontend/tests/for-you-and-planner-chat.test.mjs
 M frontend/tests/g43-transport-persistence.test.mjs
 M frontend/tests/multi-objective-tradeoff.test.mjs
 M frontend/tests/planner-sync-logic.test.mjs
 M frontend/tests/transport.test.mjs
 M start-dev.ps1
```

Exact collapsed untracked entries:

```text
?? .agents/
?? docs/ui-audit/
?? frontend/src/components/planner/PlannerMapControls.tsx
?? frontend/src/components/planner/PlannerModeNavigation.tsx
?? frontend/src/components/planner/PlannerSwitch.tsx
?? frontend/src/components/planner/TransportSegmentRow.tsx
?? frontend/src/components/planner/TripNotificationsButton.tsx
?? frontend/src/components/planner/calendarPresentation.ts
?? frontend/src/components/planner/plannerMapScope.ts
?? frontend/src/components/planner/plannerVisual.css
?? frontend/src/components/planner/transportContext.ts
?? frontend/tests/planner-calendar-presentation.test.mjs
```

**Untracked does not mean disposable.** These helpers are active imports. `.agents/` contains the project auditor; `docs/ui-audit/` contains historical handoffs, reports, pinned design references, test logs and actual screenshots. The inherited Home/Explore/Admin edits also belong to existing work and must remain outside the next Planner redesign.

Task 6's [baseline comparison](task6-evidence/baseline-and-calendar-validation.json) records that five intended tracked diff sections changed in that task and the other 28 dirty tracked diffs remained identical to its starting snapshot. Preserve the entire current tree, not only those five files.

### Actual ports, startup and proxy

**Freshly browser-confirmed during this handoff:**

- `http://127.0.0.1:5180/planner` rendered GreenTrip's Guest trip list and its five current trips.
- `http://127.0.0.1:8000/docs` rendered GreenTrip API Swagger and its operations.

Temporary read-only verification tabs were closed. No application actions were submitted. Shell TCP probes returned false for all tested ports and host process enumeration was unavailable; the successful browser observations establish these endpoints are live. The backend's current process arguments/serving checkout were not independently enumerated.

Frontend command used by Codex, from `D:\ĐỒ ÁN\repo-develop\frontend`:

```powershell
$env:VITE_BACKEND_TARGET = 'http://localhost:8000'
npm run dev -- --host 0.0.0.0 --port 5180 --strictPort
```

Backend command to serve **this checkout's source**, from `D:\ĐỒ ÁN\repo-develop`:

```powershell
& 'D:\ĐỒ ÁN\repo\backend\.venv\Scripts\python.exe' -m uvicorn app.main:app --app-dir backend --reload --host 0.0.0.0 --port 8000
```

The sibling interpreter exists; this checkout's `.venv\Scripts\python.exe` and `backend\.venv\Scripts\python.exe` do not. The sibling supplies the Python environment only; `--app-dir backend` resolves source relative to the current `repo-develop` root. Do not silently run the sibling app instead.

Port distinctions matter:

- `frontend/vite.config.ts` default is **5173**, overridden by the CLI port.
- `start-dev.ps1` starts at **5175**, increments while occupied, and reuses any existing **8000** listener. That does not prove the reused backend belongs to this checkout. It also opens windows/browser; inspect before executing.
- Earlier user screenshots and Task 4 used **5175**; Tasks 5–6's controlled browser evidence and this handoff use **5180**.
- Vite proxies `/api` to `VITE_BACKEND_TARGET`, default `http://localhost:8000`, stripping `/api`.
- `127.0.0.1:5180`, `localhost:5180` and `localhost:5175` have separate Guest storage/auth contexts. Do not switch origin and report missing drafts as data loss. Never print `.env`, tokens or credentials.

### Relevant checks

From `D:\ĐỒ ÁN\repo-develop\frontend`, after future source changes:

```powershell
npm run test:unit
npm run typecheck
npm run lint:ci
npm run build
```

Focused files: `planner-sync-logic.test.mjs`, `planner-calendar-presentation.test.mjs`, `itinerary-route-map.test.mjs`, `itinerary-scheduling.test.mjs`, `multi-objective-tradeoff.test.mjs`, `g42-segment-transport.test.mjs`, `g43-transport-persistence.test.mjs`, `for-you-and-planner-chat.test.mjs`, `trip-export-and-checklist.test.mjs`. `npm test` is a broader wildcard suite, not the same selected set as `test:unit`. `lint:ci` permits at most 112 warnings; the last run had 91. Backend pytest tests live under `backend/tests/`; frontend checks do not certify backend/auth/API correctness.

**No test/build rerun in this document-only handoff.** Last source-edit results are preserved Task 6 logs: [218 unit PASS / 0 skipped](task6-evidence/unit.txt), [TypeScript PASS](task6-evidence/typecheck.txt), [lint: 0 errors / 91 warnings](task6-evidence/lint.txt), [build PASS, existing >500kB chunk warning](task6-evidence/build.txt).

## 2. Planner architecture and state ownership

Paths in this section are relative to `frontend/src/`. Dependencies include React 18.3, TypeScript, Vite 5, Tailwind 3, React Router 7, Leaflet 1.9.4 / React-Leaflet 4.2, Lucide and the existing icon system. **Glisse runtime is not installed.**

### Parent, shared navigation and identity

- `App.tsx`: `/planner` → `ExplorePage initialView="trips"`; `/my-trips` and `/trips` redirect there.
- `pages/ExplorePage.tsx` coordinates trip catalogue/metadata, current account, `activeOverviewTrip`, `selectedTripForDetails`/derived `plannerTrip`, `activeTripSubTab`, shared `plannerSelectedDay: number | 'all'`, Copilot drawer and accepted-plan update. View instances are keyed by account/Guest identity plus trip ID. Preserve these scopes.
- `planner/PlannerModeNavigation.tsx` emits mode changes: internal `ideas` = **Gợi ý địa điểm**, `itinerary` = **Kế hoạch chi tiết**, `calendar` = **Lịch**. It does not own another itinerary.
- `TripHeader.tsx`, `TripNotificationsButton.tsx`, `TripParameterModals.tsx` provide compact identity, destination/dates/guest facts, notices and tools. `plannerVisual.css` is the shared scoped presentation system. `PlannerOutlineRail.tsx` and the parent shell provide surrounding navigation.

### Suggestions, selected Ideas and Detailed Itinerary

- `TripItineraryView.tsx` hosts both Suggestions and Detailed. It owns editor plan, latest/saved refs, pending save/flush, preview/undo, local selection/hover, scroll, filters and auxiliary-pane/dialog state. Mode is parent-controlled. Do not give Suggestions an unrelated plan store.
- Suggestions combines `services/recommendations.ts`, local ranking in `exploreUtils`, normalized catalogue POIs, selected `tripIdeas`, recommendation results and existing related/nearby discovery. `RecommendationPoiCard.tsx` and `poi/ExplanationModal.tsx` expose cards and reasons. Nearby loading may increase Map results without adding scheduled visits.
- `tripIdeaSelection.ts` handles canonical IDs/name aliases and deduplication. **Ideas selected by the user are not scheduled stops.** `PlannerTripPanel.tsx` is the **Ý tưởng đã chọn** panel, with scheduled/unscheduled status and an explicit scheduling CTA. Adding an Idea must not silently schedule it.
- Detailed renders `TripItinerary` → days → ordered stops, summaries and connectors. Time/day/date changes go through the existing editing/persistence handlers; trip date range and itinerary day count must align together.
- Dependencies include `ItineraryAddPlacesModal.tsx`, `TripDayEditorModal.tsx`, `tripItineraryUtils.ts`, `PlannerSwitch.tsx`, `ItineraryCarbonBudgetPanel.tsx`, recommendations, accommodation and advisory components.
- Desktop split starts at `lg`/1024px. Right pane currently uses 41%, constrained approximately 340–620px; list takes the remainder. AI/Transport/Ideas change the visible right workspace **without unmounting the Map wrapper**. Narrow workspaces use existing List/Map/Transport selection; Suggestions exposes List/Map.

### Calendar

- `TripCalendarView.tsx` owns its hydrated local plan, event selection and contextual Map open/expanded state. It receives shared day/navigation callbacks, loads/saves through the same itinerary service as Detailed and reports trip metadata updates upward.
- `calendarPresentation.ts`: presentation only, **64px/hour**, minute offsets, proportional duration/insets and stable overlap lanes. CSS produces a measured **61px** sticky date header. The 07:00–22:00 grid uses comfortable-width day columns with internal horizontal/vertical scrolling.
- Event selection/Enter opens full details, Escape closes; Map and existing deletion remain accessible. A 15-minute event paints 12px plus 4px slot inset: accurate time, but still a small touch target.
- `loadedTripId` gates loaded-empty counts/banner and prevents persisting another trip's initial fallback. Asynchronous catalogue hydration adds real coordinates. Contextual `PoiMap` receives the selected day/POI and explicit trip/day scope. Side/bottom panel and explicit full expansion are separate; closing must preserve timeline scroll.

### Map engines and presentation wrappers

| File | Ownership / important boundary |
|---|---|
| `planner/ItineraryMapPanel.tsx` | Scope/Points–Route toolbar, info disclosure, expand/visibility/detail overlay, `panelViewMode`, Map preferences provider. Suggestions always points; All Days itinerary uses points and disables Route until a day is chosen. |
| `poi/PoiMap.tsx` | Existing Leaflet/Google POI engine, marker data, click/hover/preview/favorite/Ideas interactions, nearby behaviour, opted-in Planner grouping/labels. Non-Planner callers retain their legacy behaviour. |
| `planner/ItineraryRouteMap.tsx` | Existing per-day road-route engine, async generation/abort guards, coordinate-sensitive cache, polyline, stop selection, fallback/error/loading and metrics. |
| `planner/PlannerMapControls.tsx` | Shared opted-in utility bank, street/satellite/marker preferences, scope/coordinate/size fit owner, actual last-fit diagnostics, explicit selection reveal, tile loading/retry. |
| `planner/plannerMapScope.ts` | Finite/deduplicated actual POIs, fit policy, city/zoom/screen grouping without discarding underlying data. |
| `services/itineraryService.ts` | Route request helpers (`/itineraries/.../days/.../route`, `/itineraries/compute`), coordinate coverage, fallback calculations and itinerary semantics. |

Preserve engine/provider/tile URLs/style variants/Google attribution. Do not apply Planner-only camera rules globally to Explore, or invent an All Days continuous route. All means all relevant geocoded **scheduled POIs**, not a top-ten recommendation slice. Fit identity includes real trip/purpose/day/coordinates; zero-size hidden frames cannot overwrite a valid fit. Same-scope re-renders and AI return preserve user pan/zoom; explicit new scope/size may refit. Do not add a second resize/recenter owner.

On route controls, `data-location-count` can include polyline vertices plus stops (209 in one sample): **not 209 POIs**. Hidden-frame/transient counts do not prove visible coverage. Inspect settled real bounds and rendered pins/clusters.

### Transport, editing and persistence

- `TransportOptionsPanel.tsx` defines `useTransportWorkspace` / `TransportWorkspaceProvider`; `transportContext.ts` shares it with advanced comparison and `TransportSegmentRow.tsx`.
- The compact connector's body-portal dialog holds a **local** choice. Cancel/Escape/outside discard it. Save merges exactly that leg into other **confirmed** choices, validates supported capability, awaits acknowledgement, then closes/restores trigger focus. Never apply other unsaved drafts through this action.
- `services/transport.ts` defines persisted modes **CAR / PRIVATE_CAR / TRAIN**, availability/fare/emissions capabilities, itinerary fingerprint, confirmed plans and stale-leg resolution. Motorcycle/bus/walk controls are **session estimates**, not added persisted API capabilities.
- `services/tripWorkspace.ts` owns account-scoped workspace load/save, revision/generation guards and transport-only writes. Provider responses are scoped to trip, token and request/fingerprint. Account switches, stale data, invalid acknowledgements, missing capability or unsupported choices must not show success.
- Parent trip metadata stays authoritative. Hydrating transport may merge transport fields/revision, not overwrite unrelated newer metadata. Keep advanced comparison/review/confirmation discoverable. Map/trip totals still use the disclosed default road model, **not mixed per-leg aggregation**.

### AI and trip hydration/synchronization

- `TripOverviewView.tsx` is trip Copilot; `services/copilotService.ts` supplies scoped streaming; `utils/copilotPoiGuard.ts` / `copilotApplyGuard.ts` guard proposals/apply. Related UI includes `AiStreamingShell.tsx`, attachments and `IdeationChatView.tsx`.
- `ExplorePage` holds `tripCopilotPlan`, trip-ID-scoped/versioned `tripCopilotPlanUpdate` and drawer state. Accepted updates reach Detailed through `externalCopilotPlan` and its existing persistence/consumption path. Preserve account/trip/proposal guards.
- Standalone Suggestions/Calendar AI wrappers have visible close buttons from Task 5. Detailed inline AI has return-to-Map. Preserve touch exit and restored Map context.
- `itineraryService.ts` owns `getTripItinerary`, `saveTripItineraryWithStatus`, Guest/account storage scopes, pending/conflict drafts and sync statuses. `tripWorkspace.ts` separately handles workspace metadata; `lib/api.ts` is the HTTP boundary.
- Both editor views use that shared service, normalize legacy rest data, align to current dates/day count and hydrate real POIs asynchronously. `buildItineraryFromOutline` fallback must not overwrite a saved plan from an empty loading render. Preserve current-trip guards, debounce/flush, conflict/revision handling and account/Guest keys.
- Shared selected day and accepted AI update are parent-coordinated, but each view owns its hydrated local editor plan. Do not claim one global React `plan` object or create a second backend/storage format for a visual pass.

## 3. Completed work and verification boundaries

[CODEX_HANDOFF.md](CODEX_HANDOFF.md) is historical, dated 2026-12-05. Its “Task 3 not started” and 25-file snapshot are no longer current. Reports use different samples/origins/counts; do not sum historical test totals or turn prior PASS into a fresh run.

| Work | Implemented | Actual evidence / limits |
|---|---|---|
| Task 1 | Mounted Map preservation; aligned Calendar/Detailed hydration; removed ten-idea Map fallback cap. | Previous-agent handoff reports live verification and 177 tests. Not rerun here; later fitter work supersedes some internals. |
| Task 2 | Shared modes/day identity, restored AI/tools/notifications, overlay stacking and four-size responsiveness. | Earlier browser reports; no full accessibility certification. |
| Task 2.5 | Clear Ideas vs schedule, scheduled/unscheduled rows, explicit schedule CTA, geographic context corrections. | Prior live checks; missing-coordinate POIs remain honestly unmapped. |
| Task 3/rework | Initial cosmetic pass rejected. Later Apple-reference pass unified scoped typography/surfaces/cards, Calendar hierarchy, switches/dialogs/Ideas and overlays. | [Changelog](PLANNER_DESIGN_SYSTEM_AND_CHANGELOG.md) §§10–11: reference use, 48-image comparison, 179 tests. **User acceptance pending**, not approved merely because implemented. |
| Later compact layout / Map–Calendar correction | Compact identity, stable Map utilities/toolbar, Calendar clipping/sticky stacking, contextual side/bottom Map and scroll restoration. | [Layout notes](PLANNER_LAYOUT_REFINEMENT_NOTES.md), changelog §§12–13: recorded four-size checks; older density defaults superseded by Task 6. |
| Transport functional audit | Exact-leg supported-mode validation/persistence, fingerprint/stale handling, honest estimates, pacing/optimizer review protections. | [Audit](PLANNER_TRANSPORT_FUNCTIONAL_AUDIT.md): automated contracts/function coverage. Real authenticated transport Save/reload still unproven. |
| Task 4 revised | Compact portaled transport editor replaces rejected inline management; camera coordination, stale async route guards, coordinate cache keys, honest All overview/shared utilities. | [Task 4](PLANNER_TASK4_UX_AND_DEMO_VERIFICATION.md): 213 tests and four-size Guest checks. Authenticated transport demo **NO-GO/BLOCKED**; service/hook checks are not browser proof. |
| Task 5 | Guest/local end-to-end verification; visible close buttons for standalone Suggestions/Calendar AI. | [Task 5](PLANNER_TASK5_FUNCTIONAL_AND_DEMO_READINESS.md): 214 unit plus separate 69-contract run; local add/schedule/time/note, refresh/reopen, 4→12 days, day/Map coordination, Calendar scroll and actual ICS with ten VEVENTs. Live AI request failed; no proposal/apply PASS. Account transport persistence blocked; PDF/print/share output unverified. |
| Task 6 | 64px-hour/61px-header Calendar, accurate short events, overlap lanes/details/loading gate; 36px desktop day controls; scope/resize hardening; city groups, 36px POIs/edge-aware labels, shared Map chrome/info and narrow Suggestions List/Map. | [Task 6](PLANNER_TASK6_VISUAL_ACCEPTANCE.md): same 17-event five-day sample at all four sizes; All13/13, days1/2/3 each3/3; exact manual bounds after settings/AI; genuine empty plus real15/60-minute overlap fixture. 218 unit/TS/lint/build pass. **Whole visual acceptance FAIL:** seams, short-event touch target and tight mobile metadata remain. |

Automated-only or blocked boundaries: authenticated exact-leg persistence/acknowledgement and stale-account cases have contracts/hook tests but no successful legitimate-account browser save/reload. Cross-hour overlap/scheduling/priority rules have automated function coverage; the real same-start overlap fixture was tested live. Live AI preview/confirm/apply is not verified. Task 6 did not repeat actual exports after Task 5's ICS check.

Retained known issues: historical Leaflet `_leaflet_pos`/zoom-transition exception not conclusively fixed; one-stop route can show0m/1p/0g without a real leg; optimization can place a stop outside displayed opening hours while warning; mixed-mode aggregation unsupported; missing fare/time/CO₂ cannot become invented zero; earlier1–2g rounding drift persists. Some template/catalogue POIs lack valid linked coordinates, notably a train activity that is not an ordinary visit POI. Guest unsynced-leave prompts/banner friction remain. Provider-outage injection, account/device persistence, actual PDF/print/share and full assistive-technology/contrast testing remain unverified.

## 4. Apple, iOS and product-design skills: exact inventory

**Readable files ≠ activated skill ≠ installed runtime ≠ previous use.** No new skill was installed for this handoff. These are inspected project/standard host/config/catalog locations, not a claim of an exhaustive whole-disk installation audit.

### Project guidance and Apple reference copies

| Exact name / purpose | Absolute SKILL.md | Source / status |
|---|---|---|
| `greentrip-ui-auditor` | `D:\ĐỒ ÁN\repo-develop\.agents\skills\greentrip-ui-auditor\SKILL.md` | Present project skill; readable, cross-agent Markdown. Local project source; no upstream verified. Prior audits explicitly used its criteria. |
| `apple-design` — Emil Kowalski web/fluid-interface principles | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\emilkowalski\apple-design\SKILL.md` | Reference copy; `https://github.com/emilkowalski/skills`, manifest SHA `f2a50de0df80919bea4a498af1c7d2b38bce5ebf`. |
| `apple-design` — Dickwu HIG review | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\dickwu\SKILL.md` | Reference copy; `https://github.com/dickwu/apple-design-skill`, manifest SHA `f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb`. |
| `glisse` — React Liquid Glass guidance | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\0kzh\skills\glisse\SKILL.md` | Reference copy; `https://github.com/0kzh/glisse`, manifest SHA `91ea5e93786588b57c952ba28add1a4192caecc0`. Runtime absent from package.json. |

The three reference folders have **no own `.git`**. Provenance is the [local pinned revisions manifest](apple-design-sources/revisions.json), not a fresh remote integrity audit. These Markdown instructions are not intrinsically Codex-specific; Glisse is React-specific. All are readable from this worktree by absolute path, but automatic Antigravity discovery is not proven.

The prior supported Codex installer failed writing `.agents/skills/apple-design`; it successfully placed the explicit reference copy under the audit directory. Changelog correctly states **not an automatically discoverable skill installation**. `.agents/skills` currently contains only `greentrip-ui-auditor`; `C:\Users\ngoho\.codex\skills` contains `.system`, `graphify`, `ponytail`, not Apple-design skill directories.

The Dickwu SKILL describes123 upstream pages, but this checkout contains only **ten HIG references**: accessibility, color, designing-for-macos, layout, liquid-glass, motion, split-views, tab-bars, toggles, typography, plus `references/cross-platform.md`. Do not assume the full library or generator exists. Glisse includes selected glass/accessibility rules; no library adoption is implied.

**Actual use:** [changelog §§10–11](PLANNER_DESIGN_SYSTEM_AND_CHANGELOG.md) documents reading Emil's principles, Dickwu's SKILL/relevant HIG pages and Glisse examples/rules, applying restraint/hierarchy/accessibility rather than installing Glisse. Task 6 re-read the Emil reference and project auditor. Instruction use is not Apple compliance or user approval.

### Gemini-host product-design guidance

`design-taste-frontend` (SKILL frontmatter version2.5.1) exists/readable at:

`C:\Users\ngoho\.gemini\config\plugins\taste-skill\skills\taste-skill\SKILL.md`

Sibling `plugin.json` identifies `taste-skill` plugin1.0.0, source `https://github.com/Leonxlnx/taste-skill`. These are literal differing metadata versions. It is in Gemini's configuration, not a Codex/project Apple installation. It includes Claude-oriented stop-hook environment names; do not automatically execute those in Antigravity. No evidence establishes that previous Codex Planner work invoked this particular copy. It was inspected here only for inventory.

### Temporary cloned Codex catalog, not established as active/installed

`C:\Users\ngoho\.codex\.tmp\plugins` has a `.git` directory and readable plugin files. Remote/HEAD inspection returned permission denied, so actual clone origin/revision is **unverified**. Manifest sources below are not independent clone verification. These plugins were not listed as active available skills for this task, and prior Planner reports do not establish their use. No catalog workflows/hooks were run.

Product Design manifest: `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\.codex-plugin\plugin.json`; `product-design` **0.1.52**, OpenAI, manifest repository `https://github.com/openai/openai/tree/master/chatgpt/oai-maintained-plugins/plugins/product-design`.

| Exact frontmatter name | Absolute SKILL.md |
|---|---|
| `audit` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\audit\SKILL.md` |
| `design-qa` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\design-qa\SKILL.md` |
| `get-context` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\get-context\SKILL.md` |
| `ideate` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\ideate\SKILL.md` |
| `image-to-code` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\image-to-code\SKILL.md` |
| `index` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\index\SKILL.md` |
| `research` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\research\SKILL.md` |
| `share` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\share\SKILL.md` |
| `url-to-code` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\url-to-code\SKILL.md` |
| `user-context` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\product-design\skills\user-context\SKILL.md` |

Build iOS Apps manifest: `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\.codex-plugin\plugin.json`; `build-ios-apps` **0.1.2**, repository `https://github.com/openai/plugins`.

| Exact frontmatter name | Absolute SKILL.md |
|---|---|
| `ios-app-intents` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\ios-app-intents\SKILL.md` |
| `ios-debugger-agent` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\ios-debugger-agent\SKILL.md` |
| `ios-ettrace-performance` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\ios-ettrace-performance\SKILL.md` |
| `ios-memgraph-leaks` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\ios-memgraph-leaks\SKILL.md` |
| `ios-simulator-browser` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\ios-simulator-browser\SKILL.md` |
| `swiftui-liquid-glass` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\swiftui-liquid-glass\SKILL.md` |
| `swiftui-performance-audit` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\swiftui-performance-audit\SKILL.md` |
| `swiftui-ui-patterns` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\swiftui-ui-patterns\SKILL.md` |
| `swiftui-view-refactor` | `C:\Users\ngoho\.codex\.tmp\plugins\plugins\build-ios-apps\skills\swiftui-view-refactor\SKILL.md` |

These19 skill files are readable by absolute path from the host, outside this checkout, in temporary storage that may disappear. `.codex-plugin` packaging and some tool/Simulator workflows are Codex-specific; native SwiftUI/Xcode/Simulator instructions are not directly applicable to this Windows React web app. Generic Markdown principles may be manually read, but tools/hooks/runtime availability in Antigravity is not established. None is a required new dependency or installation step for the desktop task.

## 5. Critical preservation rules

1. Preserve the whole dirty tree. No commit/push/merge/branch switch/stash/reset/revert/clean. Old AGENTS checkpoint/commit guidance does not override the user's explicit restrictions. Existing non-Planner edits remain untouched.
2. Preserve `PoiMap`, `ItineraryRouteMap`, provider/tile/attribution contracts, real normalized POIs, route cache/abort guards and wrapper state. Do not replace the Map engine, invent coordinates or silently drop activities to make counts agree.
3. Preserve Ideas vs schedule semantics, canonical IDs, favorites, reasons, add/remove/time/day/date/guest editing, saved trips and local recovery. Move secondary actions behind clear disclosure rather than deleting them.
4. Preserve parent day/trip/account scope, hydration ordering, loaded-trip/persist guards, flush/conflict/revision handling and accepted-AI scoping. Never rebuild a saved plan from an empty loading render.
5. Keep Map mounted across auxiliary panes, with visibility/nonzero-size checks, one camera owner, isolation/overlay stacking and return-to-context. Do not certify hidden/transient bounds as visible fit.
6. Preserve Calendar minute/duration accuracy, overlap lanes, keyboard/details/delete, internal scrolling/sticky alignment and contextual Map/scroll state.
7. Preserve exact-leg local choice → review → acknowledged save, supported options and stale warnings. Guest Save stays honestly gated. No fictional motorcycle/bus/walk persistence or mixed-mode totals.
8. Preserve pacing, scheduling preview/confirmation/undo, route optimization and warnings. A proposed change must not silently replace a user's schedule.
9. Keep budget, CO₂/green analysis, accommodation context, advisories, packing, PDF/ICS/print/share and AI available. Preserve limitations/error states instead of removing them to look cleaner.
10. Restrict next work to the user's desktop Planner brief. No automatic redesign of Landing/Explore/Home/Admin/auth/backend, component-library installation or skill installation is authorized by this document.

## 6. Desktop issues: confirmed facts versus suspected causes

| Concern | Current confirmed status | Hypothesis / design boundary |
|---|---|---|
| Incorrectly framed Map | User's original All screenshot showed an empty street despite ten coordinates. Task6's controlled sample showed13/13 and returned correctly from day/AI. Original failure **not reproduced** there. | Competing camera/resize owners were confirmed and mitigated, not proven the sole original cause. Origin/account/async data/visibility and historical lifecycle still require reproduction. |
| Tile color/seams | **OPEN P1:** artificial edge/grid differences remain in some settled, loaded Maps; same-style/opaque/unfiltered resources observed. | Native exported assets lacked the same grid, but may be fresh responses. Blend, fractional origin, transitions/layer rasterization investigated; normal-blend/integer-width/`will-change` experiments failed and were removed. Final cause unresolved. No colored concealment or cure claim. |
| Crowded markers | City counts, closer groups,36px POIs, selected name/category/price and edge-aware labels implemented; broad-city drill-down browser-tested. | Dense groups/long labels and legacy route-pin differences still need whole-page craft review. Do not describe historical overlapping price pills as unchanged or remove accessible identity/details. |
| Day navigation proportions | Historical full-width/oversized row now content-width, **36px desktop**, secondary Add. Twelve-day internal scroll/jump works. | Relationship to modes/chapter/Map remains a desktop design judgment; preserve title editing, summaries and management. |
| Detailed layout balance | Current constrained41% Map pane plus list/connector rhythm can still feel unbalanced; visual acceptance remains limited. | Ratio, whitespace and list/photo hierarchy are valid review areas. Do not force a POI column count or change route semantics to align numbers. |
| Oversized Calendar | Historical77px/72px is superseded by **61px header /64px hour /21px dates** and proportional events. Standard17-event schedule passed bounded readability. | Density/coherence can be reconsidered from current renders.15-minute target is confirmed too small for comfortable touch; don't fix with inaccurate duration or adjacent-event occlusion. |
| Cross-tab inconsistency | Shared identity/modes/accent/surfaces/utilities exist; improvements are not user-accepted. Maps legitimately show different content. | Card geometry, toolbar proportions and density still need side-by-side desktop review, not a decorative skin or oversized iOS imitation. |
| Other limits | Mobile metadata crowding, Guest warnings/leave friction, rounding and catalogue issues remain recorded. | Desktop work must not regress narrow layouts or expand into unrelated functional work. |

Latest authority: [Task6 acceptance matrix/screenshots](PLANNER_TASK6_VISUAL_ACCEPTANCE.md). Map-bearing screens remain **FAIL for whole-screen visual acceptance** while tile artifacts are open even when scope/controls pass. Empty logs/compilation do not establish visual approval or universal reliability.

## 7. Recommended Antigravity entry point

Read in this exact order before changing presentation:

1. This handoff, current Git snapshot and the user's **next desktop brief**. This handoff itself does not initiate a redesign.
2. `AGENTS.md`, relevant Planner scope in `PRD.md`, `docs/UI_UX_MASTER_SPEC.md`; current explicit user restrictions override old checkpoint/commit workflow text.
3. `.agents/skills/greentrip-ui-auditor/SKILL.md`.
4. `docs/ui-audit/PLANNER_TASK6_VISUAL_ACCEPTANCE.md`, its actual desktop images, then four-size evidence/open issues.
5. `PLANNER_TASK5_FUNCTIONAL_AND_DEMO_READINESS.md`, `PLANNER_TASK4_UX_AND_DEMO_VERIFICATION.md`, `PLANNER_TRANSPORT_FUNCTIONAL_AUDIT.md` in `docs/ui-audit/`.
6. `PLANNER_DESIGN_SYSTEM_AND_CHANGELOG.md`, `PLANNER_LAYOUT_REFINEMENT_NOTES.md`, `PLANNER_UX_AUDIT.md`; `CODEX_HANDOFF.md` only as historical Tasks1–2.5 context.
7. Project-local Apple reference SKILL files in §4 and relevant available desktop layout/typography/accessibility/split-view pages. Read before citing. No installation/Glisse adoption implied. Temporary outside-host catalog skills are inventory, not prerequisites.
8. `frontend/src/App.tsx` → `pages/ExplorePage.tsx` → `TripHeader.tsx` → `PlannerModeNavigation.tsx` → `plannerVisual.css`.
9. `TripItineraryView.tsx` → `PlannerTripPanel.tsx` / `RecommendationPoiCard.tsx` / `tripIdeaSelection.ts` → `TripCalendarView.tsx` / `calendarPresentation.ts`.
10. `ItineraryMapPanel.tsx` → `PlannerMapControls.tsx` / `plannerMapScope.ts` → existing `PoiMap.tsx` / `ItineraryRouteMap.tsx`; understand lifecycle/visibility/async guards before wrapper geometry changes.
11. `TransportSegmentRow.tsx` → `TransportOptionsPanel.tsx` / `transportContext.ts` → `services/transport.ts` / `services/tripWorkspace.ts`; then itinerary service, Copilot guards/service, exports/checklist and focused tests. Consult `ARCHITECTURE.md` / `API_SPEC.md` before later architecture/API work.

Concise dependency/state map:

```mermaid
flowchart TD
  A[App /planner] --> B[ExplorePage: trip, account, mode, selected day]
  B --> C[TripItineraryView: Suggestions + Detailed editor]
  B --> D[TripCalendarView: hydrated timeline + contextual Map]
  B --> E[TripOverviewView: scoped Copilot proposals]
  E -->|accepted update| C
  C --> F[TripHeader + mode navigation + notifications]
  D --> F
  C --> G[Ideas panel, cards and editing dialogs]
  C --> H[ItineraryMapPanel: scope, visibility, Points or Route]
  H --> I[PoiMap: Leaflet and Google POI tiles/markers]
  H --> J[ItineraryRouteMap: requests, cache, route guards]
  D --> I
  I --> K[PlannerMapControls and plannerMapScope]
  J --> K
  C --> L[TransportWorkspaceProvider]
  L --> M[Connector dialog and advanced comparison]
  L --> N[Transport service and tripWorkspace guards]
  C --> O[itineraryService: load, save, align, hydrate, schedule]
  D --> O
  O --> P[Guest/account drafts and backend API]
  N --> P
```

Start future visual inspection with unchanged five-day **Đà Nẵng - Huế Trọn Vẹn**,12–16December/two guests:17activities/13unique geocoded scheduled POIs. Named Task5 twelve-day and Task6 five-day test drafts exist only in the verified Guest origin, not source fixtures. Task6's draft now has two overlap activities; its genuine-empty screenshots record its earlier state. Never clear storage/delete/rebuild original trips for prettier screenshots.

Next desktop work should compare Suggestions, Detailed, Calendar, shared overlays and **settled** Maps as one product at1536×864/1280×800, with regression inspection at768×1024/390×844. Preserve evidence boundaries and record FAILs honestly. No desktop redesign, design-system modification or additional implementation was generated by this handoff.

Preparation verification: SHA-256 aggregation of **1,126 existing tracked/non-ignored untracked files**, excluding this new document, was identical before and after writing. All local report links and all24 listed absolute SKILL.md paths resolved. Branch/HEAD and the33 modified tracked paths remained unchanged. Only this handoff document was created.
