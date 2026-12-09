# UI system and Zero-Shift verification — 09/12/2026

## Delivered

- Official specification: UIUX_SYSTEM_SPEC.md. Documents the route model, five UI layers, shared tokens/components, concentric radii, spacing, glass restrictions, overlay tiers, accessibility fallbacks and measurable Zero-Shift acceptance.
- AppPillButton secondary/tinted use neutral soft surfaces, sizes 32/36px, reduced-motion feedback. Added photo variant for readable opaque white controls over photographs; existing brand/active states remain.
- AppModalShell uses the shared 28px opaque sheet, blurred backdrop, no header/footer divider, soft close control and body portal. Existing callback props, custom z-index, close labels, Escape and backdrop dismissal remain.
- Shared Map shell/surface applied to Explore, Saved collection details, Chat and Planner. Desktop padding 12px 24px 16px 8px, radius 22px, isolated stacking context. Map implementations and handlers are untouched.
- Shared gt-apple-menu used by Home city picker and Saved collection menu. Existing Planner Apple menus remain.
- POI card/media hooks shared by Explore, recommendations and Chat: restrained hover, image radius token, reduced-motion fallback. Explore image radius was measured as 16px after fixing CSS precedence.
- Add-to-day and Add-ideas modal mode tabs now use AppSegmentedTrack. Category filters remain separate filters.
- Calendar list gutter now stays stable. Firefox auto-hide scrollbars keep their width while hiding the thumb; legacy thin scrollbar is 5px.
- Previous Home/Trips cleanup, Login presentation, Saved segmented tabs and Planner AI styling are preserved; their completed changes were not repeated or reverted.

## Source files changed this pass

1. src/components/ui/AppPillButton.tsx
2. src/components/ui/AppModalShell.tsx
3. src/styles/greentrip-tokens.css
4. src/styles/workspace-surfaces.css
5. src/index.css
6. src/pages/ExplorePage.tsx
7. src/components/saved/SavedPlacesView.tsx
8. src/components/planner/IdeationChatView.tsx
9. src/components/home/HomeCityPicker.tsx
10. src/components/planner/plannerVisual.css
11. src/components/planner/TripItineraryView.tsx
12. src/components/explore/ExplorePoiCard.tsx
13. src/components/planner/RecommendationPoiCard.tsx
14. src/components/planner/ItineraryAddPlacesModal.tsx
15. src/components/planner/PlannerAddIdeasModal.tsx

New documents: docs/UIUX_SYSTEM_SPEC.md and this file. Backups and the baseline comparison diff are in C:/Users/ngoho/Documents/Codex/ui-system-zero-shift-2026-12-09/. No Git mutation or backend/sibling source edits.

## Regression checks

Final run, after source/CSS changes:

| Check | Result |
| --- | --- |
| npm run typecheck | PASS |
| npm run test:unit | 221/221 PASS, 0 skipped |
| npm run lint:ci | PASS, 0 errors, 90 warnings |
| npm run build | PASS; existing chunk-size warning over 500 kB remains |
| tests/planner-sync-logic.test.mjs SHA256 | Unchanged from this pass's baseline |

No unit test was altered. Map mount/isVisible invariant remains protected by the existing suite. Read-only git diff --no-index against backups was used because normal git status cannot access the worktree metadata in this environment.

## Desktop browser evidence — 1280 × 800

Observed all requested routes: /, /home, /explore, /chat, /saved, /trips, /planner, /profile, /login. A fresh-tab repeat across all nine routes captured 0 console errors (clean-route-checks.json). The earlier long-lived development tab did capture a transient SavedPlacesProvider context error, detailed below; it is not omitted from the evidence. Results are scoped to the interactions below, not every possible API/interaction.

