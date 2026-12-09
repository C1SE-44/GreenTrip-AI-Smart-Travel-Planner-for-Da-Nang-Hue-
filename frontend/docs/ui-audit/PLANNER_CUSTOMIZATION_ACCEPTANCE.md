# Planner customization and consent — 2026-12-09

Scope: the user's two desktop screenshots: make single-stop editing discoverable in optimization preview, explain/audit local preference and pacing, and require review before automatic scheduling changes. The user's withdrawn Calendar-delete complaint was not treated as a new defect.

## Confirmed behavior and changes

### Current versus proposed itinerary

- Each current stop now opens its existing time editor. A separate “Đổi địa điểm” action opens the existing nearby replacement picker; rest activities only expose time editing.
- Choosing a single-stop action closes/discards the proposal and returns to the selected day with the appropriate editor focused. It does not apply the complete proposal.
- Full apply continues through the shared persistence queue. Stale previews cannot overwrite newer itinerary content or open an editor for a stale target.
- Preview shows before/after distance, known POI cost, visit-stop count, changed-day count, unassigned/limiting reasons for smart scheduling, and known opening-hour conflicts. Calculation caveats are in a disclosure rather than filling the first screen.
- Reversed, empty or less-than-15-minute time edits are rejected before persistence. Existing other stops are preserved.

### Pacing

| Preset | Assistant visit target per day | Visit-time capacity per day |
| --- | --- | --- |
| Thong thả | 2 | 210 minutes / 3.5 hours |
| Cân bằng | 3 | 270 minutes / 4.5 hours |
| Dày đặc | 5 | 330 minutes / 5.5 hours |

These are the existing engine's automatic-placement limits, not an instruction to remove manually selected stops or a guaranteed final stop count. Travel time is excluded from this capacity. Existing source semantics, one-cafe-per-day rules, budget/destination constraints and city-block scheduling remain unchanged.

Selection uses unscheduled Ideas first, then PB09 recommendations when capacity remains. Existing activities are retained; assistant placements and city distribution may be reorganized. Manually edited times remain protected by existing source/manual semantics. Reducing pacing does not silently clear the itinerary.

Before this change, runSmartSchedule persisted immediately. It now prepares a preview without mutating the plan/Ideas or saving. Only explicit “Áp dụng và lưu” persists the proposal, merges scheduled Ideas, and records the previous plan for undo. Cancel leaves the current itinerary unchanged. The drawer explains this and provides a direct preview action. Loading fresh recommendations does not block scheduling already available Ideas.

### Local / less-crowded preference

- The switch appends `local` to the PB09 interests, preserving the user's existing preferences. It changes the recommendation request/context. It does not automatically replace scheduled stops and is not a hard server-side low-crowd filter.
- In the nearby replacement picker, the same preference uses local-authentic candidates when available and ranks craft/local/less-popular candidates before ordinary nearby candidates. If none qualify, the existing fallback remains available.
- Browser comparison, same target museum: ON offered Làng Đá Mỹ Nghệ Non Nước / Làng Chiếu Cẩm Nê / Làng Nước Mắm Nam Ô; OFF offered Gong Cha / Ẩm Thực Trần / Công Viên APEC. The preference therefore changes actual choices, and can trade proximity for local experiences.
- Popularity/local-business/craft/eco metadata are reference signals. There is no live visitor count. The drawer now states that limitation and that switching ON can leave results unchanged if no alternative qualifies.
- The separate “Bản địa ít đông” optimization preset still produces its own replacement proposal, requiring full preview confirmation. It is distinct from the recommendation-preference switch.

## Verification

Production preview: `http://127.0.0.1:5190`, desktop 1280 × 800. Separate guest-origin sample trips were used; the user's localhost account session was not logged out and account trips were not modified.

Observed:

- Current preview row opens/focuses the correct time editor; its place action opens the matching existing picker.
- Toggle ON/OFF changes actual replacement results as listed above.
- Canceling a proposal keeps the original museum and original evening-stop time.
- Pacing preview shows unchanged visit count when the engine cannot add more, with capacity reasons rather than promising five new stops.
- Applying a future-dated guest sample changed the displayed itinerary and Calendar; guest feedback explicitly reported device-local storage and offered login for account synchronization.
- Immediate smart-schedule undo restored the original first day's evening stop and time on the seven-day sample. Arbitrary navigation/reload is not claimed to preserve in-memory undo history.
- A past-dated sample hit the existing past-time validation. That validation was preserved; it was not bypassed to make a test pass.
- No console errors were returned in the checked interaction flows and the final clean browser session. A late reload while replacing dist encountered an old dynamic-chunk URL; the temporary preview server also needed restarting with socket permission. After restart, HTTP health returned 200 and a fresh browser session loaded the final build and preview successfully. Temporary viewport override was reset.

Automated results:

- `npm run test:unit`: 259 passed.
- Broad frontend logic selection: 590 passed. Excludes the existing browser-launcher files account-settings, explanation and saved-places; overlaps the unit selection.
- Focused final selection (followup, planner-sync-logic, scheduling, local-authentic): 56 passed.
- Typecheck and build passed. Lint passed with 0 errors / 90 existing warnings. Explore's existing large-chunk warning remains.
- Three new tests execute the real extracted UI handlers: actual scheduler output is preview-only until confirmation; stale previews are rejected; current-stop editor targeting and time-validation/preservation work.
- No backend source/API/schema changes; the backend suite was not rerun for this frontend-only change.

Evidence: `C:\Users\ngoho\Documents\Codex\planner-customization-2026-12-09` (logs, before-source copies and screenshots: preview-current, replacement-local-on, future-preview, customization-final, undo-restored, **preview-final.png** from the final build).

## Focused UX audit and limits

The greentrip-ui-auditor criteria were applied to visibility of system status, single-stop versus whole-plan consent, progressive disclosure, cross-view coordination, keyboard focus and recovery. This is a focused desktop acceptance check, not a new overall product score or a full mobile/tablet audit.

Remaining limits: recommendations and opening-hour data may be incomplete; source sample itineraries can already contain opening-hour conflicts or repeated POIs. The existing scheduler can retain these, and the preview now surfaces known opening-hour conflicts. No live traffic/crowd guarantee is made. New behavior was browser-tested as a guest; logged-in server-save/reload was covered only by existing automated persistence tests, not a fresh authenticated browser round trip in this task.

Changed source: `src/components/planner/TripItineraryView.tsx`, `src/components/planner/OptimizationPreviewModal.tsx`. Tests: `tests/planner-followup.test.mjs`. Existing Map engines, providers, Calendar deletion and backend contracts were preserved. No commit/reset/stash/branch changes.
