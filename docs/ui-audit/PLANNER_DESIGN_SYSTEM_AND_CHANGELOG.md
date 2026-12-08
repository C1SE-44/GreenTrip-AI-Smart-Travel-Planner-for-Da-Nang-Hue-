# GreenTrip — Planner Design System & Change Log

> **Living design contract** · Version **0.3 / Layout refinement browser-verified; user acceptance pending** · 2026-12-05  
> Intended repository path: `docs/ui-audit/PLANNER_DESIGN_SYSTEM_AND_CHANGELOG.md`  
> Scope: Planner — **Gợi ý địa điểm / Kế hoạch chi tiết / Lịch**, including Ideas, AI, Customization, shared Map UI.  
> Goal: **Premium Travel Workspace × Apple-inspired Clarity × Selective Liquid Glass**.

## 0. How to use this document (mandatory)

This is the **single durable design reference and decision/change log** for Planner. It is not proof that changes have been implemented.

**Status definitions** (never conflate):
- `PROPOSED`: design decision/requirement, not implemented.
- `IMPLEMENTED (AGENT-REPORTED)`: agent reported code changed; diff not independently verified here.
- `CODE-VERIFIED`: source diff inspected, behavior still may be wrong.
- `BROWSER-VERIFIED`: visually/behaviorally checked in live browser, with viewport + evidence path.
- `USER-ACCEPTED`: user explicitly approved visual/interaction result.
- `REJECTED`: user rejected current visual outcome; continue refining.
- `BLOCKED`: missing environment/data/permissions.

**Rule:** `tests pass ≠ correctly rendered ≠ good UX ≠ user acceptance`.

Every new design iteration MUST:
1. Update the **Current Baseline** and change log with actual code evidence (not assumed edits).
2. Record a **Before / After** comparison per mode, with viewport and screenshot paths.
3. Mark each decision `PROPOSED`, `IMPLEMENTED`, `VERIFIED`, or `REJECTED` precisely.
4. Record any feature moved/hidden and its new access path; never silently delete a documented feature.
5. Re-run regression checks, record unresolved risks, and stop without unauthorized merge/push.

---

## 1. Current baseline — evidence as of 2026-12-05

**User-reported workspace:** `D:\ĐỒ ÁN\repo-develop`, branch `develop`, handoff HEAD `cd71e3a` (must be re-verified by coding agent before modification). Earlier handoff mentioned 25 modified tracked files and untracked additions; no assumption that Git state is still identical.

| Iteration | Reported result | Acceptance |
|---|---|---|
| Task 1 — P0 state/data | AI → Map restoration and Calendar itinerary source corrected; 177 unit tests reported passing | Implementation + tests reported, preserve/regression test |
| Task 2 — structure & responsive | Shared header/menu, day/Map UX, responsive and scroll fixes reported across four viewports | Implementation reported; structural quality remains open for review |
| Task 2.5 — Ideas & Map semantics | Trip/Ideas simplification and Map context changes reported | Preserve functional semantics; verify live contexts |
| Apple-skills overhaul — 2026-12-05 | Actual 48-image comparison, coherent content system, Calendar appointment hierarchy, tablet Ideas and switch/dialog accessibility fixes; see §10–11 | **BROWSER-VERIFIED within stated coverage; USER ACCEPTANCE PENDING** |
| Task 3 — initial visual polish via Codex | User reports small typography/color/card adjustments; 179 tests, typecheck/lint/build reportedly pass | **REJECTED for insufficient visual improvement** |

**User's latest visible concerns from screenshot review** (not independently reproduced from source):
- **Itinerary**: Hue POIs shown on left while Map can show Da Nang without the expected route — suspected context/bounds issue; **OPEN until reproducibly verified/fixed**.
- **Calendar**: split view consumes schedule width; dots under day numbers and dense grid compete with events; restrained recolor alone did not meet expectations.
- **Suggestions**: 2-column card grid made cards notably larger; browsing efficiency may have worsened.
- **Navigation**: trip header + three tabs + day pills + Map controls read as stacked layers of pills rather than an intentional hierarchy.
- **Overall**: visually cleaner, **NOT** yet premium, Apple-like, or accepted.

**Do not claim visual acceptance** based solely on the agent's Task 3 report or test count. **Existing live browser verification of guest mode is not equivalent to authenticated trip/save/AI/export verification.**

---

## 2. Design north star — what the user actually wants

GreenTrip should feel like a carefully designed **travel product**, not a generic SaaS dashboard and not an oversized mobile iOS clone. Three promises:

1. **Calm:** a first-time traveler immediately understands what to do and where they are. The layout has one primary focus, not five competing floating controls.
2. **Precise:** spacing, baseline alignment, typography, radius, focus and states are consistent. Nothing looks arbitrary, decorative, or only there because a UI library offered it.
3. **Alive with travel:** vibrant real destination photography and an informative map carry emotion; interface chrome politely recedes. Key actions feel smooth and reliable.

**Primary visual direction:** *Premium Travel Workspace × Apple-inspired Clarity × Selective Liquid Glass*. This is a product-specific interpretation, **not Apple's own branding or proprietary Liquid Glass implementation**.

### Apple official principles relevant to GreenTrip

