# GreenTrip Planner — Independent Product UI/UX Quality Audit

> Latest review: §15 — Task4 revised contextual transport / Map scope (2026-12-05). Earlier sections are historical evidence; the Leaflet rapid-switch issue remains open.


> **Latest status (2026-12-05):** Task 1–2.5 history below is preserved. Task 3 implementation and independent re-check are recorded in §10; do not read the original 5.8/10 baseline as the current verification result.

- **Audit Date:** 2026-12-05
- **Auditor Role:** Independent Principal Product Designer, Senior UX Auditor, Design Systems Architect & Frontend Quality Reviewer (using `.agents/skills/greentrip-ui-auditor/SKILL.md`)
- **Target Build:** `repo-develop` live dev runtime at `http://localhost:5175` (Guest mode, sample trip *"Hành trình Xanh Đà Nẵng - Huế"*, 3 days / 11 stops)
- **Viewports Audited in Live Browser:** Desktop `1536×864`, Laptop `1280×800`, Tablet `768×1024`, Mobile `390×844`
- **Execution Boundary:** **AUDIT ONLY.** Zero application source files, Map engine files, backend files, or tests were modified during this audit.

---

## 1. Executive Summary & Overall Planner UX Score

### Overall Planner UX Score: **5.8 / 10** *(Not yet shippable to first-time users without fixes)*

While the Desktop `1536×864` visual shell of `Kế hoạch chi tiết` has improved markedly (clean 59/41 split, portaled `Tùy chỉnh` drawer that now cleanly stacks above Leaflet, compact 80px stop cards, consolidated `⋯` trip menu), **real interactive testing across all 3 modes and 4 viewports exposed severe state, synchronization, and responsive defects** that break a first-time traveler's trust:

- Closing **`Trợ lý AI`** remounts the Map into a **blank state** (`0 markers, 0 polyline, 0 km/CO₂`) while `Ngày 2` remains selected.
- Switching to **`Lịch` (Calendar)** renders an **empty 0-stop grid**, contradicts the itinerary's 11 timed stops, mislabels 3 unrelated `Trip` ideas as `"3 điểm trên lịch"`, and strips **`Trợ lý AI`** and the **`⋯` Trip menu** from the header.
- **Tablet (`768×1024`)** and **Mobile (`390×844`)** suffer direct pixel collisions between Map top pills (`< Ngày 1 > [↗]` overlaps `Lộ trình`), 6-row stacked mobile chrome, 6-line vertical crowd pills, and sub-44px touch targets.

### 12-Dimension Rubric Scorecard

| Dim | Criterion | Score | Observed Evidence Summary |
|---|---|---:|---|
| **A** | Visual Hierarchy | **7.0 / 10** | Strong on Desktop `Kế hoạch chi tiết` (clear day focus, 2 primary actions). Degrades sharply on Mobile (6 stacked chrome rows) and `Lịch` (empty banner competes with unrelated map). |
| **B** | Information Density | **6.5 / 10** | Desktop itinerary cards are crisp. Tablet/Mobile duplicate header subtitle + 3 parameter chips; `Gợi ý địa điểm` map has overlapping `$` price pills. |
| **C** | Spatial Consistency | **5.5 / 10** | Desktop 59/41 split is clean, but Tablet forces `360px + 340px` side-by-side causing severe truncation; left pane retains scroll offset across tab switches, clipping workspace tabs behind the 60px header. |
| **D** | Component Consistency | **5.5 / 10** | `TripCalendarView` drops header actions (`Trợ lý AI`, `⋯` menu, clickable chips) present in `TripItineraryView`; `Trip` panel CTA says `"Tạo lịch trình ->"` even inside an existing itinerary; `Lịch` empty state references a non-existent `"Sắp xếp thông minh"` button. |
| **E** | Navigation & Wayfinding | **6.0 / 10** | Single-day switching (`Ngày 1/2/3`) and `Chọn ngày ▾` for 6–20 days work well on Desktop, but tab switches clip the tablist behind the header, and Mobile repeats `"Lịch trình"` 3 times in sub-panels. |
| **F** | User Mental Model | **5.0 / 10** | First-time users expect `Lịch` to show their 11 timed stops, expect closing AI to return to their Day 2 route, and expect `9/11` un-geocoded stops not to vanish silently. |
| **G** | Progressive Disclosure | **7.5 / 10** | `Tùy chỉnh` slide-over drawer cleanly separates 3 input groups (`Nhịp độ`, `Di chuyển`, `Ưu tiên chuyến đi`) from collapsed `Phân tích hành trình xanh` output metrics and sits cleanly above the Map (`z-50` portal over `isolate z-0` map). |
| **H** | Cross-Component Coordination | **4.0 / 10** | **Weakest dimension.** Broken AI-close → Map remount, broken Itinerary ↔ Calendar data sync, triple contradictory stop counts (`0` vs `4` vs `3`), transient `2.5 km → 5.4 km` and `3.6 km → 3.0 km` shifts, and `1–2 g` CO₂ rounding drift between list and map. |
| **I** | Feedback & Error Recovery | **5.5 / 10** | `Dời lịch sang ngày mai` 1-click recovery is good, but `net::ERR_ABORTED` route failures leave a silent blank map with zero error state, and un-geocoded stops disappear from leg connectors with no explanation. |
| **J** | Responsive Behavior | **4.0 / 10** | **Failing on Tablet & Mobile.** Direct pixel collision of Map top pills at 768px and 390px; 6 stacked chrome rows on Mobile; protruding bottom nav occludes `Chỉ đường` and Google attribution. |
| **K** | Accessibility (WCAG 2.2 AA) | **6.0 / 10** | Good `Escape` dismissal, `aria-modal="true"`, `aria-pressed`, and focus rings on Desktop. Fails 44×44px mobile touch targets (`⋯` = 36×36px, header AI icon = 39×36px); multiple map markers lack accessible labels. |
| **L** | Visual Craft (Taste Skills) | **7.0 / 10** | Clean Apple-inspired palette (`#F5F5F7` canvas, `#1D1D1F` ink, `#047857` accent) on Desktop. Marred by raw `550000` postal code on Card 1, generic tent fallback image on `Tàu di sản`, translucent `⋯` menu bleed-through, and orphan 10th card on `Gợi ý địa điểm`. |

---

## 2. Screen-by-Screen Scorecards

| Screen / Component | Score | Primary Strengths | Primary Blockers |
|---|---:|---|---|
| **Kế hoạch chi tiết (Desktop 1536 / Laptop 1280)** | **7.2 / 10** | Clean 59/41 split, focused single-day view, compact stop cards, leg time priority | Blank map after closing AI; `2.5→5.4 km` transient jump; `1–2 g` CO₂ rounding drift; clipped workspace tabs on tab return |
| **Kế hoạch chi tiết (Tablet 768 / Mobile 390)** | **4.0 / 10** | No horizontal page overflow (`body = 390px`) | Map top-pill direct overlap; 6-row mobile chrome bloat; 6-line vertical crowd badge; sub-44px touch targets; forced side-by-side at 768px |
| **Tùy chỉnh Drawer & Trip `⋯` Menu** | **8.0 / 10** | **P0 stacking FIXED & verified** (`z-50` portal above `isolate z-0` Map, Escape closes cleanly, 3 input groups separated from `Phân tích`) | Slightly translucent `⋯` menu lets dark `Lộ trình` pill bleed faintly through `"Ngân sách chuyến đi"` |
| **Gợi ý địa điểm (Suggestions)** | **6.2 / 10** | Compact 3-column desktop cards, clean centered Map badge, clear `Vì sao gợi ý?` + `+ Thêm` | 10 items create 1 orphan card on row 4; overlapping `$` markers on Map; `Trip` panel CTA says `"Tạo lịch trình ->"` inside an existing trip; Catholic churches tagged `Chùa` |
| **Lịch (Calendar)** | **3.5 / 10** | Clean hourly grid typography & contextual Map pill centering | **Empty 0-stop grid despite 11 timed stops**; triple contradictory counts (`0` vs `4` vs `3`); header drops `Trợ lý AI` & `⋯` menu; broken CTA copy |
| **Trợ lý AI (Side Panel)** | **5.5 / 10** | Preserves selected day (`Ngày 2`) on left pane; clean return header | Closing AI triggers blank Map remount with aborted route fetch; Mobile duplicates `Trợ lý AI` button + wraps return bar onto 2 lines |

---

## 3. Top 10 Ranked Issues (Ordered by User Impact × Frequency × Severity)

### ISSUE-01 — Closing "Trợ lý AI" Remounts a Blank Map (0 Markers, 0 Route, 0 Metrics) — ✅ **VERIFIED FIXED (Task 1)**
- **Severity:** **P0 (Critical)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Kept `<ItineraryMapPanel>` mounted inside `TripItineraryView.tsx` using CSS visibility (`hidden`) instead of conditional unmount across `rightPaneTab` transitions, forwarded `isVisible={rightPaneTab === 'map'}` to `ItineraryRouteMap.tsx` to trigger `mapRef.current?.invalidateSize()` + `handleRecenterMap()` on return, and tightened `loadDayRoute` abort guard to `if (signal?.aborted) return`.
- **Verification Evidence:** Automated regression test in `tests/planner-sync-logic.test.mjs` (`177/177 PASS`) + Live Browser QA at `1536×864` (2 consecutive open/close cycles on Day 2 + Day 3 cycle) and `1280×800` (`step_14_shot_1_issue01_day2_after_close1.png`, `step_16_shot_1_issue01_day3_after_close.png`, `step_24_shot_1_issue01_day2_1280x800.png`). Zero console errors.
- **Screen & Component:** `Kế hoạch chi tiết` → Right `<aside>` (`TripItineraryView.tsx` + `ItineraryRouteMap.tsx`)
- **Observed Behavior (Fact):** On `Ngày 2`, clicking `Trợ lý AI` then `Quay lại bản đồ` preserves `Ngày 2` in the left list, but `<ItineraryRouteMap>` unmounts and remounts with an aborted route fetch (`POST /api/itineraries/compute` & `GET .../days/2/route` → `net::ERR_ABORTED`), rendering a blank default Đà Nẵng map with 0 markers, 0 polyline, and empty `< Ngày 2 >` pill.
- **Why It Is a Problem:** Core AI-to-Map loop breaks silently with no retry button or error feedback, leaving the user staring at an empty map.
- **User Impact:** High — every user who opens AI and returns to the Map loses route visualization until manually switching days or refreshing.
- **Evidence:** Live browser screenshot `step_30.png` (Desktop 1536×864) + network log `net::ERR_ABORTED`.
- **Relevant Source Files:** `frontend/src/components/planner/TripItineraryView.tsx`, `frontend/src/components/planner/ItineraryRouteMap.tsx`
- **Recommended Solution:** Keep `<ItineraryMapPanel>` mounted (toggle visibility via CSS `hidden` instead of conditional `{rightPaneTab === 'map' && ...}` unmount, and call `map.invalidateSize()` on return), OR ensure `ItineraryRouteMap`'s `useEffect` cleanup does not poison a fresh mount / renders client fallback route on non-unmount abort.
- **Must Preserve:** Existing Map engine, route caching, AI chat history, and `Quay lại bản đồ` transition.
- **Effort:** **S** (1–2 hours)

---

