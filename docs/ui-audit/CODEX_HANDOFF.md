# GreenTrip Planner — Handoff for Codex

**Workspace:** `D:\ĐỒ ÁN\repo-develop`  
**Generated:** 2026-12-05

---

## 1. Git State (Branch, HEAD, Uncommitted Changes)

- **Branch:** `develop` (tracking `origin/develop`)
- **HEAD:** `cd71e3a` — `Merge branch 'main' into develop`
- **Working Tree:** Dirty (uncommitted; nothing committed, stashed, merged, or pushed)
  - **25 modified tracked files** (`2,891 insertions(+), 2,095 deletions(-)`), spanning earlier UI migration + overlay fixes + Tasks 1, 2, and 2.5.
  - **3 untracked paths:**
    - `.agents/skills/greentrip-ui-auditor/SKILL.md`
    - `docs/ui-audit/PLANNER_UX_AUDIT.md` (and this `docs/ui-audit/CODEX_HANDOFF.md`)
    - `frontend/src/components/planner/TripNotificationsButton.tsx`

---

## 2. Completed Planner Tasks (Verified PASS)

| Task | Scope | Status & Key Outcomes |
|---|---|---|
| **Task 1 (P0)** | State & Data Integrity (`ISSUE-01`, `ISSUE-02`) | **DONE & VERIFIED.** Kept `<ItineraryMapPanel>` mounted via CSS `hidden` across AI/Transport transitions + forwarded `isVisible` to `ItineraryRouteMap` (`invalidateSize()` + `handleRecenterMap()`). Aligned `TripCalendarView` to `TripItineraryView`'s exact itinerary hydration pipeline, removed `ideaPois.slice(0, 10)` Map fallback, and added 2 unit regression tests (`177/177 PASS`). |
| **Task 2 (P1)** | Unified Planner UX & 4-Viewport Responsiveness (`ISSUE-03`–`ISSUE-07`) | **DONE & VERIFIED.** Eliminated Map pill collisions (`< xl` compact `< Ngày N > [↗]`, bottom-left `km · phút · CO₂` chip). Restored `Trợ lý AI`, `⋯` Trip Menu, `Gợi ý địa điểm (N)` badge, and shared `plannerSelectedDay` across all 3 Planner modes (`Gợi ý địa điểm`, `Kế hoạch chi tiết`, `Lịch`). Shifted split-screen breakpoint to `lg:` (`1024px`), raised mobile touch targets to `40–44px`, and added scroll-to-top on tab/day switches. |
| **Task 2.5 (P1)** | Trip/Ideas Semantics & Map Geographic Context | **DONE & VERIFIED.** Renamed visible header control from `Trip N` to **`Ý tưởng`** + badge, converted `PlannerTripPanel` to single-purpose **`Ý tưởng đã chọn`** (removed redundant `Lịch theo ngày` tab, added `Đã có trong lịch` / `Chưa xếp lịch` per row, context-aware CTA `Xếp X ý tưởng vào lịch trình`), and preserved Map viewport on panel open/close. Fixed `Tất cả ngày` framing (Đà Nẵng + Huế via `fitAllPois`), Calendar Day 3 (Huế) `MapAutoFitter` `prevKeyRef` race + centroid `initialCenter`, and `ItineraryRouteMap` `RouteAutoFitter` `invalidateSize`-before-`fitBounds` + finite polyline filter + `liveStops` fallback (0 console errors). |

---

## 3. Task 3 (Final Visual Polish) Status

- **Not started.** Zero Task 3 visual redesign or polish changes have been implemented.
- Deferred Task 3 items documented in `docs/ui-audit/PLANNER_UX_AUDIT.md`:
  - `ISSUE-08`: Minor `2 g` CO₂ rounding drift between Day header and Map pill (e.g., `259 g` vs `257 g` on Day 3).
  - `ISSUE-09`: `Gợi ý địa điểm` 2-col balanced grid (avoiding orphan card for `top_k: 10`) and stripping trailing postal code `550000` in addresses.
  - `ISSUE-10`: Final Apple-like visual polish (surface restraint, spacing rhythm, `⋯` menu background opacity).

---

## 4. All Modified & Untracked Files