- Liquid Glass creates a distinct **navigation / control layer floating above content**, and Apple warns against using glass in the content layer or stacking glass on glass.
- Translucent elements must maintain **legibility** over changing backgrounds; clear glass is unsuitable when text contrast falls.
- Hierarchy comes primarily from **spatial grouping and purposeful emphasis**, not endless custom borders and colored containers.
- Secondary toolbar actions belong in contextual menus; different tasks should not compete for visual priority.
- Transparent/animated systems must have suitable fallbacks for **reduced transparency, increased contrast and reduced motion**.

Official references:
- Apple Design — Liquid Glass: https://developer.apple.com/documentation/technologyoverviews/liquid-glass
- Apple Design — Adopting Liquid Glass: https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
- Apple HIG — Materials: https://developer.apple.com/design/human-interface-guidelines/materials
- WWDC25 — Meet Liquid Glass: https://developer.apple.com/videos/play/wwdc2025/219/
- WWDC25 — Get to know the new design system: https://developer.apple.com/videos/play/wwdc2025/356/

**Web technology clarification:** GreenTrip is React/web, not a native SwiftUI/UIKit application. `backdrop-filter`, translucent fills, boundaries and subtle transitions can **evoke** the hierarchy, but do **not** reproduce Apple's native adaptive optical Liquid Glass shader. Do not pretend a CSS blur is Apple's genuine Liquid Glass material.

---

## 3. The Glass Policy — strict application rules

| Surface | Proposed material | Why |
|---|---|---|
| Main Planner header / compact floating nav, if content can move behind it | **Subtle frosted/opaque hybrid**, only if contrast verified | Reinforce navigation layer without stealing focus |
| Floating Map controls and context chip | **One coherent frosted control system**, with solid fallback | Consistent usable controls over geographic content |
| POI recommendation cards | **Opaque neutral surface** | Photography + text remain primary |
| Timeline stop cards / route segments | **Opaque neutral surface** | Dense information needs readability |
| Calendar grid and event blocks | **Opaque, low-chroma semantic surfaces** | Time and event titles must be legible |
| AI conversation/messages | **Opaque neutral surface** | Reading long text through blur is distracting |
| Customization drawer | **Mostly opaque surface**, dimmed backdrop | Controls and states must be clear |
| Ideas side panel | **Mostly opaque surface** | Selected place list needs clarity |
| Overlay over translucent overlay | **Never glass-on-glass** | Avoid double blur and ambiguous stacking |

**Do**: use transparency at one meaningful elevation level; keep a consistent toolbar hierarchy; allow content to remain dominant; test contrast over Map tiles and photographs; provide opaque fallback.  
**Don't**: make every card `backdrop-blur-xl`; add multiple translucent pill containers; put glass behind long paragraphs, event text or editable forms; remove borders blindly without maintaining grouping; cover Map attribution.

**Practical web implementation proposal** (not an authorized blanket CSS rewrite):
- Use a small, shared set of material tokens/classes rather than local inline effects.
- Prefer `rgba(255,255,255,0.82–0.92)` and modest blur only for appropriate floating controls, then adjust after visual tests; numeric values are starting candidates, **not already approved tokens**.
- `@supports not (backdrop-filter: blur(1px))` -> opaque fallback.
- Respect reduced motion and reduced transparency/contrast preferences where browser support allows; always have a manual opaque base state.
- Never reduce text/icon contrast merely to create a glass effect.

---

## 4. Proposed visual system — review against existing tokens before implementation

These are design **candidates**, not evidence of applied styles. Prefer existing project tokens when they meet the same semantic goals; do not create a second competing palette.

| Role | Candidate | Purpose |
|---|---|---|
| App background | `#F7F8F7` | Cool-neutral, clean, avoids muddy beige |
| Primary surface | `#FFFFFF` | POI details, calendar, lists |
| Main text | `#1F2925` | Readable near-black |
| Secondary text | `#64706A` | Supporting metadata, still legible |
| Border/subtle separator | `#E4EAE6` | Define group only when needed |
| Green action accent | `#286B51` | Travel/environment identity, selection |
| Hover/surface tint | `#EFF5F1` | Quiet response; not a new card everywhere |
| Error/warning | Semantic tokens from existing system | Never overload green or amber for unrelated states |

**Type roles**: one consistent UI family with good Vietnamese diacritics; page title ~24–28px, section title ~18–20px, card title ~15–16px, body ~14–15px, metadata ~12–13px; type values are suggested starting points for desktop and must adapt responsively. Don't mix large type styles in dense planner content. Use tabular numerals for times, distances and costs.

**Spacing candidates**: 4 / 8 / 12 / 16 / 24 / 32px (consistent semantic use). Controls should not all be pills; use radius hierarchy (small controls ~10–12px, larger cards ~14–18px, full capsule only for intentionally prominent compact actions).

**Depth**: prioritize alignment, surface tone and negative space. Shadow is optional and subtle; don't add shadow under every card. **One primary action per local context**.

---

## 5. Screen-level design decisions (initial status: PROPOSED)

### 5.1 Persistent shell and navigation

