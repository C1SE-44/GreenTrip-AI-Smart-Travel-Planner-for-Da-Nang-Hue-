# Home & Saved — UI synchronization and scoped UX audit

Date: 06/12/2026 (Asia/Saigon). Scope: `/home`, `/saved`, collection detail, and their existing entry points. Implemented against Antigravity's current filesystem state; this is not another Planner redesign.

## Delivery and preservation

- Worktree: `D:\ĐỒ ÁN\repo-develop`; branch `develop`; HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e` unchanged.
- Existing dirty work preserved. A SHA-256 snapshot of 1,169 existing tracked/nonignored files was taken before this task. Final comparison found exactly four existing files changed by this task, none missing (listed below). New additions are the scoped stylesheet, this report and evidence images.
- No source changes to Planner, Explore, PoiMap, routing/providers, backend, authentication, Saved services/context or package dependencies. No commit, push, branch switch, reset, stash, revert or clean.
- Live verification: Vite `http://127.0.0.1:5180`, existing backend `:8000`, Chromium in-app browser. Viewport override restored at the end. Kept the authenticated browser session open per the user's explicit preference.
- Applied project `apple-ios26-liquid-glass` and `greentrip-ui-auditor` instructions, shared UI system and Taste reference. No new skill/library installed. The auditor protocol is scoped to these two screens; a new full Planner acceptance audit was not performed.

## What changed

### Home

- One clear H1, greeting and live catalogue count, followed by destination/search and the shared underline navigation. Removed the separate greeting strip.
- Actual destination photography now appears before the six experience shortcuts. At desktop 1536px, the first photos begin around y=343 instead of roughly y=578 in the baseline capture.
- Carousel cards have readable 220–280px widths, quieter image framing, emerald photo badges, two-line names and explicit `Xem tất cả` actions. Their widths no longer leak into the filtered grid: `layout="grid"` separates the two presentations.
- Filtered results use available width; mobile results retain two columns. The existing first-25 cap is now explicitly disclosed in the result copy.
- Experience shortcuts use a single emerald icon treatment, restrained surfaces and two-line labels. Existing six-group navigation is retained.
- Search uses two rows on mobile, with the query and action sharing the second row. The AI composer stays above the existing mobile bottom navigation; measured at y=708–774 in the 390×844 viewport.
- Preserved onboarding, all four quick actions, package selection/filtering, POI details, favorite callbacks, and AI handlers. Removed an unsubstantiated blanket claim that all listed accommodation information/photos were verified.

### Saved

- Shared H1/section header, primary create button and underline tabs. Stable explicit search accessible name, including when the clear button appears.
- Collection covers use a consistent 4:3 ratio, two-line names and restrained framing. Two cover columns fit mobile; collection and POI grids have separate sizing rules.
- Saved POIs reuse the real Explore card. Their names can occupy two lines; on a narrow phone, POIs get one comfortable column rather than two crowded cards with several photo controls.
- Collection list/map proportions follow workspace width: list 52%, minimum 520px and maximum 720px on desktop, replacing a fixed 640px list. All existing Map calls/props and synchronization handlers retained.
- Retained collection loading/error recovery, create/rename/delete dialogs, add/remove membership, album-to-trip and collection scheduling actions.
- Account guest subtitle shortened to `Đăng nhập tài khoản`, as suggested in the incoming handoff.

## Visual system rules

| Element | Rule in this delivery |
|---|---|
| Content | Opaque white; neutral text hierarchy; emerald accent |
| Headings | Shared `AppSectionHeader`; optional semantic H1 and title ID, H2 remains default for existing consumers |
| Actions | Shared `AppPillButton`; black primary, neutral secondary, emerald contextual actions |
| Navigation | Shared `SmoothSegmentedTabs` underline style; horizontally scrollable category strip |
| Photography | Consistent ratios and rounded framing, full readable names before secondary metadata |
| Layout | Width-driven grids; cover grid and POI grid separated; one page scroll with localized carousels |
| Glass | Existing floating AI surface retained; no glass applied to content cards |
| Focus | Visible emerald outline scoped to Home/Saved controls; existing labels/callbacks retained |

## Browser verification — actual application and real account data

No mocked account, bypassed auth, injected application state or synthetic Saved fixture was used. Guest access to `/saved` first reached the login gate; after the user supplied credentials, login succeeded through the visible form. No credentials are stored in this report or source files.