### Modified Tracked Files (25)
- **Planner core (Tasks 1, 2, 2.5 & prior overlay fixes):**
  - `frontend/src/components/planner/TripItineraryView.tsx`
  - `frontend/src/components/planner/TripCalendarView.tsx`
  - `frontend/src/components/planner/TripHeader.tsx`
  - `frontend/src/components/planner/PlannerTripPanel.tsx`
  - `frontend/src/components/planner/ItineraryMapPanel.tsx`
  - `frontend/src/components/planner/ItineraryRouteMap.tsx`
  - `frontend/src/components/poi/PoiMap.tsx`
  - `frontend/src/pages/ExplorePage.tsx`
  - `frontend/tests/planner-sync-logic.test.mjs`
- **Earlier UI migration / declutter work in same working tree (prior to Task 1):**
  - `frontend/src/components/planner/AccommodationRecommendationsPanel.tsx`
  - `frontend/src/components/planner/AiStreamingShell.tsx`
  - `frontend/src/components/planner/CentralVietnamAdvisoryBanner.tsx`
  - `frontend/src/components/planner/CreateTripCopilotModal.tsx`
  - `frontend/src/components/planner/IdeationChatView.tsx`
  - `frontend/src/components/planner/ItineraryCarbonBudgetPanel.tsx`
  - `frontend/src/components/planner/PlannerOutlineRail.tsx`
  - `frontend/src/components/planner/RecommendationPoiCard.tsx`
  - `frontend/src/components/planner/TransportOptionsPanel.tsx`
  - `frontend/src/components/planner/TripOverviewView.tsx`
  - `frontend/src/components/poi/ExplanationModal.tsx`
  - `frontend/src/components/poi/PoiDetailSection.tsx`
  - `frontend/src/components/explore/ExplorePoiCard.tsx`
  - `frontend/src/components/home/HomeDashboardView.tsx`
  - `frontend/src/pages/AdminDashboardPage.tsx`
- **Dev script:**
  - `start-dev.ps1`

### Untracked Files
- `.agents/skills/greentrip-ui-auditor/SKILL.md`
- `docs/ui-audit/PLANNER_UX_AUDIT.md`
- `docs/ui-audit/CODEX_HANDOFF.md`
- `frontend/src/components/planner/TripNotificationsButton.tsx`

### Unfinished Work
- None for Tasks 1, 2, and 2.5 (all automated checks and live browser checks pass).
- Only **Task 3** remains unstarted.

---

## 5. Current Planner Architecture & Map Preservation Constraints

### Shared Architecture
- **Entry & Mode Switcher:** `ExplorePage.tsx` owns shared `plannerSelectedDay`, `activeTrip`, and routes between the 3 Planner modes:
  - `Gợi ý địa điểm` & `Kế hoạch chi tiết` → `TripItineraryView.tsx`
  - `Lịch` → `TripCalendarView.tsx`
- **Shared Chrome:** `TripHeader.tsx` (compact title, location/date/guest pills, `Trợ lý AI`, `TripNotificationsButton`, `⋯` Trip Menu).
- **Split-Screen Geometry:** Activates at `lg:` (`1024px+`). Left workspace (`flex-1`, `mainScrollRef`) + right panel (`lg:w-[41%]`, `isolate z-0`). Below `lg:`, switches to 3-tab mobile/tablet bar (`Lịch trình | Bản đồ | Di chuyển`).
- **Overlay Stacking:** Drawers/modals (`Tùy chỉnh`, `Hành trang xanh`, `Chi tiết địa điểm`) sit above the Map (`z-50` vs Map container `isolate z-0`).
- **Right-Side Panel Preservation:** In `TripItineraryView.tsx`, `<ItineraryMapPanel>` stays mounted via CSS `hidden` when `Trợ lý AI`, `Di chuyển`, or `PlannerTripPanel` (`Ý tưởng đã chọn`) is open, preventing Leaflet unmount/remount loss.