- A consistent trip header, with trip identity, date range and traveler summary in stable positions.
- Three Planner modes must read as **one coherent navigation level**; evaluate a refined tab-row treatment or a subtle one-piece control rather than a gray capsule wrapped around three capsules.
- Day selection belongs **one level beneath itinerary mode**, not a rival navigation system; support 10–20 days without horizontal page overflow.
- When opening Ideas, AI, Customization or Map, keep global navigation stable; do not add unexplained alternative routes back.
- Avoid repeated controls (`Trip` / `Ý tưởng`, `Tạo lịch trình`, duplicate AI entrypoints). Preserve the underlying functions in their correct semantic homes.
- Keep persistent controls distinct from mode-specific actions; keep advanced actions out of primary navigation.

### 5.2 Gợi ý địa điểm

- Destination photos are the emotional core; card geometry must prioritize **browse efficiency and text readability**.
- Re-evaluate current two-column cards versus three columns by measuring actual workspace width, card title truncation, and number of visible recommendations, rather than choosing a fixed count by aesthetic preference.
- Name preferably visible up to two lines; city/category/price readable; Add state unmistakable; “Vì sao gợi ý?” secondary.
- Map markers should have meaningful POI identification, support list↔Map focus, and not produce a sea of isolated `$$` labels.
- Avoid redundant recommendation sections and excessive vertical card padding.

### 5.3 Kế hoạch chi tiết

- Preserve the strong timeline structure, scheduled stop cards, transport connectors, and day controls.
- Primary: stop order, place name, time. Secondary: address, travel time and distance. Tertiary: CO₂, budget, advanced criteria.
- Day header should not turn into a dense right-aligned strip of metrics.
- Focus/selected stop state should be visible both in list and Map.
- Hue day **must map to Hue POIs**; don't accept `Map rendered` as a passing outcome if viewport/data are wrong.
- Move secondary config into contextual UI without hiding essential day-edit actions.

### 5.4 Lịch — highest-priority visual redesign

- Calendar is **time-first**. Prefer full-width workspace when Schedule mode is active, with optional “Hiện bản đồ” action, **provided no essential interaction is lost**.
- Remove ornamental dots below weekday/date **unless** they communicate a unique, necessary state not already expressed by event count/selection.
- Remove `Cả ngày` row when it contains no all-day events and has no required operation; preserve it if users need to create or see all-day events.
- Make timezone unobtrusive and meaningful; reduce contrast of gridlines.
- Event category colors must be restrained and consistent; avoid muddy beige fills and unrelated saturated pastels.
- At most one subtle category cue (e.g., left accent or slight tint) plus high-contrast event text.
- Selecting a day/event must show relevant itinerary details and optional correct Map location. Long Vietnamese names must remain comprehensible.
- Visually test at desktop / laptop / tablet / mobile. Mobile may use an agenda/day mode if the same scheduling actions remain available.

### 5.5 Ideas / AI / Customization / shared Map

- Ideas panel: only manages selected unscheduled ideas; don't conflate with scheduled itinerary. Context-aware CTA when an itinerary already exists.
- AI panel: predictable opening, context preservation and return to Map; never silently apply proposals.
- Customization: modal layer fully over Map, readable opaque controls, clear grouping and Done/Close; preserve settings.
- Shared Map UI: stable control positions, context labels, no competing top pills, no obscured attribution, correct selected-day and viewport context.

---

## 6. Acceptance gate — stricter than “build PASS”

A change is **not accepted** until it satisfies **all applicable** checks:

1. **Visual difference with purpose**: before/after screenshots clearly show a better hierarchy or interaction, not just a palette swap.
2. **Cross-view coherence**: Suggestions, Itinerary, Calendar, Ideas, AI and Customization share typography, geometry, action priority and surface hierarchy.
3. **Navigation clarity**: new users can identify current mode, day, selected stop and next action without coaching.
4. **Correct Map meaning**: right locations for the selected day; all-days bounds and suggestion markers correspond to relevant data. No fabricated markers/metrics.
5. **Calendar quality**: no unnecessary dots, readable event text, useful width, low-noise color semantics, proper time/event geometry.
6. **Accessibility**: visible keyboard focus, Escape/dialog behavior, touch targets, contrast over every translucent control, reduced-motion/opaque fallback.
7. **Responsive utility**: real usage at `1536×864`, `1280×800`, `768×1024`, `390×844` (not just zero overflow).
8. **Regression**: no loss of save/edit, scheduled vs. unscheduled semantics, AI/Map restoration, exports, modes, CO₂/budget/transport.
9. **Evidence**: screenshot files + precise viewport; automated commands/results; live behavior reproduction steps; limitations explicit.
10. **User review**: final status remains `PENDING USER ACCEPTANCE` until the user approves.

**Release gate:** no unresolved P0; P1 issues must be fixed or explicitly documented and accepted; no unreviewed replacement of new Map engine. Aesthetic score alone is not a release criterion.

---

## 7. Required visual evidence matrix

