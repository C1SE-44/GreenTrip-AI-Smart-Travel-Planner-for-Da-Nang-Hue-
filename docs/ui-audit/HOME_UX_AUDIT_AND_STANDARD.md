# GreenTrip `/home` Strict UX Audit, Root-Cause Fixes & Reusable Discovery UI Standard

**Scope:** `HomeDashboardView.tsx`, `TripPackagesSection.tsx`, `tripPackages.ts`, `home-presentation.css`, `discovery-workspaces.css`, `AccountMenu.tsx`  
**Reference Skills Applied:**
- `.agents/skills/apple-ios26-liquid-glass/SKILL.md` (Apple HIG Two-Layer Liquid Glass Architecture, Regular vs. Clear glass, Color Budget, Scroll-Edge Effects, Accessibility fallbacks)
- `docs/ui-audit/apple-design-sources/emilkowalski/apple-design/SKILL.md` (Pointer-down response `scale(0.97)`, Spatial origin anchoring, Size-specific tracking, `tabular-nums`, Apple 8 Design Principles)
- `design-taste-frontend` (`tasteskill 2.5.1` — real photography lead, equal edges, `1.03` hover zoom, crisp single-accent restraint, zero slop)
- `.agents/skills/greentrip-ui-auditor/SKILL.md` (12-dimension rubric, layout shift & stacking audit, real browser evidence)

---

## 1. Executive Summary & 12-Dimension Scorecard (Before Fix vs. After Redesign)

| # | Dimension | Before Fix | After Fix | Key Evidence & Architectural Shift |
|---|---|---:|---:|---|
| **A** | **Visual Hierarchy** | 6.5 | **8.8** | Reduced Hero height (`228px -> 208px`), tightened section gap (`28px -> 24px`), switched covers to `aspect-[16/9]` so all 3 Row-1 cards + price + `Xem hành trình` clear the floating AI capsule at `1536×864`. |
| **B** | **Information Density** | 5.0 | **8.7** | Eliminated 5 duplicated filter pills, removed 4 clickable `0`-count dead-end pills, replaced 193px inline filter box with compact floating popover. |
| **C** | **Spatial Consistency** | 6.0 | **8.8** | Centered fluid canvas (`max-w-[1360px]`) eliminates 302px right empty gutter; equalized Experience Group card heights (`min-h-[96px]`); fixed stray space in `"Chào bạn , chọn..."`. |
| **D** | **Component Consistency** | 6.5 | **9.0** | Replaced 2 tall native `<select>` boxes in package filters with Apple pill segmented tracks; unified Hero city `<select>` with custom chevron & `.gt-glass-select` pill focus ring. |
| **E** | **Navigation & Wayfinding** | 5.5 | **8.8** | Removed `"Lịch trình"` route-jump item from in-place category `tablist` (restoring Apple HIG Familiarity); added smooth scroll-into-view on `"Xem tất cả 28 gói"` + bottom `"Thu gọn về 3 gói"` control. |
| **F** | **User Mental Model** | 4.5 | **9.0** | Fixed ID-based POI bridge in `tripPackages.ts` so all **28/28** curated packages resolve against live 556-POI API (`0` empty themes instead of 14 missing packages). |
| **G** | **Progressive Disclosure** | 4.0 | **9.2** | Converted card-pushing `#trip-package-filters` inline drawer (`+205px` layout shift) into an anchored **iOS 26 Regular Liquid Glass Popover** (`0px` grid shift, `Escape` + click-outside dismissal). |
| **H** | **Cross-Component Coordination** | 7.0 | **8.8** | Quick destination bar, Liquid Glass filter popover, active counter badge (`popoverActiveCount`), live result counts (`gt-tabular`), and `PackageDetail` share single source state cleanly. |
| **I** | **Feedback & Error Recovery** | 6.5 | **8.8** | Pointer-down `active:scale` compression across pills/cards, live `Xem X gói` CTA count inside filter popover, accessible empty/loading/error states preserved. |
| **J** | **Responsive Behavior** | 6.0 | **8.5** | Outer quick bar shrinks from 6 to 4 crisp destination pills (fits 1 line down to ~768px); `.gt-discovery-tabs` gains mobile/tablet right-edge scroll fade mask (`<1024px`). |
| **K** | **Accessibility (WCAG 2.2 AA)** | 7.5 | **9.0** | Added `@supports not (backdrop-filter)`, `prefers-reduced-transparency`, `prefers-contrast: more`, `prefers-reduced-motion`; keyboard `Escape` closes popover; `aria-pressed` / `aria-expanded` complete. |
| **L** | **Visual Craft (Apple + Taste)** | 6.0 | **9.0** | True Two-Layer Liquid Glass (`gt-liquid-glass-popover` & `gt-home-composer-pill` with specular top rim, zero opaque gradient strip behind composer, `gt-clear-glass-pill` over photos, `gt-tabular`). |
| — | **Overall Score** | **5.9 / 10** | **8.9 / 10** | Ship-ready for first-time travelers; fixes all P0 data/filter blockers and sets reusable standard for remaining GreenTrip modules. |

