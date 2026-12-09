# GreenTrip Unified Design System & Component Consolidation Blueprint

**Authoritative Pilot:** Explore DNA + Taste Skill (`design-taste-frontend` 2.5.1) + Apple iOS 26 Liquid Glass (`apple-ios26-liquid-glass` + `emilkowalski/apple-design`)  
**Status:** Full Consolidation Complete (Batches 0–6): Explore, Home (`/home`), Trips Hub (`/planner`), Unified Single-Screen Planner (`Danh sách | Lịch giờ` + side-by-side `Gợi ý`), Saved (`/saved`), Profile (`/profile`), 4 Core Modals, POI Detail & KG Explanation, AI Copilot (`/chat` + `TripOverviewView` + Regular Liquid Glass `AiPromptComposer`), and Landing Page (`/` + Floating Liquid Glass `Navbar`) all unified onto the shared tokens & primitives; `ui/Button.tsx` & dead files retired. Full inventory & audit record: `docs/ui-audit/GREENTRIP_COMPONENT_CONSOLIDATION_SPEC.md`.

---

## 1. Why Pages Felt Disjointed & What Each Source Contributes

Your teammates built pages independently without shared tokens or card/button primitives:
- **Explore** used crisp `#FFFFFF` ground, neutral `#0A0A0A` / `#525252` ink, `#047857` emerald accents, `SmoothSegmentedTabs`, borderless photo-first `ExplorePoiCard`, and `rounded-full` pills.
- **Planner** previously used custom muddy sage greens (`#F4F7F5` / `#20352B` / `#607067` / `#2E6A50`), boxed bordered cards, and different button shapes.
- **Saved / Home / Copilot** also duplicated section headers, pill buttons, and cards inline.

| Guideline / Inspiration | Concrete Rules Adopted in GreenTrip | What Was Intentionally Excluded |
|---|---|---|
| **Explore Winning Pattern** | `#FFFFFF` canvas, neutral `#0A0A0A` / `#525252` typography, `#047857` emerald accent, `SmoothSegmentedTabs` (`variant="underline"`), borderless photo-first POI cards with 3-tier captions | Raw ad-hoc Tailwind pill strings repeated in JSX |
| **Taste Skill (`2.5.1`)** | One token system, equal left/right content edges, real destination photography first, clean hover zoom (`1.03`), tactile press (`active:scale-[0.97]`), concise district + city labels | Marketing hero templates, WebGL shaders, automated marketing landing-page `gate.mjs` hooks |
| **Apple iOS 26 Liquid Glass** | Strict 2-layer discipline (opaque content vs floating glass controls), full-bleed Map with floating glass toolbar & unified utility capsule, Clear Glass price badge over photography, accessible reduced-transparency/motion fallbacks | Installing external Liquid Glass libraries (`glisse`), putting blur on normal content rows/cards |

---

## 2. Unified Design Tokens (`frontend/src/styles/greentrip-tokens.css`)

All future pages and components must import or consume these CSS tokens (instead of hardcoding `#20352B`, `#607067`, `#2E6A50`, `#1D1D1F`, etc.):

| Token | Value | Role |
|---|---|---|
| `--gt-bg`, `--gt-surface` | `#ffffff` | Primary workspace canvas & cards |
| `--gt-surface-subtle` | `#f5f5f5` | Segmented tracks, image placeholders |
| `--gt-surface-hover` | `#fafafa` | Subtle list-row / card hover |
| `--gt-ink` | `#0a0a0a` | Primary headings & titles |
| `--gt-ink-secondary` | `#525252` | Subtitles, metadata, inactive tabs (WCAG AA > 7:1) |
| `--gt-accent` / `--gt-accent-strong` | `#047857` / `#065f46` | Active selections, links, route paths, badges |
| `--gt-accent-soft` | `#ecfdf5` | Selected stop/pill soft fill |
| `--gt-border` / `--gt-border-subtle` | `#e5e5e5` / `#f0f0f0` | Hairline split-view & section dividers |
| `--gt-glass-bg` / `--gt-glass-border` | `rgba(255,255,255,0.84→0.72)` | Floating Liquid Glass Map capsules & popovers |

---

## 3. Shared Component Inventory (10 Canonical UI Families)

Instead of teammates coding bespoke buttons, tabs, headers, and cards per page, standardize on these **10 canonical families** exported from `@/components/ui` (see full codebase stats & trim list in `docs/ui-audit/GREENTRIP_COMPONENT_CONSOLIDATION_SPEC.md`):