| Mode/state | Before | After | Viewport | Observed outcome |
|---|---|---|---|---|
| Suggestions | [Before](apple-planner-evidence/before-suggestions-1536.jpg) | [After](apple-planner-evidence/after-suggestions-1536.jpg) | 1536×864 | Full names; framed photos; adaptive columns |
| Itinerary | [Before](apple-planner-evidence/before-itinerary-1536.jpg) | [After](apple-planner-evidence/after-itinerary-1536.jpg) | 1536×864 | Day chapter; metrics disclosure; quiet stop order |
| Calendar | [Before](apple-planner-evidence/before-calendar-1536.jpg) | [After](apple-planner-evidence/after-calendar-1536.jpg) | 1536×864 | Time-first appointments; restrained category edges |
| Ideas panel | [Before](apple-planner-evidence/before-ideas-1536.jpg) | [After](apple-planner-evidence/after-ideas-1536.jpg) | 1536×864 | Readable selected list; tablet visibility fixed |
| AI workspace | [Before](apple-planner-evidence/before-ai-1536.jpg) | [After](apple-planner-evidence/after-ai-1536.jpg) | 1536×864 | Shared reading surface; explicit Map return |
| Customization | [Before](apple-planner-evidence/before-customization-1536.jpg) | [After](apple-planner-evidence/after-customization-1536.jpg) | 1536×864 | Grouped controls; real two-state switches |
| Suggestions | [Before](apple-planner-evidence/before-suggestions-1280.jpg) | [After](apple-planner-evidence/after-suggestions-1280.jpg) | 1280×800 | Full names; framed photos; adaptive columns |
| Itinerary | [Before](apple-planner-evidence/before-itinerary-1280.jpg) | [After](apple-planner-evidence/after-itinerary-1280.jpg) | 1280×800 | Day chapter; metrics disclosure; quiet stop order |
| Calendar | [Before](apple-planner-evidence/before-calendar-1280.jpg) | [After](apple-planner-evidence/after-calendar-1280.jpg) | 1280×800 | Time-first appointments; restrained category edges |
| Ideas panel | [Before](apple-planner-evidence/before-ideas-1280.jpg) | [After](apple-planner-evidence/after-ideas-1280.jpg) | 1280×800 | Readable selected list; tablet visibility fixed |
| AI workspace | [Before](apple-planner-evidence/before-ai-1280.jpg) | [After](apple-planner-evidence/after-ai-1280.jpg) | 1280×800 | Shared reading surface; explicit Map return |
| Customization | [Before](apple-planner-evidence/before-customization-1280.jpg) | [After](apple-planner-evidence/after-customization-1280.jpg) | 1280×800 | Grouped controls; real two-state switches |
| Suggestions | [Before](apple-planner-evidence/before-suggestions-768.jpg) | [After](apple-planner-evidence/after-suggestions-768.jpg) | 768×1024 | Full names; framed photos; adaptive columns |
| Itinerary | [Before](apple-planner-evidence/before-itinerary-768.jpg) | [After](apple-planner-evidence/after-itinerary-768.jpg) | 768×1024 | Day chapter; metrics disclosure; quiet stop order |
| Calendar | [Before](apple-planner-evidence/before-calendar-768.jpg) | [After](apple-planner-evidence/after-calendar-768.jpg) | 768×1024 | Time-first appointments; restrained category edges |
| Ideas panel | [Before](apple-planner-evidence/before-ideas-768.jpg) | [After](apple-planner-evidence/after-ideas-768.jpg) | 768×1024 | Readable selected list; tablet visibility fixed; BEFORE trigger pressed but panel 0×0, a failing baseline |
| AI workspace | [Before](apple-planner-evidence/before-ai-768.jpg) | [After](apple-planner-evidence/after-ai-768.jpg) | 768×1024 | Shared reading surface; explicit Map return |
| Customization | [Before](apple-planner-evidence/before-customization-768.jpg) | [After](apple-planner-evidence/after-customization-768.jpg) | 768×1024 | Grouped controls; real two-state switches |
| Suggestions | [Before](apple-planner-evidence/before-suggestions-390.jpg) | [After](apple-planner-evidence/after-suggestions-390.jpg) | 390×844 | Full names; framed photos; adaptive columns |
| Itinerary | [Before](apple-planner-evidence/before-itinerary-390.jpg) | [After](apple-planner-evidence/after-itinerary-390.jpg) | 390×844 | Day chapter; metrics disclosure; quiet stop order |
| Calendar | [Before](apple-planner-evidence/before-calendar-390.jpg) | [After](apple-planner-evidence/after-calendar-390.jpg) | 390×844 | Time-first appointments; restrained category edges |
| Ideas panel | [Before](apple-planner-evidence/before-ideas-390.jpg) | [After](apple-planner-evidence/after-ideas-390.jpg) | 390×844 | Readable selected list; tablet visibility fixed |
| AI workspace | [Before](apple-planner-evidence/before-ai-390.jpg) | [After](apple-planner-evidence/after-ai-390.jpg) | 390×844 | Shared reading surface; explicit Map return |
| Customization | [Before](apple-planner-evidence/before-customization-390.jpg) | [After](apple-planner-evidence/after-customization-390.jpg) | 390×844 | Grouped controls; real two-state switches |

Actual localhost:5175 Guest sample, 3 days / 11 scheduled stops. These 48 files document six core states at four viewport sizes. Additional checks: [Huế route / Day 3](apple-planner-evidence/itinerary-hue-map-1536.jpg), [Calendar Huế Map](apple-planner-evidence/calendar-hue-map-390.jpg), [parameter dialog](apple-planner-evidence/parameter-dialog-accessibility-1536.jpg), [Add to day](apple-planner-evidence/add-day-dialog-1536.jpg). Calendar screenshot titles can clamp by duration; full names remain accessible through the event button/title.