### ISSUE-02 — "Lịch" (Calendar) Renders Empty 0-Stop Grid & Triple Contradictory Stop Counts — ✅ **VERIFIED FIXED (Task 1)**
- **Severity:** **P0 (Critical)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Aligned `TripCalendarView.tsx` to the exact same itinerary hydration pipeline as `TripItineraryView.tsx` (`getTripItinerary` → `normalizeLegacyLunchBreaks` → `alignItineraryToTrip` → `hydrateItineraryWithPois`, with `buildItineraryFromOutline` fallback for outline/sample trips and async `allPois` hydration), removed the false `ideaPois` Map fallback (`const mapPois = currentDayStops`), excluded rest breaks and un-geocoded stops from Map markers without fabricating coordinates, and displayed explicit geocoded scope (`Ngày 1 · 3/4 điểm có tọa độ` / `Ngày 2 · 3 điểm trên bản đồ`).
- **Verification Evidence:** Automated regression test in `tests/planner-sync-logic.test.mjs` (`177/177 PASS`) + Live Browser QA at `1536×864` and `1280×800` (`step_20_shot_1_issue02_calendar_day2_1536.png`, `step_26_shot_1_issue02_calendar_day2_1280x800.png`) confirming all 11 scheduled timed stops render on the weekly grid (`4 + 3 + 4`) with honest Map counts and zero console errors.
- **Screen & Component:** `Lịch` (`TripCalendarView.tsx`)
- **Observed Behavior (Fact):** Switching from `Kế hoạch chi tiết` (which has 11 timed stops: `4 + 3 + 4`) to `Lịch` shows an empty `07:00–22:00` grid with `"Chưa có khung giờ nào được xếp trên lịch tuần"` and `"Ngày 1 (0 điểm)"`, while the right Map pill claims `"Ngày 1 · 3 điểm trên lịch"` and plots the 3 `Trip` ideas instead. Empty-state copy references a non-existent `"Sắp xếp thông minh ở tab Kế hoạch chi tiết"` button.
- **Root Cause (Verified in Source):** `TripCalendarView.tsx:120-135` calls `getTripItinerary(trip.id)` and falls back to `createEmptyItinerary(trip)` (0 stops) for sample/draft trips instead of hydrating `buildItineraryFromOutline` or receiving the shared `plan` state; meanwhile line 248 (`const mapPois = currentDayStops.length > 0 ? currentDayStops : ideaPois.slice(0, 10)`) silently substitutes `ideaPois` while keeping the `"điểm trên lịch"` label.
- **Why It Is a Problem:** Destroys user trust in data integrity; users think their entire itinerary was erased.
- **User Impact:** Critical — renders the entire `Lịch` tab non-functional for Guest/sample trips and shows self-contradictory numbers (`0` vs `4` vs `3`).
- **Evidence:** `step_44.png`, `step_46_shot_1_lich_day2.png`, `TripCalendarView.tsx:120-135, 248`.
- **Relevant Source Files:** `frontend/src/components/planner/TripCalendarView.tsx`, `frontend/src/pages/ExplorePage.tsx` (or parent trip state holder)
- **Recommended Solution:** Hydrate `TripCalendarView` from the same `itinerary` / `buildItineraryFromOutline` source as `TripItineraryView` (pass shared `plan` or mirror the exact hydration path). Remove the silent `ideaPois` fallback from `mapPois` in Calendar mode — when `currentDayStops.length === 0`, keep `mapPois = []` so the contextual empty state renders honestly. Update empty-state copy to match actual button labels (`"Xếp thêm địa điểm"`).
- **Must Preserve:** Weekly time-grid layout, stop deletion, `parseStartDateFromTrip` date calculation (`planner-sync-logic.test.mjs` contract).
- **Effort:** **M** (3–4 hours)

---

### ISSUE-03 — Map Top-Pill Direct Overlap on Tablet (768px) & Mobile (390px) — ✅ **VERIFIED FIXED (Task 2)**
- **Severity:** **P1 (High)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** In `ItineraryRouteMap.tsx`, kept top-left pill compact (`< Ngày N > [↗]`) below `xl:` and moved the `km · phút · CO₂` metrics pill cleanly to `bottom-10 left-3` (`xl:hidden`). Verified `62.2px` clearance on Mobile `390×844` (`step_45_shot_2.png`) and wide separation on Tablet `768×1024` (`step_40_shot_2.png`) and Laptop `1280×800` (`194.1px` gap).
- **Screen & Component:** `Kế hoạch chi tiết` → Map overlay (`ItineraryRouteMap.tsx` + `ItineraryMapPanel.tsx`)
- **Observed Behavior (Fact):** At `768×1024` (`340px` map) and `390×844` (`390px` map), the left `< Ngày 1 > · ... [↗]` pill (`right-[148px]`) collides directly with the right `Lộ trình | Điểm` toggle (`x=577..597` overlaps `x=593..673` on Tablet; `x=198..218` overlaps `x=215..295` on Mobile), and route metrics truncate down to `·` or `5.4 k...`.
- **Why It Is a Problem:** Overlapped controls look broken and cause mis-taps between Google Maps external link and the `Lộ trình` layer switcher.
- **User Impact:** High on all narrow screens (Tablet/Mobile/split-screen Laptop).
- **Evidence:** `step_58.png` (Tablet), `step_62_shot_1_mobile_map.png` (Mobile).
- **Relevant Source Files:** `frontend/src/components/planner/ItineraryRouteMap.tsx`, `frontend/src/components/planner/ItineraryMapPanel.tsx`
- **Recommended Solution:** On narrow map containers (`< 460px`, using container queries `@container` or responsive classes), split the two floating controls cleanly: keep `< Ngày N >` + `Lộ trình | Điểm` compact on top (hiding km/duration inside the top pill when narrow), and place the `16.1 km · 38p · 1.16 kg · Maps ↗` summary chip cleanly at `bottom-3 left-3` (above attribution) — OR make `Lộ trình | Điểm` icon-only below `lg:` so top-left has full width.
- **Must Preserve:** Map engine, 2-way `< Ngày N >` sync, `Lộ trình | Điểm` switcher, Google Maps link.
- **Effort:** **S** (1–2 hours)

---

### ISSUE-04 — Header Mode Degradation & Missing Entrypoints on "Lịch" Tab — ✅ **VERIFIED FIXED (Task 2)**
- **Severity:** **P1 (High)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Restored `Trợ lý AI` (wired to shared Copilot Drawer in `ExplorePage.tsx`), `⋯` Trip Menu (`Hành trang xanh`, `Xuất lịch (.ics)`, `In lịch trình`), `Gợi ý địa điểm (N)` badge, and shared `plannerSelectedDay` context across all 3 Planner modes in `TripCalendarView.tsx` and `ExplorePage.tsx`; removed duplicate inline `TripExportToolbar` strip. Verified live on `1536×864` and `1280×800` (`step_24_shot_1.png`, `step_56_shot_1.png`).
- **Screen & Component:** `Lịch` → `TripHeader` (`TripCalendarView.tsx:271-310`)
- **Observed Behavior (Fact):** Switching from `Kế hoạch chi tiết` to `Lịch` removes **`Trợ lý AI`** and the **`⋯` Trip Menu** (Budget, Preferences, Packing Checklist, Export PDF/`.ics`/Print, Share) from the header, drops the notification badge from `2` to `1`, removes the `3` badge from `Gợi ý địa điểm`, and renders Destination/Dates/Guests as non-clickable static text.
- **Why It Is a Problem:** Violates Nielsen's *Consistency & Standards* — users lose access to AI, export, and trip editing simply by switching to Calendar view.
- **User Impact:** Medium-High — forces unnecessary tab-hopping to export or ask AI.
- **Evidence:** `step_44.png` vs `step_18.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripCalendarView.tsx`, `frontend/src/components/planner/TripHeader.tsx`
- **Recommended Solution:** Extract a shared `PlannerHeaderActions` component (used by both `TripItineraryView` and `TripCalendarView`) that consistently renders `Trợ lý AI`, `🔔` (with identical advisory evaluation), and `⋯` Trip Menu, and pass `onOpenWhere`/`onOpenWhen`/`onOpenWho` handlers (or open shared trip metadata modals).
- **Must Preserve:** `TripHeader` test contract (`aria-label="Thông tin chuyến đi"`, no top navigation tabs inside `TripHeader`).
- **Effort:** **M** (2–3 hours)

---

### ISSUE-05 — Mobile (390×844) 6-Row Chrome Bloat, Duplicated Labels & Sub-44px Touch Targets — ✅ **VERIFIED FIXED (Task 2)**
- **Severity:** **P1 (High)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Removed duplicate header subtitle below `xl:` in `TripHeader.tsx`, removed duplicate `Trợ lý AI` tab from mobile mode bar (`["Lịch trình", "Bản đồ", "Di chuyển"]`), removed triple `"Lịch trình"` button in `< Quay lại bản đồ` sub-header, added `pb-24 lg:pb-0` clearance, and raised touch targets (`40×40px` header actions, `44×44px` stop `⋯` button on `< lg`). Verified at `390×844` (`body = 390px`, zero overflow, `step_45_shot_1..3.png`).
- **Screen & Component:** Mobile Planner (`TripItineraryView.tsx`, `TripHeader.tsx`, `ExplorePage.tsx`)
- **Observed Behavior (Fact):** At `390×844`, 6 stacked bars appear above the first stop card (Header title+subtitle + 3 parameter chips + Mobile mode bar `Lịch trình | Bản đồ | Phương tiện | Trợ lý AI` + Workspace tabs `Gợi ý | Kế hoạch | Lịch` + Action row + Day chips), consuming ~48% of viewport height. `Trợ lý AI` appears twice; inside `Phương tiện`, `"Lịch trình"` appears 3 times; the protruding green bottom-nav circle occludes `Chỉ đường` and Google attribution; `⋯` stop button is `36×36px` and header AI button is `39×36px` (below 44px WCAG target).
- **Why It Is a Problem:** Severely cramps mobile usability and violates WCAG 2.2 target size guidelines.
- **User Impact:** High for all mobile travelers checking itineraries on the go.
- **Evidence:** `step_60.png`, `step_62.png`, `step_62_shot_2_mobile_phuongtien.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripHeader.tsx`, `frontend/src/components/planner/TripItineraryView.tsx`, `frontend/src/pages/ExplorePage.tsx`
- **Recommended Solution:** On `< 768px`: (1) Hide the duplicate header subtitle when the 3 parameter chips are shown (or hide the 3 parameter chips and make the compact subtitle clickable to edit trip details); (2) Merge the mobile `Lịch trình | Bản đồ` toggle cleanly instead of stacking 2 separate tab bars; (3) Remove the duplicate `Lịch trình` button inside `< Quay lại bản đồ` sub-header; (4) Add `pb-24` clearance on mobile Map/panel bottom and bump mobile touch targets to `min-h-11 min-w-11` (`44px`).
- **Must Preserve:** All mobile access to Itinerary, Map, Transport, and AI.
- **Effort:** **M** (3–4 hours)

---

### ISSUE-06 — Tablet (768×1024) Forced Side-by-Side Split Breaks Cards & Day Bar — ✅ **VERIFIED FIXED (Task 2)**
- **Severity:** **P1 (High)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Shifted side-by-side split breakpoint from `md:` (`768px`) to `lg:` (`1024px`) across `TripItineraryView.tsx`, `TripCalendarView.tsx`, and `ItineraryMapPanel.tsx`, and compacted crowd badge to 1 single line (`whitespace-nowrap` `Đông 19:30 – 21:30`). Verified full-width readable layout at `768×1024` (`step_40_shot_1.png`, `step_40_shot_2.png`).
- **Screen & Component:** Tablet Planner (`TripItineraryView.tsx:3275, 4928`)
- **Observed Behavior (Fact):** At `768px`, `md:flex-row` forces a `68px` sidebar + `360px` list + `340px` Map side-by-side. Stop titles truncate to `Mì Quả...`, times wrap to 2 lines, `Cầu Rồng`'s crowd badge stretches into a **6-line vertical oval** that misaligns its thumbnail, and `Ngày 3 4` is clipped behind a visible grey scrollbar.
- **Why It Is a Problem:** `768px` portrait tablet does not have enough horizontal budget for 3 regions (`68 + 360 + 340`).
- **User Impact:** High on iPad / split-screen laptops (`768–1023px`).
- **Evidence:** `step_56.png`, `step_58.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripItineraryView.tsx`, `frontend/src/components/planner/TripCalendarView.tsx`
- **Recommended Solution:** Shift the side-by-side split breakpoint from `md:` (`768px`) to `lg:` (`1024px`) so `768–1023px` tablets get a spacious full-width Itinerary with a clean `Xem bản đồ` toggle (same clean pattern as Mobile, without cramping cards into 360px). Shorten crowd badge text to `Đông 19:30–21:30` with full tooltip so it stays 1 line.
- **Must Preserve:** Desktop (`≥1024px`) 59/41 side-by-side workspace.
- **Effort:** **S** (1–2 hours)

---

### ISSUE-07 — Scroll Offset Persists Across Tab Switches, Clipping Workspace Tabs Behind Header — ✅ **VERIFIED FIXED (Task 2)**
- **Severity:** **P1 (High)** → **RESOLVED & VERIFIED (2026-12-05)**
- **Resolution Summary:** Added `mainScrollRef` reset to `top = 0` on `activeTab` / `mapDayFilter` change and replaced legacy `recommendationsSectionRef.current?.scrollIntoView()` with `mainScrollRef.current?.scrollTo({ top: 0 })` in `TripItineraryView.tsx`. Verified workspace tabs sit cleanly at `y=76` (`>= 64px` header clearance) after every cross-tab switch (`step_26_shot_1.png`, `step_56_shot_2.png`).
- **Screen & Component:** `TripItineraryView.tsx` main scrollable column
- **Observed Behavior (Fact):** Navigating between `Gợi ý địa điểm`, `Kế hoạch chi tiết`, and `Lịch` retains the previous scroll offset (`~32px` or more), leaving the `Gợi ý địa điểm | Kế hoạch chi tiết | Lịch` tablist and `Xếp thêm địa điểm | Tùy chỉnh` buttons half-clipped or completely hidden behind the 60px header.
- **Why It Is a Problem:** Users switching tabs immediately lose their primary navigation bar and must scroll up to recover it.
- **User Impact:** Medium-High — occurs on every cross-tab transition.
- **Evidence:** `step_39.png`, `step_46.png`, `step_51.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripItineraryView.tsx`
- **Recommended Solution:** Attach a `ref` to the main scrollable container (`mainScrollRef`) and reset `mainScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' })` in a `useEffect` whenever `activeTab` or `mapDayFilter` changes.
- **Must Preserve:** Smooth in-page scrolling inside a single tab.
- **Effort:** **S** (30 mins)

