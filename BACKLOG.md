# Colorslop Backlog

Future features, bug fixes, and quality work. Shipped items stay here with status `Done` so progress remains visible; new work is added as `Planned` or `Exploring`.

_Last updated: 2026-12-25_

## Priorities and statuses

| Priority | Meaning |
| --- | --- |
| **P1** | High value / next up |
| **P2** | Planned, after P1 work |
| **P3** | Exploratory / nice to have |

Statuses: `Planned`, `Exploring`, `Confirmed` (bug reproduced), `Needs reproduction`, `Done`.

## Cross-cutting constraints for every item

- Keep the app local-first and offline: no backend, uploads of images/palettes, or runtime network calls, with one explicit exception — the user-initiated direct browser fetch when loading an image from a URL in the extract dialog (http/https only, CORS-enabled hosts only, no proxy, credentials/referrer omitted, nothing sent to Colorslop).
- Preserve undo rules: lock toggles are never undone; lock state wins for surviving swatches; multi-step previews (temporary adjustment changes) coalesce to one undo step or commit as one, and modal color-editor drafts stay uncommitted until explicit Apply.
- New persisted state must be validated, versioned/backward-compatible, synced to the URL when shareable, and covered by storage/URL tests.
- Reuse `src/lib/color.ts`, `oklch.ts`, `harmonies.ts`, and `generator.ts` for color math; don't duplicate conversions or scheme definitions.
- New popovers follow `StylePicker.tsx` patterns: focus management, Esc/outside/focus-out close, arrow-key navigation where applicable, focus return, and mobile scrolling. Docked side panels (like Palette insights) stay open while other palette controls are used and close via toggle, close button, or Esc; see `PaletteInsights.tsx` and `src/lib/layout.ts`.

## Summary