**Evidence paths:** use repository-relative paths under `docs/ui-audit/...` in agent reports; ensure the paths are actually writable and files exist. If browser access fails, mark `BLOCKED` instead of fabricating an image or approval.

---

## 8. Change log — append after every implementation iteration

### 2026-12-05 — Design contract created

- **Type:** design decision and change-tracking foundation, not a source-code change.
- **Status:** `PROPOSED`.
- **Reason:** latest UI remained visually generic despite reported Task 3 polish and passing tests.
- **Decision:** prioritize structured visual redesign, Calendar readability, premium restrained navigation and selective Liquid Glass while preserving functional work.
- **Source:** official Apple documentation linked above + user's latest screenshot feedback.
- **Next:** Codex should inspect current implementation, verify server/worktree, implement bounded changes, then update this log with exact code evidence.

### Entry template (duplicate for each actual change)

```md
### YYYY-MM-DD — <specific scope and outcome>
- Agent / Worktree / Branch / HEAD:
- Status: PROPOSED | IMPLEMENTED | CODE-VERIFIED | BROWSER-VERIFIED | USER-ACCEPTED | REJECTED | BLOCKED
- Problem and evidence before:
- Decision and UX rationale:
- Exact file(s) modified:
- UI components/surfaces affected:
- Before screenshot(s):
- After screenshot(s):
- Interaction / responsive checks:
- Tests, typecheck, lint, build (commands + results):
- Regression risk and feature-preservation check:
- Remaining issues / blockers:
- User acceptance: PENDING / ACCEPTED / REJECTED
```

---

## 9. Guardrails for coding agents

- Read `docs/ui-audit/CODEX_HANDOFF.md`, `.agents/skills/greentrip-ui-auditor/SKILL.md`, and `docs/ui-audit/PLANNER_UX_AUDIT.md` before modifying Planner.
- Preserve Task 1/2/2.5 changes and current local uncommitted work. No Git reset/stash/commit/push/merge without authorization.
- Do not switch to `repo`, `repo-dev`, or old Map implementation accidentally.
- Don't let visual design override business correctness or honest metric display.
- Do not add large libraries simply to approximate native Liquid Glass. A restrained CSS implementation is preferable for this web app.
- Audit the CURRENT render of `http://localhost:5175/planner` and verify it belongs to the actual working directory, rather than inspecting a stale Vite server.
- On every change, update this file, evidence matrix and `PLANNER_UX_AUDIT.md` as appropriate. **No self-awarded USER-ACCEPTED status.**



## 10. Apple-skills overhaul — design definition (2026-12-05)

Status at planning: **PROPOSED**. This is the next iteration after the rejected Task 3 and its structural rework. Existing proposals above are preserved; the actual implementation/verification entry below will supersede candidate values only where implemented.

### Sources actually acquired

Pinned versions are in apple-design-sources/revisions.json. Read emilkowalski/skills apple-design (response, spatial consistency, accessibility, typography), dickwu/apple-design-skill root SKILL and ten relevant HIG references plus cross-platform translation, and 0kzh/glisse SKILL, glass/accessibility rules and React examples. No third-party code executed. The trusted Codex installer could not write protected .agents/skills/apple-design even after permission; it successfully copied the pinned skill to apple-design-sources/emilkowalski/apple-design for explicit reading. This is a project-local reference copy, **not an automatically discoverable skill installation**. Glisse runtime is NOT installed.

### Thesis and critical baseline

Audience: travelers choosing and arranging real places in Đà Nẵng and Huế. Signature: a photographed travel notebook — discovery is a collection of places, each day reads as a chapter, and Calendar events are appointments with time and place context. Controls remain familiar and quiet. This differs from a generic administrative grid by giving day titles, full place names and photography the hierarchy formerly spent on pills and metrics.

Observed before editing: all Calendar events use the same flat gray fill; repeated tiny metadata/pills reduce hierarchy; wide calendar rows have weak travel context; photo grid names truncate; day metrics compete with the day story. Customization's transit switch is visibly circular because generic button min-height stretches its track. At 768px the Ideas trigger is pressed but panel dimensions are 0×0 (breakpoint mismatch). Both are usability defects, not aesthetic preferences.

Adopt: immediate press feedback; typography by role with comfortable Vietnamese leading; non-color selected-state cues; content/control separation; native labeled switches and keyboard controls. Reject: glass on cards/events/forms, stackable blur, physics/drag libraries without an existing gesture need, native Apple assets, decorative animation, fabricated trip facts. Glass approximation is reserved for the single floating Map-control layer; opaque fallback and reduced preferences are required.

### Actual target tokens

| Token | Value | Role |
|---|---|---|
| --planner-ink | #20352b | titles/body |
| --planner-secondary | #607067 | supporting text |
| --planner-accent | #2e6a50 | primary action/selection |
| --planner-canvas | #f4f7f5 | workspace surrounding surface |
| --planner-surface | #ffffff | readable content |
| --planner-line | #dfe7e1 | meaningful grouping |

Type: existing Inter/system fallback with Vietnamese support, no font download. Utility 12–13px, body 14px/1.5, POI 15px/1.4, day chapter 22px/1.25, trip identity 18px/1.3, Calendar range 24px/1.2. Tabular time/metrics. Space 4/8/12/16/24/32. Radii: controls 8–10, photos/cards 14–16, switch track full capsule only. Event category is one low-chroma edge + text label, not a random pastel fill.