---

### ISSUE-08 — Un-geocoded Stops Silently Excluded (`9/11`), Missing Leg Connectors & Shifting `km` / `CO₂`
- **Severity:** **P1 (High)**
- **Screen & Component:** `Kế hoạch chi tiết` + `ItineraryRouteMap` (`TripItineraryView.tsx`, `ItineraryRouteMap.tsx`, sample data)
- **Observed Behavior (Fact):**
  1. `Mì Quảng Bà Mua` (Day 1) and `Tàu di sản Đà Nẵng – Huế` (Day 3) lack coordinates → `Tổng quan` silently drops from `11` stops to `9 điểm`, and Day 1 loses leg connectors `1→2` and `2→3`.
  2. Minor CO₂ rounding drift between list header and Map pill (`389 g` vs `388 g` on Day 1; `259 g` vs `257 g` on Day 3) because `dayRouteMetrics` rounds `distanceKm` to 1 decimal (`Math.round(m/100)/10`) before passing to `estimateCarbonFootprint(km * 1000)`, whereas `ItineraryRouteMap` passes raw `routeData.distance_meters`!
  3. Day 3 shifted from `3.6 km · 259 g` to `3.0 km · 218 g` when route cache vs Haversine fallback swapped during tab switches.
- **Why It Is a Problem:** Defense committee & attentive travelers immediately spot `389 g` vs `388 g` and missing legs between Stop 1 and Stop 2.
- **User Impact:** Medium-High — erodes analytical credibility of GreenTrip's core green-travel value prop.
- **Evidence:** `step_18.png`, `step_32.png`, `step_34.png`, `step_46.png`, `step_53.png`.
- **Relevant Source Files:** `frontend/src/components/planner/ItineraryRouteMap.tsx`, `frontend/src/components/planner/TripItineraryView.tsx`
- **Recommended Solution:** Pass raw `distanceMeters` (exact integer) in `onDayRouteMetrics` instead of pre-rounded `distanceKm` so BOTH header and Map compute `estimateCarbonFootprint(distanceMeters, transportMode)` from the **exact same byte-identical integer** (`0 g` drift!). For stops without coordinates, render a subtle inline note on the missing leg (`Chưa có tọa độ để tính chặng này`) instead of blank space, and add a tooltip on `Tổng quan · 9 điểm` explaining `9/11 điểm có tọa độ`.
- **Must Preserve:** `estimateCarbonFootprint` formula and Map OSRM routing engine.
- **Effort:** **S** (1–2 hours)

---

### ISSUE-09 — "Gợi ý địa điểm" Orphan Card, Crowded `$` Map Markers & Misleading Trip Panel CTA
- **Severity:** **P2 (Medium)**
- **Screen & Component:** `Gợi ý địa điểm` (`TripItineraryView.tsx`, `RecommendationPoiCard.tsx`, `PoiMap.tsx`, `PlannerTripPanel.tsx`)
- **Observed Behavior (Fact):**
  1. `top_k: 10` in a 3-column grid (`xl:grid-cols-3`) always leaves **1 orphan card** on row 4 with 2 empty columns.
  2. On the right Map, unselected markers render `$` / `$$$` pills that overlap near Sông Hàn, and one `🍽️ $` marker overlaps the bottom-right `Your location` control.
  3. Opening the `Trip 3` drawer shows primary CTA `"Tạo lịch trình ->"` even when the user is already editing an existing 3-day itinerary.
  4. Catholic churches (`Đan Viện Thiên An`, `Nhà Thờ Giáo Xứ Phước Tường`, `Nhà Thờ Giáo Xứ An Hải`) are displayed under category `Chùa`.
- **Why It Is a Problem:** Visual imbalance on the suggestion grid, noisy map markers, and confusing CTA copy (`Tạo lịch trình` implies overwriting the current itinerary).
- **User Impact:** Medium — slows down place discovery and creates hesitation before clicking the Trip panel CTA.
- **Evidence:** `step_39.png`, `step_41.png`, `step_41_shot_1_top_recs.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripItineraryView.tsx`, `frontend/src/components/planner/PlannerTripPanel.tsx`, `frontend/src/components/poi/PoiMap.tsx`, `frontend/src/components/planner/tripItineraryUtils.ts`
- **Recommended Solution:** (1) Use `xl:grid-cols-2 2xl:grid-cols-3` or request `top_k: 9` / `12` (note: check `planner-sync-logic.test.mjs:222` which asserts `top_k: 10`, so keep `top_k: 10` and use a crisp 2-column grid `sm:grid-cols-2` with compact horizontal cards or balanced layout so 10 cards = 5 clean rows with 0 orphans!); (2) In `PlannerTripPanel`, change CTA label to `"Xếp vào lịch trình ->"` when `days` already has stops; (3) In `PoiMap`, hide `$` price text on unselected markers when >10 markers are visible (show clean category icon dots, expanding price+name on hover/select) and add `z-[450]` on bottom-right map controls so markers never overlap `Your location`; (4) Display `Tâm linh` instead of `Chùa` for `chua` category when POI name contains `Nhà Thờ` / `Đan Viện`.
- **Must Preserve:** `top_k: 10` pagination contract, `aspect-[16/9]` + `fallbackMode="neutral"` + `Vì sao gợi ý?` test contracts, new Map engine.
- **Effort:** **M** (2–3 hours)

---

### ISSUE-10 — Visual Polish & Sample Data Hygiene (Postal Codes, Translucent Menu Bleed, Sample Conflicts)
- **Severity:** **P2 (Medium)**
- **Screen & Component:** `Kế hoạch chi tiết` cards, `TripHeader` `⋯` menu, sample trip data (`TripItineraryView.tsx`)
- **Observed Behavior (Fact):**
  1. `Bảo Tàng Điêu Khắc Chăm` card shows raw postal code `Hải Châu, Đà Nẵng 550000` (regex in `formatShortStopLocation` only stripped standalone 5–6 digit segments, not trailing digits inside `"Đà Nẵng 550000"`).
  2. `Tàu di sản Đà Nẵng – Huế` falls back to a generic camping-tent photo.
  3. `⋯` Trip Menu uses `bg-white/95` which lets the dark `Lộ trình` Map button faintly bleed through `"Ngân sách chuyến đi"`.
  4. Sample trip defaults to `Cân bằng (Tối đa 3 điểm/ngày)` while containing 4 stops on Days 1 & 3, and schedules `Bún Bò Huế Bà Tuyết` at `12:30–13:30` (outside its `06:00–12:30` opening hours).
- **Why It Is a Problem:** Small rough edges undermine the Apple-level polish of the Desktop workspace during live demo/defense.
- **User Impact:** Low-Medium — visual distraction and avoidable warning badge on default sample trip.
- **Evidence:** `step_18.png`, `step_20.png`, `step_26.png`, `step_32.png`.
- **Relevant Source Files:** `frontend/src/components/planner/TripItineraryView.tsx`
- **Recommended Solution:** Strip trailing `\s+\d{5,6}$` in `formatShortStopLocation`; change `⋯` Trip menu background from `bg-white/95` to solid `bg-white`; adjust Day 3 sample stop time for `Bún Bò Huế Bà Tuyết` to `11:00–12:00` (if editable in FE sample outline).
- **Must Preserve:** Full address in card `title` tooltip; real opening-hours warning logic.
- **Effort:** **S** (30 mins)

---

## 4. Design System Consistency Matrix

| Token / Pattern | Currently Observed Across Planner | Inconsistencies Found | Recommended Single Standard (Preserving Current Direction) |
|---|---|---|---|
| **Surface & Canvas** | `#F5F5F7` canvas in `TripItineraryView`; pure `bg-white` in `TripCalendarView` | Calendar left pane uses `bg-white` while Itinerary/Ideas use `bg-[#F5F5F7]` | Standardize `#F5F5F7` grouped canvas across all 3 Planner workspaces, with pure `bg-white` elevated content cards (`rounded-[16px]`) |
| **Typography Scale** | Mix of `text-neutral-950`, `text-[#1D1D1F]`, `text-gray-900`, `text-stone-900` | 4 competing neutral ink palettes across sibling files (`TripHeader`, `TripItineraryView`, `TripCalendarView`, `ItineraryRouteMap`) | Unify on 3 semantic inks: Primary `#1D1D1F`, Secondary `#6E6E73`, Muted `#86868B` + `tabular-nums` on all times, distances, prices, CO₂ |
| **Primary / Secondary / Ghost Buttons** | Primary: `bg-[#1D1D1F] text-white` (Itinerary), `bg-[#047857]` (Active Day/AI); Secondary: `bg-white border-black/[0.08]` | `min-h-8` (32px), `min-h-9` (36px), `min-h-10` (40px) mixed inconsistently; Mobile touch targets drop to `36px` | Desktop control height: `min-h-9` (`36px`), compact pill `min-h-8` (`32px`); Mobile touch targets strictly `min-h-11` (`44px`) |
| **Segmented Controls** | Workspace bar (`bg-black/[0.05] p-0.5`, active `bg-white shadow`); Map toggle (`bg-white/90`, active `bg-[#1D1D1F]`) | Consistent Apple segmented style on Desktop; Mobile stacks a second conflicting pill bar right above it | Keep 1 segmented control style (`bg-black/[0.05] p-0.5`, active `bg-white text-[#1D1D1F] shadow-xs`); never stack 2 segmented bars vertically on Mobile |
| **Cards** | Stop cards `rounded-[16px] p-3`; Suggestion cards `rounded-2xl`; Calendar events `rounded-xl border-l-[3px]` | Good visual harmony on Desktop; Suggestion card orphan on 3-col grid | Keep `rounded-[16px] border border-black/[0.05] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]`; use 2-col grid for 10-item `Gợi ý` to avoid orphans |
| **Modals, Drawers & Menus** | `Tùy chỉnh` portaled (`z-50`, `bg-white`); `⋯` menu inline (`bg-white/95 z-50`); `PoiDetail` overlay (`z-[1000]`) | `⋯` menu `bg-white/95` bleeds Map button through; `TripCalendarView` omits `⋯` menu & modals | All floating menus use opaque `bg-white` (`z-50`); all full-height drawers/modals portal to `document.body` (`z-50`) above `isolate z-0` Map |
| **Map Overlays** | Top-left `< Ngày N >`, Top-right `Lộ trình \| Điểm`, Centered `Tổng quan` / `Địa điểm` | Top-left & top-right pills collide at `< 460px` map width; Weather chip touches Google attribution at bottom-left | Reserve top bar strictly for `< Ngày N >` + layer toggle on narrow maps; move distance/CO₂/Maps chip to `bottom-3 left-3` or hide metrics on `< 460px`; raise weather chip to `bottom-8` |
| **Header Chrome** | `TripHeader` has `Trợ lý AI`, `🔔`, `⋯` in `TripItineraryView` | `TripCalendarView` drops `Trợ lý AI`, `⋯`, and clickable parameter pills | Share one `PlannerHeaderActions` & parameter modal wiring across all 3 Planner modes |
| **Feedback & Alerts** | Amber warning banner (`quá khứ`), rose `Chưa lưu`, inline crowd pill, inline opening-hours pill | Crowd pill stretches into 6 vertical lines on Tablet/Mobile; aborted Map fetches show zero error feedback | Cap crowd pill to 1 line (`whitespace-nowrap` compact text `Đông 19:30–21:30`); show non-blocking retry pill when Map route fails |

---

## 5. UI Disposition Table (KEEP / HIDE / CONSOLIDATE / REMOVE / REDESIGN)

