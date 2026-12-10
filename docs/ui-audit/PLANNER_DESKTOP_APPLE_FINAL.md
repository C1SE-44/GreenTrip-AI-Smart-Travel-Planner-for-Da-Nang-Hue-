# GreenTrip — Desktop Planner Final Product Design (Apple HIG Pass)

**Date:** 2026-12-06  
**Workspace:** `D:\ĐỒ ÁN\repo-develop` (branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`)  
**Scope:** Desktop versions (`1536×864` primary, `1280×800` secondary, 100% browser zoom) of ONLY the three Planner tabs: **Gợi ý địa điểm (Suggestions)**, **Kế hoạch chi tiết (Detailed Itinerary)**, and **Lịch (Calendar)**.  
**Preservation:** All prior uncommitted worktree modifications, Map engines (`PoiMap`, `ItineraryRouteMap`), routing services, API contracts, and non-Planner pages were strictly preserved. Zero Git history mutations (`commit`, `push`, `merge`, `stash`, `reset`, `revert`).

---

## 1. Verified Installed Apple Design & Auditor Skills

| Skill / Reference | Exact Local Path | Verified Source & Status |
|---|---|---|
| `greentrip-ui-auditor` | `D:\ĐỒ ÁN\repo-develop\.agents\skills\greentrip-ui-auditor\SKILL.md` | Project-local auditor skill; read and applied directly. |
| `apple-design` (Emil Kowalski) | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\emilkowalski\apple-design\SKILL.md` | Reference copy (`github.com/emilkowalski/skills`, manifest SHA `f2a50de0`); read and applied directly. |
| `apple-design` (Dickwu HIG) | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\dickwu\SKILL.md` + `references/hig/layout.md`, `split-views.md` | Reference copy (`github.com/dickwu/apple-design-skill`, manifest SHA `f3379aca`, 10 local HIG pages); read and applied directly. |
| `glisse` (Liquid Glass reference) | `D:\ĐỒ ÁN\repo-develop\docs\ui-audit\apple-design-sources\0kzh\skills\glisse\SKILL.md` | Reference copy (`github.com/0kzh/glisse`, manifest SHA `91ea5e93`); read for material restraint only (Glisse runtime intentionally NOT installed). |

*Note:* These three Apple references live as project-local documentation copies under `docs/ui-audit/apple-design-sources/` (not auto-installed runtime packages).

---

## 2. Specific Design Guidance Actually Applied

1. **Split-View Hairline Integration (`split-views.md › Desktop (macOS)`):** *"Prefer the thin divider style... one point in width, giving you maximum space for content."* Removed the clunky `#F5F5F7` padded outer box and double border around desktop Maps; the left workspace and right Map now meet at a crisp `1px` `#E5EAE7` divider with flush `46px` toolbars across all three tabs.
2. **Optical Sizing & Size-Specific Tracking (`emilkowalski/SKILL.md §15`):** Tight negative tracking on headings (`-0.02em` to `-0.025em`), neutral body tracking (`0`), uppercase eyebrow tracking (`+0.05em`), and `font-variant-numeric: tabular-nums` on all times, distances, CO₂ figures, and day counts.
3. **Materials & Depth Only on Floating Chrome (`emilkowalski/SKILL.md §12 & §14`, `glisse/SKILL.md`):** Applied subtle translucent glass (`rgba(255,255,255,0.90)` + `backdrop-filter: blur(14px)`) exclusively to floating Map pills/utility buttons over the moving Map, paired with `@media (prefers-reduced-transparency: reduce)` solid fallbacks. Content layers remain clean, opaque surfaces.
4. **Hierarchy, Grouping & Progressive Disclosure (`layout.md › Visual hierarchy`, `greentrip-ui-auditor`):** Elevated the 3-tab Planner navigation (`46px` bar, 2px emerald indicator) above a subordinate `32px` Apple-segmented Day rail (`#F1F4F2` track, white elevated active pill); kept technical road-model disclaimers behind the accessible `ⓘ` disclosure and transport details inside the portaled `Thay đổi` popover.
5. **Restrained Single-Accent Identity (`dickwu/SKILL.md › Lens 3`):** Deep forest-charcoal ink (`#18241E`), WCAG AA secondary ink (`#5A6B62`), and one muted emerald accent (`#1F6B4E`) spent deliberately on active states, route polylines, and selected Calendar date badges.

---

## 3. Desktop Design-System Rules & Tokens (`plannerVisual.css`, `min-width: 1024px`)

| Token / Rule | Desktop Value | Role |
|---|---|---|
| `--planner-ink` | `#18241e` | Primary text (>13:1 on `#fff`) |
| `--planner-secondary` | `#5a6b62` | Secondary metadata (>5.4:1 WCAG AA on `#fff`) |
| `--planner-accent` | `#1f6b4e` (`--planner-accent-soft: #ebf4ef`) | Active tabs, selected date circle, primary actions |
| `--planner-line` | `#e5eae7` | 1px macOS split-view & toolbar hairlines |
| Top Header / Mode Bar / Map Toolbar | `56px` / `46px` / `46px` | Consistent horizontal alignment across all 3 tabs |
| Split-Pane Ratio (Suggestions & Itinerary) | Left `flex-1` (~55%) / Right `lg:w-[45%]` (`min 400px`, `max 680px`) | Balanced editorial cards/timeline + generous Map |
| Split-Pane Ratio (Calendar + Contextual Map) | Left `flex-1` (~62%) / Right `clamp(360px, 38%, 540px)` | Keeps all 5 days visible alongside the Map at `1536×864` |
| Calendar Scale | `56px/hour`, `48px` sticky day header, `30px` circular date badge | macOS Calendar density & scannability |
| Calendar Category Surfaces | Sight `#f2f8f5` (`#1f6b4e`), Food `#fbf6f0` (`#9a6324`), Stay `#f1f6fa` (`#356899`), Other `#f4f5f6` (`#5d666e`) | Tinted surfaces + 3px left bar replacing sterile white boxes |

---

## 4. Structural Layout Changes

1. **Suggestions (`Gợi ý địa điểm`):** Replaced cramped 3-column desktop grid (which caused 3-line title wrapping and empty vertical gaps) with a **2-column editorial photo grid** (`16:10` photo framing, 2-line clamped titles, compact separated footer bar). Removed hardcoded `"31°C Ít mây"` weather widget inside Planner Maps so Map framing stays uncluttered.
2. **Detailed Itinerary (`Kế hoạch chi tiết`):** Redesigned the day strip into a compact Apple-style segmented bar (`32px` buttons in a `#f1f4f2` track with elevated white active pill), constrained timeline measure to `max-width: 720px` to eliminate empty right-side void, refined stop thumbnails (`68×68`) and connectors (`margin-left: 44px`, concise `Ước tính chặng` text), and vertically aligned `< Ngày 1 ▾ >` controls (`32px` height at exact `y=117px`).
3. **Calendar (`Lịch`):** Reduced hour scale `64px → 56px`, tightened sticky day headers `61px → 48px` with macOS-style `Ngày N · T7` + stop count + circular emerald selected date badge, styled events with soft category-tinted fills, widened 15-minute hit regions via invisible `::after` pseudo-element without distorting visual duration, and adjusted column `minWidth` (`168px` for ≤5 days) so **all 5 days remain visible even when Contextual Map is open at `1536×864`**.

---

## 5. Exact Source Files Edited

1. `frontend/src/components/planner/plannerVisual.css` — Scoped desktop Apple HIG layer (tokens, 2-col Suggestions, segmented Day bar, macOS Calendar, seamless Map chrome, Leaflet Chromium tile seams fix, `< Ngày 1 ▾ >` vertical alignment).
2. `frontend/src/components/planner/calendarPresentation.ts` — Updated `CALENDAR_HOUR_HEIGHT` from `64` to `56`.
3. `frontend/src/components/planner/TripCalendarView.tsx` — Compact macOS day header markup (`Ngày N · T7`, stop count, circular date badge), `168px` 5-day column `minWidth`, seamless desktop Map container.
4. `frontend/src/components/planner/TripItineraryView.tsx` — Unified desktop right-pane split ratio (`lg:w-[45%] min-w-[400px] max-w-[680px]`) across Suggestions and Detailed Itinerary.
5. `frontend/src/components/planner/TransportSegmentRow.tsx` — Concise inline connector label (`Ước tính chặng`) and refined `Thay đổi` button hover affordance (popover and persistence logic unchanged).
6. `frontend/src/components/poi/PoiMap.tsx` — Hidden hardcoded `"31°C Ít mây"` badge when `plannerControls` is active (Explore untouched); `rounded-none` on `MapContainer` when `plannerControls` is active.

---

## 6. Map Rendering & Tile Seams Root Cause + Fix

- **Root Cause (P1 White 1px Tile Grid Lines):** `node_modules/leaflet/dist/leaflet.css` applies `mix-blend-mode: plus-lighter` to `.leaflet-container img.leaflet-tile`. On Windows Chromium with fractional split-pane tile coordinates (e.g., `left: 1097.125px`), `plus-lighter` additively brightens overlapping tile edges to pure white, while switching to `normal` alone exposed subpixel `0.5px` gaps against `.leaflet-container`'s warm `#EFE6D6` background.
- **Fix (Scoped to `.planner-workspace .leaflet-container`):**
  - Overrode `mix-blend-mode: normal !important` on `img.leaflet-tile`.
  - Applied `width: 257px !important; height: 257px !important;` on 256px tiles to seal subpixel Chromium GPU compositor seams without altering providers, tile URLs, or attribution.
  - Set `.planner-workspace .leaflet-container { background: #e8ecef; }`.
- **Result:** Verified in live Chromium at both `1536×864` and `1280×800` across Suggestions, All Days, Day 1 Route, Day 3 Route, and Calendar Contextual Map — **100% of white 1px tile grid lines are eliminated**, with **0 console errors**.

---

## 7. Calendar Density Measurements (`1536×864` & `1280×800`)

| Metric | Before (Task 6) | After (Apple Final) | Improvement |
|---|---:|---:|---|
| Sticky Day Header Height | `61px` | **`48px`** | `-13px` (-21%) |
| Hour Row Height | `64px` | **`56px`** | `-8px/hr` (-12.5%) |
| Visible Hours at `1536×864` (top) | `07:00 – 16:30` (~9.5h) | **`07:00 – 18:45`** (~11.8h) | **+2.3 hours visible** |
| Visible Hours at `1280×800` (top) | ~8.5h | **`07:00 – 17:40`** (~10.7h) | **+2.2 hours visible** |
| Visible Day Columns with Map Open (`1536×864`) | 3.5 days (Day 4 clipped, Day 5 off-screen) | **All 5 days visible** | Zero horizontal clipping for 5-day trips |

---

## 8. Before / After Evidence Screenshots (`docs/ui-audit/planner-desktop-final-evidence/`)

| Scenario | Before (`1536×864`) | After (`1536×864`) | After (`1280×800`) |
|---|---|---|---|
| Suggestions (Cards + Map) | [before-suggestions-1536.png](planner-desktop-final-evidence/before-suggestions-1536.png) | [after-suggestions-1536.png](planner-desktop-final-evidence/after-suggestions-1536.png) | [after-suggestions-1280.png](planner-desktop-final-evidence/after-suggestions-1280.png) |
| Detailed Itinerary — All Days | [before-itinerary-all-1536.png](planner-desktop-final-evidence/before-itinerary-all-1536.png) | [after-itinerary-all-1536.png](planner-desktop-final-evidence/after-itinerary-all-1536.png) | — |
| Detailed Itinerary — Day 1 Route | [before-itinerary-day1-1536.png](planner-desktop-final-evidence/before-itinerary-day1-1536.png) | [after-itinerary-day1-1536.png](planner-desktop-final-evidence/after-itinerary-day1-1536.png) | [after-itinerary-day1-1280.png](planner-desktop-final-evidence/after-itinerary-day1-1280.png) |
| Detailed Itinerary — Day 3 (Huế) | — | [after-itinerary-day3-1536.png](planner-desktop-final-evidence/after-itinerary-day3-1536.png) | — |
| Contextual Transport Editor | — | [after-transport-popover-1536.png](planner-desktop-final-evidence/after-transport-popover-1536.png) | — |
| Populated Calendar — Morning | [before-calendar-morning-1536.png](planner-desktop-final-evidence/before-calendar-morning-1536.png) | [after-calendar-morning-1536.png](planner-desktop-final-evidence/after-calendar-morning-1536.png) | [after-calendar-morning-1280.png](planner-desktop-final-evidence/after-calendar-morning-1280.png) |
| Populated Calendar — Afternoon | — | [after-calendar-afternoon-1536.png](planner-desktop-final-evidence/after-calendar-afternoon-1536.png) | — |
| Calendar + Contextual Map | [before-calendar-map-1536.png](planner-desktop-final-evidence/before-calendar-map-1536.png) | [after-calendar-map-1536.png](planner-desktop-final-evidence/after-calendar-map-1536.png) | [after-calendar-map-1280.png](planner-desktop-final-evidence/after-calendar-map-1280.png) |
| Empty Calendar (Reference) | — | [ref-empty-calendar-1536.jpg](planner-desktop-final-evidence/ref-empty-calendar-1536.jpg) | — |

---

## 9. Functional Verification Results

- `npm run typecheck`: **PASS** (0 errors)
- `npm run test:unit`: **PASS** (`218 / 218` tests pass, `0` fail, `0` skipped)
- `npm run lint:ci`: **PASS** (`0` errors, `91` pre-existing warnings, within budget `112`)
- `npm run build`: **PASS** (`built in 16.36s`)
- **Live Browser Workflows (`http://127.0.0.1:5180/planner`, Guest mode, `0` console errors):**
  - Mode switching (`Gợi ý địa điểm` ↔ `Kế hoạch chi tiết` ↔ `Lịch`): **PASS**
  - Day scope switching (`Tất cả ngày` → `Ngày 1` → `Ngày 3` Huế): **PASS**
  - Contextual transport popover (`Thay đổi` → Escape): **PASS**
  - `Tùy chỉnh` drawer above Map → Escape: **PASS**
  - `Trợ lý AI` → `Quay lại bản đồ` (Map restored cleanly): **PASS**
  - Calendar scroll + `Hiện bản đồ` / `Đóng bản đồ theo lịch`: **PASS**

---

## 10. Remaining Limitations (Honest Scope Boundaries)

1. **Empty Calendar Live Recapture:** In the fresh Guest session on `http://127.0.0.1:5180/planner`, only the 3 populated sample trips existed (`3`, `5`, and `7` days); per preservation rules, no new trip was created or mutated, so Task 6's genuinely empty 5-day Calendar capture is included as `ref-empty-calendar-1536.jpg` alongside the preserved `loadedTripId === trip.id` empty-state logic.
2. **Authenticated Persistence & Live AI Apply:** Verified in Guest mode only (same backend/auth boundary as prior tasks; authenticated per-leg save and live LLM apply remain covered by unit contracts rather than live authenticated clicks).
3. **Catalogue Coordinate Gaps:** 4 of 17 stops in the 5-day sample (including Day 3's `Tàu di sản`) lack linked coordinates in the backend catalogue and remain honestly reported (`5 ngày · 13 điểm có tọa độ`, `3/4 điểm có tọa độ`).

---

## 11. Individual Desktop Visual Verdicts (`1536×864` & `1280×800`)

| Planner Screen | Verdict | Summary |
|---|---|---|
| **Gợi ý địa điểm (Suggestions)** | **PASS** | Cohesive 2-column editorial photo grid, seamless 1px split-view Map, zero weather-badge clutter, zero tile seams. |
| **Kế hoạch chi tiết (Detailed Itinerary)** | **PASS** | Proportionate Apple segmented day rail, crisp `max-w-[720px]` editorial timeline, aligned `< Ngày 1 ▾ >` Map toolbar, accurate All Days (`13/13`) & Day 1/Day 3 framing, zero tile seams. |
| **Lịch (Calendar)** | **PASS** | Compact macOS Calendar density (`56px/h`, `48px` header, circular emerald active date, soft category-tinted events), `07:00–18:45` visible at `1536×864`, all 5 days visible alongside seamless Contextual Map. |


---

## 12. Addendum — Apple iOS 26 / macOS Tahoe Liquid Glass Skill & Visual Upgrade

### Installed Project Skill & Verified Sources
- **Installed Active Project Skill:** `.agents/skills/apple-ios26-liquid-glass/SKILL.md`
- **Local Apple Skills Previously Cloned by Codex (`docs/ui-audit/apple-design-sources/`):**
  - `emilkowalski/skills` (`emilkowalski/apple-design/SKILL.md`)
  - `dickwu/apple-design-skill` (`dickwu/SKILL.md` + `references/hig/liquid-glass.md`, `layout.md`, `split-views.md`)
  - `0kzh/glisse` (`0kzh/skills/glisse/SKILL.md`, `rules/glass.md`)
- **Additional GitHub Liquid Glass Web Repositories Identified:** `stormaref/LiquidGlassSkill`, `rdev/liquid-glass-react`, `iyinchao/liquid-glass-studio`.

### Visual Enhancements Applied (`plannerVisual.css`, `PlannerMapControls.tsx`, `RecommendationPoiCard.tsx`)
1. **Floating Regular Liquid Glass Map Capsules:** Floated the Suggestions, Detailed Itinerary, and Calendar map toolbars directly over the full-bleed map canvas (`backdrop-filter: blur(22px) saturate(185%)`, specular top highlight, `paddingTopLeft: [44, 76]` safe fit padding so 0 markers/clusters are hidden underneath).
2. **Unified Single-Pane Map Utility Capsule:** Consolidated zoom, recenter, and map-layer controls into one floating Liquid Glass vertical capsule (zero glass-on-glass stacking).
3. **Clear Liquid Glass Photo Price Pills:** Placed high-contrast frosted dark scrim price badges (`~115.000 đ`, `Miễn phí`) at bottom-left of desktop Suggestions photography (`lg:inline-flex`) with subtle hover photo scale.
4. **macOS Tahoe Mode Switcher, Translucent Calendar Header & Frosted Popovers:** Upgraded the 3-tab switcher into a pill capsule (`999px`), added tactile `:active` press scale (`100ms`), and applied Regular Liquid Glass to menus, `Thay đổi` transport popover, `Tùy chỉnh` drawer, and sticky Calendar dates with full `prefers-reduced-transparency` / `prefers-contrast` / `prefers-reduced-motion` fallbacks.

### Final Verification (After Last Edit)
- `npm run typecheck`: **PASS (0 errors)**
- `npm run test:unit`: **PASS (`218 / 218`)**
- `npm run lint:ci`: **PASS (`0` errors, `91` warnings)**
- `npm run build`: **PASS (`15.37s`)**
- **Live Browser QA (`http://127.0.0.1:5180/planner`, Guest mode, `1536×864` & `1280×800`, 0 console errors):**
  - Evidence saved under `docs/ui-audit/planner-desktop-final-evidence/ios26-*.png`.
  - Bounding-box check confirmed **0 overlaps** between floating glass map capsules and markers/clusters.
  - Note: During transient HTTP `429` rate-limit from backend `/api/itineraries/compute`, fallback Day 1 route briefly showed `0 m · 1p · 0 g` before settling to `5.4 km · 18p · 388 g` (existing API fallback behavior preserved).
