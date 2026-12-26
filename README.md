# Colorslop

Live app: **[colorslop.com](https://colorslop.com/)**

A fast, keyboard-friendly color palette generator inspired by [coolors.co](https://coolors.co). Colorslop runs entirely in the browser — there is no backend or account system. Everything works offline; the only network request is a user-entered image URL, fetched directly from its host when you choose to load it.

![React](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6) ![Vite](https://img.shields.io/badge/Vite-8-646cff)

## Features

- **Perceptual palette generation** in OKLCH with curated mood tone plans, true near-black/near-white anchors, focused chroma hierarchy, gamut-aware chroma, candidate scoring, and minimum OKLab spacing between generated colors.
- **Pick a harmony**: Auto, Analogous, Complementary, Split complementary, Triadic, Tetradic, Monochromatic, or Spectrum. Choosing a mode regenerates unlocked colors immediately.
- **Pick a mood**: Auto, Balanced, Vivid, Soft, or Moody. Each mood chooses curated tonal plans spanning bright/deep anchors, quiet neutrals, and focused accents; candidate variants are scored for lightness hierarchy and chroma rhythm.
- **Lock colors as anchors**: locked swatches survive regeneration and shape the result. Explicit harmonies fill unrepresented hue families first; Auto harmony picks the scheme that best fits multiple locked hues.
- **Choose a hue anchor**: when several chromatic colors are locked, the Harmony popover's **Hue anchor** control chooses which locked swatch supplies hue 0 for the scheme. Auto defaults to the first locked chromatic color; selecting another swatch regenerates unlocked colors around it with undo, durable history, URL/storage sync, and a small anchor badge on the swatch. Selecting Auto clears the explicit choice, and an anchor that becomes unlocked or achromatic falls back to Auto until it is eligible again.
- **Extract colors from an image**: drop, paste, or browse for a PNG/JPEG/WebP/GIF; cluster its colors locally in OKLab with 40 palette variations, markers over a larger preview, and a manual eyedropper (drag a marker or click the image to sample). Apply commits the chosen draft as one undoable action while preserving locked swatches.
- **Palette insights**: a docked right sidebar with an HSV **Color map** (hue/saturation wheel plus vertical value scale and numbered legend), WCAG contrast checks (highest/lowest pairs, per-swatch black/white contrast, collapsible pairwise matrix, adjacent advisory) and OKLCH statistics (lightness, average chroma, hue spread, closest pair, near-duplicates), plus a copyable Markdown report. Opening it shrinks the palette stage horizontally and reflows the header and swatches to fit.
- **Color vision preview**: an eye-icon trigger (or compact-row chip on narrow screens) opens a docked **Color vision simulation** sidebar with Off, Protanopia, Deuteranopia, Tritanopia, and Achromatopsia (complete, Machado et al. 2009 linear-sRGB matrices; luminance grayscale). Swatch backgrounds and adaptive ink update live, and each swatch shows its **Original** hex value alongside the simulated value labeled with the active effect (for example **Protanopia** or **Achromatopsia**). Previewing stays non-destructive; **Apply filter to palette** commits the altered colors for unlocked swatches as one undoable/history action and returns simulation to Off, while **Exit simulation** discards the preview. There is no persistent banner above the palette.
- **Preferences**: a gear button (or fourth compact-row chip on narrow screens) opens a modal **Preferences** dialog for generation defaults (starting color count 2–16, harmony, mood) and display options: **Show color names** (with an info bubble explaining the bundled `color-name-list` source and linking to the full list and repository) and **Rounded swatches with spacing** (turn off for edge-to-edge color bars with no gaps). Everything is stored under `colorslop.preferences.v1`. Changes are drafted until Save or New palette from defaults; saving never alters the current palette colors/settings, URL, undo, or history, while New palette from defaults creates a fresh unlocked, undoable palette. Saved palettes and shared URLs keep their own count/settings. A compact GitHub icon link sits beside the gear on wider stages, and the dialog always includes a **Source code on GitHub** link.
- **Palette adjustments**: a docked right sidebar with an editable HSV **Color map** above Hue, Saturation, Brightness, and Temperature sliders plus editable numeric value fields. Drag individual color dots around the wheel (hue/saturation) or up/down the value scale; dragged colors stay pinned while sliders move the rest. Unlocked colors preview live in OKLCH with one undo entry on Apply; locked colors stay untouched, Reset/Cancel discard previews without history, and URL/storage only sync committed values.
- **Color editor & shade/tint ramps**: each swatch's **Edit** button (pencil icon) opens one modal combining a 50–900 OKLCH tonal ramp anchored to the original swatch color with direct color editing — an editable single-color HSV color map (drag the dot on the wheel or value scale, or click the surface), editable hex, RGB/HSV tabs with synced sliders and numeric fields, live preview, and Reset. Select a ramp step or edit channels/map to change the same draft, copy individual steps or the full ramp, and explicitly Apply or Cancel; applying replaces only that swatch with undo, durable history, URL/storage sync, and preserved locks.
- **Palette history**: a durable local list (newest first, up to 100 entries) of committed palettes, shown in the same right-side sidebar slot. Each entry shows swatch strips, hex codes, harmony/mood labels, relative and absolute timestamps, and a Current badge; restore any entry with undo support, delete individual entries, or clear all with confirmation.
- **Palette favorites**: a curated list in the same right-side sidebar slot, saved explicitly with optional names and comma-separated tags. Browse/search by name, tag, or hex; rename tags/names inline; restore with undo (resets locks); delete; and export/import favorites as JSON. Stored separately from palette history under `colorslop.favorites.v1`.
- **Export, import, and backup**: the toolbar **Export** button opens an **Export & import** dialog. Pick any combination of **Palette**, **Favorites**, and **Palette history** to download as standalone JSON files or one combined `colorslop-backup.json`. Palette-only exports also support CSS custom properties, a self-contained SVG palette card, PNG rasterization, copy-all-hex, and Copy link. Import accepts combined backups or standalone palette/favorites/history files (file picker, drag/drop, or pasted JSON), validates each section, lets you choose which detected sections to import, and previews counts before applying. Palette imports are undoable; favorites/history imports merge additively without changing the active palette or undo stack.
- **Reorder swatches**: drag colors with mouse/pen from anywhere on a swatch, or touch/drag from the grip handle, with a live insertion indicator. Per-swatch keyboard controls (Move left/right buttons in columns, up/down buttons in stacked rows, arrow keys on the handle, or `Alt+Arrow` inside a swatch) move colors while preserving hex, locks, stable IDs, and focus. Reordering is undoable and syncs URL/storage/history; rounded swatch cards sit in a subtle 4px gutter grid (or edge-to-edge bars when Rounded swatches with spacing is turned off in Preferences).
- **Generate** with the button or `Space`. On compact mobile layouts it is a full-width bottom action bar; on desktop/mid-width layouts it stays centered in the toolbar. The toolbar button shows a `Space` keycap on wider layouts (and always names the shortcut in its tooltip and `aria-keyshortcuts`). Auto harmony and Auto mood roll a new combination each time.
- **Edit colors** by clicking a hex label (`#RGB` or `#RRGGBB`) for inline editing, or use a swatch's Edit button to open the color editor.
- **Color names**: each swatch shows the name of its color (e.g. “Red”, “Maya Blue”) and updates live while editing hex, ramp, RGB, or HSV values; the color editor preview also shows the draft name. Visibility is controlled by the Show color names preference. Backed by the MIT-licensed `color-name-list` bundled locally, with switchable `bestof` (default) and `full` datasets — see [`COLOR_NAMES.md`](COLOR_NAMES.md) for the lists, links, and Vite mode commands.
- **Add colors that fit**: a new swatch picks the least-used hue family and the most perceptually distinct tone role for the active mood.
- **Copy hex codes** with a single click and get visual + screen-reader confirmation.
- **Adjust the palette size** from 2 to 16 colors. New palettes start with 5 colors by default (changeable in Preferences), and the current count is kept when you generate again.
- **Undo and redo** with the toolbar buttons or `Cmd/Ctrl+Z` / `Shift+Cmd/Ctrl+Z`. Undo restores colors, palette count, *and* the harmony/mood settings from before the change; redo reapplies undone changes until a new palette or settings action clears the redo stack. Lock toggles remain as user intent: they never create snapshots, are preserved through undo/redo, and leave redo available.
- **Share palettes and settings by URL** — the address bar stays in sync and **Copy link** in the Export & import dialog copies it. Opening a shared link resets locks.
- **Automatic persistence** — colors, locks, harmony, mood, and preferences (generation defaults and display options) are saved to `localStorage` under versioned `colorslop.*` keys managed by one migration-aware storage layer. Older palette snapshots without harmony/mood/anchor load as Auto/Auto/Automatic, and older preference snapshots without display toggles default both on; pre-rename `hueshift.*` keys are not read.
- **Cross-tab sync** — open tabs listen for `localStorage` storage events and reconcile palette colors, locks, harmony/mood, anchor, durable history, and favorites without echo writes or update loops. External palette changes replace committed state, clear stale local undo/redo, and update the receiving tab’s URL; external history/favorites updates refresh their sidebars live.
- **Responsive layout** — a full-width toolbar sits above the palette in normal flow (never covering swatches or edit buttons), with its actions centered on the bar and the preferences gear at the right on wider layouts. On compact/mobile layouts the top header holds the 9 secondary icon actions plus a second row for the harmony/mood pickers, color-vision, and preferences triggers, while Generate becomes a large full-width bottom action bar reachable by thumb. Full-height color columns on desktop collapse into compact controls for dense palettes and stacked rows on phones. Layout reacts to the space left after the active right sidebar docks, not just the window width.
- **Accessible by design** — adaptive black/white ink chosen by WCAG contrast, semantic buttons, ARIA radio-group popovers with roving focus, `aria-pressed` locks, focus restoration, reduced-motion support, and an `aria-live` status region for toasts.

## Quick start

Requires **Node.js 22.12 or newer** (the project is developed on Node 26 LTS).

```bash
npm install
npm run dev
```

Then open the URL printed by Vite (usually <http://localhost:5173>).

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the local dev server with hot reload |
| `npm run build` | Type-check and build a production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run lint` | Lint with oxlint |

## Browser support

Verified on Linux against **Chromium 143**, **Firefox 144**, and **Playwright WebKit 26** (the WebKit engine approximation, not the Safari desktop/iOS UI). The app relies on modern browser features: native `<dialog>`, CSS container queries, `color-mix()`, `100dvh`, `backdrop-filter`, Pointer Events, and the Clipboard API with an `execCommand('copy')` fallback.

Not device-tested: Safari on macOS or iOS, and Firefox Android. Known unverified mobile-Safari considerations include input focus auto-zoom (some fields use sub-16px text), virtual-keyboard/`100dvh` resizing, clipboard permission prompts, file download/share behavior, real touch drag/long-press interactions, and safe-area/notch layout. See `BACKLOG.md` B-04 for the audit matrix and details.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Space` | Generate a new palette (ignored while typing, when a button/link is focused, while a picker is open, or while the image extraction, color editor, or preferences dialog is open; it still works while focus is inside a right sidebar, and right after choosing a harmony or mood option the next Space generates rather than reopening the picker; the Generate button shows a `Space` keycap on wider layouts) |
| `Cmd+Z` / `Ctrl+Z` | Undo the last palette/settings change (outside text fields; works while a right sidebar is open) |
| `Shift+Cmd+Z` / `Shift+Ctrl+Z` | Redo the last undone palette/settings change (outside text fields; works while a right sidebar is open) |
| `Enter` | Commit a hex edit, apply a typed adjustment value, apply the focused picker option, or select the focused color-vision option |
| `Esc` | Cancel a hex edit, close an open picker, close the image extraction dialog, close the color editor dialog, close the preferences dialog (or close its color-names info bubble first), cancel an active swatch drag, or close the active right sidebar (Palette insights, Color vision simulation, Palette adjustments, Palette history, or Palette favorites) when focus is on the sidebar, its trigger, or the page; focus returns to the trigger, gear, or edit button |
| Arrow keys / `Home` / `End` | Move focus between options in an open picker or between RGB/HSV tabs in the color editor; move a focused swatch with `ArrowLeft`/`ArrowRight` (or `ArrowUp`/`ArrowDown`) on its drag handle, or `Alt` + an arrow key from another control inside that swatch |
| `Tab` | Leave an open picker (it closes) |

Closing a right sidebar, the Preferences dialog, the image extraction dialog, or the color editor dialog returns focus to its trigger, but the next `Space` still generates a new palette instead of reopening that UI; the same applies after finishing inline hex editing with `Enter` or `Esc` (focus returns to the hex button, but the next `Space` generates rather than reopening the editor). The shared one-shot guard clears if focus leaves the trigger or after the trigger is used normally.

## Color theory

Generation happens in **OKLCH** (perceptual lightness `L`, chroma `C`, hue `H`) and is converted to sRGB hex only at the end. See [`src/lib/harmonies.ts`](src/lib/harmonies.ts), [`src/lib/anchor.ts`](src/lib/anchor.ts), [`src/lib/oklch.ts`](src/lib/oklch.ts), and [`src/lib/generator.ts`](src/lib/generator.ts).

### Harmony modes

Each harmony defines hue-family centers relative to an anchor hue. Colors cycle through those families as the palette grows, with small hue jitter.

| Mode | Hue families (relative offsets) |
| --- | --- |
| Auto | Weighted random concrete harmony; adapts to locked colors |
| Analogous | Up to five families across a ±22–40° arc depending on color count |
| Complementary | `0°`, `180°` |
| Split complementary | `0°`, `150°`, `210°` |
| Triadic | `0°`, `120°`, `240°` |
| Tetradic | `0°`, `90°`, `180°`, `270°` |
| Monochromatic | `0°` only, with ±2° jitter |
| Spectrum | `360° / count` between each hue |

With an explicit harmony, the effective **anchor** swatch supplies hue 0; unlocked slots fill hue families not yet represented by locks before reusing occupied families. By default the first locked **chromatic** swatch anchors hue. The Harmony popover's **Hue anchor** section lists every locked chromatic swatch plus **Auto**:

- Selecting a listed swatch (e.g. `Color 2 #00FF00`) stores its row as the explicit anchor and regenerates unlocked colors around it; it does not auto-lock anything.
- Explicit anchors are tracked through reordering; removing the anchor clears the choice. If the chosen swatch is unlocked or edited to an achromatic color, generation falls back to Auto (the first locked chromatic color, or a random hue when none are locked) and the picker explains why. Re-locking or restoring chroma restores the explicit choice.
- Auto still evaluates all locked hues when it selects a scheme; the selected anchor determines where that scheme's hue families begin. The swatch currently acting as the effective anchor carries a small anchor badge next to its lock control and includes “harmony anchor” in its accessible group label.
- The explicit choice is undoable, has its own durable-history commit when colors change, and is stored with the palette (`anchor` URL parameter, 1-based position; `anchorIndex` in saved palette snapshots). Because locks are not part of share URLs, a link opened on another browser starts unlocked with Auto active; locking that row activates the saved anchor. If every color is locked, selecting an anchor updates the setting with the usual all-locked hint and no history entry.

If every color is locked, selecting a harmony or mood mode only updates the setting and shows a hint.

With Auto harmony:
- Zero or one chromatic lock: rolls a weighted random concrete harmony.
- Two or more chromatic locks: scores every concrete harmony by the mean squared hue distance between locks and hue-family centers, then picks among the best-fitting schemes.

### Moods and tone roles

Chroma is expressed as a fraction of the sRGB gamut ceiling at a given lightness/hue, so saturation stays comparable across hues. Roles now span true near-black to near-white anchors alongside quiet support tones and focused accents:

| Role | OKLCH lightness | Relative chroma |
| --- | --- | --- |
| Ink | 0.13–0.24 | 5–60% |
| Deep | 0.24–0.37 | 35–85% |
| Dusk | 0.38–0.52 | 25–65% |
| Core | 0.50–0.66 | 45–90% |
| Accent | 0.64–0.80 | 75–100% |
| Soft | 0.72–0.88 | 22–55% |
| Light | 0.86–0.92 | 10–45% |
| Neutral | 0.36–0.82 | 0–16% |
| Paper | 0.93–0.995 | 0–20% |

Each mood chooses a curated five-role plan from `MOOD_ROLE_PLANS` (palettes larger than five extend the plan with mood-specific support roles; counts 2–4 use dedicated compact plans). Plans mix bright anchors (Light/Paper or bright accents), optional true deep anchors (Ink/Deep), quiet neutrals/paper, and one or two focused accents:

- **Balanced** — broad mix: some plans span near-black to near-white, some are light-only with a deep accent or paper, and one plan is a muted neutral tonal composition.
- **Vivid** — high-chroma Accent/Core/Deep combinations with a bright Light/Paper anchor and quieter support; avoids the old all-mid, uniformly loud rows.
- **Soft** — Paper/Light/Soft/Neutral-led airy plans, optionally grounded by Deep/Dusk, with lower chroma and gentle accents.
- **Moody** — Ink/Deep/Dusk-heavy plans balanced by a bright Light, Paper, or Accent contrast.
- **Auto** — weighted random (Balanced 40%, Vivid/Soft/Moody 20% each), unchanged.

The existing four concrete moods were kept after evaluation—they cover the reference archetypes through their plans—so saved URLs and preferences need no mood migration. Chromatic roles are paired with the least-represented hue families first; quiet `Neutral`/`Paper` roles fill later families so they never waste an unrepresented hue family.

### Candidate scoring and composition

For each generation, a mood plan is sampled once; up to 24 variants (for 5-or-fewer colors; 16 for 6–9; 12 for 10–16) are then realized with different role-to-family pairings, hue jitter, and slot orders around any locked colors. A pure `scorePalette` ranks complete palettes and the best variant wins:

- rewards bright anchors (up to near-white), deep anchors toward near-black, and wide lightness range/spread;
- rewards chroma hierarchy: at least one quiet color plus a focused accent, chroma range and spread;
- penalizes muddy mid-tone clusters, equally loud all-chromatic palettes, and spacing violations;
- adds small mood nudges (Vivid prefers higher mean chroma, Soft higher lightness, Moody lower lightness).

The same injected random source always produces the same palette. Repeated generations vary through plan choice, hue jitter, role pairing, and slot order.

### Gamut handling and spacing

- Out-of-gamut requests are mapped by reducing chroma at constant OKLCH lightness and hue (never by clipping RGB channels).
- Generated colors aim for a minimum pairwise ΔE_OK (Euclidean OKLab distance) that eases with palette size and tighter harmonies: about 0.10 for 2–3 colors, 0.08 for 5, 0.065 for 8, 0.05 for 12, and 0.04 for 16, scaled down for analogous (×0.85) and monochromatic (×0.6). Candidates retry with jitter and fall back to the most distinct candidate if the target is unreachable.
- Manual hex edits are never forced into a harmony. Locking a manually edited color makes it an anchor for future generation.

### Adding a color

`Add a color` treats the existing palette as context: it chooses the active/inferred harmony, uses the effective hue anchor (the explicit locked anchor or first chromatic swatch), picks the least-used hue family, then samples candidate roles from the current mood's full role pool at that hue and selects the candidate that most improves the complete palette's aesthetic score (including spacing). This lets an added color supply a missing bright/deep anchor, quiet neutral, or accent rather than only maximizing raw distance; neutral additions are valid when they improve the composition.

## Extract colors from image

Open the dialog from the **image icon** in the toolbar, or bring an image in from anywhere in the page:

- **Drag and drop** an image file onto the window (a drop overlay appears), then drop it to open the dialog.
- **Paste** an image from the clipboard (`Ctrl/Cmd+V`) while not typing in the hex editor. Pasting inside the open dialog replaces the current image.
- **Browse** from the dialog dropzone or the "Choose another image" action; dropping/pasting inside the dialog also works.
- **Load from a URL** by pasting an image link into the **Image URL** field and pressing **Load** (or Enter). The image is fetched directly from its host by your browser — no proxy or Colorslop server is involved — so the site must allow cross-origin (CORS) access. The URL field stays available while results are shown, so you can switch to a new image from either a local file or a URL at any time. Invalid links, blocked hosts, non-image pages, HTTP errors, timeouts, and images over the 25 MB limit show an inline message; the URL is never stored in palette data, storage, or share links.

How extraction works:

- Accepts PNG, JPEG, WebP, and GIF (first frame) up to 25 MB. Everything is decoded on a canvas and processed in the browser — images are never uploaded.
- The image is downscaled to a 512px longest edge; pixels with alpha below 128 are ignored.
- A fixed pool of up to 20 distinct colors is clustered with deterministic k-means++ in OKLab and ordered by pixel dominance. Forty deterministic variations are precomputed from that pool: **Variation 1** is dominance-ordered, while variations 2–40 are seeded weighted shuffles that can reorder the pool and select different subsets (including omitting a dominant color in favor of secondary image colors). Moving the **Variation** slider changes only the draft palette and markers instantly—no re-extraction or decoding occurs.
- The **Palette size** stepper controls the **final palette length**, including locked colors: range `max(2, locked + 1)` to 16, defaulting to the current palette size. The first `size - locks` colors are taken from the selected variation's ordering, so increasing the count appends the next color from the same variation.
- When an image has fewer distinct colors than requested, deterministic OKLCH tonal variations are appended after the image colors and a note explains that limited colors were expanded. Fully transparent images show an inline error instead of a palette.
- Locked swatches keep their exact hex, position, and lock state. Unlocked slots are replaced left-to-right with the extracted colors; if the target is smaller, the rightmost unlocked swatches are removed first, and if larger, extra extracted colors are appended.
- **Color locations overlay:** the larger aspect-correct preview shows numbered markers for unlocked image-derived colors. Visible pixels are assigned to the nearest palette color in OKLab distance, and each color's marker uses a deterministic representative pixel (closest assigned pixel, with a nearest-visible fallback for synthesized colors). Hovering or focusing a marker highlights its preview chip and vice versa. Locked swatches have no markers and cannot be edited by the picker.
- **Manual eyedropper:** drag a marker to sample pixels directly, or make an unlocked preview chip/marker active and click or drag on the image preview to sample the pixel under the pointer into that image color. Sampling updates only the current draft color and marker position; **Reset edits** restores the selected variation. Changing variation, palette size, or image clears manual edits, and all variant/marker/eyedropper state is dialog-only—never in palette state, URL, storage, history, favorites, or undo snapshots until Apply.
- The preview shows the exact final strip, with a lock badge on kept swatches. Click any preview color to copy its current draft hex (feedback appears inline inside the dialog).
- **Apply to palette** commits the current variation/sampled draft as one undoable action. Harmony and Mood settings are left unchanged, and if every swatch is locked the toolbar/drop/paste actions show the unlock hint instead of opening the dialog.
- Dialog shortcuts: global `Space`/undo/redo palette shortcuts are paused while the dialog is open; `Esc` (or Cancel, the close button, or a backdrop click) closes without changing the palette and returns focus to the Extract toolbar button.

## Palette insights

The **bar-chart icon** in the toolbar toggles a docked **Palette insights** sidebar on the right. The sidebar is a labelled complementary region (`<aside>`), about 32% of the window width clamped to 320–400px. At window widths of 720px and above it sits beside the palette stage and shrinks it by exactly its own width; the palette and header recalculate from the remaining stage width (a dense column palette can flip to stacked rows, and the harmony/mood popovers plus color-vision and preferences triggers can move to their own header row). Below 720px the sidebar becomes a full-height right drawer instead so the palette is not squeezed below a usable width.

It updates live as the palette changes. Focus starts on the scrollable sidebar itself (not a button), so pressing `Space` to regenerate or `Cmd/Ctrl+Z` to undo keeps the sidebar open while the numbers refresh. Clicking palette controls, opening pickers, or opening the image dialog does not close it; opening another sidebar (including Color vision simulation) switches the single right-sidebar slot. Close it with the toolbar toggle, the sidebar's close button, or `Esc` (when focus is in the sidebar, on its trigger, or on the page; an open picker handles `Esc` first and closes itself). Close actions return focus to the toolbar trigger. The sidebar header and footer stay pinned while its content scrolls.

### Color map (HSV)

The first section plots every swatch by **hue, saturation, and value**:

- **Color wheel**: hue runs clockwise from red at the top and saturation grows radially from the center (0%) to the rim (100%). Each swatch is a numbered dot at its **exact** hue/saturation coordinate; identical or very close colors stack directly on top of each other rather than being nudged apart. Neutral grays, white, and black sit at the exact center.
- **Value scale**: a vertical black-to-white gradient (0 at the bottom, 100 at the top) with every dot at its exact value height. Dots with nearby values only fan out horizontally (horizontal position carries no value meaning), so values are never shifted into extra rows.
- **Overlapping colors:** the legend below lists every color (`#n`, hex, and `H …° S …% V …%`) and each row is a button: hovering, focusing, or selecting it raises the corresponding markers above overlapping dots (selected state persists after click; `aria-pressed` reflects it). Dots show tooltips with exact HSV values. In the editable adjustments map, clicking a legend row raises a hidden color so it can be dragged.

### Contrast (WCAG 2.x)

- **Highest / lowest contrast cards**: the pair with the largest and smallest ratio, with ratio, tier, and explicit **Normal AA / Normal AAA / Large AA / Large AAA** pass or fail results.
- **Text contrast by swatch**: contrast ratio against pure black and pure white for every swatch, plus the recommended text color (`Dark` or `White`, chosen by `readableInk`) and its actual ratio.
- **Pair contrast matrix**: collapsed under a **Pair contrast matrix · n × n** disclosure so the panel stays compact; expand it to see every swatch pair with ratio (1 decimal in the cell) and tier badge. Rows/columns are swatch numbers with color chips; headers and first column are sticky; the region is keyboard-focusable for scrolling on large palettes. Full pass details are in each cell's tooltip/ARIA label.
- **Tiers:** `AAA` = ratio ≥ 7.00:1 (passes normal AA/AAA and large AA/AAA); `AA` = 4.50–6.99:1 (normal AA, large AA/AAA); `AA-L` = 3.00–4.49:1 (large text AA only); `Fail` = below 3.00:1. `AAA` cards show "AAA"; `AA-Large` cards show "AA large only".
- **Adjacent advisory**: adjacent swatches whose mutual contrast is below 3:1 (non-text contrast advisory) are listed with their ratios. This is advisory only, not a WCAG text failure by itself.

### Statistics (OKLCH / OKLab)

- **Lightness**: min–max range and average OKLCH `L`.
- **Average chroma**: average OKLCH `C`.
- **Hue spread**: length of the smallest hue arc containing all chromatic colors (`—` when there are none).
- **Closest pair**: the closest two swatches with their ΔE_OK distance; if the closest pair is below ΔE_OK 0.020 it is called out as a near-duplicate warning.

### Copy report

**Copy report** copies a Markdown summary containing harmony/mood, palette, the **Color map (HSV)** list (hue, saturation, and value per swatch), highest/lowest contrast with full pass breakdowns, adjacent advisories, the per-swatch table, the matrix in a code block, the tier legend, and the full statistics (including generator diagnostics such as chromatic/neutral counts, hue family coverage, and spacing target that are kept out of the panel). The button shows inline copied/failed states and announces the result through a live region.

## Color vision preview

The **eye icon** in the toolbar (or the third chip in the compact picker row on narrow screens) toggles a docked **Color vision simulation** sidebar on the right. It shares the same single right-sidebar slot, docking/drawer behavior, focus/Esc handling, and close-returns-focus Space guard as Palette insights, Palette adjustments, Palette history, and Palette favorites. Opening it closes any other sidebar; the panel body scrolls while its header and footer stay pinned.

The panel contains a labelled radio group with **Off, Protanopia, Deuteranopia, Tritanopia, and Achromatopsia** (severity 1.0), each with a simulated-sample glyph, short description, and selected check; arrow keys, `Home`/`End` move focus, and `Enter`/`Space` selects. A note states that simulation is an approximation and not a medical diagnostic, alongside a reminder that the preview shows originals alongside values labeled with the active effect and that applying commits simulated colors to unlocked swatches. The footer shows the current status, an **Apply filter to palette** button, and an **Exit simulation** button (both disabled when Off). Apply is also disabled with an explanatory status when all colors are locked or the simulation would not change any unlocked color. On narrow stages the compact-row trigger labels use short forms (`Protan`, `Deutan`, `Tritan`, `Achrom.`).

- **Simulation:** all swatches update immediately in linear sRGB. Dichromacies use the Machado, Oliveira & Fernandes (2009) severity-1.0 matrices; achromatopsia uses Rec. 709 relative-luminance grayscale. Channels are gamut-mapped/clamped back to sRGB (uppercase `#RRGGBB`) so every swatch remains valid.
- **Preview vs. Apply:** `src/lib/colorVision.ts` remains a pure transform. The simulation mode is UI state only — it never enters `paletteState`, `localStorage`, the URL, share links, undo history, or locks. A palette edit, regeneration, or undo/redo while a simulation is active keeps the mode and re-simulates the new colors. Global `Space`/undo shortcuts still work while focus is on the non-editable sidebar itself. **Apply filter to palette** simulates unlocked swatches via `simulateSwatches` (locked swatches stay unchanged), commits through the same lock-preserving `applyColors` reducer action as adjustments (one undo snapshot, one durable history entry, URL/storage sync, harmony/mood preserved), announces the applied mode in a toast, resets simulation to Off, and keeps the panel open with focus on the Off radio. All-locked and no-op simulations are disabled and never add history. Undo/redo restore/reapply the palette colors while leaving simulation Off.
- **Dual values and legible controls:** while a simulation is active, each swatch shows labeled **Original** and active-effect values (**Protanopia**, **Deuteranopia**, **Tritanopia**, or **Achromatopsia**). Each swatch computes `readableInk` from its *simulated* background for `--ink`, so both values and action icons stay legible. The original hex remains editable inline, color names stay based on the original hex, the main Copy action is labeled `Copy original #RRGGBB`, and the effect-labeled value has its own `Copy protanopia color #RRGGBB` (with the active effect name) button and matching `Copied protanopia #RRGGBB` toast. Swatch group labels include the original hex and `<hex> <effect>`. The color editor, insights sidebar, locks, remove, and palette state continue to use the original palette colors during preview.
- **No persistent banner:** active simulation is communicated by the eye trigger (`Color vision: <mode>`, `data-active`), the open/selected panel state, simulated swatch backgrounds, and dual values; there is no banner between the toolbar and palette. Exiting via the panel changes no palette data or undo/history; closing the panel with a mode active leaves the simulation and dual values active until Exit, Off, or Apply. Reloading resets simulation to Off.

## Preferences

The **gear button** at the right of the top toolbar (or the fourth compact-row chip on narrow screens) opens a modal **Preferences** dialog for defaults used by fresh palettes and local display options:

### Display

- **Show color names** — switch (default on). Shows each color’s nearest name above its hex on swatches and in the color editor’s draft preview; off hides names everywhere. An adjacent **info bubble** (`About color names`) explains that names come from the locally bundled MIT-licensed `color-name-list` (exact hex matches win; otherwise nearest by RGB distance), shows the active list variant/count, and links to the full list (`colornames.json`) and source repository. Toggle the button or click outside to close the bubble; `Esc` closes only the bubble first.
- **Rounded swatches with spacing** — switch (default on). Off switches all palettes (columns and stacked rows) to edge-to-edge simple color bars with square corners and no gutters; drag reordering still works with an adapted drop indicator. On restores the rounded cards and 4px padding/gutter spacing.

### Generation defaults

- **Default color count** — range slider with −/+ steppers and numeric output, 2–16 colors (default 5).
- **Default harmony** and **Default mood** — select controls populated from the existing harmony/mood metadata, with the selected option’s description shown underneath.
- A live summary such as `New palettes start with 7 colors · Triadic · Vivid`.

Footer actions: **Reset defaults**, **Cancel**, **Save**, and **New palette from defaults**. Changes are held as a draft until Save or New palette; Cancel, Esc, close, and backdrop click discard them. **Save** persists the preferences (`colorslop.preferences.v1`, `{ version: 1, preferences }`, including `showColorNames` and `roundedSwatches`), shows `Preferences saved`, closes the dialog, and returns focus to the gear without touching palette colors/settings, URL, undo stack, or durable history. Older saved snapshots without the display booleans load with both enabled; invalid/corrupt stored preferences fall back to 5 / Auto / Auto / names shown / rounded swatches, with counts clamped to 2–16.

**Fresh palettes** with no URL palette and no saved palette are generated from the stored generation defaults. Existing saved palettes still restore their own colors, locks, harmony, and mood; shared URLs still use their own palette/settings (and palette-only URLs still resolve to Auto/Auto). Preferences add no URL parameters.

**New palette from defaults** uses the current draft (and saves it, including display options), generates a fresh unlocked palette at the chosen count/harmony/mood, resets locks, syncs URL and `localStorage`, records one durable history entry, and pushes one undo snapshot—so Undo restores the previous palette, settings, and locks. The dialog closes and returns focus to the gear, with a `New palette created from defaults` toast.

While the modal is open, global palette shortcuts (`Space`/undo/redo) and window-wide image paste/drop are paused; dropped files cannot navigate the page.

## Palette adjustments

The **sliders icon** in the toolbar toggles a docked **Palette adjustments** sidebar on the right, sharing the same right-sidebar slot and responsive behavior as Palette insights: at ≥720px it docks beside the palette and shrinks the stage by its width, and below 720px it becomes a full-height right drawer. Only one right sidebar is open at a time; opening or closing a sidebar cancels any uncommitted adjustment preview and restores the pre-adjustment palette. Focus moves into the sidebar, `Esc`/close/Cancel close it and return focus to the trigger, and clicking palette controls does not close it.

### Color map

Above the sliders, the same HSV **Color map** from Palette insights shows every swatch (including locked ones) on the hue/saturation wheel and vertical value scale:

- **Dragging:** drag a numbered dot around the wheel to change that swatch's hue and saturation, or drag its dot up/down the value scale to change value. Dragging uses pointer capture and relative drag deltas so grabbing a dot slightly off-center doesn't make it jump; dragging through black/center preserves hue/saturation for the duration of the drag.
- **Exact positions and overlaps:** dots sit at their exact wheel hue/saturation coordinates and exact value heights (value-cluster fan-out is horizontal only). Overlapping colors stack on top of each other; selecting a legend row (or clicking/focusing a dot) raises that color's markers with a highlighted ring so it can be inspected and dragged from above the stack. Legend rows are buttons with `aria-pressed` selection state.
- **Pinned colors:** directly dragged colors become per-swatch overrides ("Edited" in the legend and marked with a blue ring). Moving the global sliders only transforms the remaining unpinned colors; **Reset** clears both the sliders and all manual drags. A partial-lock note and legend tags show locked colors; locked swatches are non-interactive.
- **Keyboard:** each unlocked dot on the wheel and value scale is a focusable button. On the wheel: `Left`/`Right` adjust hue and `Up`/`Down` adjust saturation; on the value scale: `Up`/`Down`/`Left`/`Right` adjust value and `Home`/`End` jump to 0/100. Normal steps are 5° / 5%, and holding `Shift` uses 15.
- **Draft state:** the preview resolves offsets plus per-swatch overrides against the committed swatches (override wins for unlocked colors; locked colors always stay untouched); everything stays live preview only until Apply.

### Controls

| Control | Range | OKLCH behavior |
| --- | --- | --- |
| **Hue** | `-180° … +180°` | Rotates OKLCH hue at constant OKLCH lightness and chroma (gamut-mapped to sRGB as needed); wraps, with ±180° matching. HSV saturation/value shown on the color map can shift as hue moves, since HSV coordinates are not proportional to OKLCH `L`/`C`. |
| **Saturation** | `-100 … +100` | Scales relative chroma (`1 + value/100`; `-100` removes chroma completely). |
| **Brightness** | `-100 … +100` | Adds `value/100` to OKLCH lightness, clamped to `[0, 1]`; `-100` gives black, `+100` white. |
| **Temperature** | `-100 (cool) … +100 (warm)` | Warm pulls hues 45% toward yellow-orange (`70°`), cool pulls toward blue-cyan (`220°`), and both gently boost chroma by up to 25% before gamut mapping. Neutral colors (zero chroma) stay neutral. |

All transforms are pure and deterministic in `src/lib/adjustments.ts` and use the existing chroma-preserving OKLCH gamut mapping (`oklchToHex`). Zero on all four controls is an exact normalized identity transform (no OKLCH round-trip).

Every control has a linked range slider **and an editable numeric spinbutton** next to it (e.g. `Hue value`, `Saturation value`) so exact values can be typed directly. Typed values are staged and apply only when you press `Enter` — the slider, preview palette, and aria value text do not change while typing. On `Enter`, valid integers round/clamp to each control's range (negative numbers can be typed normally), the slider and preview update together, and the field stays focused without closing the panel; invalid/empty entries and uncommitted drafts revert to the current value on blur or empty `Enter`. Both controls support `ArrowUp`/`ArrowDown` (or slider arrows), `PageUp`/`PageDown`, and `Home`/`End` (which apply immediately), with visible focus styling, `aria-valuetext`, and hints. Slider changes update the numeric field; Reset/Apply re-sync both to zero. Hints describe each control's effect.

### Preview, apply, reset, and cancel

- **Live preview:** sliders update the displayed palette immediately (including hex labels), but the committed palette state, undo history, URL, and `localStorage` stay untouched. A sidebar note says changes are not saved until applied.
- **Locked colors:** adjustments apply only to unlocked swatches; locked swatches keep their exact colors and object state. A partial-lock note shows how many colors stay unchanged. When every color is locked, sliders and Reset/Apply disable with an unlock hint; the panel still opens and can be closed.
- **Apply** commits the whole adjustment session (global offsets plus any per-swatch color-map edits) as **one undo entry** (only unlocked swatches change; a no-op session never adds history), resets sliders/overrides to neutral for the next session, keeps the sidebar open, returns focus to the panel, and announces `Adjustments applied`. URL and storage sync after this commit.
- **Reset** zeroes all sliders, clears manual color-map drags, and restores the pre-adjustment preview without adding history, staying in the panel. **Cancel**, the close button, `Esc`, and the toolbar toggle discard pending changes and close. Any other palette-mutating action (Generate/`Space`, Undo, lock toggle, hex/color-editor edit, add/remove, harmony/mood, image extraction) also cancels a pending preview first so transforms are never double-applied.
- **Sidebar layout:** sliders and hints use container-independent sidebar styles; the sticky footer holds Reset/Cancel/Apply. At 320px the panel becomes a full-width drawer and its content scrolls with the header/footer pinned.

## Color editor and shade/tint ramps

Every swatch has an **Edit** button (pencil icon, labelled `Open color editor for #RRGGBB`). It is one of four swatch actions (lock, copy, edit, remove). Clicking it opens a native modal **Edit color** dialog combining the 50–900 shade/tint ramp with direct color editing. The modal's draft is completely isolated until **Apply**: Cancel, Esc, the close button, and backdrop clicks discard it without touching the palette, URL, history, undo, or storage.

- **Preview and hex:** a live preview chip and editable hex field (accepts `#RGB`/`#RRGGBB`, updates the draft live, normalizes on Enter/blur, and shows an inline error on invalid Enter) stay in sync with the ramp and channel controls. **Reset** restores the original color.
- **Editable color map:** a full-width **Color map** section between the preview and the ramp/values grid shows the current draft color at its exact HSV position on the wheel and value scale, with H/S/V readout pills and a drag hint. Drag the dot on the wheel to change hue/saturation or on the value scale to change value; you can also click or drag directly on the wheel or value track surface to reposition the single color. Arrow keys (5° / 5%, Shift = 15) and Home/End on the focusable dots work too. Everything flows through the same draft HSV/hex state as the sliders, hex input, and ramp selection, and hue/saturation memory survives dragging through gray/black. The chart is laid out beside the readout on desktop and stacks below 760px.
- **Shade & tint ramp:** `src/lib/ramps.ts` expands the swatch's **original** hex into ten OKLCH steps — `50, 100, 200, 300, 400, 500, 600, 700, 800, 900` — from lightest tint to darkest shade. Each step keeps the base hue and chroma while targeting a fixed OKLCH lightness (0.97 at 50 down to 0.23 at 900), gamut-mapped at constant lightness/hue. The ramp stays anchored to that original color for the whole dialog session even while you edit RGB/HSV; selecting a step loads it into the draft, and when the draft matches a step it is highlighted as selected. Labels use `readableInk` so each colored cell has ≥4.5:1 contrast. Per-step **Copy** buttons copy that hex, and **Copy full ramp** copies all ten lines as `50: #RRGGBB` / `100: #RRGGBB` / … text; copying never changes the draft or palette.
- **Direct RGB/HSV editing:** a segmented **RGB / HSV** tab control (roving focus; arrow keys, Home, and End switch models) reveals three channel rows. RGB covers Red, Green, Blue (`0–255`); HSV covers Hue (`0–359°`), Saturation (`0–100%`), and Value (`0–100%`). Each row pairs a labeled range slider with an editable number field. Valid typing and sliders update the draft, preview, hex field, other model, and selected ramp step live; invalid/out-of-range entries are marked and clamp or revert on blur/Enter, and arrow/PageUp/PageDown/Home/End stepping works in the fields. Hue is preserved while saturation reaches zero, and saturation is preserved while value reaches zero, so editing through gray/black doesn't reset controls.
- **Applying:** **Apply color** is disabled when the draft equals the swatch color. Applying replaces only that swatch through the normal color-change path: one undo entry, one durable history record, URL and `localStorage` sync, existing lock state preserved, and a toast (`Applied step N · #RRGGBB` when the draft matches a ramp step, otherwise `Applied #RRGGBB`). The dialog closes and focus returns to the swatch's Edit button; other swatches are untouched.
- **Shortcuts and view-only state:** while the modal is open, global `Space`/`Cmd/Ctrl+Z`/`Shift+Cmd/Ctrl+Z` shortcuts and window-wide image paste/drop are paused and dropped files cannot navigate away. Opening the dialog resets pending adjustment previews and closes popovers. Color vision simulation keeps the editor on original colors: the editor always displays, copies, and applies original hex values while a preview is active.
- **Responsive layout:** the dialog is ~860px wide on desktop with the color map section above the side-by-side ramp and channel sections; the columns stack below 760px. The ramp grid uses 5 columns above 480px and 2 columns at ≤480px; the preview/channel rows and footer actions wrap and stretch to fit 320px with inner panel scrolling on short screens. Swatch cards use four action buttons in every layout (no corner ramp trigger), compacting at ≤440px/≤360px for 320px widths.

## Color names

Every swatch displays a color name above its hex value, and the color editor preview displays the draft color name. Names update live from inline hex drafts and color editor RGB/HSV/ramp/hex edits, and follow every committed palette change; color-vision simulation keeps the original color’s name and hex.

Names come from the locally bundled, MIT-licensed [`color-name-list`](https://github.com/meodai/color-names) (`bestof`: 5,000 names by default; `full`: 32,004 names). Exact hex matches win; arbitrary colors use the nearest entry by squared RGB distance. Both lists can be compared via Vite env modes — see [`COLOR_NAMES.md`](COLOR_NAMES.md) for list links, mode files, npm scripts, and license notice.

## Palette history

The **history icon** in the toolbar toggles a docked **Palette history** sidebar on the right, sharing the same single right-sidebar slot, docking/drawer behavior, and focus/Esc handling as Palette insights and Palette adjustments. Opening or closing it cancels any pending adjustment preview; deleting or clearing history never changes the current palette or undo stack.

### Recording and persistence

- **Recorded commit points:** generation (`Generate` or `Space`), harmony/mood changes that regenerate colors, completed hex edits, color editor Apply, add color, remove color, swatch reordering, image extraction Apply, palette adjustment Apply, and restoring a favorite palette.
- **Not recorded:** lock toggles, adjustment previews, unapplied color-editor drafts, all-locked setting-only changes, undo/redo, and consecutive duplicate palettes/settings (the newest entry is kept without duplicating).
- Each entry stores normalized colors, harmony/mood settings, an epoch timestamp, and a stable id. Entries are stored newest-first under the separate versioned key `colorslop.history.v1`, capped at **100** entries with oldest eviction. Corrupt JSON, wrong versions, malformed entries, duplicate ids, and quota/storage failures are handled silently; this is completely separate from the in-memory 50-step undo/redo stacks.
- The entry matching the current colors + harmony/mood is marked **Current** (locks are not part of history matching). This updates live as the palette changes and after restore/undo/redo.

### Panel actions

- **Entry details:** a swatch strip, the hex list, `Harmony · Mood` labels, a relative timestamp (e.g. `Just now`, `5 min ago`) and the absolute date/time in a `<time>` element, plus Delete and Select buttons whose accessible labels include the timestamp and hex colors.
- **Select:** restores the entry's colors and harmony/mood, resets all locks to unlocked, syncs URL and `localStorage`, and pushes the previous palette/settings/locks onto the undo stack so Undo returns to the exact prior state (including prior locks). Selecting never adds a duplicate history entry and the sidebar stays open with the restored entry marked Current. The current entry's Select button is disabled.
- **Delete:** removes one entry without changing the current palette or undo stack; deleting the Current entry simply leaves no Current badge until the palette matches another entry.
- **Clear all:** requires inline confirmation (`Clear all N saved palettes? This can't be undone.` with Cancel / Clear all) before clearing the list. Both Clear all and the empty state leave the palette and undo stack untouched.
- **Empty state:** shown on first run, after deleting/clearing everything, or when storage is corrupt.
- Entry timestamps use `formatRelativeHistoryTime` / `formatHistoryAbsoluteTime` helpers in `paletteHistory.ts`; the panel captures `Date.now()` once on open for relative labels.
- **Import/export:** the **Export & import** dialog can download this history as `colorslop-history.json` and merge an imported history file into the current list (deduping ids and exact records, newest-first, capped at 100). Importing history never changes the active palette or undo stack; imported entries update the sidebar and its Current badge immediately.

## Swatch reordering

Swatch colors sit as rounded cards (`border-radius: 14px`) in a 4px gap/padded palette so every card has a visible gutter.

- **Pointer / touch drag:** each swatch has a grip handle (`Drag to reorder color #RRGGBB`) that supports Pointer Events for mouse, pen, and touch (`touch-action: none` on the handle). With a mouse/pen you can also drag from any non-interactive area of the swatch; touch drags must start at the handle so stacked palettes still scroll by touching rows. Dragging highlights the source card, shows a white insertion indicator in the target gutter (horizontal in columns, vertical in stacked rows), auto-scrolls stacked palettes near viewport edges, and commits on `pointerup`. `Escape` or `pointercancel` cancels without changes. CSS `draggable` HTML5 drag is suppressed to keep pointer behavior consistent.
- **Keyboard / accessible controls:** each swatch exposes a previous/next move button (disabled at the ends) plus the drag handle. In columns the buttons point left/right (`Move color #RRGGBB left` / `Move color #RRGGBB right`); in stacked rows they point up/down (`Move color #RRGGBB up` / `Move color #RRGGBB down`) to match the vertical order. Arrow keys (`Left`/`Up` = previous, `Right`/`Down` = next) move the swatch while focus stays on the handle; `Alt` + arrow works from any non-input control inside the swatch. The handle and move controls are always visible in a compact pill: horizontal at bottom-left in columns (vertical in narrow ≤94px columns), and vertically stacked at left-center in stacked rows (80px minimum row height keeps the three 24px controls inside). Drag handle and move controls support focus-visible outlines, `cursor: grab/grabbing`, `aria-keyshortcuts`, and titles.
- **State semantics:** reordering dispatches reducer action `reorder` (`fromIndex`, `toIndex`), moving the existing swatch objects so IDs, hex values, lock flags, and swatch component state/focus stay attached. It pushes one undo snapshot, syncs URL and `localStorage` order/locks, records one durable history entry (when the palette order changes), and cancels any pending adjustment preview first. Invalid/no-op indices are ignored.
- **Responsive:** verified at 2–16 colors from 320–1440px. Narrow 16-color columns stack the reorder pill vertically via the swatch container query (`<=94px` wide); 320px stacked rows reserve left space for the vertical reorder pill and keep hex + all four action buttons inside the rounded card.

## Palette favorites

The **star icon** in the toolbar toggles a docked **Palette favorites** sidebar on the right, sharing the same single right-sidebar slot, docking/drawer behavior, and focus/Esc handling as Palette insights/adjustments/history. Favorites are explicit, curated palettes kept completely separate from the automatic 100-entry palette history and the undo stack, under their own versioned key `colorslop.favorites.v1` (newest first, up to 200 entries). Saving/renaming/deleting favorites never changes the current palette, URL, undo stack, or history storage.

### Saving and editing

- **Save current palette** form with optional **Name** and comma-separated **Tags** inputs plus **Save to favorites**. Colors are normalized, tags are trimmed/deduped case-insensitively, and whitespace-only names show as `Untitled palette`.
- Saving uses an upsert by colors + harmony/mood: if the current palette is already favorited, the panel shows a "Current palette is saved" banner with a **Remove** action instead of duplicating it. Removing/renaming/deleting leaves the palette active and undo untouched.
- Each favorite card shows its name (optional), tags, swatch strip, hex list, `Harmony · Mood`, relative timestamp with absolute tooltip/`<time>`, and a **Current** badge when it matches the current palette. Actions: **Restore** (disabled for the current palette), **Rename** (inline edit form for name and tags with Save/Cancel; the save form hides while editing to avoid duplicate inputs), and **Delete** (accessible label includes name and hex list).
- **Search/filter** input matches case-insensitive, multi-token queries across names, tags (with or without `#`), hex codes, harmony, and mood. Shows filtered counts and a dedicated "No favorites match" state with Clear search.

### Restore, undo, and import/export

- **Restore** uses the same reducer restore path as history: colors and harmony/mood are restored, locks reset to unlocked, URL and `localStorage` sync, and the previous palette/settings/locks are pushed onto the undo stack so one Undo returns to the exact prior state. Restoring a favorite also records a committed palette state in durable history (consecutive duplicates suppressed) and keeps the sidebar open with Current badges updated.
- **Export/Import tools:** the sticky footer’s **Export** and **Import** buttons remain quick shortcuts for `colorslop-favorites.json`; the **Export & import** dialog offers the same favorites JSON export plus previewed import/merge counts and combined backups with palette/history.
- **Empty states:** no favorites yet shows guidance; filtered-to-zero shows a clear-search action. The sticky footer shows saved/filtered counts and Export/Import tools.

## Export and import

The toolbar’s **Export** button (formerly Copy link) opens the native **Export & import** modal. Copy link, Copy all hex, Copy JSON/CSS, downloads, and import validation all show inline status feedback inside the dialog; files never leave the browser. Opening the modal cancels pending adjustment previews, closes pickers, pauses global palette shortcuts and image paste/drop, and closing/Apply returns focus to the trigger through the Space guard.

### Export tab

- **Current palette summary:** swatch strip, color count, harmony/mood, **Copy link**, and **Copy all hex** (one uppercase hex per line).
- **Entity selection:** checkboxes for **Palette**, **Favorites**, and **Palette history** (empty libraries are disabled). Palette is selected by default; **Select all** / **Clear** are available. Exports always use committed original colors, harmony/mood, and the explicit anchor—not adjustment previews, color-vision simulation, or locks.
- **Single-entity exports use standalone schemas:**
  - Palette JSON (`colorslop-palette.json`):
    ```json
    {
      "version": 1,
      "colors": ["#FF5733", "#33FF57", "#3357FF"],
      "harmony": "triadic",
      "mood": "vivid",
      "anchor": 2
    }
    ```
    `anchor` is optional (1-based explicit anchor position). Palette-only export also offers **CSS** (custom properties `--palette-1` … with a harmony/mood comment, copy/download as `colorslop-palette.css`) and **Palette card** (live preview; `colorslop-palette.svg` and client-rendered `colorslop-palette.png` at 1600×1000).
  - Favorites JSON (`colorslop-favorites.json`, `{ version: 1, entries }`).
  - History JSON (`colorslop-history.json`, `{ version: 1, entries }`).
- **Multiple selected entities** produce one `colorslop-backup.json` containing only the selected sections:
  ```json
  {
    "version": 1,
    "kind": "colorslop-backup",
    "palette": {
      "colors": ["#FF5733", "#33FF57", "#3357FF"],
      "harmony": "triadic",
      "mood": "vivid",
      "anchor": 2
    },
    "favorites": { "version": 1, "entries": [] },
    "history": { "version": 1, "entries": [] }
  }
  ```
- **Palette card:** a self-contained 1600×1000 dark card with Colorslop mark/wordmark, rounded swatch columns for 2–16 colors, adaptive readable hex labels via `readableInk`, harmony/mood, and colorslop.com. PNG is rasterized locally from the SVG through an image + canvas Blob.

### Import tab

- Choose/drop a JSON file, or open **Paste JSON instead**, paste text, and choose **Preview pasted JSON**.
- Supports standalone palette/favorites/history files and combined backups. The parser reports invalid JSON, unsupported versions, empty files, and malformed palette fields; in a combined backup, each section is validated independently so valid sections can still be imported while invalid ones show an inline error.
- Preview sections with checkboxes (all valid importable sections checked by default):
  - Palette: swatches, count, harmony/mood, optional anchor.
  - Favorites: valid count, how many are new vs duplicate, skipped invalid entries, and a short name preview.
  - History: valid count, how many are new vs duplicate, and skipped invalid entries.
- **Import selected** applies only the checked sections:
  - Palette: replaces colors/settings/anchor, resets locks to unlocked, records one durable-history entry, pushes one undo snapshot, syncs URL/storage, closes the dialog, and announces `Imported palette`. Undo restores the previous palette, settings, anchor, and locks.
  - Favorites: additively merges (dedupe ids and matching palette/settings, newest first, cap 200).
  - History: additively merges (dedupe ids and exact records, newest first, cap 100).
  - Importing only favorites/history leaves the active palette, URL, undo stack, and history recording untouched. Imported history updates the Current badge and both libraries persist to their existing storage keys.

## URL format

A palette is encoded as 2–16 six-digit hex colors separated by hyphens. Non-Auto settings are added as `harmony` and `mood` parameters, and an explicit harmony anchor is added as a 1-based `anchor` position; Auto values and Automatic anchors are omitted:

```text
http://localhost:5173/?palette=FF5733-33FF57-3357FF-FFD166-7B2CBF&harmony=triadic&mood=vivid&anchor=2
```

Valid harmony values: `auto`, `analogous`, `complementary`, `split-complementary`, `triadic`, `tetradic`, `monochromatic`, `spectrum`.

Valid mood values: `auto`, `balanced`, `vivid`, `soft`, `moody`.

`anchor` must be a whole number from 1 to the palette size; missing, zero, malformed, or out-of-range values become Automatic. An explicit anchor only takes effect while that row is locked and chromatic, so a shared link opened with unlocked swatches falls back to Automatic until the swatch is locked.

When a valid URL palette is present, its settings take precedence; missing or invalid mode parameters become `auto`. Without a URL palette, the saved palette and its settings are restored. Malformed URLs, unsupported color counts, and corrupted `localStorage` entries are ignored safely. Other query parameters and the URL hash are preserved when syncing.

## Changing defaults

Palette limits, storage keys (including `colorslop.history.v1` and the 100-entry `PALETTE_HISTORY_LIMIT`, plus `colorslop.favorites.v1` and 200-entry `FAVORITES_LIMIT`, and `colorslop.preferences.v1`), undo/redo depth, and layout breakpoints (stacking, compact pickers, and the right-sidebar docking threshold/width bounds) live in [`src/config.ts`](src/config.ts).

All `localStorage` access goes through [`src/lib/persistence.ts`](src/lib/persistence.ts). Stores use `colorslop.<name>.v<version>` keys and JSON envelopes containing `version` plus store fields; each store declares its current version, validator, serializer, default, and sequential migration functions. Reading checks from the newest version key downward, verifies the envelope, runs migrations (`v1 → v2 → …`), validates, and writes the migrated result back to the current key on a best-effort basis while leaving older-version keys intact. Palette snapshots predate the envelope version field, so an unversioned payload in `colorslop.palette.v1` is accepted as v1; v1 snapshots missing harmony/mood/anchor still normalize to Auto/Auto/Automatic, and older preferences snapshots missing display booleans default both to on. Corrupt JSON, version mismatches, migration failures, and quota/security errors fall back safely. Pre-rename `hueshift.*` keys are intentionally ignored.

```ts
export const PALETTE_LIMITS = {
  min: 2,
  max: 16,
  default: 5,
} as const
```

Default modes live in [`src/lib/harmonies.ts`](src/lib/harmonies.ts) (`DEFAULT_SETTINGS`), alongside harmony weights, hue families, tone roles/plans, and add-color role pools, with generated spacing targets and candidate scoring in `src/lib/generator.ts`.

## Project structure

```text
src/
  App.tsx                    # App shell, full-width toolbar, picker wiring, shortcuts, toasts, export/import wiring
  App.css                    # Layout, swatch controls, pickers/popovers, responsive rules
  config.ts                  # Palette limits and layout constants
  components/
    Palette.tsx              # Swatches, pointer drag-reorder session, drop indicator
    ColorSwatch.tsx          # Inline hex editor, dual vision values, lock/copy/edit/remove, reorder controls
    StylePicker.tsx          # Reusable harmony/mood popover + ARIA radio groups + anchor chips + glyphs
    ColorVisionPanel.tsx     # Docked color-vision sidebar: mode radios, notes, Apply/Exit footer
    PreferencesDialog.tsx    # Modal preferences: draft generation defaults, display toggles, info bubble
    ExportImportDialog.tsx   # Modal export/import hub: entity selection, formats, previews, library import
    PaletteAdjustments.tsx   # Docked adjustments sidebar: sliders, preview/apply/cancel
    ColorEditorDialog.tsx    # Modal color editor: 50–900 ramp, hex, RGB/HSV sliders + fields
    PaletteHistoryPanel.tsx  # Docked history sidebar: entries, select/delete/clear
    PaletteFavoritesPanel.tsx # Docked favorites sidebar: save/search/rename/restore/import-export
    ExtractImageDialog.tsx   # Native modal dialog for image import, variations, markers, eyedropper, Apply
    PaletteInsights.tsx      # Docked insights sidebar: color map, contrast tables/matrix, statistics
    ColorMap.tsx             # Reusable HSV color wheel + vertical value scale (read-only, editable, keyboard)
  hooks/
    usePalette.ts            # Reducer wiring, engine calls, persistence, storage-event sync, undo, durable history
    usePreferences.ts        # Preferences state + localStorage persistence
    useFavorites.ts          # Curated favorites state, persistence, storage-event sync
    useViewportWidth.ts      # Window width tracking for layout/sidebar sizing
    useImageImport.ts        # Window-wide image paste/drop + drop overlay state
    useSpaceGenerateGuard.ts # Shared one-shot Space guard for focus-returning triggers
    useTransientFlag.ts      # Timed checkmark/toast-style feedback helper
  lib/
    color.ts                 # Hex/RGB/HSV/HSL conversions, WCAG luminance, contrast, ink
    colorNames.ts            # Exact/nearest color-name lookup over bundled color-name-list
    colorVision.ts           # Pure CVD simulation transforms + mode metadata
    preferences.ts           # Generation defaults + display preferences store, validation, read/save
    adjustments.ts           # Pure OKLCH adjustment transforms + swatch override resolution
    colorMap.ts              # Pure HSV wheel/value pointer geometry, drag deltas, rounding
    ramps.ts                 # Pure 50–900 OKLCH shade/tint ramps + readable label ink/text
    storage.ts               # Palette snapshot validation + versioned persistence store
    persistence.ts           # Generic versioned localStorage engine: envelopes, migrations, write-back
    paletteHistory.ts        # Durable history store, validation, matching, import/export merge, time formatting
    favorites.ts             # Curated favorites store, validation, search, import/export/merge summaries
    paletteExport.ts         # Palette JSON/CSS/card serializers, combined backup, import detection/validation
    paletteCardPng.ts        # Browser canvas rasterization of the palette card SVG to PNG
    download.ts              # Shared file-read and text/Blob download helpers
    anchor.ts                # Pure chromatic/anchor eligibility, index validation + resolution
    oklch.ts                 # OKLCH/OKLab conversions, gamut ceiling/mapping, ΔE_OK
    harmonies.ts             # Mode metadata, hue families, tone roles/plans, weights
    generator.ts             # Palette + add-color generation, anchor selection, scoring engine
    imageFiles.ts            # Image type/size validation, clipboard + drag helpers
    imageDecode.ts           # Local decode via createImageBitmap / <img> + canvas
    imageExtract.ts          # Pure OKLab k-means++ extraction, pools/variations, tonal synthesis
    imagePicker.ts           # Pure nearest-color pixel locations, normalized sampling helpers
    insights.ts              # WCAG contrast analysis, HSV positions/wheel geometry, statistics + Markdown report
    layout.ts                # Stage-width layout decisions + sidebar width math
    paletteState.ts          # Pure reducer, load priority, extraction arrangement, anchor remapping, undo
    urlState.ts              # palette/harmony/mood/anchor serialization, parsing, syncing
    clipboard.ts             # Clipboard API with execCommand fallback
  test/setup.ts              # Testing Library / jest-dom setup (+ dialog polyfill)
```

### Design notes

- **Undo/redo model:** snapshots store full swatches *and* settings in two in-memory stacks capped at 50 each: `paletteState.history` (past) and `paletteState.future` (undone states). Undo moves the current state to `future`; redo moves it back to `history`. When restoring either snapshot, swatches that still exist keep their current lock flag, while restored/new swatches fall back to the snapshot lock state. Lock toggles never create snapshots and leave redo available. New palette/settings actions clear redo (all-locked settings-only changes also clear redo without adding history). Selecting a mode while everything is locked updates the setting without regenerating or adding history.
- **Undo/redo vs. durable history:** undo and redo restore colors/settings while keeping current locks for surviving swatches. Durable palette history (`colorslop.history.v1`, cap 100, persisted) stores committed palette records independently; restoring a record creates fresh unlocked swatches and pushes the prior state onto the undo stack, so Undo returns the previous swatches and snapshot locks, and redo can move forward again while no new action intervenes. Undo and redo themselves never record durable history, and restoring/deleting/clearing history never duplicates entries.
- **Reordering:** `reorderSwatches(fromIndex, toIndex)` computes the moved order, dispatches `{ type: 'reorder', fromIndex, toIndex }` (one undo snapshot), and records the new color order in durable history. The reducer moves existing swatch objects so locks and stable IDs survive; App cancels any adjustment preview first. Pointer drags compute the target by comparing the pointer coordinate against the centers of all other swatches, then convert it to a gutter indicator, committing only on pointerup; keyboard moves use `ColorSwatch`'s move buttons/arrow handlers and rely on stable React keys to keep DOM focus on the moved swatch's control.
- **Toolbar layout:** the topbar (`<header class="topbar">`) is an in-flow full-width bar above the palette in both columns and stacked layouts (no floating glass pills over swatches). It is a 3-column grid (`1fr auto 1fr`) with the brand on the left, the action toolbar centered, and the preferences gear on the right; `topbar--compact-pickers` (stage ≤560px) switches to one centered column with the picker chips below the secondary toolbar, hides the brand, and includes the preferences gear as a fourth chip. In classic desktop/mid-width layouts Generate stays between the pickers in the centered toolbar; in compact/mobile layouts it moves out of the toolbar into a full-width 48px `.mobile-generate-bar` docked below the palette (as the last child of `.stage`) with its dice icon, visible “Generate” label, safe-area bottom padding, and hidden keycap; toasts shift above the bar via `.app--compact-pickers`. Brand hides entirely ≤700px, shows only the mark at 701–1139px, and shows the wordmark at ≥1140px. The old floating bottom “Space to generate” shortcut pill is gone; the toolbar Generate button renders a visual `<kbd class="btn__kbd">Space</kbd>` keycap (plus `title="Generate a new palette (Space)"` and `aria-keyshortcuts="Space"`, with an all-locked title when applicable) and keeps `aria-label="Generate"`. The keycap is hidden ≤700px; on mid-width desktop stages Generate collapses to icon-only in the 561–650px band. Harmony’s popover is left-aligned to its trigger so centered-toolbar placement stays in the viewport; no color vision banner occupies space between the topbar and palette.
- **Color vision in the sidebar:** `ColorVisionPanel.tsx` replaces the old popover and the removed `ColorVisionBanner`. The eye trigger (`vision-trigger`, wrapper retains `.style-picker.vision-picker.style-picker--vision` for icon-only toolbar / compact chip styling) has `aria-expanded`/`aria-controls` (no `aria-haspopup`), and `data-active` when a mode is active; closing the panel returns focus to the trigger through the shared Space-after-close guard. `openSidebar === 'vision'` renders the `insights-sidebar vision-sidebar` aside with a radio group (manual activation, roving arrow/Home/End keys), approximation/preview notes, and a footer status + Apply filter to palette + Exit simulation buttons. `handleVisionSelect` only sets UI-only `visionMode`; `handleApplyColorVision` calls `usePalette.applyColorVision(mode)` (`simulateSwatches` + `applyColors` + `recordHistory`), resets adjustment previews, sets `visionMode` to Off, announces a toast, and keeps the panel open with focus on the Off radio. Opening the vision panel closes other sidebars under the single-sidebar rule; switching to another sidebar hides the panel but keeps the active simulation and dual swatch values via the trigger.
- **Preferences:** generation defaults and display options (`showColorNames`, `roundedSwatches`) live in `colorslop.preferences.v1` via `usePreferences`/`lib/preferences.ts` (older snapshots missing the booleans load with both true), loaded before `usePalette` so a fresh palette (no URL/saved palette) uses the generation defaults. `newPaletteFromPreferences` generates placeholders with the chosen count/harmony/mood, dispatches `restoreHistory` (fresh unlocked swatches + previous undo snapshot), and records durable history. Saving preferences alone never affects palette colors/settings, URL, undo, or history; display options apply immediately to swatches/editor preview (`palette--bars` for square gap-less bars).
- **Favorites vs. history:** favorites are user-curated records (name, tags, colors, harmony/mood, timestamp) in `colorslop.favorites.v1`, managed by `useFavorites`/`lib/favorites.ts`, separate from automatic history and undo. Saving/favoriting is not a palette commit; restoring a favorite reuses the `restoreHistory` reducer path (fresh unlocked swatches + previous snapshot) and records durable history. Favorites and history both use `{ version: 1, entries }` JSON export/import with validation, merging, dedupe, and capping; the Export & import modal wraps either in a `colorslop-backup` bundle when multiple entities are selected.
- **Export/import modal:** `ExportImportDialog.tsx` is App-owned modal UI state (`exportOpen`, trigger ref in the toolbar’s `.btn--share` slot, now labeled Export). Opening closes pickers, resets adjustment previews, pauses shortcuts/image import, and closing restores trigger focus through `focusWithSpaceGuard`. Export selection defaults to Palette only; single entities use standalone schemas while multiple selections build a combined `colorslop-backup` JSON with only selected sections. Import auto-detects standalone or combined files, validates sections independently, previews new/duplicate/skipped counts, and applies only checked sections; palette import reuses `usePalette.importPalette` → reducer `restoreHistory` with optional `anchorIndex`, while favorites/history merge via existing/new merge helpers without touching palette/undo. Copy/download feedback is an inline `role="status"` inside the dialog (toasts would sit behind the native modal).
- **Settings changes are undoable and redoable:** choosing a different harmony or mood regenerates immediately and pushes one snapshot; Undo restores both the previous mode(s) and the previous palette, and Redo reapplies them. Choosing a different harmony anchor works the same way and stores `anchorIndex` in snapshots independently of `PaletteSettings` (which remains harmony/mood only).
- **Color editor draft model:** `ColorEditorDialog` keeps its own draft (`draftHex`, rounded HSV with neutral-preservation memory, active model tab, field drafts) while the ramp remains derived from the original swatch hex. Nothing is committed until Apply; the dialog closes through the shared `focusWithSpaceGuard` path so the next Space still generates. `color.ts` exposes pure `rgbToHsv`/`hsvToHex` helpers used by the channel controls and tests.
- **Cross-tab sync:** `usePalette` listens for `storage` events on `colorslop.palette.v1` and `colorslop.history.v1`; `useFavorites` listens on `colorslop.favorites.v1`. Events from other storage areas (e.g. `sessionStorage`), unrelated keys, malformed snapshots, and identical values are ignored. Palette events dispatch reducer action `syncFromStorage`, which adopts colors/locks/settings/anchor, preserves existing swatch IDs by position (adding new IDs for extra swatches), clears local undo/redo stacks so stale local history cannot overwrite another tab’s work, and does not record durable history. The normal persistence effects update the receiving tab’s URL, read the current stored snapshot first, and skip writing when it already matches—so adopted external data is never echoed back. History/favorites events replace their hook state only when content differs and likewise skip redundant write-back. Corrupt or cleared palette storage never wipes the active palette.
- **URL vs. saved state:** if the URL palette equals the locally saved palette, saved locks are kept on reload. A different shared palette opens fully unlocked while applying the URL's harmony/mood settings and explicit `anchor` position (which only becomes effective once that row is locked).
- **Color names:** `ColorSwatch` and `ColorEditorDialog` derive names with `colorNameForHex` from `src/lib/colorNames.ts` (never persisted). The Vite config maps `@color-name-list` to the list selected by `VITE_COLOR_NAME_LIST` (`bestof` default or `full`), so only one dataset is bundled; see `COLOR_NAMES.md` for the mode scripts, list links, and MIT notice.
- **No external services:** color math uses [`culori`](https://culori.github.io), color names use bundled `color-name-list` (MIT), fonts (`Inter` and `JetBrains Mono`) are bundled through `@fontsource-variable`, icons come from `lucide-react`, and everything runs locally.

## Tests

```bash
npm test
```

The suite covers OKLCH/OKLab conversion, gamut mapping, and ΔE; RGB/HSV conversions, normalization, clamping, and round-trips; color-name exact/nearest lookup, normalization, invalid/empty handling, and dataset variant selection; harmony families, tone plans, and sampled mood roles; anchor eligibility/fallback resolution, explicit-anchor alignment for every harmony × mood and supported size (including Auto), lock anchoring, and add-color anchor behavior; engine determinism, validity, extreme bright/deep anchors, chroma hierarchy, and spacing; export serializers (palette JSON/CSS/all-hex/SVG card, combined backup selection combinations), import detection/validation/previews, history/favorites merge summaries, PNG rasterization, and download helpers; color vision simulation matrices, achromatopsia, gamut-valid outputs, `simulateSwatches` lock handling, and preview/Apply palette behavior; palette adjustment identity/hue/saturation/brightness/temperature transforms and lock preservation; shade/tint ramp step ordering, lightness targets, hue/chroma/gamut validity, neutral bases, readable label contrast, and text formatting; durable palette history record/cap/dedupe/delete/clear, validation, persistence/corruption tolerance, match/current logic, and time formatting; image file validation/clipboard helpers; OKLab k-means++ extraction, alpha handling, deterministic synthesis for limited-color images, and exact palette arrangement; image picker 20-color pools, 40 deterministic hybrid variations, dominance-order variation 1, prefix count growth, tonal fallback, OKLab representative color locations, and normalized eyedropper pixel sampling; WCAG contrast classification/formatting, matrix/pair analysis, hue spread and family coverage, HSV positions and wheel coordinates, near-duplicate/spacing detection, and Markdown report formatting (including the HSV color map); editable color-map pointer geometry/rounding/drag math, adjustment override resolution, and color-map dragging/keyboard/Apply flows in both Palette adjustments and the color editor; URL parameter parsing/building (including 1-based anchor positions); centralized versioned storage (envelopes, sequential migrations, key write-back, corrupt/version/quota handling, retained v1 snapshot compatibility); cross-tab storage sync (palette/locks/settings/anchor/URL adoption, cleared undo/redo, history/favorites live updates, duplicate/malformed/unrelated/storage-area rejection, no echo writes); reducer/undo/redo/settings/anchor/extraction/adjustment/history-restore behavior; clipboard fallbacks; responsive breakpoints; and component interactions such as picker dialogs, keyboard navigation, image extraction dialog flows (errors, locked previews, count growth/shrink, variation slider/draft isolation, marker/chip hover/focus sync, click and marker-drag eyedropper draft edits, Reset edits, reset on variation/count/image changes, copy, apply, Undo, focus return), global paste/drop import, palette insights (live Space/undo updates, focus/dismissal, copy success/failure), color vision simulation (side-panel docking/radio group, all modes across every swatch/ink, dual original/effect-labeled values and labels, original/effect copy actions, banner-free active state, inline original editing, Apply/undo/redo/history/URL/storage/reset to Off with preserved locks and harmony/mood, disabled all-locked and no-op states, sidebar slot switching/coexistence, live Space/undo, keyboard/Esc/reload reset, responsive trigger placement), preferences (generation defaults + display validation/persistence/corruption, legacy snapshots without display booleans, Show color names and Rounded swatches switches, info bubble open/close/Esc/outside/links, bar mode `.palette--bars` + adapted drag indicator, color-editor preview hiding, draft reset/Cancel/Esc/backdrop/shortcut pause, Save isolation, fresh/saved/URL precedence, responsive trigger placement, New palette from defaults + undo/locks/history/URL/storage), palette adjustments (side-panel docking, live preview without URL/storage sync, single undo Apply, Reset/Cancel/Escape discard, locked/all-locked handling, keyboard sliders, editable numeric spinbuttons with Enter-to-apply staging, negative typing/clamping/blur revert/arrows/slider and Reset/Apply sync), color editor (dialog open/step grid anchored to original, per-step and full-ramp copy success/failure feedback, step selection into draft + Reset, RGB/HSV slider/number/hex synchronization, neutral hue/saturation preservation, clamping/invalid input/keyboard stepping, tab roving keys, original colors under color vision simulation, Apply + lock preservation + undo/history/URL/storage + step/custom toast + focus return, disabled no-op Apply, close/Cancel/Esc/backdrop and shortcut pausing), palette history (side-panel docking/empty state, commit-point recording, draft/apply recording, current badge/timestamps, restore + locks + undo, delete current, clear confirmation, reload and corrupt storage, sidebar switching), palette favorites (side-panel empty state, save name/tags form, upsert/Remove current, search/filter, rename/cancel, delete current/other, restore + locks + undo + durable history, favorites import/export roundtrip and UI import, persistence reload/corrupt storage, sidebar switching/focus, layout width), export & import modal (entity selection combinations, copy/download formats and PNG, validation errors, preview-before-apply, partial import from combined backups, palette undo/anchor, library merges without palette/undo side effects, paste/drop/file flows, tab keyboard navigation, Esc/backdrop/focus/Space guard), sidebar/dialog Space-after-close guard (sidebars close/Cancel/Escape/pointer toggle/keyboard toggle, preferences Cancel/Escape, color editor, extraction dialog; generates instead of reopening, one-shot/blur reset, normal trigger activation), swatch reordering (accessible move buttons, drag-handle arrows, Alt+Arrow shortcut, pointer column/stacked drags, drop indicator, Escape/touch rules, stable IDs/locks/focus, URL/storage/history, undo, 2/16 colors), harmony-anchor picker (locked-chromatic options, Auto fallback and ineligible-saved-anchor note, regeneration/undo/redo, all-locked behavior, keyboard selection + Space guard, badge/group labels, URL/storage persistence, shared-link fallback), inline editing, color names (live inline and color-editor draft names, commits/undo, color-vision originals, active dataset variant), redo stack (toolbar button and Shift+Cmd/Ctrl+Z shortcut, multi-step undo/redo ordering, lock merge/preservation, new-action clearing, URL/storage sync without durable history), and reload persistence.

## Deployment

Colorslop is published with GitHub Pages at **[https://colorslop.com/](https://colorslop.com/)**. The default Pages address `https://thefaketomato.github.io/colorslop/` redirects over HTTPS to the custom domain.

- **Workflow:** `.github/workflows/deploy.yml` runs on every push to `main` and can be started manually with `workflow_dispatch` from the Actions tab or `gh workflow run deploy.yml`. A `build` job installs dependencies on Node 22 with `npm ci`, runs `npm run lint`, `npm test`, and `npm run build` (default `bestof` color-name list), configures Pages, and uploads `dist/` with `actions/upload-pages-artifact`. A separate `deploy` job publishes that artifact with `actions/deploy-pages` to the `github-pages` environment. The jobs are split because uploading and deploying in the same job can hit a known artifact-visibility race. The workflow does not run on pull requests.
- **Pages source:** repository **Settings → Pages → Source** is **GitHub Actions** (`build_type: workflow`). With an Actions workflow, GitHub Pages does not require or use a `CNAME` file, a `gh-pages` branch, a committed `dist/`, or `.nojekyll`.
- **Relative base:** `vite.config.ts` sets `base: './'`, so the built `index.html` references `./assets/...` and `./favicon.svg`. The same build works at `/colorslop/`, at the apex domain, and at any future host path without a base-path change. Share links use query parameters on the current origin, so `https://colorslop.com/?palette=...` works identically.
- **Custom domain and DNS:** `colorslop.com` is configured as the Pages custom domain. At Namecheap, remove the default parking/redirect records for `@` and `www`, then set:
  - `@` **A** records: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
  - `@` **AAAA** records (optional IPv6): `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
  - `www` **CNAME** record: `thefaketomato.github.io` (no repository path)
  - Leave unrelated records such as email TXT/SPF records alone. **Enforce HTTPS** is enabled in Pages settings; GitHub’s Let’s Encrypt certificate covers both `colorslop.com` and `www.colorslop.com` and renews automatically. HTTP requests, `www`, and the default Pages URL all redirect to `https://colorslop.com/` (edge caches can take a few minutes to pick up enforcement changes). If DNS was changed after the custom domain was saved and certificate provisioning does not begin, remove and re-save the custom domain in Pages settings to restart provisioning.

## Possible next steps

Image cropping/refinement and further extraction controls remain candidates. See [`BACKLOG.md`](BACKLOG.md) for the full backlog.

## License

MIT © 2026 Tomato. See [`LICENSE`](LICENSE).