| UI Group | Decision | Rationale & Exact Placement |
|---|---|---|
| **2-Column 59/41 Desktop Workspace** | **KEEP** | Proven clean hierarchy on `1536×864` and `1280×800`; shift split breakpoint to `lg:` (`1024px`) so `768px` tablet stops cramping |
| **Portaled `Tùy chỉnh` Slide-Over Drawer (`Nhịp độ` / `Di chuyển` / `Ưu tiên` + collapsed `Phân tích`)** | **KEEP** | Verified above Leaflet Map with zero bleed-through; clean separation of inputs vs. output metrics |
| **Consolidated Top-Right `⋯` Trip Menu (`Ngân sách`, `Sở thích`, `Hành trang xanh`, `Tối ưu đường đi`, `Xuất lịch trình`)** | **CONSOLIDATE** | Make background solid `bg-white` and share across `Lịch` tab too so all 3 Planner modes expose identical tools |
| **Single-Day Focused View + `Tất cả ngày` Overview + `Chọn ngày ▾` (6–20 days)** | **KEEP** | Eliminates scroll ambiguity on multi-day trips; add scroll-to-top on tab/day change |
| **Calendar Silent `ideaPois` Fallback on Map** | **REMOVE FROM VISIBLE UI** | Misleadingly labels 3 unscheduled ideas as `"3 điểm trên lịch"` when Calendar shows `0 điểm`; replace with real shared itinerary hydration + honest empty state |
| **Mobile Duplicate Header Subtitle + 2nd Stacked Tab Bar + 3× `"Lịch trình"` Label** | **CONSOLIDATE** | Collapse into 1 compact header + 1 mobile view switcher to reclaim ~140px of vertical screen space |
| **Map Top-Left Metrics on Narrow Maps (`< 460px`)** | **REDESIGN PRESENTATION** | Prevent collision with `Lộ trình \| Điểm` by moving metrics chip or compacting layer toggle below `lg:` |
| **Unselected `$` / `$$$` Price Labels on Dense Suggestion Maps** | **HIDE BEHIND INTERACTION** | Show clean compact icon pins by default when >10 POIs are plotted; reveal price + title on hover/select |
| **5 Research Metrics (`Khả thi`, `Hài lòng`, `Đa dạng`, `Giảm CO₂`, `Cộng đồng`)** | **HIDE BEHIND INTERACTION** | Correctly tucked inside collapsed `Phân tích hành trình xanh` accordion; keep hidden by default |
| **Raw Postal Code (`550000`) in Stop Card Address** | **REMOVE FROM VISIBLE UI** | Strip trailing postal digits from card face; keep full address in hover tooltip & detail modal |

---

## 6. Eight-Step First-Time User Journey Walkthrough

| # | User Goal | Outcome Today | Observed Friction / Failure |
|---|---|---|---|
| **1** | Find a recommended place and add it to a trip | **PASS (with friction)** | Works via `Gợi ý địa điểm` → `+ Thêm`, but 10 items leave an orphan card, Map `$` pins overlap, and switching tabs leaves the top tablist clipped behind the header. |
| **2** | Navigate to Day 3 and inspect its route | **PASS (with minor drift)** | Clicking `Ngày 3` switches list & Map cleanly, but Stop 1 (`Tàu di sản`) has no coordinates (missing leg `1→2`), Stop 2 shows an opening-hours warning out of the box, and Day 3 CO₂ drifts `259 g` vs `257 g`. |
| **3** | Change transportation preferences | **PASS** | `Tùy chỉnh` drawer opens cleanly above Map (`z-50`), switching `Xe máy / Ô tô / Buýt xanh / Đi bộ` updates both list & Map; `Mở bảng so sánh phương tiện chi tiết` is clear. |
| **4** | Modify a scheduled POI | **PASS** | Stop `⋯` menu (`Đổi điểm khác gần đây`, `Chỉnh sửa thời gian`, `Chuyển sang ngày khác`, `Xóa`) renders cleanly above Map; inline time edit works. |
| **5** | Ask AI for an itinerary change | **PARTIAL / BROKEN ON RETURN** | `Trợ lý AI` opens cleanly on Desktop from `Kế hoạch chi tiết` (unavailable on `Lịch` tab!). **Closing AI (`Quay lại bản đồ`) leaves the Map completely blank** (`ISSUE-01`). |
| **6** | Review the proposal before applying it | **UNVERIFIED IN GUEST LIVE** | Code contract (`isSchedulePreview` + `Sử dụng lịch trình này` / `Hủy bản xem trước`) passes unit tests, but live LLM proposal generation was not triggered during read-only Guest audit. |
| **7** | Find the export functionality | **PASS on Itinerary / FAIL on Calendar** | Cleanly grouped under `⋯` → `Xuất lịch trình` (`PDF`, `.ics`, `In`) in `Kế hoạch chi tiết`, but **completely missing** when user is on the `Lịch` tab (`ISSUE-04`). |
| **8** | Return to the same itinerary context | **PARTIAL** | Returning from `Lịch` → `Kế hoạch chi tiết` clips the top workspace bar behind the header (`ISSUE-07`) and briefly drops Day 1 from `5.4 km` to `2.5 km` while refetching (`ISSUE-08`). |

---

## 7. Prioritized Implementation Roadmap (Next Fix Cycle)

| Priority | Task Group | Issues Resolved | Exact Files Likely to Change | Acceptance Criteria & Regression Checks |
|---|---|---|---|---|
| **Task 1 (P0)** | **Fix AI-to-Map Remount & Calendar Data Sync** | `ISSUE-01`, `ISSUE-02`, `ISSUE-04` | `TripItineraryView.tsx`, `TripCalendarView.tsx`, `ItineraryRouteMap.tsx`, `ExplorePage.tsx` | (1) Open `Trợ lý AI` on Day 2 → click `Quay lại bản đồ` → Map immediately shows Day 2 markers, polyline, and km/CO₂ with zero blank flash; (2) Switch to `Lịch` → all 11 timed stops render on the weekly grid, Map count matches exact scheduled stops, and `Trợ lý AI` + `⋯` menu remain accessible. |
| **Task 2 (P1)** | **Fix Tablet/Mobile Responsive & Map Pill Collisions** | `ISSUE-03`, `ISSUE-05`, `ISSUE-06` | `TripItineraryView.tsx`, `TripHeader.tsx`, `ItineraryRouteMap.tsx`, `ItineraryMapPanel.tsx` | (1) At `768×1024` and `390×844`, zero pixel overlap between Map left pill and `Lộ trình \| Điểm` (verified by bounding-box check); (2) Split layout activates at `lg:` (`1024px`); (3) Mobile chrome ≤3 compact rows, zero triple `"Lịch trình"`, all mobile touch targets ≥44×44px, crowd badge stays 1 line. |
| **Task 3 (P1)** | **Fix Exact Metric Sync, Scroll Reset & Suggestions Polish** | `ISSUE-07`, `ISSUE-08`, `ISSUE-09`, `ISSUE-10` | `TripItineraryView.tsx`, `ItineraryRouteMap.tsx`, `PlannerTripPanel.tsx`, `PoiMap.tsx`, `tripItineraryUtils.ts` | (1) Day N header and Map pill compute CO₂ from the exact same `distanceMeters` integer (`0 g` drift); (2) Switching tabs resets left-pane `scrollTop = 0`; (3) `Gợi ý địa điểm` has 0 orphan cards (2-col balanced grid for `top_k: 10`), `Trip` panel CTA says `"Xếp vào lịch trình ->"`, postal code `550000` stripped, `⋯` menu opaque `bg-white`. |

**Mandatory Verification Gate for Every Task:**
- `npm run typecheck` (0 errors)
- `npm run test:unit` (175/175 PASS)
- `npm run build` (PASS)
- Live browser re-audit at `1536×864`, `1280×800`, `768×1024`, and `390×844` confirming zero regressions.

---

## 8. Unverified Assumptions & Testing Blockers

1. **Authenticated Account Sync & Live Save:** Live browser audit ran in **Guest mode** (`GET /api/auth/me` returned `401` in the isolated browser profile). Authenticated `/my-trips` save, conflict recovery (`reloadLatestAfterConflict`), and live PDF export download were verified via unit tests (`175/175 PASS`) rather than live authenticated clicks.
2. **Live 10–20 Day Trip Rendering:** The default sample trip has 3 days. While the `Chọn ngày ▾` dropdown and right-edge scroll fade (`plan.days.length > 5`) were verified in source code and earlier user screenshots (7 days), a live 15-day trip was not mutated in the read-only browser session.
3. **Live AI Streaming Proposal & Apply Preview:** Opening/closing the AI panel was verified live (exposing `ISSUE-01`), but sending a live LLM prompt to test the preview-before-apply banner was skipped to avoid mutating trip data or depending on external LLM latency.
4. **Raw `document.elementFromPoint` JS Execution:** Blocked by the browser tool's isolated worker sandbox; overlay occlusion for `Tùy chỉnh` drawer was verified via visual screenshot (`step_20.png`, `step_22.png`) and the browser harness's hit-test `[occluded]` markers.


---

## 9. Implementation Verification Log (Tasks 1, 2, and 2.5)

### Task 1 (P0 State & Data Integrity) — VERIFIED PASS
- **ISSUE-01 (AI → Map blank remount):** Kept `<ItineraryMapPanel>` mounted via CSS visibility (`hidden`) in `TripItineraryView.tsx`, forwarded `isVisible` to `ItineraryRouteMap.tsx` to run `invalidateSize()` + `handleRecenterMap()`, and tightened abort guards. Verified live across repeated `Trợ lý AI` → `Quay lại bản đồ` cycles.
- **ISSUE-02 (Calendar 0 stops & false `ideaPois` fallback):** Unified `TripCalendarView.tsx` hydration pipeline with `TripItineraryView.tsx`, removed `ideaPois.slice(0, 10)` Map fallback, and added explicit geocoded counts (`Ngày N · X/Y điểm có tọa độ`). Added 2 unit regression tests (`177/177 PASS`).

### Task 2 (P1 Unified Planner Architecture & 4-Viewport Responsiveness) — VERIFIED PASS
- **ISSUE-03:** Compacted `< Ngày N > [↗]` on `< xl` in `ItineraryRouteMap.tsx` and moved `km · phút · CO₂` chip to bottom-left (`xl:hidden`) — zero overlap with `Lộ trình | Điểm` across `1536×864`, `1280×800`, `768×1024`, and `390×844`.
- **ISSUE-04:** Restored `Trợ lý AI`, `⋯` Trip Menu, `Gợi ý địa điểm (N)` badge, and shared `plannerSelectedDay` state across all 3 Planner modes (`ExplorePage.tsx`, `TripCalendarView.tsx`).
- **ISSUE-05 & ISSUE-06:** Shifted split-screen breakpoint to `lg:` (`1024px`), removed duplicate header subtitle below `xl:` (`TripHeader.tsx`), unified `< lg` mode tabs to `Lịch trình | Bản đồ | Di chuyển`, raised mobile touch targets to `40–44px`, and compacted crowd badge to 1 line.
- **ISSUE-07:** Added `mainScrollRef` scroll-to-top reset on tab/day change in `TripItineraryView.tsx`.

### Task 2.5 (Trip/Ideas Semantics & Map Geographic Context) — VERIFIED PASS
- **Ideas Control & Single-Purpose Panel (`PlannerTripPanel.tsx`, `TripItineraryView.tsx`):**
  - Renamed visible header button from `Trip N` to **`Ý tưởng`** + badge count (preserving `aria-label` test contract).
  - Converted right-side panel into single-purpose **`Ý tưởng đã chọn`** manager: removed redundant `Lịch theo ngày` tab, added per-row status (`Đã có trong lịch` vs `Chưa xếp lịch`), and replaced misleading `Tạo lịch trình` CTA with context-aware **`Xếp X ý tưởng vào lịch trình`** (or `Tất cả ý tưởng đã được xếp`) when an itinerary already exists, plus secondary `Mở Kế hoạch chi tiết`.
  - Kept `<ItineraryMapPanel>` mounted via `hidden` when opening/closing `PlannerTripPanel` in `Gợi ý địa điểm` mode so closing (`×` / `Quay lại bản đồ`) preserves Map viewport and active tab without resetting.
- **Map Geographic Context Fixes (`PoiMap.tsx`, `ItineraryRouteMap.tsx`, `ItineraryMapPanel.tsx`, `TripCalendarView.tsx`, `TripItineraryView.tsx`):**
  - Added `fitAllPois?: boolean` to `PoiMap.tsx` (used in Planner modes; Explore default `false` preserved) so `Tất cả ngày` frames BOTH Đà Nẵng & Huế instead of dropping Huế when `dnCenter.length >= 3`.
  - Fixed `MapAutoFitter` `prevKeyRef` race (moving ref assignment inside `setTimeout` after `size.x > 0 && size.y > 0`) and initialized `MapContainer` `center` from valid POI centroid when `fitAllPois=true` — resolving Calendar Day 3 (Huế) getting stuck on Đà Nẵng.
  - Fixed `ItineraryRouteMap.tsx` `RouteAutoFitter` (filtering finite `polylinePositions`, calling `invalidateSize()` before `fitBounds`, guarding `bounds.isValid()`) and `loadDayRoute` catch fallback (using actual `liveStops` instead of hardcoded Đà Nẵng stops) — eliminating `Invalid LatLng object: (NaN, NaN)` and ocean-tile glitches on `Tất cả ngày` → `Ngày 3` transitions.
  - Removed false `allPois.slice(0, 10)` Map fallback in `TripItineraryView.tsx` itinerary mode.