---

## 2. Post-Mortem of P0 Bugs Found During User & Code Audit

### 2.1 Why 14 of 28 Packages Disappeared (`Check-in 0`, `Cà phê & chill 0`, `Làng nghề & mua sắm 0`, `Đà Nẵng – Huế 0`)
1. `PACKAGE_DEFINITIONS` in `frontend/src/components/home/tripPackages.ts` declares **28 curated packages** (2 per theme across all 14 themes).
2. In SSR / empty-API test mode (`resolveTripPackages([])`), all 28 resolve cleanly from `tripPackagePois.json`.
3. In live browser mode (`556` POIs fetched from `/api/pois`), `mergeTripPackagePois(pois)` executed `{ ...curatedPoi, ...poi }` — overwriting curated `name` and sometimes contact fields with updated live PostgreSQL records (e.g., `"Mì Quảng Bà Mua"` → `"Mỳ Quảng Bà Mua"`, `"Chợ Bắc Mỹ An (Thiên Đường Ăn Vặt Giá Sinh Viên)"` → `"Chợ Bắc Mỹ An"`, `"Khách Sạn Pilgrimage Village"` → `"Pilgrimage Village Boutique Resort & Spa"`, `"Chùa Từ Hiếu & Làng Mai"` → `"Chùa Từ Hiếu (Tổ Đình Từ Hiếu)"`, `"Đỉnh Đèo Hải Vân & Di Tích Hải Vân Quan (Phía Bắc – Huế)"` → `"Đỉnh Đèo Hải Vân & Di Tích Hải Vân Quan (Phía Bắc)"`).
4. Subsequent `findPoiByName()` lookup checked **exact normalized strings only** against `stop.names` / `stay.names` and returned `undefined` — silently dropping 14 packages (50%).
5. **Fix:** Built `CURATED_POI_ID_BY_CITY_NAME` mapping canonical curated `(city, normalizeName(name))` → `poi.id`, added curated contact fallbacks during merge, and updated `findPoiByName()` to fall back to `availablePoisById.get(curatedId)` while retaining live API ratings, status, and names. Added permanent regression test in `tests/trip-packages.test.mjs`.

### 2.2 Why `"Xem tất cả 14 gói"` Felt Broken
- Clicking `"Xem tất cả"` changed visible count `3 → N`, but at `y = 0` scroll only Rows 2+ appended *below* the fold (`y > 847px`) with zero scroll cue, while the bottom AI bar overlapped Row 1's CTAs.
- **Fix:** Expanding smoothly scrolls `#trip-packages` to top of viewport (`scrollIntoView`), reveals the expanded multi-row grid immediately, and places a centered `"Thu gọn về 3 gói"` control at the end of the expanded grid.