| Route / interaction | Observed result |
| --- | --- |
| Landing | Existing editorial page rendered; no page-specific redesign |
| Home | Existing packages/chips rendered; city popover opened; whole-card package open and Escape dismissal worked |
| Explore | Populated POI list and Map rendered; shared padding confirmed by computed style; image radius 16px |
| Chat | Existing conversation and populated Map rendered; soft Map button visible; no new AI request sent |
| Trips | Direct trip list, selecting existing trip opened /planner |
| Planner | Populated itinerary; Calendar default Map closed; opening Map then switching List/Calendar retained the chosen open state; AI and Map restoration worked |
| Add-to-day modal | Elevated segmented tabs rendered; Custom tab switched; Escape closed; no point added |
| Login | Existing authorized account successfully signed in through email/password; kept logged in |
| Saved authenticated | 3 collections / 4 saved places; collection detail loaded 3 POIs and Map; shared Map padding confirmed; no save/delete action performed |
| Profile authenticated | Existing profile/settings values rendered; no fields submitted |

Before login, Saved redirected guests to Login and Profile displayed its guest state. After login both populated screens were verified. The prior pass's backend startup blocker did not prevent this pass's sign-in; no backend changes were made here.

### Measured Zero-Shift

Settled List, Calendar with Map open, AI panel, return to Map and add-modal background used the same bounds:

| Element | x | y | width | height |
| --- | ---: | ---: | ---: | ---: |
| Planner header | 68 | 0 | 1212 | 60 |
| Left pane | 68 | 60 | 612.0546875 | 740 |
| Right pane | 680.0546875 | 60 | 599.9453125 | 740 |
| Floating surface | 688.0546875 | 72 | 567.9453125 | 712 |

Measured settled horizontal displacement: 0px in the tested paths. Opening/closing or expanding Map intentionally changes workspace width and is excluded from this comparison.

Home pointer-click verification: hero x=240, y=14, width=995 both before and during the package modal: 0px displacement. An earlier locator-based click auto-scrolled the target before opening and produced a misleading 118px y difference; actual coordinate mouse clicks confirmed no application layout movement. The trial source workaround was removed, and TripPackagesSection.tsx matches its baseline exactly.

Evidence directory: C:/Users/ngoho/Documents/Codex/ui-system-zero-shift-2026-12-09/evidence/
- zero-shift.json, home-modal-pointer.json, routes.json, clean-route-checks.json
- planner-list.jpg, calendar-map.jpg, planner-add-modal.jpg
- home-city-menu.jpg, package-modal.jpg, explore.jpg, chat.jpg
- saved-authenticated.jpg, saved-map.jpg, profile-authenticated.jpg, login.jpg, landing.jpg, trips.jpg

## Development-session error and clean recheck

The long-lived tab recorded four error messages at one timestamp around SavedPlacesProvider; they appear twice in later cumulative captures. The hook and Provider stack traces referenced different Vite module versions. An HMR context identity mismatch is a suspected cause, not a proven production defect. Saved collections/Map and Profile subsequently rendered with real account data. A separate fresh tab repeated all nine routes with zero captured console errors. SavedPlacesContext.tsx and App.tsx were not modified in this pass. Keep the original routes.json alongside the clean check; no blanket claim of zero errors throughout the entire development session is made.

## Auditor notes / remaining limits

- Verified visual hierarchy, shared geometry, calm controls, overlay placement, selected states and Escape behavior for the listed paths.
- Existing guest/auth behavior and Map/data contracts were preserved. Login and read-only account hydration worked in this pass.
- No claims of universal zero-shift or complete WCAG conformance: keyboard focus trapping, every nested dialog combination, long-trip stress cases, live AI generation, transport edits, export and all hover states were not exhaustively retested. Existing unit regression coverage passed.
- Desktop only, per user preference; no tablet/mobile run. Reduced-motion/transparency/contrast fallbacks were inspected in CSS, not emulated in the browser.
- Specialized legacy dialog wrappers and non-primary native form selects remain where replacing them would change their flow. Home category tabs remain category navigation, not workspace mode tabs. No broad redesign of Landing/Profile was introduced.
- Lint warnings and large production bundle remain outside this UI system pass.