- **Verification Gate (Task 2.5):**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm run test:unit`: **177 / 177 PASS** (0 fail)
  - `npm run build`: **PASS** (`built in 21.91s`)
  - Live Browser QA (`http://localhost:5175`, Guest mode) at `1536×864`, `1280×800`, and `390×844`: **ALL PASS**, **0 console errors**.
- **Remaining Scope (Deferred to Task 3 — Visual Polish):** `ISSUE-08` (minor `2 g` CO₂ rounding drift between Day header and Map pill), `ISSUE-09` (2-col balanced grid for `Gợi ý địa điểm` + postal code `550000` cleanup), `ISSUE-10` (final Apple-like visual polish & `⋯` menu opacity).


---

## 10. Task 3 — Visual refinement & evidence-based re-audit (2026-12-05)

### Boundary and preservation

- Repository `D:\ĐỒ ÁN\repo-develop`, branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`.
- Inspected the 25 pre-existing tracked modifications and untracked handoff/skill/report/notification component before editing. No reset, stash, commit, push, merge or backend changes.
- Task 3 had not started. Existing map mounting, itinerary/calendar hydration, selected-day state, all-day framing and Ideas/scheduled semantics were retained.
- Byte comparisons against the pre-Task-3 snapshot confirm **ItineraryMapPanel.tsx, ItineraryRouteMap.tsx and PoiMap.tsx unchanged**. No map marker/provider/routing implementation was edited.
- This is a Planner-only presentation change. No Landing, Explore business logic, account contracts or API schemas changed.

### Visual rules and actual changes

| Area | Implemented rule / improvement |
|---|---|
| Shared surfaces | Quiet white content, grouped neutral canvas, subdued lines; consistent green action accent, readable secondary ink and tabular numbers. All new CSS is scoped to Planner components. |
| Controls | Shared workspace segments, opaque menus, visible keyboard focus, restrained shadows; mobile actions retain usable targets. No feature removed for visual minimalism. |
| Suggestions | Readable two-line names, consistent 16:9 photos, more deliberate spacing, two columns on available desktop workspace and one on narrow screens; `top_k: 10` unchanged. |
| Itinerary | Postal suffix removed from short addresses while full `title` remains; opaque day menus, clearer mobile list/map/transport labels, two-line mobile POI titles, separate action row and bounded opening-hours notice. |
| Calendar (priority) | 72px/hour rhythm; minimum 184px per day and internal horizontal scroll instead of squeezing columns; actual minute offsets (08:30, 11:30, 07:50) and duration-proportional heights (195-minute events no longer capped at 116px); neutral sage/sand/slate events with readable two-line names. Removed duplicate all-day count row. |
| Calendar navigation | Selected day scrolls into view in its own calendar scroller; sticky time gutter; event title uses a native keyboard-operable button and selected state, with a separate remove action. No saved times/durations changed. |
| Header | Full readable mobile title with compact action/facts row; existing facts editing stays available via horizontally scrollable chips. |
| Ideas / AI / Customization | Same typography/surface vocabulary, calmer Ideas cards/footer, contextual AI surface, grouped Customization inputs and consistent close/focus treatments. Existing portal and map isolation remain intact. |
| Cold load | Found and fixed CSS utility-order conflict that differed between HMR and a fresh load. Verified computed `header=grid`, mobile `card=grid` and `whiteSpace=normal` after a real reload. |

### Four-viewport rendered matrix

Live browser at `http://localhost:5175/planner`, isolated Guest profile, sample 3-day itinerary. All captures are **actual rendered screenshots**, not mockups.

| Viewport | Suggestions | Itinerary | Calendar | Evidence |
|---|---|---|---|---|
| 1536×864 | Rendered, 0 page overflow | Rendered, route loaded | 11 events, ~268px day columns | [Suggestions](task3-evidence/suggestions-1536.jpg), [Itinerary](task3-evidence/itinerary-1536.jpg), [Calendar](task3-evidence/calendar-1536.jpg) |
| 1280×800 | Rendered, 0 page overflow | Rendered, route loaded | 11 events, ~217px columns | [Suggestions](task3-evidence/suggestions-1280.jpg), [Itinerary](task3-evidence/itinerary-1280.jpg), [Calendar](task3-evidence/calendar-1280.jpg) |
| 768×1024 | Rendered, single workspace pane | Rendered, list/map switch | 11 events, ~212px columns | [Suggestions](task3-evidence/suggestions-768.jpg), [Itinerary](task3-evidence/itinerary-768.jpg), [Calendar](task3-evidence/calendar-768.jpg) |
| 390×844 | Rendered, 0 page overflow | Readable two-line titles, separate actions | 11 events; 184px columns; calendar scrolls horizontally | [Suggestions](task3-evidence/suggestions-390.jpg), [Itinerary](task3-evidence/itinerary-390.jpg), [Calendar](task3-evidence/calendar-390.jpg) |

Raw DOM dimensions: [viewport-checks.json](task3-evidence/viewport-checks.json). Calendar horizontal scrolling is intentional; it is not page overflow.

Additional actual screenshots: [Customization](task3-evidence/customization-1536.jpg), [Ideas](task3-evidence/ideas-1536.jpg), [AI](task3-evidence/ai-1536.jpg), [mobile map](task3-evidence/calendar-map-390.jpg).

### UX auditor rubric — provisional, not WCAG certification

**Overall readiness: 6.9/10 — NEEDS FOLLOW-UP**, rather than an unconditional release approval. Visual presentation improved, but the rapid-navigation Leaflet runtime issue below prevents claiming a clean full-product gate.

| Dimension | Score | Observed evidence / limit |
|---|---:|---|
| A Hierarchy | 7.5 | Calendar dates/time grid, clear active mode/day, quieter Suggestions cards. |
| B Density | 7 | Duplicate Calendar counts removed; mobile still exposes both workspace modes and local pane controls. |
| C Spatial consistency | 7.5 | Shared scoped surfaces, spacing and minimum day columns; screenshot matrix above. |
| D Components | 7.5 | Same segment/focus/menu rules; shared Ideas/AI/Customization vocabulary. |
| E Wayfinding | 7 | Day stays selected; mobile Calendar auto-scrolls selected column; metadata strip can require a horizontal swipe. |
| F Mental model | 7.5 | Add Idea 3→4 did not schedule it; Calendar stayed at 11 events; removing restored 3 Ideas. |
| G Disclosure | 7.5 | Customization, notifications, Ideas and exports remain behind their existing controls. |
| H Coordination | 6 | Normal AI→Map restored 3 markers/2 paths on Day 3, but rapid mode switching reproduced a Leaflet animation exception. |
| I Recovery | 6 | Existing error/save feedback retained; map animation error has no dedicated recovery UI. |
| J Responsive | 7 | All 12 mode/viewport combinations have no page overflow; internal day scrolling is deliberate. |
| K Accessibility | 6.5 | Native Calendar title buttons, keyboard Enter selection and visible solid focus observed; full contrast/AT certification and every target size not completed. |
| L Craft | 7.5 | Restrained colors, readable dates, two-line titles, real photos; seed fallback imagery and category labeling still imperfect. |

### Screen and overlay scorecard

| Screen | Provisional visual score | Remaining friction |
|---|---:|---|
| Suggestions | 7.5 | Dense map price-marker clusters are unchanged; some taxonomy labels still say Chùa for non-Buddhist sites. |
| Itinerary | 7.5 | Mobile retains two navigation levels; long facts strip is horizontally scrollable; seed opening-hours warnings remain honest. |
| Calendar | 7.5 | Wide trips require horizontal scroll; genuine overlapping appointments are not automatically re-laid out in this presentation task. |
| Ideas panel | 7.5 | Scheduled/unscheduled status and count-aware CTA preserved. |
| AI panel | 7 | Open/close verified; real generated proposal/apply not exercised. |
| Customization/menu | 7.5 | Portal, backdrop, Escape and existing transport/pacing/export discoverability verified; live provider mutation not re-run. |

### Ranked remaining findings

| ID | Severity | Finding | Evidence / ownership | Disposition |
|---|---|---|---|---|
| T3-R01 | P1 | In a fresh browser, rapid cycling across modes/viewports produced `TypeError ... _leaflet_pos` from Leaflet `_onZoomTransitionEnd`. This also occurred during HMR, but the fresh-session occurrence means it cannot be dismissed as HMR-only. Ordinary settled AI open/close retained 3 markers and 2 route paths; later paced overlay walkthrough logged no errors. | [runtime-errors.json](task3-evidence/runtime-errors.json). Engine files unchanged; baseline reproducibility not proven without reverting others' work. | OPEN. Do not claim zero runtime errors. Investigate map-animation lifecycle separately; no unauthorized engine patch. |
| ISSUE-08 | P2 | Minor list/Map CO₂ rounding drift remains. | Prior verified handoff; no route or metric formulas changed. | OPEN, deliberately outside presentation-only calculations. |
| T3-R02 | P2 | Mobile has both workspace-mode and pane-mode controls; facts chips require horizontal scrolling. | Itinerary 390 screenshot. | Improved labels/title; further consolidation would require navigation decisions. |
| T3-R03 | P2 | Long trips (10–20 days) and genuinely overlapping Calendar appointments not live stress-tested. | Only 3-day/11-stop disposable sample used. | UNVERIFIED. Columns have explicit minimum widths, but no long-trip Browser PASS claim. |
| T3-R04 | P3 | Generic sample image on train, category taxonomy and dense map price pins remain. | Screenshots / handoff. | Not changed: no seed data or marker-contract rewrite. |

### UI disposition

KEEP map engines/providers, routing, persistent map mounting, shared day, Ideas/scheduled statuses and confirm-before-apply. CONSOLIDATE neutral surfaces, segment/focus rules, opaque menus. REDESIGN Calendar presentation and mobile title/card layout. REMOVE duplicate visible all-day count row and trailing postal suffix only (full address remains in tooltip/detail). KEEP BEHIND INTERACTION existing metrics, transport details, export, AI, packing and warnings.

### Eight-step journey / actual coverage

1. **Add recommended place:** Guest Idea count 3→4; Calendar still 11 events. Removed the disposable Idea afterwards, restoring 3. PASS for this observed path.
2. **Day 3 / map:** Calendar and Itinerary shared selection, Huế framing and geocoded count verified. Normal settled AI→Map preserved markers/path. Rapid-switch exception remains R01.
3. **Transport:** Opened Customization and verified modes/pacing/comparison controls present. Did not invoke live provider mutations; existing regressions retained.
4. **Modify scheduled POI:** Opened stop menu and observed time edit / move day / delete options; did not persist a real schedule edit in the browser.
5. **Ask AI:** Contextual workspace open/close verified; no paid LLM request sent.
6. **Review/apply proposal:** Existing regressions retained; live generated preview/confirm/apply UNVERIFIED.
7. **Export:** Opened Calendar trip menu and found ICS/print; Itinerary's export tools remain. No actual download/print dialog or authenticated export tested.
8. **Return to context:** Selected day and normal settled map counts preserved. Keyboard Calendar event Enter selected Day 3, focused title retained a solid focus outline. Stress exception reported separately.

Additional overlays actually opened/closed: Notifications popover (Escape), Customization drawer (Escape/close), stop menu, Add-to-Day modal, POI detail overlay, Ideas manager and contextual AI. Save/conflict ownership/auth flows were not re-tested in a signed-in browser.

### Files changed by Task 3

- `frontend/src/components/planner/TripCalendarView.tsx` — event presentation, selected-column reveal, keyboard title button.
- `frontend/src/components/planner/calendarPresentation.ts` — pure visual geometry helper.
- `frontend/src/components/planner/plannerVisual.css` — shared, scoped visual rules and responsive refinements.
- `frontend/src/components/planner/TripHeader.tsx` — stylesheet hook and mobile identity/action scopes.
- `frontend/src/components/planner/TripItineraryView.tsx` — suggestion grid, postal suffix, opaque menu, mobile title/actions and drawer scopes.
- `frontend/src/components/planner/RecommendationPoiCard.tsx` — photo/title legibility.
- `frontend/src/components/planner/PlannerTripPanel.tsx`, `TripOverviewView.tsx` — presentation scopes only.
- `frontend/tests/planner-calendar-presentation.test.mjs`, `frontend/package.json` — two focused geometry regressions included in existing unit runner.
- `PRD.md`, this audit report and `docs/ui-audit/task3-evidence/` — specification, evidence and honest verification record.

### Automated gate