Regular: [trip identity + inline facts | Ideas / AI / tools] → [three view tabs | contextual action] → [discovery or day chapter | contextual Map]. Calendar uses full width and optional Map. Compact: same identity, clear action row and three stable modes → one content pane; contextual panels have an obvious return. No secondary sidebar added.

Calendar: time before title, category/city only where duration allows; white appointment surfaces with restrained semantic edges, selected outline and clearer selected date. Exact stored-minute geometry unchanged. Suggestions: framed photography, full titles and metadata, clear Add action and on-demand explanation. Itinerary: chapter title dominant, daily cost/CO₂ accessible in a disclosure, quieter numbered thumbnails and transit rails. Ideas/AI: shared panel headers and reading canvas. Customization: grouped setting rows, real switch hit area with independent track/thumb, no blanket minimum height applied to internal parts.


## 11. Apple-skills overhaul — implemented and verified (2026-12-05)

**Status: BROWSER-VERIFIED for the measured Guest sample; PENDING USER ACCEPTANCE. Release disposition: NEEDS WORK.** This records a bounded implementation, not Apple certification, authenticated-service acceptance, or a declaration that every earlier proposal is completed. Branch `develop`, HEAD `cd71e3a1dda12aa538e134aadc21dece955a301e` remained unchanged. Existing dirty tracked/untracked work was preserved; no reset/stash/commit/push/merge.

### Source integration and critical decisions

- [Emil apple-design reference](apple-design-sources/emilkowalski/apple-design/SKILL.md), pinned `f2a50de0df80919bea4a498af1c7d2b38bce5ebf`: applied feedback, spatial consistency, restraint, typography and reduced-preference guidance. Explicitly rejected adding gesture/spring dependencies to a workspace without a new gesture requirement.
- [Dickwu review skill](apple-design-sources/dickwu/SKILL.md), pinned `f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb`: independently framed the HIG criteria, then applied the relevant references to the real render. [Toggles / Best practices](apple-design-sources/dickwu/references/hig/toggles.md) says “Clearly identify the setting”; implemented labeled switches whose thumb position and aria state both distinguish on/off. [Accessibility / Mobility](apple-design-sources/dickwu/references/hig/accessibility.md) informed keyboard focus and generous hit areas. [Liquid Glass / Core rules](apple-design-sources/dickwu/references/hig/liquid-glass.md) informed separating control and content layers. These are third-party pinned transcriptions/interpretations, not a live Apple compliance certificate.
- [Glisse guidance](apple-design-sources/0kzh/skills/glisse/SKILL.md), pinned `91ea5e93786588b57c952ba28add1a4192caecc0`: studied examples and glass/accessibility rules; applied a modest CSS approximation only to floating Map controls, with opaque fallback. **No runtime installed, no dependency or package-lock change this iteration.**
- The supported installer failed with access denied in `.agents/skills/apple-design` even after a scoped permission grant. The same trusted installer successfully placed the explicitly read reference under this audit directory. **Automatic skill discovery is still BLOCKED**, not claimed installed. See [pinned revisions](apple-design-sources/revisions.json).

### Applied rules and measured results

Section 10's tokens supersede §4's historical candidates. Existing Inter/system font remains; no Apple assets or font download. Opaque content, single green action accent, type roles with Vietnamese leading, 4/8/12/16/24/32 spacing and purpose-specific geometry now cover the six surfaces. Header facts sit beside trip identity rather than in a competing centered capsule. The existing global sidebar and shared underlined Planner mode navigation are retained; replacing them would add another navigation model.

Calendar: default full-width and optional Map composition from the previous rework is preserved. Events now show start–end time before place name, category/city when duration permits, white surfaces with restrained category edges (visit `#3e755c`, food `#806246`, stay `#526e8a`, other `#72776f`), selected outline and day/date hierarchy. No ornamental dots or new all-day row. Exact stored-minute geometry and hydration are unchanged. A 195-minute event remained 230px high; 11 events retained at all four widths. Short events use compact typography; title clamping remains a deliberate space tradeoff, not a claim of full visible titles in all appointments.

Suggestions: all tested titles fully visible, independent price line, clear add state and secondary explanation. Measured grid: 3 columns at 1536 (257px cards), 2 at 1280 (318px), 2 at 768 (315px), 2 at 390 (170px); no arbitrary forced three-column mobile layout.

Itinerary: day chapter leads; stop order uses small photo badges; selected stop has a quiet cue. Existing day distance/CO₂/budget moved to native `N điểm · Tổng quan ngày` disclosure, not removed. Ideas and AI keep a clear return to Map. Tablet Ideas had a breakpoint mismatch (pressed trigger, 0×0 panel); 1023px split alignment now makes the panel visible at 768. Customization groups current settings, with shared switches: 48×44px hit area, 42×26px track. Where/When/Who dialogs now have names, close labels, focus trap, Escape and opener focus restoration; the car option reuses the same switch. No save callbacks or API contracts changed.