### 2.3 Why `"Lọc gói"` Failed Apple HIG & Taste Craft
- Previously rendered an inline `193px` bordered grey drawer above cards (pushing cards down `205px`), duplicated all 5 outer chips, showed enabled `0`-count dead ends, and used 2 stretched `<select>` inputs with misaligned vertical text.
- **Fix:** Replaced with a zero-shift **Anchored Regular Liquid Glass Popover** (`gt-liquid-glass-popover`) featuring segmented Duration & Budget tracks, dynamically filtered non-zero Theme pills, live `Xem {N} gói` confirm button, `Escape` + outside-click dismissal, and zero duplicated pills against the outer Destination bar.

---

## 3. GreenTrip Reusable Discovery & Filter UI Standard (Quy chuẩn tái sử dụng)

Every upcoming GreenTrip module (`/chat` Copilot, `PoiDetailSection`, `/saved` filters, `/explore` filter popover) must conform to these non-negotiable standards:

1. **Strict Two-Layer Liquid Glass Rule (`apple-ios26-liquid-glass`):**
   - **Content Layer:** Always opaque `#FFFFFF` or neutral `#F5F5F5` cards (`PoiCard`, `TripCoverCard`, itinerary rows). Never place `backdrop-filter` blur on list rows or normal content cards.
   - **Functional Layer:** Reserve `.gt-liquid-glass-popover` (Regular glass: `blur(24px) saturate(185%)`, light top specular inset `rgba(255,255,255,0.96)`, soft ambient shadow) for floating utility bars, anchored filter popovers, and the bottom AI composer (`gt-home-composer-pill`); reserve `.gt-clear-glass-pill` (`rgba(18,28,23,0.56)` + `blur(12px)`) exclusively over photography scrims.
   - Never paint an opaque gradient strip behind a floating glass bar (`background: transparent` on outer sticky container).
   - Every glass class MUST include `@supports not (backdrop-filter)`, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, and `@media (prefers-reduced-motion: reduce)`.

2. **Anchored Filter Popover Standard (Zero Layout Shift & Zero Dead Ends):**
   - Secondary filter drawers/menus on discovery grids MUST float as an anchored popover (`z-50`, `origin-top-right`, click-outside + `Escape`) rather than pushing content grids off-screen.
   - **Never duplicate** outer quick-filter chips inside the popover: partition dimensions cleanly (e.g., Destination outside; Duration, Budget, Themes inside).
   - **Never show clickable `0`-count filter chips** unless already selected (`availableThemeOptions.filter(item => item.count > 0 || active)`).
   - Replace short discrete `<select>` options (2–4 choices) inside popovers with tactile segmented pill tracks.

3. **Tactile Physics, Typography & Form Hygiene (`emilkowalski/apple-design`):**
   - Interactive pills and clickable cards must respond on pointer-down (`active:scale-[0.97]` / `active:scale-[0.985]`).
   - Apply `gt-tabular` (`font-variant-numeric: tabular-nums`) on all prices, stop counts, day counts, ratings, and filter counters so numbers never jitter when filters update.
   - Native `<select>` controls inside rounded glass pills MUST carry `.gt-glass-select` (suppressing harsh rectangular inner focus rings) with `appearance-none` + custom right `<ChevronDown />` while delegating focus feedback to the parent capsule (`focus-within:ring-2`).
   - Never place a page navigation link inside a `role="tablist"` alongside in-place filters (`Lịch trình` belongs in the primary sidebar, not category filter tabs).

4. **Pre-Ship Visual & Responsive Gate (`greentrip-ui-auditor`):**
   - Verify above-the-fold CTA clearance above any sticky bottom bar at both `1536×864` and `1280×800`.
   - Verify no truncated account footer/sidebar strings (`Đăng nhập ngay` fits comfortably inside `200px` sidebar).
   - Verify symmetrical container widths (no `>150px` dead gutter at `1536×864`) and zero horizontal overflow.