- `npm run test:unit`: **179 PASS / 0 FAIL** (177 existing + 2 Calendar presentation regressions).
- `npm run typecheck`: **PASS**.
- `npm run lint:ci`: **PASS**, 0 errors / 91 warnings; warnings not hidden or disabled.
- `npm run build`: **PASS**; existing large-chunk warning remains.
- `git diff --check`: **PASS** (existing CRLF notices are not whitespace errors).
- No backend tests/external paid AI calls, production database, migration, installation or Git mutation beyond filesystem edits.

### Recommended next action (not implemented)

Reproduce R01 with a controlled route/animation lifecycle test and explicit approval for a map-lifecycle fix. Then verify authenticated save/conflict, actual exports and real AI proposal/confirm/apply on staging. Task 3 visual refinement is implemented; full-product release approval is withheld pending these checks.


## 11. Task 3 REWORK — structural revision, 2026-12-05

This section supersedes the visual acceptance assessment in §10. The earlier revision was rejected for insufficient structural change. Audit applied using [.agents/skills/greentrip-ui-auditor/SKILL.md](../../.agents/skills/greentrip-ui-auditor/SKILL.md). **Presentation implemented and browser-reviewed; release readiness remains conditional because T3-R01 is still open.**

### Verified source and preservation

- Workspace D:\ĐỒ ÁN\repo-develop, branch develop, HEAD cd71e3a1dda12aa538e134aadc21dece955a301e. The initial dirty tracked/untracked work was retained. No commit, reset, stash, merge or push.
- Actual browser target: http://localhost:5175/planner. Rendered Vite stylesheet identifies D:/ĐỒ ÁN/repo-develop/frontend/src/components/planner/plannerVisual.css. This verifies source serving the page; OS process enumeration was unavailable.
- ItineraryMapPanel.tsx, ItineraryRouteMap.tsx and PoiMap.tsx are byte-identical to the pre-Task-3 snapshots. No backend, route/provider, marker, API or financial calculation changes.
- Rework snapshot saved separately in local Temp before editing. Earlier audit and evidence preserved.

### What structurally changed

| Area | Revision / consolidated UI | Why it is more usable | Remaining limit |
|---|---|---|---|
| Shared navigation | One PlannerModeNavigation component replaces duplicated pill implementations. Full-width underlined navigation sits above the workspace, stays accessible in contextual views. The Ideas count remains on the actual Ideas control instead of being duplicated on Suggestions. | A stable location and selected-state language across all three modes. | Labels intentionally retained; no destination or workflow renamed. |
| Calendar | Full main-workspace width by default. Existing Map is an explicit Hiện bản đồ / Trở về lịch context. Range is the primary heading. Removed repeated destination/day-summary chips, category legend, decorative day dots and redundant previous/next arrows; actual day columns remain selectable. | Three desktop columns are about 468px wide, compared with ~268px in the previous split. More room for readable event titles and schedule geometry. | Narrow/long trips intentionally scroll inside the grid; overlapping appointments have no new collision layout. |
| Suggestions | Responsive auto-fit grid uses 220px minimum cards; photo height capped at 140px, card frames/shadows removed, price on its own readable line. Observed 3 desktop columns and 2 at laptop/tablet/mobile widths. | More destinations visible without giant photos; city/category and price no longer compete in a single truncated line. | Very long names use two lines; full name/detail and explanation remain accessible. |
| Itinerary | Flat continuous rows on a white canvas replace individual raised rounded cards. Day number/title/date have separate hierarchy; transport uses a thin connecting rail. Day selection uses quiet rectangular highlights. Global actions stay in the shared navigation row. | Day content reads as one timeline rather than a pile of cards. | Existing warning/action density can still make a mobile row tall. |
| Mobile context | Removed the separate three-pill pane toolbar. Its existing list/map/transport destinations move to one native header selector, with accessible name and visible focus. | Saves one full row and leaves primary mode navigation visible while Map/Transport is open. | Icon affordance is compact; the native selector exposes the destination labels. Trip facts still scroll horizontally. |
| Ideas / AI / Customization | Shared neutral surfaces, restrained green primary action, consistent focus and smaller surface geometry. Scheduled/unscheduled semantics, existing proposals and drawer logic preserved. | Overlays feel part of the same product without flattening meaningful statuses. | Live AI generation/apply and authenticated save flows were not invoked. |

Visual rules: white primary canvas, quiet neutral event surfaces, dark readable text, one green primary-action/selection accent; 4/8px spacing rhythm, 12–14px metadata/body and 18–22px day/range hierarchy. Borders separate content only where useful; no new decorative toolbar. Entry fade removed from the Planner workspace to avoid obscuring rapid context switches. Map controls/providers retain their engine styling and isolation.

### Confirmed Huế context defect and scoped fix

Reproduced: selecting Calendar Day 3 then opening its previously hidden Map showed Da Nang even though the context pill said Day 3 and the POIs belonged to Hue. The existing auto-fitter returns when its container size is zero, and reruns on POI changes, not merely when display:none becomes visible.

Fix is **only in TripCalendarView's surrounding container**: keep the mounted hidden Map absolutely positioned at measurable full workspace size, invisible/non-interactive and aria-hidden. It does not occupy calendar layout. The existing fitter can now react to selected-day data while hidden. Opening it displays Hue without remounting/replacing the engine.

Observed evidence:

- [Failure before wrapper fix](task3-rework-evidence/calendar-hue-map-1536.jpg): Day 3 context, Da Nang tiles and no relevant visible markers.
- [Fixed Calendar context](task3-rework-evidence/calendar-hue-map-fixed-1536.jpg): Tp. Huế / Sông Hương and three geocoded POIs.
- [Itinerary Day 3](task3-rework-evidence/itinerary-hue-map-1536.jpg): Hue route, 3.6km / 12min, three geocoded road stops; Google directions contain 16.47 / 107.58 coordinates.
- [Mobile Calendar Map](task3-rework-evidence/calendar-hue-map-390.jpg): opened from the selected Day 3 event.

The sample train still lacks usable coordinates; 3/4 is reported honestly. Calendar Map is the existing POI location map, not a newly invented route engine. The itinerary's route remains its existing route view.

### BEFORE / AFTER, actual application

| Mode, 1536×864 | BEFORE | AFTER |
|---|---|---|
| Calendar | [Split Calendar](task3-rework-evidence/before-calendar-1536.jpg) | [Full-width Calendar](task3-rework-evidence/after-calendar-1536.jpg) |
| Itinerary | [Prior Day 1](task3-rework-evidence/before-itinerary-1536.jpg) | [Flat Day 1 timeline](task3-rework-evidence/after-itinerary-1536.jpg) |
| Suggestions | [Live pre-rework loading capture](task3-rework-evidence/before-suggestions-1536.jpg), [settled previous Task 3 baseline](task3-rework-evidence/before-suggestions-settled-1536.jpg) | [Compact loaded grid](task3-rework-evidence/after-suggestions-1536.jpg) |

The settled Suggestions BEFORE is a preserved actual browser image from §10, explicitly historical; no reconstructed mockup or code rollback was used. Recommendations and route estimates may change as catalogue/route requests settle, so metric differences between captures are not presented as calculation improvements.

| Viewport | Suggestions | Itinerary | Calendar |
|---|---|---|---|
| 1280×800 | [Image](task3-rework-evidence/after-suggestions-1280.jpg) | [Image](task3-rework-evidence/after-itinerary-1280.jpg) | [Image](task3-rework-evidence/after-calendar-1280.jpg) |
| 768×1024 | [Image](task3-rework-evidence/after-suggestions-768.jpg) | [Image](task3-rework-evidence/after-itinerary-768.jpg) | [Image](task3-rework-evidence/after-calendar-768.jpg) |
| 390×844 | [Image](task3-rework-evidence/after-suggestions-390.jpg) | [Image](task3-rework-evidence/after-itinerary-390.jpg) | [Image](task3-rework-evidence/after-calendar-390.jpg) |

Additional current overlays: [Ideas](task3-rework-evidence/after-ideas-1536.jpg), [AI](task3-rework-evidence/after-ai-1536.jpg), [Customization](task3-rework-evidence/after-customization-1536.jpg).

### Real browser regression coverage

- All 12 mode/viewport combinations: no document-level horizontal overflow. Internal Calendar column widths: ~468 / 383 / 212 / 184px. Calendar retained 11 events at each width. See [DOM measurements](task3-rework-evidence/responsive-checks-final.json).
- Native event title Enter selected Day 3; Calendar→Itinerary selected-day synchronization verified.
- Normal AI open/close retained Day 3 and two route SVG paths. No paid AI request was submitted.
- Added one disposable Idea (3→4), confirmed unscheduled status, removed it (4→3). Calendar stayed at 11 scheduled events. Final Ideas panel shows one scheduled and two unscheduled.
- Explanation dialog loaded real catalogue/trip reasons; close worked.
- Customization drawer opened on desktop/mobile, appeared above the map, closed with Escape. No pacing/transport mutation applied.
- Header context selector on mobile actually opened Transport, then Map, then List. Guest transport sign-in requirement remains visible.
- Calendar export menu retained packing checklist, ICS and print; no real download/print/authenticated PDF export executed this round.
- This is a Guest three-day sample audit. Authenticated conflict/save, generated proposal/confirm/apply, 10–20 day live stress and genuine overlapping appointments remain unverified.

### Auditor rubric, provisional

| Dimension | Score /10 | Evidence / limit |
|---|---:|---|
| A Architecture | 8 | Shared stable mode navigation; full-width Calendar. |
| B Hierarchy | 8 | Range/day primary; metadata secondary, neutral events. |
| C Density | 8 | Compact photo grid, flat timeline; narrow long names still truncate. |
| D Consistency | 8 | Shared surface/accent/focus/navigation system; engine controls preserved. |
| E Temporal UX | 7 | Exact offsets/durations and active-day sync; long trips not live-stressed. |
| F Mental model | 8 | Idea addition stays separate from scheduled stops; Map explicit. |
| G Disclosure | 8 | Existing tools consolidated rather than deleted. |
| H Coordination | 6.5 | Huế hidden-map wrapper fixed; rapid-switch Leaflet exception persists. |
| I Recovery | 6 | Existing save/error states retained; no dedicated animation-error recovery. |
| J Responsive | 7.5 | 12 checks, no document overflow; mobile Calendar scroll intentional. |
| K Accessibility | 6.5 | Enter selection, native context select, focus and Escape checked; full AT/contrast certification not done. |
| L Craft | 8 | Clearer composition and typography; sample images/taxonomy remain imperfect. |

These are manual comparative judgments, not a claim of WCAG certification or release approval.

### Remaining issues / deliberate exclusions

1. **T3-R01, P1 OPEN:** rapid mode/viewport switching still produced two Leaflet _leaflet_pos exceptions in this tab. [Runtime log](task3-rework-evidence/runtime-errors.json). The earlier audit already reported this; it is not dismissed as HMR-only. No unauthorized Map lifecycle/engine rewrite. Ordinary settled Hue route and AI restore do work, but no zero-runtime-error claim.
2. **ISSUE-08, P2 OPEN:** small list/Map CO₂ rounding drift persists; route calculations unchanged.
3. Long trips, event collision layout, real exports, live AI apply and authenticated persistence remain unverified as described above.
4. Dense map price pins, occasional generic sample photos, taxonomy such as Chùa on some churches remain. No fabricated data or marker redesign to hide these.
5. T3-R02's duplicate mobile pane bar is removed; compact facts still require horizontal scrolling.

### Changed files in this rework

- frontend/src/components/planner/PlannerModeNavigation.tsx — new shared presentation component.
- frontend/src/components/planner/TripCalendarView.tsx — full-width composition, explicit Map context and measurable hidden container.
- frontend/src/components/planner/TripItineraryView.tsx — global mode row, compact mobile pane selector and timeline presentation hooks.
- frontend/src/components/planner/RecommendationPoiCard.tsx — separate readable price line.
- frontend/src/components/planner/plannerVisual.css — scoped visual rules, compact responsive density, flat timeline and neutral Calendar.
- PRD.md, this audit and task3-rework-evidence/ — requirement and verification record.

All previous tracked/untracked Task 1–2.5 and Task 3 work retained. No unrelated pages edited in this rework.

### Final automated checks

- Unit tests: **179 PASS, 0 FAIL**.
- TypeScript: **PASS**.
- lint:ci: **PASS**, 0 errors / 91 existing warnings (limit 112).
- Production build: **PASS**; existing >500kB chunk warning remains.
- git diff --check: **PASS**; existing CRLF notices only.
- No backend tests needed for these frontend-only changes; backend/API contracts untouched.

**Disposition:** structural rework implemented and visually verified in the actual app. Do not label the entire Planner release-ready until the Map animation issue and unverified real-service flows are resolved in their appropriate scope.