Computed contrast against white: ink **13.08:1**, secondary **5.24:1**, green **6.38:1**; against canvas: **12.13 / 4.85 / 5.91:1**. These are token pairs only, not whole-app WCAG certification. CSS includes reduced-motion/transparency/contrast and no-backdrop-filter fallbacks; actual OS preference changes, dark mode, full screen-reader and 200% zoom review were not performed.

All 24 state/viewport combinations were captured and checked. No document-level horizontal overflow; Ideas/AI visible at every required size; no clipped recommendation titles; no Calendar event box scroll overflow in this sample. Calendar internal horizontal scrolling on compact viewports is intentional. Header measured 88px regular and 94px mobile. See [DOM checks](apple-planner-evidence/after-checks.json) and [verification summary](apple-planner-evidence/verification-summary.json).

### Files changed in this iteration

Paths below are relative to the repository, not the complete pre-existing Git diff:

- `frontend/src/components/planner/TripHeader.tsx` — identity/facts composition and compact actions, existing callbacks/save feedback retained.
- `frontend/src/components/planner/plannerVisual.css` — scoped visual system and responsive/preference/print rules.
- `frontend/src/components/planner/PlannerSwitch.tsx` — shared accessible switch.
- `frontend/src/components/planner/TripItineraryView.tsx` — setting rows, daily metric disclosure, selected stop presentation and tablet breakpoint correction.
- `frontend/src/components/planner/TripCalendarView.tsx` — appointment time/context, day/date hierarchy and explicit Map action label.
- `frontend/src/components/planner/RecommendationPoiCard.tsx` — photo/caption/action grouping and full title.
- `frontend/src/components/planner/PlannerTripPanel.tsx` — matching photo/full-title presentation.
- `frontend/src/components/planner/TripOverviewView.tsx` — welcome presentation hook on the existing contextual AI.
- `frontend/src/components/planner/TripParameterModals.tsx` — dialog keyboard/labels and shared car switch, existing data handlers retained.
- `frontend/tests/planner-sync-logic.test.mjs` — updated one existing presentation assertion to require date, duration and guest count in the identity summary; no functional test disabled.
- `PRD.md`, this document, `PLANNER_UX_AUDIT.md`, `apple-design-sources/` and `apple-planner-evidence/` — scope, references, evidence and honest verification record.

`PlannerModeNavigation.tsx` and `IdeationChatView.tsx` were not changed in this iteration. All three Map engine files (`ItineraryMapPanel.tsx`, `ItineraryRouteMap.tsx`, `poi/PoiMap.tsx`) are byte-identical to the pre-Task-3 preservation snapshot. Their existing Git modifications belong to earlier functional work; do not revert them.

### Functional and automated verification

- Calendar event Enter → active Day 3 → Itinerary Day 3 preserved. Huế route actually framed Huế/Sông Hương, 3 geocoded stops / 3.6km / 12min; Calendar optional Map also showed Huế.
- Settled AI open/return preserved Day 3, 3 markers and 2 route SVG paths. No live AI prompt/proposal applied.
- Disposable Idea added 3→4 then removed 4→3, remained unscheduled; Calendar retained 11 stops.
- Transit switch Space false/true restored original setting; state, track and hit area verified. Day summary opened without collapsing its day. Stop menu retained time/day/remove/return-Ideas actions.
- Customization closed with Escape. Who dialog ShiftTab/Tab wrapped first/last, Escape closed and restored `Số khách: 2 khách`; Where/When close names and Escape also verified. No trip metadata saved during testing.
- Notifications, trip tools/export menu, Add to day, explanation and POI detail opened/closed live above Map. ICS, PDF, print and packing remain accessible; no actual download or external save claimed.
- From `frontend`: `npm run test:unit` **179 PASS / 0 FAIL**; `npm run typecheck` PASS; `npm run lint:ci` PASS (**0 errors / 91 warnings**, existing warning budget 112); `npm run build` PASS (**existing >500kB chunk warning**). `git diff --check` PASS (CRLF notices only). No new backend/dependency work.

### Open issues / deliberate limits

1. **P1 T3-R01 OPEN:** rapid mode/viewport switches reproduce Leaflet `_leaflet_pos` / `_onZoomTransitionEnd` exception. Before log has 1 and fresh-after log 2 occurrences; different sessions/protocols mean this is **not a valid frequency comparison**. [Before](apple-planner-evidence/before-runtime.json), [After](apple-planner-evidence/after-runtime.json). Normal settled restoration works, but no zero-runtime-error claim. Engine lifecycle fixes require the separate protected Map scope.
2. **P2 ISSUE-08 OPEN:** list/Map CO₂ differs by 1–2g through existing rounding; calculations unchanged.
3. Dense price pins, generic sample photos, church/category labels and sample train missing valid coordinates remain data/engine concerns. Do not invent map markers to conceal them.
4. Authenticated save/conflict handling, paid/live AI proposal-confirm-apply, actual PDF/ICS/print output, long 10–20-day trips, overlapping appointments and full assistive-technology checks remain unverified. This iteration is not a release approval.
5. Automatic `.agents` skill installation remains blocked as described above; the design reference was actually read/applied. **USER-ACCEPTED remains PENDING.**


## 12. Compact layout refinement — 2026-12-05

