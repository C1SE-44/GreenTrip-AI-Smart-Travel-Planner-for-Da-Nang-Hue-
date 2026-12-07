# GreenTrip Component Inventory, Statistics & Consolidation Specification

**Goal:** Ensure every screen that performs the same display or interaction purpose uses **one canonical component** and **one Apple iOS 26 + Explore visual language** — removing ad-hoc duplicates and trimming dead or low-value UI clutter.  
**Related Specs:** [GREENTRIP_UNIFIED_UI_SYSTEM.md](file:///D:/ĐỒ%20ÁN/repo-develop/docs/ui-audit/GREENTRIP_UNIFIED_UI_SYSTEM.md) · [HOME_UX_AUDIT_AND_STANDARD.md](file:///D:/ĐỒ%20ÁN/repo-develop/docs/ui-audit/HOME_UX_AUDIT_AND_STANDARD.md)

---

## 1. Codebase Component Statistics (Verified Snapshot)

### 1.1 Component Distribution (`frontend/src`)
- **Total UI `.tsx` files:** **106** (`100` in `src/components/` across 13 folders + `6` in `src/pages/`)

| Folder | Count | Key Files / Role |
|---|---:|---|
| `components/planner` | **47** | `TripItineraryView.tsx` (5,086L), `TripOverviewView.tsx` (2,846L), `ItineraryRouteMap.tsx` (1,589L), `IdeationChatView.tsx` (1,401L), `TripParametersForm.tsx` (1,231L), `CreateTripCopilotModal.tsx` (1,187L), `TripCalendarView.tsx` (791L) |
| `components/ui` | **14** | `AppPillButton.tsx`, `AppSectionHeader.tsx`, `AppSegmentedTrack.tsx`, `AppModalShell.tsx`, `SmoothSegmentedTabs.tsx`, `PoiImage.tsx`, `Badge.tsx`, `ConfirmDeleteModal.tsx`, `FavoriteHeartButton.tsx`, `Button.tsx`, `Input.tsx`, `Skeleton.tsx`, `Logo.tsx`, `InterestChipsSelector.tsx`, `MorphButton.tsx` (note: 14 original + 2 added primitives - legacy audit tracked inline) |
| `components/landing` | **10** | Marketing showcase sections (`LandingPage.tsx`) |
| `components/poi` | **6** | `PoiMap.tsx` (1,987L), `PoiDetailSection.tsx` (1,880L), `ExploreFilterModal.tsx` (1,396L), `ExplanationModal.tsx` (668L), `PoiCard.tsx` (414L), `CommunityGreenRating.tsx` (91L) |
| `components/auth` | **4** | `OnboardingModal.tsx` (1,049L), `LoginModal.tsx` (779L), `PasswordStrengthField.tsx` (149L), `GoogleSignInButton.tsx` (72L) |
| `components/account` | **4** | `ProfileSettingsPage.tsx` (459L), `AvatarCropModal.tsx` (274L), `AccountMenu.tsx` (170L), `ChangePasswordForm.tsx` (141L) |
| `components/studio` | **4** | Studio showcase tools |
| `components/saved` | **3** | `SavedPlacesView.tsx` (1,474L), `BuildTripFromCollectionModal.tsx` (667L), `SaveToCollectionModal.tsx` (342L) |
| `components/layout` | **3** | `Navbar.tsx` (253L), `MobileNotchedTabBar.tsx` (142L), `AuthLayout.tsx` (100L) |
| `components/home` | **2** | `HomeDashboardView.tsx`, `TripPackagesSection.tsx` |
| `components/common` / `explore` / `admin` | **3** | `ErrorBoundary.tsx` (82L), `ExplorePoiCard.tsx` (291L), Admin dashboard widgets |
| `pages/` | **6** | `ExplorePage.tsx` (3,179L), `AdminDashboardPage.tsx` (595L), `DemoQrPage.tsx` (554L), `NotFoundPage.tsx` (412L), `LandingPage.tsx` (289L), `VerifyEmailPage.tsx` (177L) |

### 1.2 Shared Primitive Adoption Across Major Workspace Screens
Measured directly across JSX imports and raw HTML elements:

| Screen / Module | `AppPillButton` | `AppSectionHeader` | `SmoothSegmentedTabs` | `ExplorePoiCard` | Raw `<button>` | Raw `<select>` | Status |
|---|---|---|---|---|---:|---:|---|
| `HomeDashboardView.tsx` | Yes | Yes | Yes | Yes | 13 | 1 (`.gt-glass-select`) | **Unified** |
| `TripPackagesSection.tsx` | Yes | Yes | Uses `AppSegmentedTrack` | Package 16:9 card | 7 | **0** | **Unified (+Batch 0)** |
| `ExplorePage.tsx` | Yes | Yes | Yes | Yes | 36 | 0 | **Unified** |
| `SavedPlacesView.tsx` | **Unified** | Yes | Yes | Yes | **0** `<select>`, full `AppSegmentedTrack`/`AppPillButton`/`AppModalShell` | **Batch 1 Done** |
| `ExploreFilterModal.tsx` | **Unified** | No | No | No | `AppModalShell` + `AppPillButton` chips | **0** | **Batch 2 Done** |
| `PoiDetailSection.tsx` | **Unified** | No | Yes | No | `SmoothSegmentedTabs` + `AppPillButton` + `AppModalShell` | **0** | **Batch 3 Done** |
| `IdeationChatView.tsx` | **Unified** | Uses chat header | No | Suggested POI strip | `AppModalShell` + `AppPillButton` + Liquid Glass composer on white canvas | **0** | **Batch 4 Done** |
| `TripOverviewView.tsx` | **Unified** | Uses `TripHeader` | Uses `TripHeader` | Removed unused `PoiCard` import | `AppPillButton` + Liquid Glass composer | **0** | **Batch 4 Done** |
| `TripItineraryView.tsx` | Yes | No | Custom day pill bar | Uses `RecommendationPoiCard` | **96** | 1 | **Unified Planner UI** |

### 1.3 Import Frequency of Shared Primitives (`frontend/src`)
- `Button.tsx` (legacy): **3** files (`SaveToCollectionModal.tsx`, `VerifyEmailPage.tsx`, `index.ts`) → superseded by `AppPillButton` (**10** files)
- `AppSectionHeader.tsx`: **7** files
- `SmoothSegmentedTabs.tsx`: **6** files
- `PoiImage.tsx`: **16** files · `Badge.tsx`: **15** files · `ExplorePoiCard.tsx`: **4** files · `TripCoverCard.tsx`: **2** files
- **Newly added in Batch 0:** `AppSegmentedTrack.tsx`, `AppModalShell.tsx` (adopted in `TripPackagesSection.tsx`)

---

## 2. Ten Canonical Reusable UI Component Families

Rule: **Same display or interaction purpose = exact same canonical component from `@/components/ui` or `@/components/explore|planner`.**

| # | Family | Canonical Component / CSS Class | Intended Purpose | Prohibited Ad-hoc Replacements |
|---|---|---|---|---|
| **1** | **Action & Filter Pills** | `AppPillButton` | Primary (`primary`), Brand (`brand`), Secondary filter chip (`secondary`), Tinted (`tinted`), Ghost (`ghost`) pill buttons with `active:scale-[0.97]` | Custom `rounded-full border px-...` `<button>` strings; legacy `ui/Button.tsx` |
| **2** | **Section / Workspace Underline Tabs** | `SmoothSegmentedTabs` | Top-level in-place tab navigation (`Explore`, `Home`, `Saved`, `Planner`, `PoiDetail`) | Hand-coded `border-b-2` tab button arrays; placing cross-route links inside a `tablist` |
| **3** | **Compact Choice Switchers** | `AppSegmentedTrack` | 2–4 mutually exclusive filter choices (Duration `2/3 ngày`, Budget `₫/₫₫/₫₫₫`, View switch, City scope) | Stretched native `<select>` elements for 2–4 static choices |
| **4** | **Editorial Section Headers** | `AppSectionHeader` | Consistent `H1`/`H2` (`-0.025em`), optional uppercase eyebrow, 1-line subtitle, and right-aligned action slots | Bespoke `flex justify-between` heading wrappers |
| **5** | **Destination / POI Cards** | `ExplorePoiCard` (+ compact `RecommendationPoiCard`) | Borderless photo-first POI discovery cards with `PoiImage`, `FavoriteHeartButton`, concise district + city line, `gt-tabular` rating | Legacy bordered `PoiCard.tsx` or inline card markup |
| **6** | **Trip & Package Cards** | `TripCoverCard` (`featured`/`compact`) & `.gt-package-card` (`16:9`) | User trips on `/planner` (`TripCoverCard`) and curated packages on `/home` (`.gt-package-card`) | Custom trip rows/boxes with mismatched border radii |
| **7** | **Anchored Filter Popover** | `.gt-liquid-glass-popover` (`home-presentation.css`) | Floating Regular Liquid Glass filter panels anchored `origin-top-right` (`0px` grid shift, `Escape` + outside click, only `> 0` count options) | Inline filter boxes that push cards down off-screen; clickable `0`-count dead-end chips |
| **8** | **Modal & Sheet Chrome** | `AppModalShell` | Standard dialog overlay (`bg-neutral-950/55 backdrop-blur-[2px]`), `rounded-[24px]`, `Escape` + backdrop dismissal, sticky header & optional footer | Copy-pasted `fixed inset-0 z-[...]` modal divs per feature |
| **9** | **Media & Clear Glass Photo Badges** | `PoiImage` + `.gt-clear-glass-pill` + `Badge`/`CityTag`/`EcoBadge` | Safe lazy/eager POI photography + Clear Liquid Glass chips strictly over photo scrims | Unprotected `<img>` tags; translucent glass over non-media white cards |
| **10** | **Floating AI Composer Capsule** | `.gt-home-composer-pill` | Translucent Regular Liquid Glass AI input dock (transparent wrapper, specular rim, zero opaque gradient strip behind bar) | Solid opaque gradient walls masking scrolling content beneath the bar |

---

## 3. Duplicate Clusters & Consolidation Rules ("Cùng mục tiêu → Làm giống nhau luôn")

1. **POI Cards (`3` variations → `1` system):**
   - `ExplorePage`, `HomeDashboardView`, `SavedPlacesView`, and Planner Trips Hub already use `ExplorePoiCard`.
   - `TripOverviewView` still imports legacy `PoiCard.tsx` (`414`L). Migrate `TripOverviewView` onto `ExplorePoiCard` (or compact `RecommendationPoiCard`) in Batch 4, then retire `PoiCard.tsx`.
2. **Filter Panels (`3` separate implementations → `1` standard):**
   - `TripPackagesSection` uses **`.gt-liquid-glass-popover` + `AppSegmentedTrack` + `AppPillButton`** (reference standard).
   - `SavedPlacesView` currently uses `2` native `<select>` dropdowns and custom pill buttons → migrate to `AppSegmentedTrack` + `AppPillButton` in Batch 1.
   - `ExploreFilterModal` (`1,396`L) uses a bespoke modal shell and raw filter chip buttons → wrap with `AppModalShell`, `AppSegmentedTrack`, and `AppPillButton` in Batch 2.
3. **Modal Dialogs (`10+` bespoke wrappers → `AppModalShell`):**
   - `PackageDetail` is now migrated to `AppModalShell` (Batch 0).
   - Next targets: `SaveToCollectionModal`, `BuildTripFromCollectionModal`, `ExploreFilterModal`, `AddToTripModal`, `ItineraryAddPlacesModal`, `PlannerAddIdeasModal`, `TripBudgetModal`, `TripPreferencesModal`, `ExplanationModal`.
4. **Place Pickers (`3` overlapping modals → shared shell & card pattern):**
   - `AddToTripModal.tsx` (Explore), `ItineraryAddPlacesModal.tsx` (Itinerary), and `PlannerAddIdeasModal.tsx` (Ideas) perform the same flow ("search/select POI + assign to trip/day"). Standardize all three on `AppModalShell` + `AppPillButton` + compact `ExplorePoiCard`/row pattern in Batch 2.
5. **Detail Tabs & Headers (`PoiDetailSection.tsx`, `IdeationChatView.tsx`, `TripOverviewView.tsx`):**
   - `PoiDetailSection` (`1,880`L) uses `31` custom buttons and custom tab styling → adopt `SmoothSegmentedTabs` (`Overview / Menu / Hướng dẫn / Vị trí`) and `AppPillButton` in Batch 3.
   - `IdeationChatView` (`1,401`L) and `TripOverviewView` (`2,846`L) adopt `AppSectionHeader`, `AppPillButton`, and unified Regular Liquid Glass `AiPromptComposer` in Batch 4.

---

## 4. Trim & Dead-Code Cleanup Plan ("Chỗ nào không có ích thì cắt bớt")

### 4.1 Verified Zero-Import Dead Files Deleted in Cleanup Batches (Batch 1 & Batch 4)
- `frontend/src/components/ui/Card.tsx` (`23`L) — deleted in Batch 1 (`0` imports in `src/`, `0` test references).
- `frontend/src/components/planner/PlannerOutlineRail.tsx` (`166`L) — deleted in Batch 1 (`0` imports in `src/`, `0` test references).
- `frontend/src/components/planner/PlannerPopover.tsx` (`48`L) — deleted in Batch 1 (`0` imports in `src/`, `0` test references).
- `frontend/src/components/ui/Button.tsx` (`59`L) — retired & deleted in Batch 4 after migrating `SaveToCollectionModal.tsx` & `VerifyEmailPage.tsx` onto `AppPillButton`.
- Unused imports flagged by ESLint (`no-unused-vars`) inside `ExplorePage.tsx`, `ItineraryRouteMap.tsx`, and `TripItineraryView.tsx`.

### 4.2 Legacy Files Retained Temporarily (Test-Referenced Only — Zero Live App Usage)
Do NOT delete until their corresponding unit tests are updated/migrated:
- `ItineraryEditor.tsx` (`692`L) — referenced by `tests/itinerary-scheduling.test.mjs`
- `ItineraryIdeasCarousel.tsx` (`289`L) — referenced by `tests/planner-sync-logic.test.mjs`, `tests/poi-image.test.mjs`
- `MorphButton.tsx` (`174`L) — referenced by `tests/morph-components.test.mjs`
- `PoiCard.tsx` (`414`L) — unused import removed from `TripOverviewView.tsx` in Batch 4 (`0` live app imports); retained for `tests/poi-image.test.mjs`.

### 4.3 UI Clutter Rules (Keep Functionality, Cut Visual Noise)
1. **Zero duplicated filter chips:** Never repeat outer quick-filter chips inside a secondary filter popover/modal.
2. **Zero clickable `0`-count dead ends:** Filter out options whose current resolved count is `0` (unless currently active).
3. **Replace 2–4 item `<select>` boxes inside toolbars/filters** with compact `AppSegmentedTrack` pills; reserve `.gt-glass-select` (single custom chevron, suppressed inner focus outline) only for dense inputs like Hero city selection.
4. **Keep `tablist` pure:** Never place route navigation buttons (`Lịch trình`, `Bản đồ`) inside a category filter `tablist`.
5. **Concise labels on `200px` sidebar:** Keep footer prompts concise (`"Đăng nhập ngay"`) so text never truncates mid-word.

---

## 5. Phased Execution Roadmap

| Batch | Target Scope | Key Consolidations | Verification Gate |
|---|---|---|---|
| **Batch 0 (Done)** | `@/components/ui` + `TripPackagesSection.tsx` + CSS | Added `AppSegmentedTrack` & `AppModalShell`; migrated `PackageDetail` & package filters; fixed Chromium double caret CSS | `typecheck`, `219/219` tests, `lint:ci`, `build` |
| **Batch 1 (Done)** | **Saved Workspace (`/saved`) + Dead File Purge** | Unified `SavedPlacesView.tsx`, `SaveToCollectionModal.tsx`, `BuildTripFromCollectionModal.tsx` (`AppModalShell`, `AppSegmentedTrack`, `AppPillButton`, removed 2 `<select>`s); deleted `ui/Card.tsx`, `PlannerOutlineRail.tsx`, `PlannerPopover.tsx` | Automated suite + live `/saved` screenshots (`1280×800`, `1536×864`) |
| **Batch 2 (Done)** | **Modal Shell & Picker Migration (`Explore`, `Trip`, `Itinerary`, `Planner`)** | Extended `AppModalShell` (`headerExtra`, `zIndexClass`, `ariaDescribedBy`, `bodyClassName`, `footerClassName`); migrated `ExploreFilterModal.tsx`, `AddToTripModal.tsx`, `ItineraryAddPlacesModal.tsx`, `PlannerAddIdeasModal.tsx` onto `AppModalShell` + `AppPillButton` + `AppSegmentedTrack` + `SmoothSegmentedTabs` | Automated suite + live `/explore` & `/planner` modal checks (`1280×800`, `1536×864`) |
| **Batch 3 (Done)** | **POI Detail Overlay & KG Explanation** | Standardized `PoiDetailSection.tsx` & `ExplanationModal.tsx` onto `SmoothSegmentedTabs` (`Overview / Menu / Guides / Map`), `AppPillButton`, and `AppModalShell` (amenities, reviews, KG explanation) | Automated suite + live `PoiDetailSection` & `ExplanationModal` checks (`1280×800`, `1536×864`) |
| **Batch 4 (Done)** | **AI Copilot & Legacy Retirements** | Upgraded `AiPromptComposer.css` to Regular Liquid Glass; unified `IdeationChatView.tsx` (`#FFFFFF` canvas, transparent dock, `AppPillButton`, `AppModalShell`), `TripOverviewView.tsx` (`AppPillButton`, removed `PoiCard` import), and `VerifyEmailPage.tsx`; retired & deleted `ui/Button.tsx` | Automated suite + live `/chat` & Planner Copilot screenshots (`1280×800`, `1536×864`) |