## 12. Apple-skills Planner overhaul — evidence-based re-audit, 2026-12-05

**Disposition: NEEDS WORK / conditional visual verification, not release-ready or USER-ACCEPTED.** Overall comparative judgment **7.4/10**. This second-pass review uses the existing `greentrip-ui-auditor` rubric and pinned Dickwu HIG references; it is performed by the same agent that implemented the iteration, not an independent human acceptance review. No application code was changed during this reporting-only audit phase. The historical audit-only boundary at the top describes the original audit, not all later implementation rounds.

Environment: actual `D:\ĐỒ ÁN\repo-develop`, `develop`, unchanged HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e`, live `http://localhost:5175/planner`, Guest sample 3 days / 11 scheduled stops. Existing dirty work preserved. [Design rules, sources, exact changed files and full before/after matrix](PLANNER_DESIGN_SYSTEM_AND_CHANGELOG.md#11-apple-skills-overhaul--implemented-and-verified-2026-12-05). [All 24 measured states](apple-planner-evidence/after-checks.json). 48 actual core screenshots cover six states at 1536×864, 1280×800, 768×1024 and 390×844. Baseline Ideas at 768 is a real failure capture (pressed trigger but 0×0 panel), not a functioning before-state.

### Executive scorecard — 12 required dimensions

| Dimension | /10 | Observed evidence / limit |
|---|---:|---|
| A Visual Hierarchy | 8 | Identity and facts grouped; day chapter and event time lead; Map chrome secondary. |
| B Information Density | 8 | Day metrics disclosed; recommendation names fully visible; compact Calendar titles still clamp. |
| C Spatial Consistency | 8 | Shared spacing/type/surface rules across six states, regular 88px / mobile 94px header. |
| D Component Consistency | 8 | Shared 48×44 switch hit area with independent track; consistent framed photos/action hierarchy. Engine toolbar remains a distinct existing system. |
| E Navigation & Wayfinding | 7.5 | Stable mode row, selected day/date and explicit Map return; 20-day use not live-stressed. |
| F User Mental Model | 8 | Disposable Idea stays unscheduled; Calendar event→Day 3 mapping correct. |
| G Progressive Disclosure | 8 | Day totals behind summary, tools/exports still accessible, contextual details on demand. |
| H Cross-Component Coordination | 6.5 | Settled Huế route/AI restoration work; rapid-switch Leaflet exception persists; CO₂ rounding drift. |
| I Feedback & Error Recovery | 6 | Loading/save/error paths retained, but engine animation exception has no dedicated recovery fix here. |
| J Responsive Behavior | 8 | 24 states with no document overflow; tablet Ideas repaired; Calendar internal scrolling intentional. |
| K Accessibility | 7 | Labeled switches/dialogs, keyboard/Focus/Escape tested, token contrast measured; full AT/zoom/preference audit incomplete. |
| L Visual Craft | 8 | Travel photography and chapter hierarchy; restrained category edges; sample taxonomy/imagery and map pin density still detract. |

Scores are manual judgments, not certification. The P1 remains a release blocker regardless of average score.

### Screen scorecards and consistency/disposition

| Screen | /10 | Actual improvement | Remaining constraint |
|---|---:|---|---|
| Suggestions | 8 | Full titles, clear price/Add/explanation, photo framing; 3 columns desktop, 2 at smaller widths based on actual space | Dense price pins and catalogue labels/placeholder images |
| Itinerary | 8 | Day chapter, quiet order badge, stop/time hierarchy, metric disclosure | 1–2g CO₂ drift; sample missing train coordinates |
| Calendar | 8 | White time-first appointments, category edge, date hierarchy, optional Map, unchanged minute geometry | Short titles clamp; collisions/long trips not stressed |
| Ideas | 8 | Same photo/title language, tablet panel now actually visible | Large lists not stress-tested |
| AI | 7.5 | Calm contextual reading canvas, clear Map return, no extra dashboard chrome | No live proposal or long conversation verification |
| Customization / parameters | 8 | Labeled setting rows, correctly proportioned switches, keyboard-safe metadata dialogs | Whole-settings dark/high-contrast OS modes not live-reviewed |

Typography/spacing/colors/buttons/cards share §10–11 of the design contract. Native mode tabs retained; pills limited to compact selectors/switch tracks rather than whole-page grouping. Content/forms are opaque; only existing floating Map-control surroundings receive restrained glass approximation. Icons are existing assets; no Apple branding. Alerts retain semantic warning color; save/loading states retain existing handlers. Modals remain above isolated Map wrappers.

Disposition: **KEEP** global sidebar, shared mode navigation, route/transport contracts, list/calendar synchronization and current Map engine. **REDESIGN PRESENTATION** identity/facts, POI frames, day chapters, events, panel headers, switches and metadata dialogs. **HIDE BEHIND INTERACTION** existing day distance/CO₂/budget in `N điểm · Tổng quan ngày`. **CONSOLIDATE** on/off controls into `PlannerSwitch`. **REMOVE FROM VISIBLE UI** no documented feature; no map marker or warning hidden to improve screenshots. Existing Calendar all-day/dots removal and full-width composition belong to the preceding structural rework, not falsely credited as new this iteration.

### Ranked findings and disposition

| Rank / issue | Severity | Evidence, impact and source | Recommended next action / verification | Must preserve / effort |
|---|---|---|---|---|
| 1 T3-R01 OPEN | P1 | Rapid mode/viewport changes trigger Leaflet `_leaflet_pos` / `_onZoomTransitionEnd`; may disrupt Map. Before 1, after 2 errors in different sessions/protocols, no frequency conclusion. [logs](apple-planner-evidence/after-runtime.json); existing `ItineraryRouteMap.tsx` lifecycle | Separate authorized Map lifecycle diagnosis, reproduce rapid transitions then verify no exception and retained bounds | New engine, routing/providers / M |
| 2 ISSUE-08 OPEN | P2 | Day list 259g vs Map 257g on Huế route; existing rounding, `TripItineraryView` and engine summaries | Align display rounding in functional scope; compare same trip/day/mode | Calculations / S |
| 3 Data gaps OPEN | P2 | Sample train has no valid coordinates: 4 stops but only 3 geocoded route points | Correct source data, show honest omission; verify actual route | No fabricated coords / M |
| 4 Service coverage UNVERIFIED | P2 | Authenticated save/conflicts, AI confirmation/application, actual PDF/ICS/print outputs not executed | Dedicated account/service smoke tests with disposable trip | No external writes without scope / M |
| 5 Calendar scaling UNVERIFIED | P2 | Current 3-day/11-event geometry passes; 10–20 days/collisions not live tested | Add realistic long/collision fixture and inspect four widths | Stored times/hydration / M |
| 6 Accessibility coverage UNVERIFIED | P2 | Keyboard subset and contrast pairs pass; full AT, 200% zoom and actual OS preferences not tested | Manual AT/zoom/reduced-transparency/motion pass | Focus/dialog semantics / M |
| 7 Map density OPEN | P3 | Price pins cluster across Da Nang/Hue; `PoiMap.tsx` unchanged | Separate marker density design, verify visible identity/selection | Marker contracts / M |
| 8 Catalogue craft OPEN | P3 | Church POIs still classified Chùa; some generic photos | Catalogue correction, not UI camouflage | Real data / S–M |
| 9 Tablet Ideas FIXED | P2 resolved | BEFORE pressed trigger, panel 0×0 at 768; `TripItineraryView.tsx` breakpoint 767 vs lg1023 | Corrected split breakpoint; AFTER panel visible at all four sizes | Existing idea semantics / S |
| 10 Switch/dialog usability FIXED | P2 resolved | Generic min-height distorted switch; metadata unlabeled close controls/Escape missing | Shared hit48×44/track42×26, names/focus trap/Escape verified on Where/When/Who | Existing handlers / S |

### Apple HIG critical review

- **Critical:** rapid-switch exception is still open. It prevents a clean reliability verdict even though the new visual system works in settled usage.
- **High:** [Toggles / Best practices](apple-design-sources/dickwu/references/hig/toggles.md) applied via labels, opposing states and positional thumb cue. [Accessibility / Mobility](apple-design-sources/dickwu/references/hig/accessibility.md) applied via separate hit area, native keyboard controls, Escape and focus restoration. No color-only state dependence.
- **Hierarchy/craft:** [Layout](apple-design-sources/dickwu/references/hig/layout.md), [Typography](apple-design-sources/dickwu/references/hig/typography.md) and [Liquid Glass](apple-design-sources/dickwu/references/hig/liquid-glass.md) applied to spatial grouping, Vietnamese leading and control/content separation. No glass cards/events/forms, no animation dependency. Main/secondary/accent contrast on white 13.08/5.24/6.38:1; canvas 12.13/4.85/5.91:1. Token calculations are not every pixel/background certification.
- **Integration caveat:** Emil reference was installed through trusted installer into audit references and explicitly read. Protected `.agents/skills/apple-design` failed even with scoped permission. Automatic skill discovery remains blocked. Glisse runtime not installed.

### Live walkthrough and protected functions

All three modes visited at four sizes. Calendar event Enter selected Day 3 and mode change retained it. Actual Day 3 route showed Huế/Sông Hương (3 geocoded stops, 3.6km/12min); Calendar optional Map also showed Huế. Settled AI→Map retained Day 3/3 markers/2 paths. Disposable Idea addition/removal restored original 3 ideas and did not change 11 scheduled events. Shared switch Space toggled transit visibility and was restored. Daily disclosure opened without collapsing the day. Stop menu retained time/day/remove/return-Ideas actions.

Customization Escape and metadata focus-trapping/opener restoration verified. Where/When/Who close labels verified; car switch48×44 verified. Notifications, trip tools/export menu, Add-to-day, explanation and POI detail opened/closed in real render. Latest explanation opened while its real information was loading; no claim of successful final network data response for that final check. Earlier detail content verification remains historical. [Add dialog](apple-planner-evidence/add-day-dialog-1536.jpg), [parameters](apple-planner-evidence/parameter-dialog-accessibility-1536.jpg).

Required 8-step journey: **1** add recommended Idea PASS (then remove); **2** Day3 Huế route PASS; **3** transit visibility preference PASS/restored (transport-mode selection present, no route-mode mutation this round); **4** edit menu discovery PASS, persisted scheduled edit NOT RUN; **5** live AI request NOT RUN; **6** review/apply proposal NOT RUN; **7** export discovery PASS, actual download NOT RUN; **8** settled return to same context PASS, rapid switching FAILS as above. Bidirectional marker/list and full Map day-bar/all-days cycle are not re-certified by this iteration; previous source behavior retained. This is partial journey coverage, explicitly not end-to-end service acceptance.

### Regression gates / roadmap / limits

`frontend`: `npm run test:unit` **179/179 PASS**; `npm run typecheck` PASS; `npm run lint:ci` PASS (**0 errors / 91 existing warnings**, max112); `npm run build` PASS (existing >500kB chunk warning). Root `git diff --check` PASS (CRLF notices only). One existing header presentation assertion updated to require date/duration/guests; no functional test removed. Dependencies/backend untouched this iteration. The three preserved Map source files are byte-identical to the pre-Task3 snapshot; existing dirty Map diff belongs to earlier Task1–2.5 work.

Next scope, in order: resolve T3-R01 without engine replacement; align CO₂ display rounding; run authenticated save/AI/export and long-trip/collision/AT scenarios; then user visual acceptance. Do not mark this release-ready, certified, automatically skill-installed or USER-ACCEPTED. Exact changed files and all evidence links are in the living design contract §7 and §11. No reset/stash/commit/push/merge performed.


## 13. Compact layout refinement — 2026-12-05

Bounded follow-up using the same auditor criteria, not a new broad redesign or release approval. [Actual layout notes and evidence](PLANNER_LAYOUT_REFINEMENT_NOTES.md). Four viewport checks: header64px regular/tablet,88px mobile; metadata inside thumbnail; no document overflow; exact toolbar/scope/view/expand/canvas box equality between All and Day1. Daily content rises49px regular/tablet and29px mobile. Whole-page type/content functions retained.

Verified: Map previous/next→Day3 synchronized list; Huế directions coordinates and3markers/2paths; AI return preserved them; All/Day1, Route/Points, expand/list, Ideas3/2unscheduled, settings presence/Escape, Calendar11events and export menu discovery. Duplicated Map day/expand controls are replaced by equivalent shared toolbar access; engine utilities remain contextual. `ItineraryMapPanel` presentation wrapper changed; actual two engines are byte-identical to baseline. No persisted itinerary/transport edits or external service operations.