**BROWSER-VERIFIED / USER ACCEPTANCE PENDING.** Bounded user-requested spacing pass after §11. [Full notes, exact files, 24 before/after core images, measurements and limitations](PLANNER_LAYOUT_REFINEMENT_NOTES.md). Header88→64px at1536/1280/768;94→88px mobile. Metadata ends within thumbnail at every size. Tabs/day toolbar rise, day chapter begins49px earlier regular/tablet and29px mobile. No content/features removed.

Map now uses a stable wrapper toolbar for scope/view/expand in All and Day1, with exact matching relative boxes at all four sizes. Existing route/point engines and child props retained. `ItineraryMapPanel.tsx` is deliberately edited only for surrounding presentation; §11's earlier three-file byte-preservation statement is historical. The actual engine files `ItineraryRouteMap.tsx` and `poi/PoiMap.tsx` remain byte-identical to the new baseline. No backend/dependencies/test-source changes.

179 tests/typecheck/lint/build pass;91 existing lint warnings and large bundle warning remain. Fresh verification tab has no logged console errors; original rapid-change Map exceptions still remain open. No live AI apply/authenticated save/export certification. See layout notes for all feature moves and audit boundaries.

## 13. Map controls / Calendar correction — 2026-12-05

**BROWSER-VERIFIED targeted Guest flows / USER ACCEPTANCE PENDING.** [Full implementation and evidence](PLANNER_LAYOUT_REFINEMENT_NOTES.md#map--calendar-correction--2026-12-05); [scoped independent audit](PLANNER_UX_AUDIT.md#14-map-controls--calendar-correction--2026-12-05).

Shared real Options/Fit/Zoom utility bank across existing point/route maps and Calendar; street/satellite and marker visibility use existing layers. One opted-in fitter coordinates scope/resize instead of competing legacy fit effects. All9 actual geocoded POIs and Day1/Day2 route geometry fit automatically at all4sizes. All-days route shortcut is explicitly Xem ngày1. Source engine TSX files are edited for control integration/presentation; prior byte-identical claims apply only to preceding iterations. No routing/provider/backend/dependency/test-source changes.

Calendar date header/gutter/event stacking isolated and timeline clipped at actual scroll offset; geometry unchanged. Default Map is contextual side/bottom panel, preserving scroll/day/event; explicit expansion separate. Native click tests retain360px vertical scroll through open/day/event/close at all4sizes;11events/0px geometry error. Mobile reserves nav space and drops obsolete Planner map-lock guard. Existing5day sample has224px internally scrolling columns. Header stays64px regular/tablet and88px mobile, with scoped action styling rather than further shrinking.

179unit tests/TS/lint/build pass,91existing warnings and existing bundle warning. Final warning/error log empty, but historical rapid-transition Leaflet P1 is not closed. Existing CO₂ rounding/data/pin issues and authenticated save/live AI/export/network-fault/20day/AT limits remain. Dirty work preserved; no reset/stash/commit/merge/push. Bounded correction complete; no unrelated redesign.

## 14. Task 6 — Calendar density, scope camera and marker hierarchy (2026-12-06)

**BROWSER-VERIFIED SUBSET / WHOLE-PLANNER VISUAL ACCEPTANCE FAIL / USER ACCEPTANCE PENDING.** [Full report, actual before/after images at four sizes, measurements, exact files and remaining issues](PLANNER_TASK6_VISUAL_ACCEPTANCE.md).

- Calendar: measured header77→61px, hour72→64px, dates28→21px. Same five-day sample retains17 identical activity texts/times; all duration heights agree with the new scale. Real15/60-minute overlap fixture gets separate lanes and full details via Enter/tap; Escape closes. The15-minute touch target is still too small, explicitly P2 OPEN. Genuine loaded-empty draft is distinct from hydration.
- Day scope:36px desktop controls,40px narrow, content-width row, secondary Add and tighter chapter rhythm. Twelve-day strip scrolls internally; day12 remains reachable. Existing header, editable chapter titles, summaries and management actions remain.
- Map: explicit trip/purpose/day/coordinate scope, real last-fit diagnostic, one Planner point-map resize owner, visibility/size guards and selected-POI reveal. Actual sample All13/13, days1/2/3 each3/3; manual zoom bounds identical after Customization and AI return. Original empty-street All screenshot was not reproduced before editing, so its sole root cause is not claimed proven.
- Markers: city/count overview, closer screen-space groups,36px individual targets, selected/hovered name/category/price disclosure, edge-aware label placement and broad-city drill-down. Suggestions gets the same stationary toolbar language; full road-model disclosure remains behind accessible info. Narrow Suggestions exposes existing List/Map selection.
- **P1 tile seams remain OPEN.** Loaded/opaque/same-style tiles still show faint rectangular edges in some settled captures. Native-asset/compositing investigation did not establish a final cure; failed normal-blend/pixel-width experiments were removed. No colored overlay or provider replacement. Map-bearing screens fail strict visual sign-off despite passing bounded scope/interaction checks. Historical Leaflet exception also remains unproven fixed.
-218unit tests, TypeScript, lint and production build pass;91lint warnings and existing large-chunk warning remain. Source change is limited to10frontend/test files incremental to dirty work; five intended tracked diff sections changed and other28dirty tracked sections remain identical. No backend/API/dependency/unrelated-page/Git mutation. Task6 ends with an explicit NO-GO for whole-Planner visual acceptance.