| ID | Type | Priority | Status | Item |
| --- | --- | --- | --- | --- |
| [F-01](#f-01--extract-colors-from-an-image) | Feature | P1 | Done | Extract colors from an image |
| [F-02](#f-02--palette-insights-contrast--statistics) | Feature | P1 | Done | Palette insights: contrast + statistics |
| [F-03](#f-03--color-blindness-palette-preview) | Feature | P1 | Done | Color blindness palette preview |
| [F-04](#f-04--palette-adjustments-hue-saturation-brightness-temperature) | Feature | P1 | Done | Palette adjustments: hue, saturation, brightness, temperature |
| [F-05](#f-05--palette-history-viewer) | Feature | P1 | Done | Palette history viewer |
| [F-06](#f-06--drag-to-reorder-swatches) | Feature | P2 | Done | Drag to reorder swatches |
| [F-07](#f-07--export-import-and-copy-all) | Feature | P2 | Done | Export, import, and copy all |
| [F-08](#f-08--saved--favorite-palettes) | Feature | P2 | Done | Saved / favorite palettes |
| [F-09](#f-09--shade-and-tint-ramps) | Feature | P2 | Done | Shade and tint ramps |
| [F-10](#f-10--redo-stack) | Feature | P2 | Done | Redo stack |
| [F-11](#f-11--generation-defaults-and-preferences) | Feature | P3 | Done | Generation defaults and preferences |
| [F-12](#f-12--keyboard-shortcuts-help-overlay) | Feature | P3 | Exploring | Keyboard shortcuts help overlay |
| [F-13](#f-13--choose-the-harmony-anchor) | Feature | P3 | Done | Choose the harmony anchor |
| [B-01](#b-01--restore-keyboard-focus-after-removing-a-swatch) | Bug | P1 | Done | Restore keyboard focus after removing a swatch |
| [B-02](#b-02--sync-palette-state-across-browser-tabs) | Bug | P2 | Done | Sync palette state across browser tabs |
| [B-03](#b-03--handle-canceled-native-color-picker-sessions) | Bug | P2 | Done | Handle canceled native color picker sessions |
| [B-04](#b-04--cross-browser-audit-and-fixes) | Bug | P2 | Done | Cross-browser audit and fixes |
| [B-05](#b-05--stacked-swatch-move-buttons-point-up-and-down) | Bug | P2 | Done | Stacked swatch move buttons point up and down |
| [B-06](#b-06--slightly-tighten-rounded-swatch-spacing) | Bug | P2 | Done | Slightly tighten rounded swatch spacing |
| [B-07](#b-07--exact-color-map-positions-for-overlapping-colors) | Bug | P2 | Done | Exact color-map positions for overlapping colors |
| [Q-01](#q-01--browser-based-layout-and-interaction-smoke-suite) | Quality | P3 | Exploring | Browser-based layout and interaction smoke suite |
| [Q-02](#q-02--centralized-versioned-storage-migrations) | Quality | P2 | Done | Centralized versioned storage migrations |
| [F-14](#f-14--pick-a-new-name-for-the-app) | Feature | P3 | Done | Pick a new name for the app |
| [F-15](#f-15--unified-swatch-color-editor-ramp--picker) | Feature | P2 | Done | Unified swatch color editor (ramp + picker) |
| [F-16](#f-16--coolors-style-image-picker-variants-and-color-locations) | Feature | P3 | Done | Coolors-style image picker variants and color locations |
| [F-17](#f-17--apply-color-vision-filter-and-show-dual-swatch-values) | Feature | P2 | Done | Apply color vision filter and show dual swatch values |
| [F-18](#f-18--improve-palette-generation-aesthetic-quality) | Feature | P1 | Done | Improve palette generation aesthetic quality |
| [F-19](#f-19--extract-colors-from-an-image-url) | Feature | P2 | Done | Extract colors from an image URL |
| [F-20](#f-20--color-map-in-palette-insights) | Feature | P2 | Done | Color map in palette insights |
| [F-21](#f-21--editable-color-maps-in-adjustments-and-color-editor) | Feature | P2 | Done | Editable color maps in adjustments and color editor |
| [Q-03](#q-03--publish-the-project-on-github) | Quality | P2 | Done | Publish the project on GitHub |
| [Q-04](#q-04--set-up-github-pages-deployment) | Quality | P2 | Done | Set up GitHub Pages deployment |

---

## Requested features

### F-01 · Extract colors from an image

**Priority:** P1 · **Status:** Done (2026-12-18)

**Goal:** Build a palette from an uploaded image without sending the image anywhere.

**Delivered**
- Toolbar image button opens a native `<dialog>` with dropzone/browse, loading, result, and inline error states.
- Window-wide image drop (with full-page overlay) and clipboard paste open the dialog directly; paste is ignored in editable fields and text-only pastes are ignored. Drop and paste also work inside the dialog to replace the image.
- Accepts PNG, JPEG, WebP, and GIF (first frame) up to 25 MB. Decodes locally via `createImageBitmap` with an `<img>` + canvas fallback, downscales to a 512px longest edge, and ignores pixels with alpha below 128.
- Pure OKLab k-means++ extraction with deterministic fixed-seed randomness, dominance-ordered clusters, and OKLCH tonal variations when the image has fewer distinct colors than requested.
- Palette size stepper controls final palette size including locked colors (minimum `max(2, locked + 1)`, max 16, default current size). Locked swatches keep position/hex/lock/ID; shrinking removes rightmost unlocked swatches first; growing appends colors.
- Preview shows the exact arranged result with lock badges and click-to-copy hex chips with inline feedback.
- Apply is one undoable action, preserves Harmony/Mood, syncs URL/storage, and closes with focus returned to the Extract button. All-locked palettes get the unlock hint instead of opening.
- Global palette shortcuts pause while the dialog is open; Esc, Cancel, close button, and backdrop click close without changing the palette.
- Chroma-preserving gamut tolerance fix for sRGB cube corners (e.g. `#0000FF` round-trips through OKLCH).
- Covered by unit and integration tests (`imageFiles`, `imageExtract`, `imageDecode`, `paletteState`, `AppImageExtraction`) and verified in Chromium at desktop and mobile sizes.

---

### F-02 · Palette insights: contrast + statistics

**Priority:** P1 · **Status:** Done (2026-12-18)

**Goal:** An on-demand panel that answers "Is this palette accessible, balanced, and varied?" — covering both contrast checking and general statistics.

**Delivered**
- Toolbar **Palette insights** button toggles a docked right sidebar (`<aside>`, labelled complementary region; about 32% of the window clamped to 320–400px). At ≥720px it sits beside the palette stage and shrinks the stage by exactly its own width; below 720px it becomes a full-height right drawer so the palette keeps a usable width. Focus moves into the sidebar on open; the close button, the toolbar toggle, and Esc (when focus is in the sidebar, on its trigger, or on the page; an open picker handles Esc first) close it and return focus to the trigger. Header/footer stay pinned while the sidebar scrolls.
- **Stage-width responsiveness:** layout is driven by the space left after the sidebar docks, not just `window.innerWidth` (`src/lib/layout.ts`). The palette can flip between columns and stacked rows, the harmony/mood pickers move to a second header row, and toolbar labels collapse when the stage narrows; CSS uses `@container stage` queries for the remaining stage-scoped breakpoints. Sidebar docking/width constants live in `src/config.ts`.
- **Live updates:** the sidebar and palette can be used together — clicking palette controls, opening pickers, and opening the image extraction dialog do not close the sidebar. Global `Space` and `Cmd/Ctrl+Z` still regenerate/undo while focus is inside the sidebar, and all statistics refresh immediately.
- **Contrast section**
  - Highest- and lowest-contrast pair cards with ratio, tier, and explicit Normal AA/AAA and Large AA/AAA pass/fail results.
  - Per-swatch contrast table vs black and white, plus recommended text ink (`readableInk`) and its ratio.
  - Full pairwise WCAG 2.x contrast matrix with ratio + tier (`AAA`, `AA`, `AA-L`, `Fail`), highest/lowest cell highlights, full pass breakdowns in tooltips/ARIA labels, sticky headers/first column, keyboard-scrollable region, and a legend.
  - Adjacent swatch advisory listing adjacent pairs below the 3:1 non-text threshold.
- **Statistics section:** color count with chromatic/neutral split (generator achromatic threshold), OKLCH lightness min/max/average, average chroma, minimal hue spread, hue-family coverage for explicit harmonies (rotation-inferred, counts near-neutral tones with a discernible hue), closest pair with ΔE_OK, near-duplicate warning below ΔE_OK 0.020, and spacing pass/fail against the generator's count-aware target (active harmony, or base target in Auto). Auto harmony omits family coverage rather than storing extra state.
- **Copy report:** copies a readable Markdown report (harmony/mood, palette, highest/lowest contrast with pass breakdowns, advisories, per-swatch table, Matrix in a code block, legend, statistics) with inline copied/failed button states and an aria-live announcement.
- **Responsive/accessibility:** sticky header/footer inside a scrollable sidebar; stats tiles, responsive highlight cards, mobile layout down to 320px (matrix cells keep a fixed width with horizontal scrolling and no nested vertical scroll on compact screens; swatch hex hidden visually but kept in accessible names), semantic headings/tables/definition lists; header adapts compact branding below 360px and compact sizing extends to 470px so the added toolbar button fits.
- **Pure analysis module** (`src/lib/insights.ts`) reused by UI and report formatting; `ACHROMATIC_CHROMA` exported from `generator.ts` for consistent neutral classification.
- Covered by `insights.test.ts`, `layout.test.ts`, and `AppInsights.test.tsx` (boundaries, matrix/pairs, hue spread/coverage, near-duplicate/spacing warnings, report formatting, live Space/Ctrl+Z updates, focus/dismissal, copy success/failure, sidebar stage shrink and stage-width layout flips) and verified in Chromium from 320–1440px with 5- and 16-color palettes, including sidebar-open geometry at docked and drawer widths.

---

### F-03 · Color blindness palette preview

**Priority:** P1 · **Status:** Done (2026-12-18)

**Goal:** View how the current palette appears with protanopia, deuteranopia, tritanopia, or achromatopsia.

**Delivered**
- **Docked sidebar (2026-12-19 follow-up; originally a toolbar popover):** toolbar **eye icon** (or the third chip in the compact picker row on narrow stages) toggles a docked right **Color vision simulation** sidebar sharing the single right-sidebar slot, docking/drawer behavior, focus/Esc handling, and close-returns-focus Space guard with Palette insights/adjustments/history/favorites. Opening it closes any other sidebar; closing it keeps an active simulation and banner. The panel has a labelled **Off / Protanopia / Deuteranopia / Tritanopia / Achromatopsia** radio group (severity 1.0, simulated-sample glyphs, descriptions, selected check, manual activation, roving arrow/Home/End keys), approximation and view-only notes, and a footer status + **Exit simulation** button (disabled when Off). The trigger shows the current mode (`Color vision: <label>`), active state, and short compact labels (`Protan`, `Deutan`, `Tritan`, `Achrom.`).
- **Pure transform module** (`src/lib/colorVision.ts`): Machado, Oliveira & Fernandes (2009) linear-sRGB matrices for protanopia/deuteranopia/tritanopia and Rec. 709 relative-luminance grayscale for achromatopsia. Channels are clamped/gamut-mapped back to sRGB and returned as normalized uppercase `#RRGGBB`; every swatch stays a valid color.
- **All swatches simulate live** via `simulateColorVision` in `ColorSwatch`: `--swatch` uses the simulated color and `readableInk` recomputes `--ink` from that simulated background so labels and icon controls remain legible. Hex labels, editing, Copy, locks, and accessible names keep original values.
- **View-only UI state:** the mode lives only in App state (not `paletteState`), so switching modes never changes stored/saved colors, locks, undo history, URL parameters, share links, or copied hex. Palette edits/regenerations/undo while active re-simulate immediately; global Space/undo shortcuts still work while focus is on the non-editable sidebar; reload resets to Off.
- **Persistent active banner** (`ColorVisionBanner.tsx`): region labelled "Color vision simulation active" with live text `Simulating <mode> — hex codes remain original`, the note "Approximation only — not a medical diagnostic.", and an **Exit** button that instantly restores original colors. Exiting via the banner does not switch the active sidebar and never adds undo history; mode changes are signaled with text/state, not color alone.
- **Responsive placement:** icon-only eye trigger in the toolbar at desktop/mid widths, third chip in the second header row at stage widths ≤560px; compact row labels use short forms; docked panel on the right ≥720px and full-height drawer below, with 320px views overflow-free. The banner sits in normal flow between topbar and palette in all layouts.
- Covered by `colorVision.test.ts` (metadata, identity, achromatopsia equal channels, Machado reference vectors, gamut validity, palette order) and `AppColorVision.test.tsx` (accessible sidebar radio group, all modes across every swatch/ink, original copy/hex/state, panel docking/slot switching, banner + panel Exit, live Space/undo, keyboard/Esc/reload reset, responsive trigger placement), and verified in Chromium from 320–1440px with 5- and 16-color palettes, dense layout, and docked/drawer sidebar states. Later extension: protanomaly/deuteranomaly/tritanomaly severity slider (not included).

---

### F-04 · Palette adjustments: hue, saturation, brightness, temperature

**Priority:** P1 · **Status:** Done (2026-12-18)

**Goal:** Let users nudge the whole palette's color character without regenerating it.

**Delivered**
- Toolbar **sliders icon** toggles a docked right **Palette adjustments** sidebar sharing the Palette insights sidebar slot/width/drawer behavior (one right sidebar at a time; ≥720px shrinks the stage, <720px becomes a full-height drawer). Focus moves into the panel; close button, Cancel, toolbar toggle, and Esc close it and restore focus to the trigger. Switching sidebars or closing cancels any uncommitted preview.
- **Pure OKLCH transform module** (`src/lib/adjustments.ts`): `adjustColor`, `adjustPalette`, `adjustSwatches`, `ZERO_ADJUSTMENTS`, limits, and `hasAdjustmentOffsets`, deterministic and seeded-free.
  - Hue `-180°…+180°` wraps around the hue circle (±180° match).
  - Saturation `-100…+100` scales relative chroma (`1 + value/100`); `-100` removes chroma.
  - Brightness `-100…+100` offsets OKLCH lightness (`±1`), clamped to `[0, 1]`; endpoints map to black/white.
  - Temperature `-100 (cool)…+100 (warm)` pulls hues toward blue-cyan `220°` / yellow-orange `70°` by up to 45% and boosts chroma up to 25%; neutrals with zero chroma stay neutral. All outputs go through existing chroma-preserving `oklchToHex` gamut mapping and stay valid uppercase hex.
  - Zero offsets return the normalized input without an OKLCH round-trip (exact identity).
- **Four accessible controls:** labeled range sliders paired with editable `<input type="number">` spinbutton value fields (`Hue value`, `Saturation value`, etc.) with numeric ranges/step/min/max, `aria-valuetext`, hints, visible focus styling, and explicit arrow/PageUp/PageDown/Home/End keyboard handling. Typed values are staged until `Enter` (typing alone does not move the slider or palette); on `Enter`, integer values round/clamp to the control range and update slider/palette preview together, negative entry works, invalid/empty entries and uncommitted drafts revert on blur or empty Enter, Enter normalizes without closing the panel, sliders and fields stay in sync, and Reset/Apply re-sync both to zero. Per-control gradient tracks (hue wheel, saturation, brightness, cool↔warm); disabled state for all-locked palettes disables both slider and numeric field with an unlock hint.
- **Lock-aware live preview:** `PaletteAdjustments.tsx` drives preview offsets in UI state; App computes preview swatches with `adjustSwatches` and passes them to `Palette` so unlocked swatch backgrounds/hex labels update live while locked swatches stay untouched (partial-lock note shows count). Committed state, undo history, URL, and `localStorage` are not touched until Apply; palette-mutating actions outside the panel cancel pending offsets first.
- **Commit/reset/cancel semantics:** **Apply** dispatches one new `applyAdjustments` reducer action (`colors[]`) that validates/normalizes, ignores locked swatches, compares for no-op, and records a single undo snapshot; hook exposes `applyAdjustments(offsets)`. Apply resets sliders to zero for a new session, keeps the sidebar open, focuses the panel, and announces "Adjustments applied"; URL/storage sync then. **Reset** zeroes sliders and restores the pre-adjustment preview without history; **Cancel**/close/Esc/toggle discard preview and close without history (no-op sessions never push history).
- **Layout fit:** toolbar gained the adjustments icon; desktop sidebar widths still 320–400px; stage-width layout and responsive breakpoints adjusted (style pickers collapse to icons 561–979px, share label appears at ≥1040px stage, brand wordmark hides ≤680px, compact brand hides ≤400px, Generate becomes icon-only ≤360px) so toolbars stay collision-free down to 320px.
- Covered by `adjustments.test.ts` (identity, hue wrap, saturation neutralization/scale, brightness clamp/gamut, temperature direction/chroma, neutral preservation, palette/swatch lock preservation), `paletteState.test.ts` (`applyAdjustments` single snapshot, locks, invalid/no-op rejection by reference), and `AppAdjustments.test.tsx` (sidebar accessibility/focus, live preview without URL/storage/undo sync, single Apply+Undo cycle, Reset/Cancel/close/Esc, locking/all-locked hints, sidebar switching, width/layout responsiveness), verified in Chromium at 320–1440px with 5/16 colors, worst-case picker labels, and docked/drawer sidebar states.

---

### F-05 · Palette history viewer

**Priority:** P1 · **Status:** Done (2026-12-18)

**Goal:** A durable, browsable list of palettes from earlier in the session (and previous sessions), separate from the linear Undo stack.

**Delivered**
- Toolbar **history icon** toggles a docked right **Palette history** sidebar sharing the single right-sidebar slot with Palette insights/adjustments (one at a time, shrinks stage ≥720px, full-height drawer <720px, sticky header/footer, focus on panel, Esc/close/toggle with focus return; stays open across palette actions and cancels pending adjustment previews when switching).
- **Durable history store** (`src/lib/paletteHistory.ts`): `PaletteHistoryRecord` (id, normalized colors, harmony/mood, epoch timestamp), `recordHistoryEntry`, `deleteHistoryEntry`, `clearHistoryEntries`, `historyRecordMatchesPalette`, timestamp formatters, and versioned `readStoredHistory`/`saveStoredHistory` under separate key `colorslop.history.v1` with snapshot `{ version: 1, entries }`.
  - Newest-first, capped at `PALETTE_HISTORY_LIMIT = 100` with oldest eviction; consecutive duplicates (same colors + settings as newest) are not recorded again; invalid palettes/settings ignored.
  - Storage validation drops malformed entries/duplicate ids/wrong versions, normalizes colors, caps lists; corrupt JSON and quota/access failures are silently tolerated.
- **Commit-point recording in `usePalette`**: generation, harmony/mood changes that regenerate unlocked colors, completed hex edits, explicit native color-picker commit (new `onColorCommit` path from `ColorSwatch` on `change`; preview `input` events do not record), add/remove color actions, swatch reordering, image extraction apply, adjustments apply, and restoring a favorite palette. Lock toggles, intermediate previews, all-locked setting-only changes, undo, and consecutive duplicates are never recorded. History writes persist only on these committed history changes, separate from the in-memory 50-step undo stack.
- **Restore/undo semantics:** new reducer action `restoreHistory` validates colors/settings, creates fresh unlocked swatches (resetting locks), restores settings, and pushes the previous palette/locks/settings onto the undo stack; hook `restoreHistory(record)` does not record a duplicate entry. URL/storage sync after restore; Undo returns the exact previous palette including snapshot locks and settings. Deleting/clearing entries never touches palette state or undo stack.
- **Sidebar UI** (`PaletteHistoryPanel.tsx`): empty state; scrollable newest-first list with swatch strip, full hex list, `Harmony · Mood` labels, relative + absolute `<time>` timestamp, Current badge when colors+settings match the live palette, accessible Select button (disabled for Current) and Delete button whose labels include timestamp and hex colors; Selecting keeps the panel open and announces "Palette restored from history".
- **Clear all with inline confirmation:** footer Clear all reveals `Clear all N saved palettes? This can't be undone.` with Cancel and Clear all confirmation buttons; cancelling leaves entries intact, confirming empties the list and persists the empty snapshot.
- **Layout fit:** third right-sidebar toolbar icon added; stage-width breakpoints tuned again (style pickers icon-only 561–999px, picker labels ≥1000px, share label ≥1080px, brand wordmark hides ≤700px with extra 561–590 band, compact brand hides ≤420px, Generate icon-only ≤360px) keeping toolbars collision-free from 320–1440px.
- Covered by `paletteHistory.test.ts` (record/normalize/dedupe/cap, delete/clear/match, persistence/corruption/oversize/quota, time formatting), `paletteState.test.ts` (`restoreHistory`, lock reset, single undo snapshot, undo lock restoration, invalid/no-op cases), and `AppHistory.test.tsx` (side-panel accessibility/empty state, commit points and non-records, native picker preview vs commit, all-locked settings, restore/settings/locks/URL/storage/undo/no duplicates, delete current/other + undo preservation, clear confirmation, persistence reload + corrupt storage, adjustments interaction + sidebar switching, Esc/close/toggle focus, responsive stage layout), verified in Chromium from 320–1440px with empty/populated/confirm states and docked/drawer sidebars.

---

## Additional planned features

### F-06 · Drag to reorder swatches

**Priority:** P2 · **Status:** Done (2026-12-18)

**Delivered**
- **Rounded swatch cards:** palette uses a 6px padding/gap grid with `border-radius: 14px` on each swatch; gutters show the dark app background between cards in both columns and stacked layouts.
- **Pointer/touch drag:** `Palette.tsx` owns Pointer Events drag sessions. Mouse/pen drags can start on any non-interactive swatch area; touch drags start from the dedicated grip handle (`touch-action: none`) so stacked palettes still scroll by touching rows. Dragging highlights/scales the source card, renders a white insertion indicator in the target gutter (horizontal or vertical by layout), auto-scrolls stacked palettes near edges, and commits on `pointerup`. `Escape` and `pointercancel` cancel cleanly without changes; HTML5 `draggable` is suppressed.
- **Keyboard/accessible controls:** `ColorSwatch` renders a grip handle (`Drag to reorder color #RRGGBB`, plain arrow keys move) plus `Move color #RRGGBB left` / `Move color #RRGGBB right` buttons (disabled at ends). `Alt` + arrow keys move from any non-input control inside a swatch. Handle + move buttons are always visible in a compact pill: bottom-left horizontal in columns, vertical in narrow ≤94px columns, and vertically stacked at left-center in stacked rows (80px min row height). Drag handle and move controls support focus-visible outlines, `cursor: grab/grabbing`, `aria-keyshortcuts`, and titles.
- **State/undo/persistence:** reducer action `{ type: 'reorder', fromIndex, toIndex }` moves the existing swatch objects, preserving hex, lock flags, stable IDs, and component state; pushes one undo snapshot; ignores invalid/no-op indices. `usePalette.reorderSwatches` also records the new order in durable history. URL (`?palette=...`) and `localStorage` colors/locks follow the new order; undo restores the previous order/locks in one step. Stable React keys keep DOM focus on the moved swatch's action/control after keyboard moves. Pending adjustment previews are canceled before reordering.
- **Responsive:** container query at swatch width ≤94px stacks the reorder pill vertically for dense 16-color columns; stacked rows use a centered 80px-min flex row with a vertical left reorder pill and keep hex + 4 actions inside the rounded card down to 320px. Verified at 2, 5, and 16 colors across 320–1440px, including real pointer drags, indicator, focus retention, URL/storage/history sync, and undo.
- Consequences: F-05 durable history now records committed swatch reorders too (see README History section). Covered by `paletteState.test.ts` (`reorder` reducer: forwards/backwards, one undo snapshot, stable IDs/locks, invalid/no-op rejection) and `AppReorder.test.tsx` (move buttons, Enter/Space keyboard activation and focus stability, handle arrow keys + `Alt+Arrow`, pointer column/stacked drags with mocked rects, drop indicator, touch-body rejection, touch-handle drag, Escape cancel, URL/storage/history/undo, 2- and 16-color palettes).

### F-07 · Export, import, and copy all

**Priority:** P2 · **Status:** Done (2026-12-23)

**Delivered**
- **Modal hub (`ExportImportDialog.tsx`):** the toolbar’s Copy link button became **Export** (same `.btn--share` slot/responsive label, accessible name `Export and import palette`) and opens a native **Export & import** modal with Export/Import tabs, inline status (`role="status"`), keyboard tab/tablist navigation, Esc/backdrop/Close dismissal, focus return + Space guard through `focusWithSpaceGuard`, and paused global shortcuts/image import. Copy link, Copy all hex, and all copy/download feedback live inside the modal so they remain visible above the backdrop.
- **Pick-and-choose export:** Export tab shows current palette summary + Copy link/Copy all hex, **Palette / Favorites / Palette history** checkboxes (Palette default checked, empty libraries disabled, Select all/Clear), and adapts actions/previews to the selection. Single entities download standalone schemas: palette JSON `{version:1,colors,harmony,mood,anchor?}` (optional 1-based anchor), favorites `{version:1,entries}` as `colorslop-favorites.json`, history `{version:1,entries}` as `colorslop-history.json`. Multiple selected entities produce one `colorslop-backup.json` (`kind:'colorslop-backup'`) containing only selected sections. Palette-only export adds CSS custom properties (`--palette-N`, copy/download `.css`) and a 1600×1000 palette card (live SVG preview, `.svg` download, client canvas PNG rasterization via `paletteCardPng.ts`).
- **Pure export/import modules:** `paletteExport.ts` serializes palette JSON/CSS/all-hex/SVG card/backup, detects combined vs legacy standalone palette/favorites/history files, validates each section independently with clear errors, and builds import previews; `paletteCardPng.ts` rasterizes the SVG to PNG; `download.ts` centralizes file reading, object-URL downloads, and data-URL text fallback (favorites sidebar refactored to use it). `paletteHistory.ts` gained serialize/parse/merge/summarize helpers; `favorites.ts` gained merge summaries.
- **Import flow with selection:** Import tab accepts file picker, drag/drop, or pasted JSON. Preview lists only sections present in the file, validates each independently (invalid backup sections show inline errors while valid ones remain selectable), shows palette details/anchor and favorites/history new-duplicate-skipped counts, and defaults valid importable sections to checked. **Import selected** applies only checked sections: palette uses new `usePalette.importPalette` → reducer `restoreHistory` with optional `anchorIndex` (resets locks, one undo snapshot, durable history, URL/storage sync, closes modal, `Imported palette` toast; undo restores previous palette/settings/anchor/locks); favorites merge with existing via `mergeFavoriteEntries`; history merges newest-first via new `mergeHistoryEntries` (dedupe ids/exact records, cap 100) without touching active palette/URL/undo. Combined imports apply all checked parts and toast the summary; standalone/favorites-only/history-only imports leave unrelated state untouched.
- **Preserved existing favorites sidebar tools:** Export/Import buttons in the Favorites sidebar remain as quick shortcuts using the same serializers/parsers/download helper; History sidebar updates live when history is imported and its Current badge refreshes.
- **Coverage/docs:** `paletteExport.test.ts` (serializers, selection combos, backups, card SVG 2/5/16, validation/detection, history helpers), `download.test.ts` (object URL/blob/data fallback/file read), `paletteCardPng.test.ts` (mocked image/canvas success/failure), `AppExportImport.test.tsx` (open/copy/link/all-hex/formats/SVG/PNG downloads, status failures, selection combos/Select all/Clear, preview-before-apply, palette import undo/anchor/URL/storage/locks, invalid files, partial combined imports, favorites/history standalone + paste, modal shortcuts/Esc/backdrop/tabs/focus). README (features, Export and import section, schemas, architecture/tests), AGENTS, BACKLOG updated; Firefox real-browser checks at desktop/mobile confirmed modal layout, card preview, copy/download, and actual canvas PNG generation (image/png ~53 KB).

### F-08 · Saved / favorite palettes

**Priority:** P2 · **Status:** Done (2026-12-18)

**Goal:** Curated saved palettes, separate from automatic history.

**Delivered**
- **Favorites side panel** (`PaletteFavoritesPanel.tsx`) sharing the single right-sidebar slot with insights/adjustments/history: toolbar **star icon** (`Palette favorites`), docking ≥720px / drawer <720px, sticky header/footer, focus panel on open, Esc/close/toggle focus return, stays open across palette activity; switching panels cancels pending adjustment previews.
- **Explicit save form:** optional Name + comma-separated Tags plus **Save to favorites**. Normalizes colors/tags, dedupes tags case-insensitively, displays empty names as `Untitled palette`, and upserts by colors + harmony/mood so the current palette never duplicates. When the current palette is saved a banner shows `Current palette is saved` with a Remove action; saving/removing/renaming/deleting favorites never changes palette, URL, undo, or history storage.
- **Curated favorite cards:** name, tags, swatch strip, hex list, `Harmony · Mood`, relative timestamp with absolute tooltip/`<time>`, Current badge, Restore (disabled for current), Rename (inline name/tags editor with Save/Cancel; hides save form while editing), and Delete (accessible label includes name + hex list). Empty state and filtered-empty state with Clear search.
- **Search/filter:** case-insensitive multi-token search over names, tags (with/without `#`), hex colors, harmony, and mood; footer shows filtered/total counts.
- **Restore/undo:** restores colors/settings via shared `restorePaletteRecord`, resets locks unlocked, syncs URL/storage, pushes previous palette/settings/locks onto undo stack (single-step Undo restores them), updates Current badges, and records a committed palette state in durable history (consecutive duplicates suppressed).
- **Pure store + persistence** (`src/lib/favorites.ts`, `useFavorites.ts`): `FavoritePalette` (id, name, tags, colors, harmony/mood, createdAt), save/upsert, update, delete, match, filter, merge, serialize/parse JSON, validation/read/save under separate versioned key `colorslop.favorites.v1` capped at `FAVORITES_LIMIT = 200`. Rejects malformed palettes/settings/entries, normalizes colors/names/tags, drops duplicate ids, tolerates corrupt JSON/quota failures silently.
- **Export/import:** Export downloads `{ version: 1, entries }` JSON (`colorslop-favorites.json`); Import reads a JSON file, validates/parses, merges newest-first skipping duplicate ids and matching palettes, and notifies via toast. Cloud sync/accounts intentionally deferred as planned.
- **Toolbar fit:** fourth sidebar trigger added; stage-width breakpoints retuned (icon-only pickers and compact 34px buttons 561–1039px, picker labels ≥1040px, share label ≥1120px, Generate icon-only ≤500px, ≤360px 31–32px controls/gap0/divider margin1, brand wordmark hidden ≤700px, stacked brand hidden 561–590px, compact brand hidden ≤420px), verified collision-free 320–1440px with worst-case picker labels.
- Covered by `favorites.test.ts` (normalization, save/upsert/conflicts/cap, update/delete/match/filter, import/export/merge, validation, persistence/corruption) and `AppFavorites.test.tsx` (side-panel empty state + save name/tags/current banner/remove/separate storage, search/rename/cancel/delete, restore + locks + undo + durable history + URL/storage, persistence reload/corrupt storage/UI import, sidebar switching/focus/responsive layout); verified in Chromium at 320–1440px including 16-color dense layouts and drawer/docked states.

### F-09 · Shade and tint ramps

**Priority:** P2 · **Status:** Done (2026-12-19)

**Delivered**
- Per-swatch **shade & tint trigger** in `ColorSwatch` (sun/moon icon, `Open shade and tint ramp for #RRGGBB`, `aria-haspopup="dialog"`): positioned in the free top-right corner in columns and inline as a fifth swatch action (before Remove) in stacked rows; stage container queries compact stacked actions at ≤440px/≤360px so all five controls stay inside every card from 320px up.
- **Pure OKLCH ramp module** (`src/lib/ramps.ts`): `RAMP_STEPS` (`50, 100, 200, 300, 400, 500, 600, 700, 800, 900`), fixed `RAMP_TARGET_LIGHTNESS` targets (0.97 → 0.23), `buildRamp(hex)` preserving base hue/chroma while mapping out-of-gamut steps through `oklchToHex`, readable-ink labels (`ink`, `inkContrast` via `readableInk`/`contrastRatio`), and `formatRampText` (`50: #RRGGBB` lines). Invalid hex throws; invalid storage is not involved (view-only tool).
- **Modal ramp dialog** (`ShadeRampDialog.tsx`): native `<dialog>` with color chip + `Color N of M · #RRGGBB · 50–900 OKLCH scale` subtitle and lock badge, note that applying keeps locks and is undoable, 10-step grid (10 columns desktop, 5 ≤800px, 2 ≤480px), per-step colored Copy button showing step/hex/copy-check icon with readable ink, Apply/Current button under each step, and Copy full ramp / Close footer. Copy actions give inline check + `aria-live` status without closing or changing the palette.
- **Apply semantics:** Apply is disabled for the step matching the current swatch color; applying another step replaces only that swatch via the normal `setColor` path (undo entry, durable history record, URL/storage sync), keeps existing lock state, closes the dialog, announces `Applied step N · #RRGGBB`, and returns focus to that swatch's ramp trigger. Copying, previewing, closing, Esc/cancel, and backdrop click never mutate palette/URL/storage/history/undo.
- **Shortcut/dialog coordination:** modal dialog pauses global Space/Ctrl+Z shortcuts, suspends window-wide image paste/drop, and prevents dropped-file navigation. Color vision simulation remains view-only: ramps use original hex values for display, copy, and apply.
- Covered by `ramps.test.ts` (step order/lightness targets, uniqueness, hue/chroma/gamut validity, neutral bases, label contrast ≥4.5:1, text formatting, invalid input) and `AppRamps.test.tsx` (dialog open/copy single/copy full/failure feedback, apply + lock preservation + undo/history/URL/storage + focus return, current-step disabled, color-vision originals, close/Esc/backdrop and shortcut pausing); verified in Chromium 320–1440px with 5- and 16-color palettes and dialog layouts at desktop/tablet/mobile.
- **Toolbar/layout follow-up (2026-12-19):** converted the floating top pills into an in-flow full-width top bar spanning the palette stage, centered the toolbar buttons on the bar, kept the brand left (hiding it on compact/narrow stages), removed the redundant bottom “Space to generate” pill, and added a visible `Space` keycap to the Generate button. This prevents the toolbar from covering swatch ramp triggers; harmony popovers stay within the viewport and the vision banner sits in normal flow. Tested with Vitest (`App.test.tsx` responsive assertions) and Chromium audits at 320–1440px with 5/16 colors, sidebars, popovers, and vision mode.
- **Unified editor follow-up (2026-12-19):** the separate per-swatch ramp button was merged into the color editor dialog (F-15); ramps remain anchored to the original swatch color and stay 50–900 OKLCH.

### F-10 · Redo stack

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- `PaletteState` now tracks redo snapshots in `future` alongside `history` (both in-memory stacks capped at 50). Reducer actions `undo`/`redo` move full `{ swatches, settings }` snapshots between them using the existing lock-merge semantics (surviving swatches keep current locks, restored/new swatches use snapshot locks). New palette/settings actions clear `future`; lock toggles preserve it and settings-only all-locked changes clear it without adding history. `usePalette` exposes `canRedo`/`redo`.
- App adds a **Redo last change** toolbar button in both desktop and compact rows (disabled-aware, `Redo (Shift+Cmd/Ctrl+Z)` tooltip, `aria-keyshortcuts`) and `Shift+Cmd/Ctrl+Z` keyboard redo alongside `Cmd/Ctrl+Z` undo; both pause during inputs/pickers/dialogs and reset pending adjustment previews. Redo restores colors/count/settings and syncs URL/storage without recording durable history.
- The 561–650px stage band tightens toolbar gap to 0 so the extra button fits without colliding with the preferences gear.
- Covered by reducer tests (`paletteState.test.ts`: undo/redo ordering, generation/settings/edits/add/remove/reorder/restoreHistory, lock merge/preservation, lock toggles preserving redo, new-action settings clearing, empty stacks) and integration tests (`App.test.tsx`: toolbar/keyboard shortcuts including Ctrl/Meta+Shift+Z, URL/storage sync, durable history unchanged, redo clearing).

### F-11 · Generation defaults and preferences

**Priority:** P3 · **Status:** Done (2026-12-19)

**Goal:** Let users choose defaults for fresh palettes without changing the active palette or shareable URLs.

**Delivered**
- **Pure preferences store** (`src/lib/preferences.ts`): `GenerationPreferences` (`colorCount`, `harmony`, `mood`), `DEFAULT_PREFERENCES` (5 / Auto / Auto), normalization/clamping (integer 2–16, invalid modes fall back individually), value equality, and versioned `{ version: 1, preferences }` read/save under separate key `colorslop.preferences.v1`. Corrupt/unsupported/missing storage and quota errors fall back safely; preferences are never stored in the palette URL, undo stack, history, or favorites.
- **Hook + initial-state wiring** (`usePreferences.ts`, `usePalette.ts`, `paletteState.ts`, `App.tsx`): App loads preferences before the palette reducer. Fresh palettes with no URL and no saved palette are generated using the preference count/harmony/mood. Load priority remains valid URL palette > saved palette > fresh palette; saved palettes and shared URLs (including palette-only URLs resolving to Auto/Auto) ignore local defaults, and no URL parameters were added.
- **Preferences modal** (`PreferencesDialog.tsx`): native modal opened from a gear trigger (`Generation preferences`) placed at the right of the full-width topbar on wider layouts and as a fourth compact-row chip at ≤560px. Draft controls: default color count range slider with −/+ steppers and numeric output (2–16), Default harmony/Mood selects populated from existing option metadata with descriptions, live summary (`New palettes start with 8 colors · Triadic · Vivid`), and Reset defaults. Footer actions: Reset defaults, Cancel, Save defaults, and New palette from defaults.
- **Semantics:** Cancel/Esc/close/backdrop discard draft edits and return focus to the trigger. Save defaults persists preferences only, closes the dialog, and announces `Generation preferences saved` without touching current palette, URL, undo, or history. New palette from defaults also persists the draft, closes/returns focus, generates a fresh unlocked palette from the chosen count/harmony/mood, syncs URL/storage, records one durable history entry, announces `New palette created from defaults`, and pushes one undo snapshot so Undo restores the previous palette/settings/locks. Global palette shortcuts and window-wide image import are paused while the modal is open.
- **Toolbar fit:** preferences trigger sits in the topbar's right grid column (no toolbar crowding) at wider stages and as the fourth compact picker-row chip on narrow stages; responsive breakpoints retuned so the centered toolbar never overlaps the gear (Generate keycap hidden ≤700px, Generate icon-only in the 561–650px band and ≤500px, brand wordmark appears ≥1140px after the rename). Verified in Chromium from 320–1440px with 5/16 colors, docked sidebars, and modal layouts.
- Covered by `preferences.test.ts` (defaults, normalization, snapshots, persistence corruption/quota), `paletteState.test.ts` (fresh preferences vs URL/saved precedence and count/settings), and `AppPreferences.test.tsx` (dialog draft/reset/Cancel/Esc/backdrop/shortcut pause, Save defaults isolation, fresh reload/saved override/URL override, responsive trigger placement, New palette + undo/locks/history/URL/storage).
- **Shared Space-after-close guard follow-up (2026-12-19):** closing transient UIs returns focus to their trigger for accessibility, so the next Space now generates instead of natively reopening them. `useSpaceGenerateGuard` centralizes the one-shot capture-phase Space handler with pointer/focus/reset clearing; used by preferences, image extraction, ramp dialogs, and sidebars (including keyboard toolbar toggle closes), with regression tests across all paths and Chromium verification.

### F-12 · Keyboard shortcuts help overlay

**Priority:** P3 · **Status:** Exploring

- `?` or toolbar help action opens an accessible shortcut reference (Space, Cmd/Ctrl+Z, picker arrows/Enter/Esc, hex edit Enter/Esc, future redo/adjustment shortcuts).
- Focus-trapped dialog, closes with Esc and returns focus; no impact on palette shortcuts while open.

### F-13 · Choose the harmony anchor

**Priority:** P3 · **Status:** Done (2026-12-23)

**Delivered**
- **Anchor model (`src/lib/anchor.ts`):** `resolveHarmonyAnchor` picks an eligible explicit anchor (in-range, locked, chromatic), otherwise the first locked chromatic swatch, otherwise random hue; `isChromaticHex`, `isValidAnchorIndex`, and shared `ACHROMATIC_CHROMA` back UI, state, and generator validation. `generatePalette` and `generateAdditionalColor` accept `anchorIndex`, so explicit anchors drive hue-family 0 for every harmony/mood and add-color (including Auto, which still fits all locked hues when choosing a scheme).
- **Palette state and persistence:** `anchorIndex: number | null` sits outside `PaletteSettings` (history/favorites/insights schemas unchanged) in palette state and undo snapshots. Selecting an anchor regenerates unlocked colors around it with one undo snapshot, one durable-history record when colors change, URL/storage sync, and adjustment-preview reset; all-locked selection updates settings only with the existing hint. Reordering remaps the anchor to follow its swatch; removing adjusts/clears; extraction clamps; restoring history/favorites resets it; undo/redo restores it. Raw explicit choices survive unlock/achromatic edits but effective resolution falls back to Auto until eligible again. Persisted as 1-based URL `anchor=N` (validated, omitted when Automatic) and `anchorIndex` in `colorslop.palette.v1` (old snapshots load as `null`); shared links open unlocked with Auto active until that row is locked, while same-browser reload restores locks and anchor.
- **Picker and swatch UX:** the Harmony popover (`StylePicker.tsx`) gained a “Hue anchor” radiogroup with Auto plus color-dot chips for each locked chromatic swatch (`Color N #RRGGBB`), a helper note covering zero/one/multiple locks and a warning when a saved explicit anchor is ineligible, and selection that closes the popover, returns focus to the trigger, and arms the Space generate guard. The effective anchor swatch shows a small anchor badge on its lock control (`.swatch__anchor-badge`, lock title appends `· Harmony anchor`) and `, harmony anchor` in its accessible group label. Verified visually in Firefox at 1280px, 16-column density, 390px, and 320px compact layouts (anchor section scrolls with the popover).
- **Auto fallback and re-lock behavior:** selecting Auto clears the explicit choice; unlocking or desaturating the anchor moves the badge to the automatic anchor (or removes it) while keeping the saved choice; re-locking/restoring chroma restores it. Auto harmony still scores all locked hues, and add-color uses the effective anchor.
- **Coverage/docs:** new `anchor.test.ts` and `anchorIndex`/`anchor` URL/store/reducer cases; generator tests cover explicit-anchor alignment across every harmony × mood and counts 2/3/5/9/16, Auto with multiple locks, ineligible fallback, and add-color; new `AppAnchor.test.tsx` covers picker chips/notes, regenerate/undo/redo, Auto clear, unlock fallback/relock, all-locked behavior, keyboard selection + Space guard, reload persistence, shared-link fallback, and invalid URL anchors. README (features, color theory, URL format, architecture, tests), AGENTS, and BACKLOG updated.
- **Deferred:** selecting an unlocked swatch as a soft anchor or previewing anchors with zero locks; v1 intentionally anchors only locked chromatic swatches, with helper text pointing users to lock a chromatic color first.

### F-14 · Pick a new name for the app

**Priority:** P3 · **Status:** Done (2026-12-19)

**Delivered**
- Renamed the app from Hueshift to **Colorslop** across the visible brand, page `<title>`/meta description, package and lockfile names, README/AGENTS/BACKLOG documentation, insights Markdown report heading, favorites export filename (`colorslop-favorites.json`), and matching tests.
- Local storage keys now use `colorslop.palette.v1`, `colorslop.history.v1`, `colorslop.favorites.v1`, and `colorslop.preferences.v1`.
- Pre-rename storage keys were briefly given fallback reads during F-14; Q-02 later removed `hueshift.*` compatibility entirely because the app was never deployed under that name. Storage now uses the centralized versioned engine in `src/lib/persistence.ts` and ignores `hueshift.*` keys.
- Internal `hueShift` identifiers in image tonal synthesis are color-theory terminology, not app-name references, and remain unchanged.

### F-15 · Unified swatch color editor (ramp + picker)

**Priority:** P2 · **Status:** Done (2026-12-19)

**Goal:** Merge the per-swatch shade/tint ramp and direct color editing into one Edit button and modal dialog.

**Delivered**
- **Single swatch action:** replaced the separate `Pipette` native `<input type="color">` action and `SunMoon` corner ramp trigger with one **Edit** button (pencil icon, `.swatch__editor-trigger`, `Open color editor for #RRGGBB`, `aria-haspopup="dialog"`). Swatches now have four actions (Lock, Copy, Edit, Remove) in all layouts; removed the hidden color input, native picker listener lifecycle (`onColorPreview`/`onColorCommit`, hook `previewColor`/`commitColorPreview`, reducer `previewColor`), `.color-input`, and top-right ramp positioning CSS.
- **Unified modal** (`ColorEditorDialog.tsx`, replacing `ShadeRampDialog.tsx`): native `<dialog>` titled **Edit color** with live draft chip/preview, editable hex field (`#RGB`/`#RRGGBB` live updates, Enter normalization, inline invalid error, blur revert), **Reset**, 50–900 shade/tint grid, RGB/HSV channel editor, clipboard status region, and footer with Copy full ramp / Cancel / Apply color.
- **Ramp behavior:** `buildRamp(swatch.hex)` stays anchored to the original swatch color for the dialog session (tested while editing HSV), even though step selection loads a color into the draft. Each colored step is a selectable button (`Select step N color #RRGGBB`, `aria-pressed` + selected check/ring) with a separate Copy button (inline check + status), and Copy full ramp copies the original ten step/hex lines.
- **Direct RGB/HSV editing:** pure `rgbToHsv`/`hsvToHex` helpers added to `src/lib/color.ts` with validation/clamping tests. The dialog has roving RGB/HSV tabs (arrow/Home/End keys) and three channel rows, each pairing a labeled range slider with an editable number field (`Red value`, `Hue value`, etc.) and custom gradient tracks: RGB 0–255; HSV hue 0–359°, saturation/value 0–100%. Valid typing updates the draft live; invalid/out-of-range input is marked, clamps on blur/Enter, and supports Arrow/PageUp/PageDown/Home/End stepping. Neutral colors preserve hue/saturation memory so editing through gray/black doesn't reset channels. Everything syncs with preview, hex, other model, and selected ramp step.
- **Apply/Cancel semantics:** Apply is disabled when the draft equals the swatch color. Explicit Apply calls the normal `setColor` path (one undo snapshot, one durable history entry, URL/storage sync, lock preserved), closes, announces `Applied step N · #RRGGBB` when the draft matches a ramp step or `Applied #RRGGBB` otherwise, and returns focus to the Edit trigger through `focusWithSpaceGuard`. Cancel/Esc/close/backdrop discard local drafts without touching palette/URL/storage/history/undo; copy actions stay clipboard-only. Modal pauses global shortcuts and `useImageImport`, prevents dropped-file navigation, and always uses original colors under color-vision simulation.
- **Responsive/accessibility layout:** ~860px dialog with two-column ramp (5-column grid) and channel sections above 760px, stacked below; 5-column ramp above 480px, 2 columns at ≤480px; preview/hex/reset and footer wrap for 320px with panel scrolling on short screens. Swatches drop from five to four actions in stacked rows, keeping 34px/32px compact sizing at ≤440px/≤360px.
- **Tests/docs:** replaced `AppRamps.test.tsx` with `AppColorEditor.test.tsx` (unified open/copy/failure, original-anchored ramp selection/reset, RGB/HSV slider/number/hex/tab sync, neutral hue/sat preservation, clamping/invalid hex/keyboard stepping, color-vision originals, lock-preserving Apply + undo/history/URL/storage/focus, custom toast/no-op, Close/Cancel/Esc/backdrop/shortcut pause, Space-after-close); updated `App.test.tsx`, `AppHistory.test.tsx` (draft/apply history recording), `paletteState.test.ts` (removed native preview action test), `color.test.ts`; README/AGENTS/BACKLOG updated and B-03 marked resolved because the native picker lifecycle no longer exists.

### F-16 · Coolors-style image picker variants and color locations

**Priority:** P3 · **Status:** Done (2026-12-23)

**Goal:** Explore a more exploratory image-to-palette workflow inspired by [Coolors Image Picker](https://coolors.co/image-picker), as an alternative to the reverted extraction seed/randomize experiment.

**Delivered**
- **Hybrid variations (`imageExtract.ts`):** `buildImageColorVariants` extracts a fixed pool of up to 20 distinct OKLab colors (weighted k-means++, dominance-sorted) and precomputes 40 deterministic variation sequences. Variation 1 is the dominance-ordered pool; variations 2–40 are seeded weighted shuffles (`weight^0.5`) that can reorder the pool and select different subsets, including omitting a dominant color. `getVariantPalette(model, variationIndex, count)` takes the first `count` colors from the selected ordering (so the count stepper appends the next color from the same variation) and appends deterministic OKLCH tonal fill after the pool for low-color images. Same image/index always yields the same palette; slider changes are instant with no re-extraction.
- **Color locations (`imagePicker.ts`):** `findColorLocations` assigns visible decoded pixels to nearest palette colors in OKLab and picks deterministic representative pixels (closest assigned pixel; nearest-visible fallback for synthesized colors) as normalized 0–1 coordinates. `sampleImagePixel` samples the decoded buffer at normalized points with alpha-threshold handling; `normalizeImagePoint` converts pointer coordinates into clamped normalized preview coordinates.
- **Exploratory dialog (`ExtractImageDialog.tsx`):** larger aspect-correct preview replaces the tiny thumbnail; 40-position **Variation** range slider with numeric `N / 40` readout; palette-size stepper and existing locked-swatch arrangement semantics preserved. Numbered color markers overlay the preview for unlocked image-derived colors; marker/chip hover and focus synchronize highlighting/active color. Locked swatches have no markers and are never changed by picker actions; pool-only/low-color images keep markers for synthesized colors via fallback.
- **Manual eyedropper (included in first pass):** drag a marker to sample pixels under the pointer, or make an unlocked preview chip/marker active and click/drag the preview to sample into that image color. Sampling updates only draft color + marker location and reveals **Reset edits**; changing variation, palette size, or image resets manual edits, and Copy chips copy the current draft hex. Marker/chip drafts, slider position, and locations stay dialog-only until Apply; Apply passes the current draft through the existing one-undo `onApply`/`arrangeExtraction` path. Locked swatches are never edited/removed by picker changes; global shortcuts and image-drop behavior remain as before.
- **Responsive/visual verification:** dialog widened to ~780px desktop with preview capped at 300px (240px on ≤560px mobile), marker rings/active/highlight states, hint text, and reset control styled in `App.css`. Real Firefox check with a generated 320×220 gradient/card PNG confirmed preview/marker alignment, active chip/marker rings, slider layout, and mobile 390×844 rendering. Pure benchmark on a 512×512 image: ~65 ms variant model build, ~0.05 ms variation lookup, ~11 ms locations recompute.
- **Tests/docs:** extended `imageExtract.test.ts` (pool/variants determinism, subset variety, count prefixes, low-color fill, options/validation), new `imagePicker.test.ts` (location math/fallbacks/alpha/sampling/pointer normalization), new `AppImagePicker.test.tsx` (variation with locks + draft isolation, marker/chip sync, click/marker-drag sampling, Reset edits, reset on count/variation/image, Cancel discard, Apply/Undo, transparent image error). Existing extraction tests still pass. README/AGENTS updated; F-16 marked done.


### F-17 · Apply color vision filter and show dual swatch values

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- **Apply simulation:** Added `simulateSwatches` in `colorVision.ts` (simulates unlocked swatches, locked swatches keep original hex) and `usePalette.applyColorVision(mode)`. Applying uses the shared lock-preserving `applyColors` reducer action (generalized from `applyAdjustments`), recording one undo snapshot, clearing redo, adding one durable history entry, syncing URL/`localStorage`, and preserving harmony/mood. Locked swatches stay untouched; Off, all-locked, and no-change simulations return false and never record history. `ColorVisionPanel` adds a primary **Apply filter to palette** footer button alongside **Exit simulation**, disables Apply with explanatory status/title when unavailable, and moves focus to the Off radio after applying. App resets adjustment previews, sets `visionMode` to Off, announces `Applied <Mode> to palette`, and keeps the panel open.
- **Banner removed:** Deleted `ColorVisionBanner.tsx`, removed App wiring and `.vision-banner*` CSS/compact overrides, and left no region between topbar and palette. Active simulation remains visible through the trigger label/active state, open/selected panel radios, simulated swatch backgrounds, and dual values.
- **Dual swatch values:** While simulation is active, each swatch shows **Original** and the active effect's name (**Protanopia**, **Deuteranopia**, **Tritanopia**, or **Achromatopsia** — not the generic word “Altered”) hex values (`swatch__vision-values`/`row`/`label`, `.swatch__hex--altered`) against the simulated background with adaptive `readableInk`. Original hex stays inline-editable (`Edit original color #RRGGBB` / `Original hex code for color N`), main Copy is `Copy original #RRGGBB`, and the effect-labeled value has its own `Copy <effect> color #RRGGBB` button, matching `Copied <effect> #RRGGBB` toast, and check state. Swatch/group accessible names include the original and `<hex> <effect>` values. Color names remain derived from the original hex; color editor, insights, locks, remove, and state keep original colors. Container queries (≤200/≤164/≤94px) and stacked layouts fit both rows down to 320px.
- **Coverage:** `colorVision.test.ts` covers `simulateSwatches` lock skipping; `paletteState.test.ts` covers `applyColors` validation, locked preservation, undo/redo, and no-ops; `AppColorVision.test.tsx` rewrites/extends coverage for all modes with dual values, original/effect copy actions and toasts, inline original editing, banner-free active state, panel Apply with preserved locks and settings plus undo/redo/history/URL/storage/reset to Off and focus, disabled all-locked/no-op states, sidebar switching/live shortcuts, keyboard/Esc/reload reset, and responsive trigger placement. README/AGENTS updated; verified in a real browser at desktop/mobile sizes and 16-color density.

### F-18 · Improve palette generation aesthetic quality

**Priority:** P1 · **Status:** Done (2026-12-22)

**Delivered**
- **Baseline diagnosis (phase 1):** Compared 1,240 current palettes against six supplied Coolors references. Findings: structure capped colors around L 0.30–0.91 (0 palettes above L 0.92, zero white-like colors), Vivid averaged only 0.16 lightness range with all five colors mid-lightness and near-max chroma, near-neutrals averaged 0.81/palette vs 1.83 in references, and chroma CV was 0.44 vs 0.66. Root causes were independent wide-range tone sampling, shuffled role allocation, and no global composition objective.
- **New tone architecture:** `TONE_ROLES` now spans `ink` (L 0.13–0.24), `deep` (0.24–0.37), `dusk`, `core`, `accent`, `soft`, `light` (0.86–0.92), `neutral` (chroma 0–16% of gamut), and `paper` (L 0.93–0.995). Replaced 16-role decks with curated `MOOD_ROLE_PLANS` per mood, dedicated compact 2–4 color plans, and mood-specific fill roles for 6–16. Balanced mixes full-range, light-only, and muted neutral plans; Vivid combines high-chroma accents with light/dark anchors; Soft is paper/light/soft/neutral-led with optional grounding deep; Moody is ink/deep/dusk-heavy with bright accents. The existing four concrete moods were kept—after evaluation they cover the reference archetypes without URL/preference migration.
- **Candidate generation + scoring:** `generator.ts` samples one mood plan, pairs chromatic roles with the least-represented hue families first (quiet neutral/paper roles fill later families), and realizes 12–24 deterministic variants across role/family/slot pairings and hue jitter. Pure `scorePalette` ranks complete palettes on bright/deep anchors, lightness range/spread, quiet-support vs accent chroma hierarchy, chroma range/spread, spacing compliance, and penalties for muddy mid-tone clusters and equally loud palettes, with small mood nudges. `generateAdditionalColor` now samples the mood's role pool on the least-used hue family and picks the candidate that most improves the whole-palette score, so additions can supply missing anchors/neutrals/accents. Locks, all-locked no-ops, harmony families, Auto lock-fitting, spacing targets, determinism, and URL/storage/undo behavior are preserved.
- **Results (Auto/Auto 5-color, 120 seeds):** average lightness range 0.62 (was 0.45), 100% of palettes reach bright L > 0.88 (was 28%), 36% exceed L 0.92 (was 0%), 60% have both deep (<0.35) and bright (>0.88) anchors (was 14%), white-like colors/palette 0.36 (was 0), near-neutrals 2.23 (was 0.95), mid-tones 1.80 (was 2.51), chroma CV 0.89 (was 0.46). Vivid 5-color lightness range rose to 0.61 (was 0.16) with max contrast 10.8 (was 1.9). Final output visually reviewed in contact sheets and browser renders; local generation benchmark ~1.2 ms per 5-color call and ~3.3 ms per 16-color call.
- **Coverage/docs:** Rewrote `harmonies.test.ts` around role ranges, plan character, deterministic role sampling, and add-color pools; expanded `generator.test.ts` for extreme anchors, lightness range, chroma hierarchy, Vivid tonal contrast, filtered hue-family checks for intentionally achromatic roles, spacing, locks, determinism, Auto variety, and add-color filling. README Color theory/features and AGENTS architecture notes updated.

---

### F-19 · Extract colors from an image URL

**Priority:** P2 · **Status:** Done (2026-12-24)

**Delivered**
- **Direct URL fetch (`src/lib/imageUrl.ts`):** `validateImageUrl` accepts trimmed `http:`/`https:` URLs only (specific empty, malformed, and protocol messages); `filenameFromImageUrl` derives a display name from the URL path; `fetchImageFromUrl` downloads the image directly from its host in the browser with `mode: 'cors'`, `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, a 30s timeout, abort support, an injectable `fetchImpl`, and the same 25 MB cap enforced via `Content-Length` and a streaming byte-count guard. It validates `Content-Type` (with octet-stream/extension fallback and normalized parameters), returns friendly messages for CORS/network failures, HTTP status errors, non-image links, timeouts, and oversized files, and wraps the blob in a `File` so the existing local decode/extract/marker/Apply pipeline is unchanged. No proxy, backend, or third-party service is used.
- **Dialog UI (`ExtractImageDialog.tsx`):** added an **Image URL** form (`.extract-url`, `type="url"` input, Load submit button, CORS hint, inline `role="alert"` error) to both the empty/error state and the ready-result state, so users can load or replace the image from a local file or a URL at any time; Enter submits, invalid URLs show inline errors without discarding the current result, fetch/decode failures return to the empty state with the URL preserved for editing, and loading shows the derived filename. `abortRef` + `startJob()` abort in-flight fetches on new local/URL loads, close, and unmount while `jobRef` ignores stale results. URL input is dialog-only and never persisted in palette state, URL/storage, history, favorites, or undo snapshots. Responsive styling fits down to 320px with a 16px input font size on mobile.
- **Coverage/docs:** new `imageUrl.test.ts` and `AppImageUrl.test.tsx` cover validation, fetch options, CORS/network/HTTP/timeout/abort/size/content-type errors, success + Apply, inline validation keeping the current result, abort on close, and replacing images local→URL→local; README/AGENTS updated with the direct-fetch behavior and CORS limitation. Verified in Chromium against local CORS-enabled and non-CORS servers at desktop and 360px mobile widths, including Apply and local/URL replacement.

---

### F-20 · Color map in palette insights

**Priority:** P2 · **Status:** Done (2026-12-25)

**Delivered**
- **Color map section (`ColorMap.tsx`):** first section after the panel header shows an HSV color wheel (hue clockwise from red at top, saturation from the white center to the rim) and a vertical black-to-white value scale. Every swatch is a numbered dot filled with its hex and legible `readableInk`; wheel dots at the same hue/saturation fan out deterministically, and value clusters wrap into balanced centered rows (4 columns max, shifted inside 5–95%) so 16-color palettes stay readable. Dots expose tooltips with exact H/S/V, and an accessible `HSV positions` legend lists each numbered swatch, hex, and rounded values. Pure `hsvWheelPoint()` geometry and per-swatch `positions` were added to `analyzePalette()` in `insights.ts`.
- **Panel review/trims:** removed the redundant **Colors** tile, the generator-specific **Hue families** tile, and the spacing-target pass/fail tile/verdict from the Statistics section; kept **Lightness**, **Average chroma**, **Hue spread**, the closest-pair ΔE_OK card, and the amber near-duplicate warning. The pair contrast matrix now sits in a closed-by-default `<details>` disclosure showing `n × n` (still scrollable/accessible when opened). Color map → Contrast → Statistics order, clear HSV vs OKLCH/OKLab labels.
- **Report/docs:** `formatInsightsReport` adds a `## Color map (HSV)` list and retains the trimmed generator diagnostics (chromatic/neutral counts, hue family coverage, spacing target). README/AGENTS updated.
- **Coverage/verification:** extended `insights.test.ts` (HSV positions, wheel geometry, report lines) and `AppInsights.test.tsx` (chart roles/dots/tooltips, legend, live updates, collapsed matrix, trimmed labels, report). Verified in Chromium at desktop sidebar width and 360px 16-color drawer with no horizontal overflow.

---

### F-21 · Editable color maps in adjustments and color editor

**Priority:** P2 · **Status:** Done (2026-12-25)

**Delivered**
- **Shared editable `ColorMapChart` (`ColorMap.tsx`, `src/lib/colorMap.ts`):** refactored the insights chart into reusable read-only (`role="img"`, static dots) and editable (`role="group"`, stable-ID button dots) modes. Editable dots support Pointer Events with pointer capture, relative wheel/value drag deltas (no pickup jump, preserved hue/saturation while passing through black/center), exact dot positions (overlaps stack; see B-07), `.is-dragging` active styling, locked (`is-locked`) and pinned (`is-pinned`) styling, tooltips/accessibility labels, and keyboard control (wheel arrows hue/saturation; value arrows value + Home/End; Shift = 15, default 5). Pure helpers cover `roundHsv`, wheel pointer vectors, absolute/relative wheel drags, and value-track mapping/clamping. `ColorMapLegend` renders numbered swatches, hex, HSV values, and optional `Locked`/`Edited` state tags.
- **Palette adjustments:** added the editable **Color map** section above the Hue/Saturation/Brightness/Temperature controls. App adjustment draft now includes `adjustmentOverrides` keyed by swatch ID alongside global `offsets`; pure `resolveAdjustedSwatches` resolves locks → override → `adjustColor(offsets)`, and `usePalette.applyAdjustments(offsets, overrides)` commits the combined result in one undo/history step. Individually dragged swatches are pinned: later slider changes move only unpinned colors, while Reset clears offsets and overrides. Locked swatches remain non-interactive and tagged; live preview stays URL/storage/undo-free until Apply; all existing Cancel/Esc/reset behavior applies to overrides too.
- **Color editor:** added a full-width editable single-color **Color map** section below the preview and above the ramp/channels grid, with wheel/value dot dragging, surface click/drag repositioning, H/S/V readout pills, hint text, and keyboard support. It flows through the existing draft HSV/hex setter so hex input, RGB/HSV controls, preview, ramp selection, dirty state, Reset, and Apply stay in sync, preserving hue/saturation through neutral values across drags.
- **Coverage/verification:** new `colorMap.test.ts`; updated `adjustments.test.ts`, `AppAdjustments.test.tsx`, and `AppColorEditor.test.tsx` for geometry, dragging, pinning, locks, keyboard/focus, Reset/Cancel/Apply/undo. Verified in Chromium at desktop and 360px mobile widths (no horizontal overflow in the adjustments drawer and color editor; wheel/value drags, pinned slider behavior, background surface clicks, and keyboard edits work in a real browser). README/AGENTS updated.

---

## Bug fixes and hardening

### B-01 · Restore keyboard focus after removing a swatch

**Priority:** P1 · **Status:** Done (2026-12-23)

**Delivered**
- `ColorSwatch` remove buttons carry `data-remove-swatch`; `Palette` detects keyboard-initiated removal only when the focused element is that remove button, so pointer removals still follow the click-blur convention and never steal focus.
- After the swatch list updates, keyboard removal focuses the next swatch's **Remove** button (or the previous swatch's when removing the last) while removal remains available; at the 2-color minimum where every Remove button is disabled, focus moves to the toolbar **Add a color** button via `removeFocusFallbackRef` from App. Stable swatch IDs preserve DOM continuity.
- Covered by `App.test.tsx` keyboard sequence (middle → next, last → previous, minimum → Add) and a pointer-removal non-stealing test.

### B-02 · Sync palette state across browser tabs

**Priority:** P2 · **Status:** Done (2026-12-23)

**Delivered**
- **Storage-event listeners:** `usePalette` subscribes to `window` `storage` events for `colorslop.palette.v1` and `colorslop.history.v1`; `useFavorites` subscribes for `colorslop.favorites.v1`. Shared `isRelevantStorageEvent` in `persistence.ts` rejects events from other storage areas, unrelated keys, and allows clear events where applicable. History/favorites listeners compare incoming content with current state and return the same reference when equal; palette listener ignores missing/corrupt snapshots.
- **Palette reconciliation:** new reducer action `syncFromStorage` validates colors/locks/settings/anchor, adopts the external snapshot (including locks and raw explicit anchor), preserves existing swatch IDs by index with fresh IDs only for appended colors, clears local `undo`/`redo` stacks so stale local history cannot overwrite another tab, and records no durable history. The receiving tab’s normal persistence effect updates its URL via `replaceState`.
- **Loop/redundant-write prevention:** palette/history/favorites persistence effects compare the domain state against the current stored snapshot and skip `save*` when already equal, so storage events adopted from another tab are not echoed back; storage-event listeners likewise no-op for unchanged data. Initial mount also avoids rewriting matching saved data while still persisting URL-only palettes.
- **Library sync:** external history/favorites updates refresh their open sidebars live without touching the active palette, URL, undo, or history recording. Preferences remain local-only (not part of this item).
- **Tests/docs:** new `AppCrossTab.test.tsx` simulates `StorageEvent` updates for palette adoption + lock/settings/anchor + URL sync + cleared undo/redo + no write-back, ignores duplicate/unrelated/malformed/sessionStorage events, and verifies live history/favorites sidebar updates without write-back; `paletteState.test.ts` covers `syncFromStorage` validation/ID preservation/stack clearing. README/AGENTS updated and B-02 marked done.

### B-03 · Handle canceled native color picker sessions

**Priority:** P2 · **Status:** Done (2026-12-19 — obsolete)

- **Resolved by F-15:** the separate native `<input type="color">` action and its `previewColor`/`commitColorPreview` lifecycle were removed in favor of `ColorEditorDialog`, whose draft stays local until explicit Apply. Cancel/Esc/close/backdrop discards drafts without history, so canceled native picker sessions can no longer leave preview or undo state behind.

### B-04 · Cross-browser audit and fixes

**Priority:** P2 · **Status:** Done (2026-12-20 — Linux-testable browsers)

**Delivered**
- **Scope:** verified against Chromium 143, Firefox 144, and Playwright WebKit 26 on Linux (desktop 1024–1440px, tablet/phone 320–760px, and touch-enabled context). Playwright WebKit is the WebKit engine approximation, not Safari desktop/iOS UI. Real Safari (macOS/iOS) and Firefox Android remain unverified by explicit scope decision; this is documented as a known limitation rather than claimed as tested.
- **Layout/CSS:** checked 320, 360, 430, 560, 561, 700, 720, 760, 761, 900, 1024, and 1440px widths with 4-action swatches and 5/16-color palettes (plus open Insights sidebar at 720/721/900/1024px and short 320×568/360×640 viewports). No horizontal overflow, clipped swatch actions/hex labels, overlapping swatch controls, clipped toolbar labels, or clipped dialog controls occurred in any engine. Container queries switched ramp grid (2 cols ≤480px, 5 above), dialog layout (1 col ≤760px, 2 above), compact pickers, and stacked layout identically. `color-mix()` computed correctly, `100dvh` sizing fit the viewport, `backdrop-filter` applied (`style-picker`, dialog backdrops), bundled Inter/JetBrains variable fonts loaded, and all `@container`/`<dialog>` features reported supported.
- **Color editor:** verified open/Close/Cancel/Escape/backdrop, draft Reset, anchored ramp selection, RGB/HSV tab roving focus via Arrow keys, Hue slider, number-field live fill, ArrowDown/Home stepping, invalid/out-of-range clamping on blur, invalid hex error/revert, Apply disabled no-op state, step Apply toast/focus return, and Space-after-close guard. No Firefox/WebKit deviations; number spinner hiding, slider tracks/thumbs, and dialog visuals matched Chromium in screenshots.
- **Flows:** verified Space generate and Ctrl+Z undo, clipboard copy hex/link/step/full ramp with forced Clipboard API rejection and missing-API `execCommand` fallback, Harmony/Mood pickers (selection, Escape, outside click, viewport fit, post-selection Space guard), Insights copy report/Escape/focus, Adjustments preview/Apply/Undo, Preferences select/Cancel/Space guard, image extraction decode/Apply (PNG via file input), favorites save/download JSON/import, history restore + reload persistence (colors/locks), color vision banner/panel/Exit, pointer drag reorder with drop indicator, and touch `tap()` flows. All passed with zero console/page errors.
- **Fixes:** none required in application code or CSS for the tested Linux engines; docs/browser-support notes and backlog updated.
- **Known unverified limitations (not device-tested):** real Safari on macOS/iOS behavior including iOS Safari input auto-zoom with sub-16px fields, virtual-keyboard/`100dvh` viewport resizing, iOS clipboard permission prompts, iOS file download/share sheets, real touch drag/long-press interactions, safe-area/notch layout, and engine-specific font rasterization/backdrop rendering on Apple hardware; plus Firefox Android. Desktop Chromium/Firefox/Linux WebKit remain the verified baseline.

### B-05 · Stacked swatch move buttons point up and down

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- `Palette` passes the `stacked` layout flag into `ColorSwatch`. Columns keep left/right chevrons, `Move color #RRGGBB left/right` labels, and `Move left/right` titles; stacked rows render up/down chevrons with `Move color #RRGGBB up/down` labels and `Move up/down` titles. Disabled first/last states, stable IDs/focus retention, keyboard axes, drag handle behavior, and URL/storage/history/undo semantics are unchanged.
- Covered in `AppReorder.test.tsx` for column icons/labels, stacked up/down labels/icons and vertical moves (including 16-color dense stacked palettes), focus retention, and disabled states; README/AGENTS updated.

### B-06 · Slightly tighten rounded swatch spacing

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- Reduced rounded-card palette padding and inter-swatch gap from 6px to 4px while keeping the 14px card radius, dense-column layouts, and action/hex/name sizing. Edge-to-edge bars mode remains at `padding: 0; gap: 0` with square corners.
- Added shared `ROUNDED_PALETTE_GAP = 4` in `src/config.ts`; `Palette` sets `--palette-gap` inline and CSS uses it for both `padding` and `gap`, so drop-indicator edge math and layout share one source of truth.
- Updated `AppReorder` coverage for the 4px rounded drop-indicator geometry in columns and stacked rows while retaining the bar-mode geometry assertions; README/AGENTS gutter references updated. Verified in a real browser at desktop/mobile widths and with 16-color dense columns; bar mode remains covered by geometry assertions.

---

### B-07 · Exact color-map positions for overlapping colors

**Priority:** P2 · **Status:** Done (2026-12-25)

**Delivered**
- Removed the wheel collision rosette (`layoutWheelMarkers`) so every swatch dot sits at its exact `hsvWheelPoint(hue, saturation)` coordinate; identical or close colors stack directly on top of each other.
- Removed value-scale row wrapping (which shifted vertical positions) so every dot sits at its exact `valueTopPercent(value)`; nearby values only fan horizontally, and large same-value clusters keep exact heights.
- Added selection/raising for overlaps: legend rows are buttons with `aria-pressed`; in Palette adjustments clicking/activating a row selects and raises that color's wheel/value dots (`is-selected`) so a hidden color can be dragged from above the stack, and focusing/tapping dots selects them too. In Palette insights, hovering/focusing/clicking a legend row raises/highlights the matching dots. Selected/dragging z-index rings are distinct from pinned/locked styling.
- Tests: `AppInsights.test.tsx` asserts exact center coordinates for neutrals, exact cardinal rim coordinates, exact 5%/100% heights for six same-value markers, and legend hover/focus/click raising; `AppAdjustments.test.tsx` asserts exact neutral stacking, exact value heights, legend selection/raise state, and dot focus selection. README/AGENTS updated; verified in Chromium with clustered neutrals and 16-color palettes.

---

## Quality and platform enablers

### Q-01 · Browser-based layout and interaction smoke suite

**Priority:** P3 · **Status:** Exploring

_Deferred (2026-12-23): manual browser checks remain sufficient for now; revisit if layout regressions become a recurring problem._

- Add a browser test tool (e.g. Playwright as a dev dependency, with an optional script kept out of the default `npm test`) covering:
  - No toolbar overlap/overflow at 320, 360, 430/431, 560/561, 900/901, 980, 1024, 1440px.
  - Picker popovers open within the viewport, scroll when needed, and close via Esc/outside; compact-row layout at ≤560px.
  - Core keyboard flow and URL/share/clipboard behavior.
  - Selected screenshot snapshots for header, popovers, and dense 16-color layouts.
- This replaces the manual Chromium checks currently required by `AGENTS.md` for layout changes.

### Q-02 · Centralized versioned storage migrations

**Priority:** P2 · **Status:** Done (2026-12-23)

**Delivered**
- **Central engine (`src/lib/persistence.ts`):** `VersionedStore<T>` descriptors define `name`, `currentVersion`, optional `migrations` (`n → n+1` fields), `validate(fields)`, `serialize(value)`, and `defaultValue`. Public `storageKey`, `readVersionedStore`, `writeVersionedStore`, `defaultStorage`, and `StorageLike` centralize all browser persistence. Keys are `colorslop.<name>.v<version>` and envelopes carry `{ version, ...fields }` (version always enforced by the engine). Reads check from the current version key down to v1, verify the envelope version, run migrations sequentially, validate/normalize, write the migrated snapshot to the current-version key on a best-effort basis, and retain older keys untouched. Missing/throwing/invalid migrations, corrupt JSON, mismatched versions, invalid fields, and quota/security errors return the store default without throwing. Serialization errors and quota failures on save are swallowed. The palette store sets `allowMissingVersion` so v1 payloads saved before envelope versions remain readable.
- **All existing stores routed through it:** palette (`storage.ts`, now writes `{version:1, colors, locked, harmony, mood, anchorIndex}` while reading unversioned v1 snapshots), history (`paletteHistory.ts`), favorites (`favorites.ts`), and preferences (`preferences.ts`) each declare descriptors and use `readVersionedStore`/`writeVersionedStore`; domain validators/serializers for export JSON remain separate. Existing v1 compatibility kept: missing palette harmony/mood/anchor normalizes to Auto/Auto/Automatic; older v1 preferences without display toggles default both on; history/favorites skip malformed entries and cap as before.
- **Pre-rename cleanup:** because Colorslop was never deployed as Hueshift, legacy `hueshift.palette.v1` / `hueshift.history.v1` / `hueshift.favorites.v1` fallback keys and config constants were removed; those keys are intentionally ignored and tests assert no read/write occurs. README/AGENTS/F-14 notes updated.
- **Tests/docs:** new `persistence.test.ts` covers envelopes/keys, unversioned v1 and version mismatches, sequential v1→v2→v3 migration with highest-present-key selection and custom fields, write-back + retained old keys, second-read cache use without rerunning migrations, missing/throwing/invalid migrations, corrupt current key not falling back to stale older data, write-back quota failure still returning migrated data, serialization errors, and read/write exceptions. Store-specific tests updated for palette envelope version and ignored `hueshift.*` keys. AGENTS documents the rule that all new persisted features/schema bumps use `persistence.ts` with descriptors, migrations, and tests.


### Q-03 · Publish the project on GitHub

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- Published the existing local history (no rewrite) to the public repository [`thefaketomato/colorslop`](https://github.com/thefaketomato/colorslop) on `main` over SSH, with `origin` set to `git@github.com:thefaketomato/colorslop.git`.
- Repository metadata: description *"A local-first, keyboard-friendly color palette generator built with React, Vite, and TypeScript."* and topics `color-palette`, `color-theory`, `oklch`, `accessibility`, `react`, `typescript`, `vite`, and `local-first`.
- Added an MIT license (copyright 2026 Tomato) with `LICENSE` and a README link, and confirmed GitHub detects the MIT license.
- Full-history audit found no high-confidence secrets, private keys, `node_modules`, `dist`, or local-only files; only the safe `.env.names-bestof` and `.env.names-full` build config files were ever tracked. All commits are authored by `thefaketomato`.
- This item only covers publishing the repository; GitHub Pages deployment is tracked separately in Q-04 so the repo can be published before hosting is enabled.

### Q-04 · Set up GitHub Pages deployment

**Priority:** P2 · **Status:** Done (2026-12-22)

**Delivered**
- `vite.config.ts` sets `base: './'`; production builds emit relative `./assets/...` and `./favicon.svg` references, verified in local builds and on the deployed site at the project path and the custom domain.
- `.github/workflows/deploy.yml` deploys on pushes to `main` and `workflow_dispatch` using official Pages actions: a `build` job on Node 22 (`actions/checkout@v7`, `actions/setup-node@v7` with npm cache, `npm ci`, `npm run lint`, `npm test`, `npm run build`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` with `dist`), then a separate `deploy` job (`actions/deploy-pages@v5`, `github-pages` environment). Top-level `contents: read`, `pages: write`, and `id-token: write`; `pages` concurrency group with `cancel-in-progress: false`. Splitting build and deploy avoids the `deploy-pages` artifact-visibility race that failed the first single-job run.
- Enabled **Settings → Pages → Source: GitHub Actions** and configured `colorslop.com` as the custom domain. No `gh-pages` branch, committed `dist/`, `.nojekyll`, or `CNAME` file is used.
- Namecheap DNS points the custom domain at GitHub Pages: four apex A records (`185.199.108.153`–`185.199.111.153`), four apex AAAA records (`2606:50c0:8000::153`–`2606:50c0:8003::153`), and `www` CNAME to `thefaketomato.github.io`; Namecheap parking/redirect records were removed. GitHub Pages health reports both apex and `www` valid, served by Pages, unproxied, and HTTPS-eligible with no CAA errors.
- Custom-domain TLS: GitHub’s initial certificate provisioning stayed in `authorization_created` for several hours, including after an API remove/re-add. Removing and re-saving the domain through **Settings → Pages** restarted provisioning; the Let’s Encrypt certificate for `colorslop.com` + `www.colorslop.com` was approved (expires 2027-03-22, auto-renewed) and **Enforce HTTPS** is enabled.
- Verified automatic push deploys, a manual `gh workflow run deploy.yml` run, HTTPS directly against all four Pages edge IPv4 addresses, the certificate chain/SANs, and the redirect matrix: HTTP apex, HTTP/HTTPS `www`, and `https://thefaketomato.github.io/colorslop/` all redirect to `https://colorslop.com/`, which returns 200 with all JS/CSS/favicon/font assets loading. A `?palette=` share link renders correctly in headless Firefox on the live site.
- Set repository homepage to `https://colorslop.com/` and documented deployment, relative base, custom-domain DNS, and HTTPS in `README.md` and `AGENTS.md`.

---

## Out of scope for now

These are deliberately not planned until the product moves beyond a local-first browser tool: user accounts and cloud sync, community/public palette feeds, team workspaces, collaboration, and backend-hosted AI palette generation. Revisit only with an explicit backend/product decision.