179tests/TS/lint/build pass (91 existing warnings, bundle warning retained). Fresh final browser log empty; before already records InvalidLatLng(NaN,NaN) under rapid resize, prior `_leaflet_pos`P1 remains OPEN. No broad no-regression certification. Header/tabs/day/map spatial acceptance met for measured sample; authenticated flows/long-trip/AT limits and release disposition from §12 still apply. USER ACCEPTANCE PENDING. No reset/stash/commit/push/merge.

## 14. Map controls / Calendar correction — 2026-12-05

Targeted independent re-check using the same12-dimension skill. [Implementation, required five headings, exact files, four-viewport images and raw evidence](PLANNER_LAYOUT_REFINEMENT_NOTES.md#map--calendar-correction--2026-12-05). This is a scoped follow-up, not a new full eight-step service audit or release score. Earlier engine-byte-preservation statements are historical: this pass changes presentation/control integration in both Map TSX files, with opt-in Planner behavior; no provider, routing algorithm, backend or marker contract replacement.

### Observed facts and scoped scorecard

|Dimension|Scoped score|Evidence / limit|
|---|---:|---|
|A Hierarchy|7.5|Calendar remains primary when Map opens; header64/88px retained.|
|B Density|7.0|Utility bank consolidated; narrow mobile has intentionally smaller simultaneous timetable viewport. Dense pins remain.|
|C Spatial consistency|7.5|Same40×40 utility targets,18px icons,8px gaps and14px right inset in both engines and Calendar.|
|D Component consistency|7.5|Shared real Options/Fit/Zoom component; meaningful point-only weather/geolocation and route-only metrics retained.|
|E Wayfinding|7.5|All action visibly says Xem ngày1; explicit secondary Calendar expansion.5-day columns scroll internally.20-day not tested.|
|F Mental model|7.5|Date/event click retains vertical context; missing train coordinate explanation is honest.|
|G Disclosure|7.5|Map choices are in real options; existing trip tools/customization retained.|
|H Coordination|7.0|11 Calendar events,9 valid mapped POIs; settled scope fits; AI return verified. Existing CO₂ drift remains.|
|I Feedback|6.5|Shared loading/tile failure/route retry presentation; failure path source-reviewed but not network fault-injected. Historical Leaflet P1 open.|
|J Responsive|7.5|Four sizes, no document overflow; Calendar side/bottom panel; mobile utility hit tests pass above navigation.|
|K Accessibility|6.5|Labeled keyboard scroll region/native controls/Escape/focus return; full AT/200%zoom not re-audited.|
|L Craft|7.0|Opaque sticky header, restrained utility styling and preserved type; catalogue/pin craft limits remain.|

Do not average these into a full-product certification. Suggestions visual design was not redone in this correction; its scoped Map controls were exercised. Itinerary and Calendar targeted flows passed; AI/Customization got restoration/presence checks, not full transactional journeys.

### Acceptance checks

- All→Day1→Day2→All at1536×864/1280×800/768×1024/390×844 **without Fit clicks**: actual Leaflet bounds contain all9 POIs, then209/430 route coordinates, then9 POIs. Vertex counts are not place counts. Route URLs/metrics awaited before measurement, avoiding stale Day1 payload being mistaken for Day2.
- Points/Route, Fit/Zoom and actual street/satellite tile changes, marker visibility, options dismissal and preference retention work. Existing mobile guard no longer blocks Planner utility bank; redundant lock button removed. Other POI-map callers keep original guard.
- Calendar07/midday/late17–18 content:11 events, geometry error0px, opaque date header wins actual hit tests. Native date/event clicks retain scrollTop360 through open/day/event/close at all4sizes. Secondary expansion/restore checked desktop/mobile.
- Five-day trip:1176px grid in874px split scroll owner,224px columns and no document overflow. Refresh→reopen populated sample retains11 events; no exact active-workspace restoration claim.
- AI→Map returns to Day1/2route SVG paths. Customization still exposes pacing/transport/transit/local/budget/analysis. No persisted schedule, transport preference or live AI apply performed.
- Final179tests/typecheck/lint/build pass;91existing lint warnings and large-bundle warning remain. Final console warning/error artifact empty. Historical `_leaflet_pos`/InvalidLatLng defect remains open because bounded non-reproduction does not establish a lifecycle fix.

### Findings disposition / remaining roadmap

1. **Calendar scroll overlap / context loss — resolved for tested states.** Isolated/clipped timeline, opaque sticky dates, explicit horizontal-only reveal and retained scroll owner. Verify future changes using native input to avoid locator auto-scroll artifacts.
2. **Map utility inconsistency / inert options — resolved for tested states.** One opted-in control component, actual tile/marker changes and actual bounds measurement; shared versus contextual actions documented.
3. **Calendar Show Map replacement — resolved.** Side/lower panel is default; full expansion requires its own action. Missing coordinates remain visibly explained.
4. **Historical Map lifecycle P1 — OPEN.** Final rapid zoom/mode sequence did not reproduce it; retain prior logs and investigate separately without replacing engines.
5. **CO₂ rounding/data gaps/pin density — OPEN.** No camouflage or fabricated coordinates. Authentication/live AI/export/network-fault/10–20day/AT checks remain unverified as detailed in the notes.

Current code/evidence ready for user review, **USER ACCEPTANCE PENDING**. Existing dirty work preserved; no reset/stash/commit/merge/push. Stop after this correction.

## 15. Task4 revised — contextual transport and Map scope

[Complete root causes, exact files, before/after images, interaction results and separate demo decisions](PLANNER_TASK4_UX_AND_DEMO_VERIFICATION.md). This bounded follow-up supersedes the preceding transport audit's rejected inline editor, not its persistence/data-quality constraints.

- Replaced full inline transport panel with a360px portaled exact-leg popover and mobile bottom sheet. Local draft; Cancel/outside/Escape do not write shared draft or saved state. Save validates the exact supported choice and server acknowledgement. Guest state has disabled Save and no false success. Default connector is one concise row; technical explanations are disclosed on request. Advanced comparison remains separately accessible.
- Scope camera has one Planner owner; no hover-driven city jump or redundant visibility recenter. Day responses are generation/abort guarded; cache identity includes coordinates. Overview validates/deduplicates POIs, uses actual count clusters and receives no invented continuous route. Toolbar no longer contains Xem ngày1; All uses Points, with Route disabled until a day is selected.
- Browser4sizes: popovers/sheet within viewport, no horizontal overflow, no inline panel. Card positions preserved (mobile native-tap retest distinguishes locator auto-scroll). All9POIs represented by6+3clusters with0overview paths; Day1/2settled geometry fits; AI/Transport restore identical All bounds. Layers/marker visibility survive Points/Route. Empty4day disposable trip shows0markers/paths/Fit disabled. Calendar11events and honest missing train coordinates retained.
- Fresh final console log empty for the recorded sequence. Intermediate development missing-prop/HMR error is retained separately and fixed; historical Leaflet reliability P1 is not closed.
-213unit tests/TS/lint/build pass;91existing lint warnings and existing bundle warning remain. No backend/provider/dependency changes. UX rubric checked for hierarchy, density, geometry, component consistency, wayfinding, disclosure, coordination, feedback, responsiveness and keyboard subset; no new universal product score/AT certification.

**Transport demo: NO-GO**, authenticated save/reload browser flow BLOCKED. **Map demo: GO for the rehearsed sample workflow**, with provider/network and historical reliability limits stated in the full report. Mixed-mode aggregation and per-leg motorcycle/bus/walk remain unsupported. Test Guest trip **Kiểm thử Task4 — chuyến tạm** remains named locally; no original trip deleted. Existing dirty work preserved, no reset/stash/commit/merge/push. USER ACCEPTANCE PENDING.

## 16. Task 5 — functional verification and bounded demo readiness (2026-12-06)

[Full scenario matrix, actual screenshots, fixes and verified-only walkthrough](PLANNER_TASK5_FUNCTIONAL_AND_DEMO_READINESS.md).

- **New reproduced P1 fixed:** standalone AI drawers from Suggestions and Calendar had no visible close button; at 390px the full-width drawer covered its dismissible backdrop. Escape worked, but touch navigation lacked an exit. Both parent wrappers now provide a stationary 44px-height close action and a constrained chat body. Actual browser close/return passed at 390px from both entry points and on desktop; regression renders both real JSX entry points and invokes their close callback. Inline AI and Map engine remain unchanged.
- **Local persistence newly observed:** four-day disposable Guest trip; add four suggestions, schedule, edit 09:30 time/note, cancel and confirm optimizer, refresh and reopen. All ten activity texts/order/times matched after reload. Four→twelve day extension and end date 22/12 survived another reload. This is local/origin-specific evidence, not authenticated persistence.
- **Scope/coordination newly observed:** Points All→1→2→All had 9→3→3→9 valid coordinates, all inside fitted bounds. Card→pin and pin→card selection worked. Calendar retained 551px vertical scroll after Map close; twelve-day internal horizontal/vertical scroll worked at desktop/mobile. Three additional rapid mode cycles had no captured runtime exception. Historical `_leaflet_pos` P1 remains open because it was not reproduced/root-caused here.
- **Earlier 6+3 clusters explained:** sample has eleven activities; Mì Quảng Bà Mua has no resolved coordinates in the current sample plan/loaded catalogue, and Tàu di sản is a transport activity represented by an unlinked POI template stop. Both show honest missing-coordinate notices. This is not a rest exclusion or marker-cap explanation. No coordinates were invented. A separate curated home-package record for Mì Quảng does not establish a valid live sample linkage.
- **Remaining observed P2s:** one-stop route reports 0m/1p/0g without a travel leg; route optimization can retime An Nhiên outside displayed opening hours (warning shown); Guest view switches can prompt unsynced-close confirmation; Guest banner is tall on mobile. These remain outside Task 5's P0/P1-only fix scope.
- **Actual live AI BLOCKED:** submitted change request returned a service error; no proposal/accepted-change PASS claimed. Authenticated transport save/reload still BLOCKED without valid credentials. ICS actually downloaded and contained ten VEVENTs; packing checklist opened. Actual PDF/print/share output and provider-failure injection not tested.
- Final checks: **214/214 unit + 69/69 additional targeted contracts**, TS, lint and build PASS; 91 lint warnings and large-chunk warning remain. Four required viewports inspected. Bounded rubric/limits are in the report; no accessibility certification claimed.

**CONDITIONAL GO for the rehearsed Guest/local workflow only; NO-GO for claiming all features verified end-to-end.** Task 5 stops here. No backend/provider/dependency changes, reset/stash/commit/merge/push, or Task 6. Named local disposable draft remains `Kiểm thử Task 5 E2E — bản nháp riêng` (12 days).

## 17. Task 6 — visual acceptance audit (2026-12-06)

[Full scorecards, ranked findings, before/after evidence, changed files and acceptance matrix](PLANNER_TASK6_VISUAL_ACCEPTANCE.md). This entry supersedes no Task5 functional blocker.

**Standard populated Calendar and day navigation: bounded PASS. Whole Planner: VISUAL ACCEPTANCE FAIL.** All four required viewports were inspected at100%zoom using the same17-activity five-day sample. Header77→61px, hour72→64px; all17 texts/times unchanged and proportional duration heights verified. Full-name details, overlap lanes, Enter/Escape and contextual Map scroll preservation observed. Real15-minute appointment remains a small touch target; narrow-header metadata truncation remains P2.

Map All contains13/13 actual geocoded scheduled locations, day1/2/3 each3/3; bar and Map selector synchronize. Zoomed bounds survive Customization and AI return exactly. One Planner resize owner and explicit scope/visibility handling replace the competing presentation behavior. Count/fit diagnostics now distinguish actual last fit from current inputs. Route vertices are not reported as POI count. Original empty All screenshot was not reproduced in the controlled before state; do not claim a conclusively reproduced root cause or universal lifecycle fix.

Real city clusters,36px POI targets, selected identity/category/price and broad-city drill-down improve marker comprehension. Full Map limitation disclosure remains behind an info control. **Settled tile-edge artifacts remain visible and unresolved (P1 T6-01); Map-bearing screens fail visual sign-off.** Opaque/style/filter/DPR/native-asset/compositor checks and failed experiments are recorded; no concealment, provider replacement or catch-and-ignore fix was introduced. Historical Leaflet exception stays OPEN.

All218unit tests, TS, lint and build pass, with91existing lint warnings and existing bundle warning. Guest test-only draft `Kiểm thử Task 6 — giao diện` remains local; no original sample mutation/deletion. Authenticated save/reload, accepted live-AI change, provider outage and full AT/contrast certification are NOT VERIFIED. Baseline preservation check passes. No backend, unrelated page, dependency, reset/stash/commit/merge/push/branch change. Implementation→verification→report complete for this iteration; unresolved visual acceptance issues are explicitly left open. No Task7 started.