| Scenario | Actual result |
|---|---|
| Home at 1536×864, 1280×800, 768×1024, 390×844 | Inspected and captured; photography, headings and navigation readable; localized horizontal carousel/tab scrolling |
| Saved collections at all four viewports | Inspected and captured with 4 saved places / 3 collections |
| Horizontal page overflow | DOM measurements at mobile Home/Saved and laptop/tablet Saved reported none; Home laptop also measured without overflow |
| Home category filter | `Ẩm thực & Cafe` selected and actual result grid rendered |
| Home destination filter | Huế selected; first displayed result metadata belonged to Huế; 25 displayed cards; no page overflow |
| Home query with no results | Empty state and recovery actions rendered; reset restored browsing |
| Carousel arrows | Right arrow moved first carousel to scrollLeft ≈866.5px at laptop; left arrow worked |
| POI detail from Home | Dhami Farmstay opened; authentic detail/gallery rendered; close returned to Home |
| Onboarding | Existing questionnaire opened and closed; no profile values submitted |
| Packages | Quick entry scrolled to packages; `Lọc gói` expanded; no package/trip created |
| AI composer | Focus revealed three existing prompt shortcuts; live AI request/apply not exercised |
| Home → Explore | `Bản đồ & Bộ lọc` reached `/explore`; returned to Home |
| Saved tabs/search | All places tab showed four actual POIs; no-match query rendered recovery; reset worked |
| Saved city filter | Huế correctly showed no matching saved POIs for this account; reset restored list |
| Collection detail and Map | Opened existing `Ha` collection; real POI and heart marker rendered at desktop/laptop; mobile Map/List toggle worked |
| Saved POI detail | 2AM Coffee opened and closed without changing saved membership |
| Create/rename/add-place overlays | Opened and canceled/closed; existing data remained unchanged |
| Keyboard focus | Tab navigation reached destination select; computed visible outline `2px solid rgb(4,120,87)` |
| Persistence mutations | Not performed: did not create/delete/rename collections, remove favorites, schedule or edit a real trip |

## Scoped scorecard (design judgment, not a WCAG certification)

Scores assess observed Home/Saved presentation and read-only flows. They do not certify untouched Planner flows or backend mutation reliability.

| Dimension | Home | Saved | Evidence / qualification |
|---|---:|---:|---|
| A Visual hierarchy | 8 | 8 | Clear H1, primary photo content/collection covers |
| B Information density | 8 | 8 | Photos appear earlier; Saved tools stay contextual |
| C Spatial consistency | 8 | 8 | Shared gutters, ratios, widths; four viewport captures |
| D Component consistency | 8 | 8 | Shared header/actions/tabs; some older dialogs retain independent styling |
| E Navigation / wayfinding | 7 | 8 | Existing Explore handoff does not forward Home query/city; Saved back/tabs tested |
| F Mental model | 7 | 8 | First-25 cap disclosed; real POI and collection navigation tested |
| G Progressive disclosure | 8 | 8 | Onboarding/packages/context menus remain behind actions |
| H Coordination | 7 | 8 | Read-only POI/list/Map context verified; no mutation synchronization retest |
| I Feedback / recovery | 7 | 7 | No-match recovery tested; API-error and saving states not fault-injected |
| J Responsive behavior | 8 | 8 | Four viewports; separate phone POI/cover layouts |
| K Accessibility | 7 | 7 | Labels and focus checked; dialog focus trapping/Escape/screen-reader coverage incomplete |
| L Visual craft | 8 | 8 | Restrained surfaces, real photography, readable titles; legacy detail copy still varies |

Approximate scoped overall judgment: Home **7.6/10**, Saved **7.8/10**. No P0/P1 was observed in the tested read-only journeys. This is not a blanket acceptance of every feature.

## Remaining issues, ranked and bounded

| ID | Severity | Evidence / source | Impact and next verification | Preserve / effort |
|---|---|---|---|---|
| HS-01 | P2 | Home result cap remains `.slice(0, 25)`; count disclosure added | More than 25 matches cannot all be browsed in Home. Decide whether to forward the exact query to Explore or add result navigation in a separate functional task. Test with >25 matches. | Existing POI search contracts; M |
| HS-02 | P2 | Home navigation callbacks forward category only; `HomeDashboardView.tsx` | Query/city filters are local to Home and are not carried into Explore. Do not imply cross-page filter persistence. Future task needs an explicit navigation contract and regression coverage. | Explore ranking/filter semantics; M |
| HS-03 | P2 | Create/rename dialog opened with focus still on invoking control in AX inspection | A complete keyboard modal audit remains needed: initial focus, trap, Escape, return focus. Existing dialog logic was not rewritten here. | Auth/request-scope cancellation; S–M |
| HS-04 | P2 | Shared POI price/rating/source formatting inherited | Missing values may use existing fallback copy/rating. This task does not certify price accuracy, sustainability claims or taxonomy quality. Resolve against data evidence, not visual mock values. | Backend contracts and evidence flags; M |
| HS-05 | P3 | Existing API error/saving branches present in source; not deliberately triggered | No fresh live failure/offline/slow-save acceptance run. Use a disposable account/failure harness before declaring write flows fully stable. | Real account data; S |
| HS-06 | P3 | Existing package/quick-action sections below main rows | These retain older typography/card treatments. Further unification can be a separate section-level pass without altering package resolution. | All package/AI callbacks; S |