| # | UI Purpose | Canonical Component | Piloted In | Rollout Target (Next) |
|---|---|---|---|---|
| **1** | **Mode / Category Tabs** | `SmoothSegmentedTabs` (`@/components/ui`) | Explore (`ExplorePage.tsx`), Planner (`PlannerModeNavigation.tsx`), Home, Saved | `PoiDetailSection`, Admin |
| **2** | **Pill Action / Filter Buttons** | `AppPillButton` (`@/components/ui`) | Planner, Home, Profile, Trips Hub | Saved buttons, `ExploreFilterModal`, `PoiDetailSection`, Copilot |
| **3** | **Compact Choice Switcher** | `AppSegmentedTrack` (`@/components/ui`) | Home (`TripPackagesSection`) | Saved city/type filters, `ExploreFilterModal`, `PoiDetailSection` |
| **4** | **Section & View Headings** | `AppSectionHeader` (`@/components/ui`) | Planner, Home, Trips Hub, Profile, Saved | Copilot (`IdeationChatView`, `TripOverviewView`), Admin |
| **5** | **Destination / POI Cards** | `ExplorePoiCard` (Explore) & aligned borderless `RecommendationPoiCard` (Planner) | Explore, Home, Saved, Planner | Replace legacy `PoiCard` in `TripOverviewView` |
| **6** | **Trip & Package Cards** | `TripCoverCard` (`featured`/`compact`) & `.gt-package-card` (`16:9`) | Trips Hub (`/planner`), Home (`TripPackagesSection`) | Complete |
| **7** | **Status / Eco / City Tags** | `Badge` / `CityTag` / `EcoBadge` / `.gt-clear-glass-pill` | Shared badges & photography scrim chips | Standardize advisory, crowd, and price tags |
| **8** | **Images & Fallbacks** | `PoiImage` (`@/components/ui`) | Explore, Planner, Saved, Home | Already adopted; keep mandatory |
| **9** | **Anchored Popovers & Map Chrome** | `.gt-liquid-glass-popover` + `PlannerMapControls` + iOS 26 Liquid Glass | Planner (`PoiMap`, `ItineraryRouteMap`), Home (`TripPackagesSection`) | `ExploreFilterModal`, Saved collection filters |
| **10** | **Dialogs & Sheet Chrome** | `AppModalShell` (`@/components/ui`) | Home (`PackageDetail`) | `SaveToCollectionModal`, `BuildTripFromCollectionModal`, `ExploreFilterModal`, `AddToTripModal`, `ItineraryAddPlacesModal` |

---

## 4. Rollout Status

- **Completed (Batches 0–6):**
  - **Batch 0:** Shared primitives (`AppSegmentedTrack`, `AppModalShell`), Home (`TripPackagesSection.tsx`, Hero `.gt-glass-select` Chromium caret fix), and consolidation specs (`docs/ui-audit/GREENTRIP_COMPONENT_CONSOLIDATION_SPEC.md`, `docs/ui-audit/HOME_UX_AUDIT_AND_STANDARD.md`).
  - **Batch 1:** Saved Workspace (`/saved`: `SavedPlacesView.tsx`, `SaveToCollectionModal.tsx`, `BuildTripFromCollectionModal.tsx`), Home 4 restored AI color cards + 6 Experience color cards, and deletion of dead files (`ui/Card.tsx`, `PlannerOutlineRail.tsx`, `PlannerPopover.tsx`).
  - **Batch 2:** Modal standardization (`ExploreFilterModal.tsx`, `AddToTripModal.tsx`, `ItineraryAddPlacesModal.tsx`, `PlannerAddIdeasModal.tsx` onto `AppModalShell` + `SmoothSegmentedTabs` + `AppSegmentedTrack` + `AppPillButton`).
  - **Batch 3:** POI Detail Overlay & KG Explanation (`PoiDetailSection.tsx` & `ExplanationModal.tsx` onto `SmoothSegmentedTabs`, `AppPillButton`, and `AppModalShell`).
  - **Batch 4:** AI Copilot (`AiPromptComposer.css` Regular Liquid Glass, `IdeationChatView.tsx` white canvas + `AppModalShell` + `AppPillButton`, `TripOverviewView.tsx` `AppPillButton` + removed unused `PoiCard` import, `VerifyEmailPage.tsx` migrated, and legacy `ui/Button.tsx` deleted).
  - **Batch 5:** Landing Page (`/`) & Floating Liquid Glass `Navbar` (`landing.css` `#FFFFFF`/`#0A0A0A`/`#047857` tokens + `:where(.gt-landing)` specificity fix + iOS 26 Liquid Glass hero controls, `HeroSearchPill` Liquid Glass bar & `.gt-liquid-glass-popover` + `AppPillButton`, `ProblemComparisonSection`, `ValuePropsSection` labeled glass cards without skeleton bars, `HiddenGemsSection` decluttered with `SmoothSegmentedTabs` + `.gt-clear-glass-pill` + verified `550+` metrics + clean 4-card grid, `TravelerStoriesAndAboutSection`, `LandingFaqSection`, and `LandingPage` footer).
  - **Batch 6:** Planner Unified Workspace (Hướng A) — removed the redundant 3-tab Sidebar tree in `ExplorePage.tsx`, converted `PlannerModeNavigation.tsx` to a 2-way `Danh sách | Lịch giờ` `AppSegmentedTrack`, embedded `TripCalendarView.tsx` inside `TripItineraryView.tsx` sharing live `plan` state + persistent `ItineraryMapPanel`, and turned `Gợi ý địa điểm` into a side-by-side right-pane drawer with 1-click `+ Ngày X` insertion on `RecommendationPoiCard.tsx`.