### Map Preservation Constraints (DO NOT BREAK)
1. **Keep the `repo-develop` Leaflet/Google-tiles Map engine intact** (`PoiMap.tsx`, `ItineraryRouteMap.tsx`, `ItineraryMapPanel.tsx`), including existing providers, routing APIs, and marker logic.
2. **Preserve `fitAllPois` default (`false`)** in `PoiMap.tsx` so Explore page behavior is untouched while Planner passes `fitAllPois={true}`.
3. **Preserve `duration: 0.75`** in `PoiMap.tsx`'s `MapAutoFitter` `flyToBounds` (asserted by `tests/map-green-interaction.test.mjs:73`).
4. **Preserve `aria-label={`Trip, ${ideaPois.length} địa điểm đã chọn`}`** and `setIdeasRightPanelMode((current) => current === 'trip' ? 'map' : 'trip')` in `TripItineraryView.tsx` (asserted by `tests/planner-sync-logic.test.mjs`).
5. **Do not modify `backend/` or Landing Page** during Planner Task 3 work.

---

## 6. Known Bugs, Limitations & Regression Risks

- **Known minor UX/data items (Task 3 scope):**
  - `ISSUE-08`: `2 g` CO₂ rounding drift on Day 3 (`259 g` in Day header vs `257 g` in Map pill).
  - `ISSUE-09`: `Gợi ý địa điểm` grid leaves 1 orphan card at 10 items; addresses show trailing `550000`.
  - `ISSUE-10`: Visual polish & `⋯` dropdown background opacity.
  - Day 3 Stop 1 (`Tàu di sản`) in the sample itinerary has no coordinates (`3/4 điểm có tọa độ` is accurately displayed on Calendar Map).
- **A11y minor note:** The `Ý tưởng` button's `aria-label` still begins with `"Trip, ..."` solely to satisfy `tests/planner-sync-logic.test.mjs:197`; update the test alongside the `aria-label` if renaming it in Task 3.
- **Unverified in live browser (Guest mode only):** Authenticated `/my-trips` save/conflict sync, live LLM streaming proposal apply, and live 10–20 day trips (covered by unit tests, not live authenticated browser clicks).
- **Regression risks to watch in Task 3:**
  - Never conditionally unmount `<ItineraryMapPanel>` when toggling overlays/panels (re-triggers `ISSUE-01`).
  - Never add `z-index` on Map ancestors above `z-40` or remove `isolate z-0` on the right map column (breaks `Tùy chỉnh` drawer layering).
  - Never set `prevKeyRef.current` before `fitBounds` actually executes in `MapAutoFitter` (breaks Calendar Day 3 Huế framing).

---

## 7. Available UI Audit Skill, Reports & Test Commands

- **Reusable Project Skill:** `.agents/skills/greentrip-ui-auditor/SKILL.md`
- **Evidence-Based Audit & Verification Log:** `docs/ui-audit/PLANNER_UX_AUDIT.md`
- **Verification Commands (run in `D:\ĐỒ ÁN\repo-develop\frontend`):**
  ```powershell
  npm --prefix "D:\ĐỒ ÁN\repo-develop\frontend" run typecheck   # PASS (0 errors)
  npm --prefix "D:\ĐỒ ÁN\repo-develop\frontend" run test:unit   # PASS (177/177)
  npm --prefix "D:\ĐỒ ÁN\repo-develop\frontend" run build       # PASS
  ```

---

## 8. Frontend Dev Server Configuration & Running Processes

- **Launcher script:** `D:\ĐỒ ÁN\repo-develop\start-dev.ps1` (also invoked via `D:\ĐỒ ÁN\Chay_GreenTrip_Dev.bat`).
- **Ports & Proxy:**
  - **Backend (FastAPI / Uvicorn):** `http://localhost:8000` (`app.main:app --app-dir backend --reload --host 0.0.0.0 --port 8000`).
  - **Frontend (Vite):** `http://localhost:5175` (`--port 5175 --strictPort`, avoiding port `5173` conflict with another local project).
  - **Vite Proxy (`frontend/vite.config.ts`):** Proxies `/api` → `VITE_BACKEND_TARGET` (default `http://localhost:8000`) with `/api` prefix stripped.
- **Currently Running Processes (host-observed during Task 2.5 live browser QA):**
  - Both Backend (`:8000`) and Frontend (`:5175`, opened at `http://localhost:5175/planner`) are live and serving requests on the host machine (sandboxed shell commands cannot enumerate host TCP sockets, but the host browser verified live responses on `http://localhost:5175`).