These are observed boundaries or source-confirmed existing limitations, not ten invented defects. No map tile/provider root cause is attributed to this UI pass.

## UI disposition and consistency follow-up

| Group | Disposition |
|---|---|
| Shared sidebar, Map engine, POI detail | KEEP; only guest subtitle changed |
| Home greeting + header | CONSOLIDATE into one heading area |
| Home experience shortcuts | KEEP, move after first photographic row, refine presentation |
| Home carousel / filtered cards | REDESIGN PRESENTATION; separate widths |
| Saved covers and POI grids | REDESIGN PRESENTATION separately by content type |
| Collection actions and dialogs | KEEP functional behavior; contextual disclosure |
| AI composer / package filters | KEEP existing interactions |
| Separate greeting strip | REMOVE FROM VISIBLE UI; same information/action moved to header |

Consistency matrix: typography, gaps, colors, header/actions/tabs and photo framing aligned in these two screens; existing package cards, modal focus behavior and POI metadata remain follow-up areas. Map overlays were inspected but engine/control components were not edited.

## Journey scope / deliberately unverified

The auditor's eight-step full Planner journey (schedule a recommendation, navigate Day 3, change transport, edit stop, request AI change, approve it, export, restore context) was **not repeated**: this task changes Home/Saved presentation and the user asked to preserve the accepted Planner. Existing automated tests cover parts of those flows; that is not live-browser proof. Similarly, no mutation or full account-switch/offline workflow was tested here. No Firefox, Safari or native-device audit was performed. Contrast/focus checks do not amount to full WCAG 2.2 AA certification.

## Files changed and checks

Existing files changed this task:

- `frontend/src/components/home/HomeDashboardView.tsx`
- `frontend/src/components/saved/SavedPlacesView.tsx`
- `frontend/src/components/ui/AppSectionHeader.tsx` (optional `as`/`titleId`; existing defaults unchanged)
- `frontend/src/components/account/AccountMenu.tsx` (guest copy only)

Added: `frontend/src/styles/discovery-workspaces.css`, this report, and `docs/ui-audit/home-saved-sync-evidence/`.

Final commands run in `frontend`:

| Command | Result |
|---|---|
| `npm run typecheck` | PASS, exit 0 |
| `npm run test:unit` | PASS: 218 tests, 0 failed, 0 skipped |
| `npm run lint:ci` | PASS: 0 errors, 91 pre-existing warnings; no new warning count |
| `npm run build` | PASS; no CSS parse warning; existing >500kB bundle warning remains |

No tests were edited or disabled. No dependency or backend changes. Audit evidence is retained below; screenshots with earlier states are supporting workflow evidence rather than claims of final layout.

## Visual evidence

All captures are from the real rendered application. The file named `before-saved-1536.jpg` in the temporary working evidence was the login gate, so it is deliberately excluded from delivery and is not represented as a Saved baseline.

- [Home before](home-saved-sync-evidence/before-home-1536.jpg)
- [Home desktop](home-saved-sync-evidence/after-home-1536.jpg), [laptop](home-saved-sync-evidence/after-home-1280.jpg), [tablet](home-saved-sync-evidence/after-home-768.jpg), [phone](home-saved-sync-evidence/after-home-390.jpg)
- [Saved desktop](home-saved-sync-evidence/after-saved-1536.jpg), [laptop](home-saved-sync-evidence/after-saved-1280.jpg), [tablet](home-saved-sync-evidence/after-saved-768.jpg), [phone](home-saved-sync-evidence/after-saved-390.jpg)
- [Saved POIs desktop](home-saved-sync-evidence/saved-places-1536.jpg), [phone](home-saved-sync-evidence/saved-places-390.jpg)
- [Collection with Map](home-saved-sync-evidence/saved-collection-map-1536.jpg), [phone Map](home-saved-sync-evidence/saved-collection-map-390.jpg)
- [No-match recovery](home-saved-sync-evidence/saved-search-empty-1536.jpg), [add-place dialog](home-saved-sync-evidence/saved-add-dialog-1536.jpg), [POI detail](home-saved-sync-evidence/saved-poi-detail-1536.jpg)
- [AI focus shortcuts](home-saved-sync-evidence/home-ai-focus-1536.jpg), [package filters](home-saved-sync-evidence/home-package-filters-1536.jpg)
