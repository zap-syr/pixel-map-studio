# PixelMap Studio - Development Plan

A generator of pixel grid test patterns for LED screens and media servers.

**Stage 1 goal:** a React + Vite + TypeScript project with a pattern/screen list manager (create, switch, edit, delete, duplicate) and a procedural test pattern generator on HTML5 Canvas with native-resolution PNG export.

---

## 1. Stack and constraints

| Area | Decision |
|---|---|
| Framework | React 19 + Vite + TypeScript (strict) |
| Styling | Tailwind CSS, dark theme |
| Language | **English everywhere in the product and codebase**: UI labels, buttons, placeholders, error messages, tooltips (`<html lang="en">`), code comments, exception messages, docs. Only chat with the maintainer is in Russian |
| Typography | Plain ASCII punctuation: a hyphen `-` instead of the long dash, commas instead of the middle dot between values (e.g. `3840 x 1920 px, scale 35%`) |
| Icons | `lucide-react` (`Plus`, `Trash2`, `Download`, `Monitor`, `Copy`) |
| Rendering | HTML5 Canvas 2D, procedural drawing |
| State | `useReducer` + React Context (no external dependencies) |
| IDs | `crypto.randomUUID()` (no `nanoid`) |
| File edits | Done with the Edit/Write tools, not with shell scripts |
| Commits | Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, ...); no signature / `Co-Authored-By` lines |

Principles: minimal dependencies, precise typing, drawing logic kept pure and separate from React.

---

## 2. Project structure

```
src/
  types/
    pattern.ts              # ColorTheme, PatternConfig
    canvas.ts               # CanvasItem, CanvasProject, Rect, Bounds
    app.ts                  # AppMode
  lib/
    themes.ts               # theme palettes and shared colors
    defaults.ts             # createDefaultPattern()
    calc.ts                 # total resolution, physical size, canvas limits
    drawPattern.ts          # pure drawPattern(ctx, config)
    patternTexture.ts       # cached, downscaled textures for the interactive canvas
    canvasCalc.ts           # bounds, offsets, snapping (pure functions, unit tested)
    exportPng.ts            # offscreen render + PNG download (single and multiple files)
    exportCanvas.ts         # canvas layout export at native resolution
    dnd.ts                  # drag-and-drop data type
  hooks/
    useDebouncedValue.ts
    useElementSize.ts       # ResizeObserver-based size tracking
  store/
    patternsReducer.ts      # pure reducer for patterns
    projectReducer.ts       # patterns + canvases (delegates pattern actions)
    PatternsContext.ts, CanvasesContext.ts
    ProjectProvider.tsx
    usePatterns.ts, useCanvases.ts
  components/
    TopBar.tsx              # mode switch
    Sidebar.tsx, PatternList.tsx, PatternForm.tsx, SummaryInfo.tsx, PatternCanvas.tsx   # generator mode
    CanvasMode.tsx, CanvasSidebar.tsx, InteractiveCanvas.tsx, OffsetInputs.tsx          # canvas mode (lazy)
    NumberField.tsx, TextField.tsx
  App.tsx
  main.tsx
  index.css                 # Tailwind directives
```

---

## 3. Implementation steps

### Step 0. Initialization
- [x] `npm create vite@latest` with the `react-ts` template
- [x] Install Tailwind CSS (Vite plugin) and `lucide-react`
- [x] Enable `strict` and `noUncheckedIndexedAccess` in `tsconfig`
- [x] Remove template code, set up dark background and base font

### Step 1. Types and utilities
- [x] `types/pattern.ts`: `ColorTheme`, `PatternConfig` (per spec)
- [x] `lib/themes.ts`: `Record<ColorTheme, { label; main }>` with readable shades (green `#00c853`, cyan `#00bcd4`, magenta `#d500f9`, red `#e53935`, blue `#2962ff`)
- [x] `lib/defaults.ts`: `createDefaultPattern()`: `CENTER`, 20x10, 192x192 px, 500x500 mm, green
- [x] `lib/calc.ts`:
  - `totalResX = cols * panelResX`, `totalResY = rows * panelResY`
  - `widthM = cols * physicalWidthMm / 1000` (physical size is **per panel**)

### Step 2. Drawing (`lib/drawPattern.ts`)
Layers (bottom to top):
1. **Checkerboard**: loop over `rows x cols`, color by `(r + c) % 2`: theme main color / `#222222`
2. **Panel frames**: a thin frame inside every panel (1 px on small panels, 2 px on panels of about 150 px and larger, always thinner than the outer border), with a different color for each kind of cell (`getPanelBorderColors`): themed panels get the complementary hue of the theme color, dark panels get a light tint of the theme hue; neutral themes fall back to azure and amber
3. **Panel coordinates**: `row,column` (1-based) centered in each panel, drawn above the frames; font size derived from `min(panelResX, panelResY)`; text color (black/white) chosen by WCAG contrast
4. **Diagonals**: 2 thin corner-to-corner lines, light blue/cyan
5. **Calibration circles**: one center circle inscribed in the canvas, 4 small circles in the corners (radius about `min(W,H)/8`)
6. **White border**: a white frame along the outer edge of the picture, drawn inside the canvas (width about `min(W,H)/400`, at least 2 px)
7. **Center text `screenName`**: bold `#ffd700` with dark outline/shadow, size derived from canvas height and limited by text width
8. **TL offset label** (`options.offsetLabel`): top-left corner with a margin. **Not drawn in the Pattern Generator** (preview and PNG export); passed only by the Interactive Canvas export
9. **Resolution stamp**: `{W}x{H}` in the bottom-left corner

Notes:
- All font sizes and line widths are relative, so output looks the same at 192x192 and 3840x1920
- The function is pure (`ctx`, `config`) and reused for preview, export and the interactive canvas
- Large-size protection: browser canvas limit (about 16384 px per side / 268 Mpx), an error message is shown instead of crashing

### Step 3. `PatternCanvas.tsx` and PNG export
- [x] `<canvas>` with `width/height` equal to the native resolution
- [x] Redraw in `useEffect` when the config changes
- [x] Adaptive preview: container size tracked via `ResizeObserver`, scale computed from it, aspect ratio preserved (`pixelated` rendering when upscaled)
- [x] Export via `lib/exportPng.ts`: renders into a separate offscreen canvas at native resolution, then `canvas.toBlob('image/png')`, then `<a download>`, file name `Grid-{name}-{WxH}.png`
- [x] Debounced redraw (80 ms) so typing in the form does not lag at large resolutions

### Step 4. State (`store/`)
- [x] State: `{ patterns: PatternConfig[]; activeId: string }`
- [x] Actions: `add`, `remove`, `duplicate`, `update(id, patch)`, `select(id)`
- [x] Rules: the last pattern cannot be removed; after removal the neighbor becomes active
- [x] Duplicate: new `id`, name `"{name} COPY"`, becomes active
- [x] `usePatterns()` hook
- [ ] (Bonus) persist to `localStorage` with try/catch (superseded by project autosave in Stage 4)

### Step 5. UI (all text in English)
**Sidebar** (fixed width about 340 px, internal scroll):
- [x] "Screens" section: `+ Add screen` button; list items show `Monitor` icon, `screenName`, `W x H px`, theme color badge, `Copy` and `Trash2` buttons; active item highlighted
- [x] Deletion: button disabled when only one pattern remains
- [x] "Settings" section: form (name, cols/rows, panel resolution X/Y, physical size W/H in mm, theme select). **There is no Offset field here:** the TL offset is set only in the Interactive Canvas (Stage 3)
- [x] Numeric field validation: integers >= 1; empty/invalid input must not corrupt state (store numbers only, ignore `NaN`)
- [x] Summary: `totalResX x totalResY px`, physical size `W x H m`
- [x] `Download PNG (Hi-Res)` button with the `Download` icon, errors shown to the user

**Preview Zone:**
- [x] Centered canvas on a dark background, caption with resolution and scale

### Step 6. Polish and verification
- [x] Accessibility: `label` for inputs, `aria-label` for icon buttons, focus styles
- [x] `npm run build` and `tsc --noEmit` pass cleanly
- [x] Manual check (see checklist)

---

## 4. Acceptance checklist (Stage 1)

- [x] Project runs (`npm run dev`), build passes
- [x] Adding a screen creates a pattern with defaults and makes it active
- [x] Clicking a list item switches the preview and the form
- [x] Editing any field instantly updates the canvas and the summary
- [x] Deletion works; the last pattern cannot be deleted
- [x] Duplication copies all settings
- [x] Checkerboard, `row,column` coordinates, diagonals, 1+4 circles, `screenName`, `TL` label and resolution stamp are present and correct
- [x] PNG downloads at exactly `cols*panelResX x rows*panelResY` (verify via image properties)
- [x] Preview keeps aspect ratio on window resize
- [x] No `any`, no unnecessary dependencies

---

## 5. Decisions made

1. **Physical size:** `physicalWidthMm/HeightMm` is the size of **a single panel**; total = x `cols`/`rows`.
2. **Panel numbering:** 1-based, order `row,column`.
3. **Persistence:** `localStorage` is a bonus (replaced by full project autosave in Stage 4).
4. **Canvas size limits:** show an error when browser limits are exceeded.
5. **Language and typography:** English for UI, code, comments and documentation; plain punctuation (see the stack table).
6. **TL offset:** exists only in the Interactive Canvas. The generator form has no Offset field, the generated pattern and its PNG have no TL label, and `PatternConfig` no longer has `topLeftOffset`. The label is computed from the screen position on the canvas (relative to the bounds), shown on the canvas and drawn into the canvas image export.
7. **Input fields:** all text and number fields select their current value on focus for quick replacement.
8. **Panel size (mm), panel resolution and the preview:** the final resolution is always `cols*panelResX x rows*panelResY` (e.g. a 500 x 1000 mm panel with a 168 x 336 px resolution and 10 x 10 panels gives 1680 x 3360 px), and every exported PNG has exactly that size with cells `panelResX x panelResY`. The Pattern Generator preview additionally follows the panel size in mm: only the **cells** are drawn in the physical proportions (`getPreviewPanelRes`), circles, texts and the resolution stamp are drawn undistorted (the preview is a real drawing at that geometry, not a stretched image). When the pixel aspect of the panel differs from its physical aspect, a hint under the preview says so. The Interactive Canvas stays pixel-exact (positions, snapping and offsets are in pixels).

---

# Stage 2. Generator extensions

Applies to the "Pattern Generator" mode. Done after Stage 1 is accepted.

### 2.1 Additional test pattern colors
- [x] Extend `ColorTheme`: `yellow`, `orange`, `white`, `purple`, `teal` (final list to be extended later by the maintainer)
- [ ] Optional: `custom` + `customColor: string` field (`<input type="color">`) in `PatternConfig` (postponed)
- [x] Update `themes.ts`, the theme select and the list color badge (all driven by `Record<ColorTheme, ...>`, only data changes)
- [x] Contrast check: panel coordinate color is already chosen automatically by background brightness (black/white)

### 2.2 Multi-screen export (separate files, no ZIP)
- [x] `Download selected` / `Download all` buttons: every screen is rendered into an offscreen canvas and saved as its **own PNG file**; nothing is packed into an archive, no extra dependency
- [x] Screen selection with checkboxes in the list (`Select all`, `Download selected`)
- [x] Sequential rendering and downloading with a short delay between files (about 300 ms) so the browser does not block the burst of downloads; progress indicator (`Saving 2 / 5...`) and the UI stays responsive at large resolutions
- [x] Note for the user: the browser may ask once for permission to download multiple files
- [x] **File name format (single and multiple export):** `Grid-{name}-{WxH}.png`, e.g. `Grid-SR_DOWN-3360x1680.png`; characters unsafe for file names are replaced with `_`; if several screens produce the same name, add a numeric suffix: `Grid-CENTER-3840x1920-2.png`
- [x] Update `patternFileName()` in `lib/exportPng.ts` (Stage 1 export uses the same format)

---

# Stage 3. Interactive Canvas

A new application mode: visually combine several patterns into a single screen layout.

### 3.1 Data model (`src/types/canvas.ts`)
```ts
export interface CanvasItem {
  id: string;          // id of the instance on the canvas
  patternId: string;   // reference to PatternConfig
  x: number;           // top-left position, canvas px
  y: number;
}

export interface CanvasProject {
  id: string;
  name: string;
  items: CanvasItem[];
}
```
- Items reference patterns by `patternId`: editing a pattern in the generator automatically updates its look on the canvas
- If a pattern is deleted, its instances are removed from all canvases (simpler than marking them "broken")
- Each screen can be added to a given canvas **only once** (keeps offset labels unambiguous)

### 3.2 Calculations (`src/lib/canvasCalc.ts`): pure functions
- [x] `getItemRects(items, patterns)` and `getBounds(rects)` returning `{ minX, minY, maxX, maxY }`
- [x] `getCanvasResolution(bounds)`: `W = maxX - minX`, `H = maxY - minY`
- [x] `getOffsetLabel(rect, bounds)`: `TL:{x - minX},{y - minY}` (the top-left screen is `TL:0,0`, a screen docked to its right is e.g. `TL:1680,0`)
- [x] `computeSnap(dragged, others, threshold)`: corrected `x, y` aligned to other screens' edges/centers, plus guide lines
- [x] `getNextItemPosition(rects)`: docks a new screen to the right of the existing ones
- [x] Unit tests (Vitest, dev dependency): bounds, offset, snap, reducer (`npm test`)

### 3.3 `InteractiveCanvas.tsx` component (react-konva)
- [x] Dependencies: `konva`, `react-konva`
- [x] `Stage` fills the central area; separate `Layer`s for the grid, screens and guides
- [x] **Zoom/Pan:** mouse wheel zooms around the cursor; dragging empty space pans; an "infinite" field via a dynamic grid drawn for the visible area; `Fit to content` and `100%` buttons (middle-button panning not implemented)
- [x] **Screen on canvas** (`Group`): `Image` with the texture, border `Rect`, caption with name, resolution and `TL:x,y` (caption size compensates for zoom); dashed bounds rectangle with the total resolution
- [x] Texture: offscreen canvas from `drawPattern` (`lib/patternTexture.ts`); **downscaled copy for large screens** (up to 2048 px on the long side) for performance, LRU cache keyed by the drawing-relevant config fields
- [x] **Drag & drop:** mouse dragging; `onDragMove` calls the snapping and writes the snapped position into the store; pink guide lines while snapping; coordinates rounded to integer px
- [x] **Selection:** click selects (outline), click on empty space deselects; `Delete`/`Backspace` removes from the canvas; arrow keys move by 1 px (Shift: 10 px)
- [x] **Drag from the list:** HTML5 DnD from the sidebar onto the canvas container (`dataTransfer` carries `patternId`; drop position computed from the view offset/zoom, screen centered under the cursor and snapped); alternative: the `Add` button (places the screen to the right of the others)
- [x] Offset labels are recalculated in real time and shown in the screen caption

### 3.4 UI mode and state
- [x] `TopBar` with a mode switch: `Pattern Generator` / `Interactive Canvas`
- [x] Extend the store: `canvases: CanvasProject[]`, `activeCanvasId`, `selectedItemId` (one `projectReducer` + `ProjectProvider`, so deleting a pattern also removes it from all canvases). The UI `mode` is plain `useState` in `App` (project state lives above it, so switching modes loses nothing)
- [x] Actions: `addCanvas`, `removeCanvas` (the last one cannot be removed), `renameCanvas`, `addItem`, `moveItem`, `removeItem`, `selectCanvas`, `selectItem`
- [x] Lazy-load the mode (`React.lazy`) so Konva is not loaded until the tab is opened

### 3.5 Left panel of the "Interactive Canvas" mode (`CanvasSidebar.tsx`)
- [x] Canvas list: `+ New canvas`, select, delete
- [x] `Canvas name` field
- [x] Project pattern list: `Add` button and drag-and-drop; patterns already on the canvas are marked
- [x] Info block: `Total Resolution: W x H px`, screen count, offset of the selected screen (`TL:x,y`, read-only here; it is edited in the canvas caption, see 3.7)
- [x] The TL label is drawn in the top-left corner of every screen on the canvas (same look as in the exported image); there is no "apply offsets" step

### 3.6 Canvas image export
- [x] `Export canvas image (PNG)` button; file name `Grid-{canvasName}-{WxH}.png`
- [x] Render **not** via Konva `toDataURL` (it would use downscaled textures) but into a separate offscreen canvas of `Total Resolution` size: `drawPattern` for every screen shifted by `x - minX, y - minY` (native quality), see `lib/exportCanvas.ts`
- [x] Black background (optionally transparent via a checkbox)
- [x] Canvas size limit check with a clear message

### 3.7 Extended snapping and editable offsets
- [x] Snapping targets while dragging (and dropping from the list): the canvas origin `(0, 0)`, edges and centers of other screens, and **every panel division** of other screens (`getPanelLineTargets`; skipped while panels are closer than 16 screen px, otherwise free movement would be impossible)
- [x] Moving edges of the dragged screen (start/center/end) are compared with all target lines; the closest one within 8 screen px wins; pink guide lines show the active snap; hold `Alt` to disable snapping
- [x] Editable `TL:` offset fields (`OffsetInputs`): typing a valid number moves the screen immediately
- [x] Offset semantics: relative to the top-left of the canvas bounds (`getPositionForOffset`); the top-left-most screen therefore always shows `0` on that axis; shift the whole group by dragging or by editing another screen
- [x] Unit tests for origin snapping, panel divisions, merging targets and offset-to-position conversion
- [x] **Placement of the offset fields:** the caption above the top-left corner of the **selected** screen is an editable line `{name}, {W} x {H} px, TL: [x] , [y]`, in the same place where the static caption is shown for the other screens (the duplicate fields in the sidebar and in the generator form were removed)

### 3.8 Multi-selection with marquee and group move (planned)
Goal: select several screens on the interactive canvas with a marquee (rubber band) rectangle and move the whole selection together.

**Interaction design**
- Marquee: left-drag on empty canvas space draws a translucent selection rectangle; screens that **intersect** the rectangle become selected (a screen does not have to be fully inside). Releasing the mouse finishes the selection; a click on empty space without dragging clears the selection
- Panning must stay possible after the marquee takes over the left button on empty space: pan with the **middle mouse button** (confirmed by the maintainer), zoom stays on the mouse wheel; `Space + left drag` is an optional extra for devices without a middle button
- Modifiers: `Shift` or `Ctrl` + click on a screen toggles it in the selection; `Shift` + marquee adds to the current selection instead of replacing it; `Ctrl + A` selects all screens of the active canvas; `Esc` clears the selection
- Click on an unselected screen selects only it; dragging any selected screen moves the **whole selection** together, keeping relative positions; dragging an unselected screen selects it first (replacing the selection)
- Selected screens are outlined; the marquee rectangle and the group bounding box are drawn on the guides layer

**Group move and snapping**
- While dragging a group, snapping uses the **bounding rectangle of the whole selection** as the moving rect (its start/center/end per axis) against the same targets as for a single screen (canvas origin, edges/centers and panel divisions of the screens that are **not** selected); `Alt` still disables snapping; coordinates stay integers
- Keyboard: arrow keys move all selected screens by 1 px (`Shift`: 10 px), `Delete`/`Backspace` removes all selected screens from the canvas
- Dropping a screen from the sidebar list keeps working as before (adds one screen and selects it)

**State and data model**
- `selectedItemId: string | null` becomes `selectedItemIds: string[]` in `ProjectState`; selection is cleared when switching canvases and pruned when screens/patterns are removed
- New/changed actions: `canvas/setSelection` (replace), `canvas/toggleSelection`, `canvas/selectAll`, `canvas/moveItems` (apply one `dx, dy` delta to a list of item ids, rounded to integers), `canvas/removeItems`; `canvas/selectItem` is kept as a shortcut for a single id
- Pure helpers in `lib/canvasCalc.ts`: `getItemsInRect(itemRects, rect)` (marquee hit test, rectangle normalised for any drag direction) and `getSelectionBounds(rects)`

**UI**
- Editable `TL:` caption (`OffsetInputs`) stays for a **single** selected screen; with several selected screens the caption shows the count and the group's TL (position of the selection's top-left relative to the canvas bounds), and editing it moves the whole group
- Sidebar Info block: `Selected: N screens` (or the screen name for one), `Remove selected from canvas` removes all selected screens
- Hint line under the canvas mentions the marquee, `Shift`/`Ctrl` and the pan gesture

**Tests**
- [x] Unit tests: `getItemsInRect` (intersection, partial overlap, reversed drag direction, empty result), `getSelectionBounds`, reducer actions (toggle, select all, move items by delta with rounding, removal prunes the selection, switching canvas clears it)
- [ ] Manual check in the browser: marquee in all four drag directions, `Shift` add/toggle, group drag with snapping to origin/edges/panel divisions, arrow keys and `Delete` on a group, pan gesture still works, selection survives zoom/pan and mode switching

**Implementation checklist**
- [x] Data model and reducer changes (`selectedItemIds`, new actions) with tests
- [x] `getItemsInRect` / `getSelectionBounds` with tests
- [x] Marquee layer in `InteractiveCanvas.tsx` and a new pan gesture (middle mouse button; the optional `Space + drag` was not added)
- [x] Multi-select clicks and modifiers, `Ctrl + A`, `Esc`
- [x] Group drag with snapping by the selection bounds
- [x] Group keyboard move and delete
- [x] Caption and sidebar Info for multi-selection (group TL editing)
- [x] Update the hint text and this plan

### 3.9 Zoomable generator preview with removable panels (planned)
Goal: in the Pattern generator mode the preview can be zoomed and panned, and individual panels can be removed from the generated pattern (cut-outs, for example for L-shaped or stepped LED walls) with `Ctrl + click`.

**Preview zoom and pan** (`PatternCanvas.tsx`)
- [x] Mouse wheel zooms around the cursor, panning with the **middle mouse button** (same gesture as the interactive canvas); `Fit` and `100%` buttons and a zoom percentage readout; the default state is fit-to-area as today
- [x] The preview stays a real `<canvas>` drawn at the virtual geometry (`getPreviewPanelRes`); zoom is a CSS/transform scale of that canvas (pixelated rendering above 100%), no redraw while zooming
- [x] Zoom limits (for example 5%..800%), view reset when another screen is selected or when the panel grid size changes
- [x] The zoom state is not stored in the pattern (view-only), it is shared by a small hook reusable by the canvas mode if convenient

**Removing panels**
- [x] `Ctrl + click` on a panel toggles it: a present panel is removed, a removed panel is restored. Removed panels are drawn in the preview as a hatched/dark "hole" so they stay visible and clickable; hover highlights the panel under the cursor (outline plus its `row,col` number) while `Ctrl` is held, the cursor changes to indicate the action
- [x] Optional extras: `Ctrl + drag` over several panels toggles them in one gesture (paint mode), and a `Restore all panels` button in the form
- [x] Hit testing is a pure helper in `lib/calc.ts` or a new `lib/panels.ts`: `getPanelAtPoint(x, y, pattern)` returns `{row, col}` for a point in preview pixels (uses the preview geometry, takes the zoom/pan transform into account), with tests
- [x] Panel numbering is unchanged (the labels keep their `row,col` of the full grid, removed panels just disappear)

**Data model**
- [x] `PatternConfig.removedPanels: string[]` with keys `"row,col"` (1-based like the labels, for example `"3,5"`); default `[]`. Keys outside the grid are ignored and pruned when `cols`/`rows` shrink
- [x] Reducer action `pattern/togglePanel` (id, row, col) in `patternsReducer` (plus tests: toggle on/off, pruning on grid shrink, duplicate keys never appear); `createDefaultPattern` sets `[]`
- [x] The screen resolution, physical size and `Total Resolution` stay those of the full grid (the bounding box); removed panels do not shrink the screen

**Rendering and export**
- [x] `drawPattern` clears removed panels right after drawing the checkerboard, so they are **transparent** in the exported PNG (the diagonals, circles and screen name are still drawn over the whole screen); a short note about the transparency is shown in the form
- [x] Panel division snapping and the canvas mode keep working on the full bounding rect; the texture cache key in `patternTexture.ts` includes `removedPanels`, so canvas mode and canvas export show the holes too
- [x] The summary info shows `Active panels: N of M` when some panels are removed
- [ ] Persistence: `removedPanels` is part of the pattern, so it is saved by the Stage 4 project file (validation: array of strings in `row,col` form) and used by the Stage 5 PDF images
- [ ] Unit tests for `drawPattern`-independent logic (toggle, prune, hit test); manual check: zoom to a single panel, remove and restore panels, export PNG and confirm transparent holes at the right cells

### Stage 3 acceptance
- [x] Screens can be dragged with the mouse and from the list, and snap to neighbors' edges
- [x] Total Resolution and `TL:x,y` update while dragging
- [x] Zoom/Pan is smooth, `Fit to content` works
- [ ] The exported PNG is exactly `Total Resolution` and matches the layout on the canvas (to be verified by the maintainer)
- [x] Switching modes does not lose state
- [ ] Marquee selection and group move work as described in 3.8 (planned)
- [ ] The generator preview zooms/pans and panels can be removed with `Ctrl + click` as described in 3.9 (planned)

---

# Stage 4. Project import / export

### 4.1 File format (`*.pixelmap`, JSON text inside)
```ts
interface ProjectFile {
  app: 'pixelmap-studio';
  version: 1;
  name: string;
  patterns: PatternConfig[];
  canvases: CanvasProject[];
  activePatternId?: string;
  activeCanvasId?: string;
}
```
- [x] `version` field (`savedAt` is written too) and a `migrateProjectFile(raw)` function for the future; files from a newer version are rejected with a clear message

### 4.2 Functionality
Code: `types/project.ts`, `lib/projectFile.ts` (+ tests), `store/ProjectContext.ts`, `components/ProjectMenu.tsx` (buttons in the top bar).
- [x] **Project name:** a field in the top bar (`projectName` in the state, saved in the file as `name`, default `Untitled project`); Stage 5 reuses it as the default PDF project name
- [x] `Save project`: serialize, create a `Blob`, download `{projectName}.pixelmap` (own extension, the content is JSON text; characters unsafe for file names become `_`)
- [x] `Open project`: `<input type="file">` (accepts `.pixelmap`, old `.json` files still open) + drag-and-drop of a file anywhere into the window
- [x] Import dialog with two modes: `Replace project` (asks for a second confirmation) / `Add to current` (regenerates `id`s on conflicts and re-links `patternId` of canvas items)
- [x] **Validation without external libraries:** hand-written checks in `parseProjectFile`; numeric range checks, invalid fields (and unknown themes) fall back to defaults and are listed as warnings in the dialog, canvas items that point to missing screens are skipped, `removedPanels` is pruned; clear error messages in a dismissible banner
- [x] Project autosave to `localStorage` (debounced 500 ms) and restore on startup (an invalid saved project is ignored)

### Stage 4 acceptance
- [x] Export, then import yields an identical project (patterns, canvases, positions) - covered by a round-trip unit test
- [x] A broken or foreign JSON does not break the app and shows a clear error
- [x] `Add to current` mode does not create `id` conflicts - covered by a unit test
- [ ] Manual check by the maintainer: save a real file, open it in a fresh browser tab, drop it into the window

---

# Stage 5. Engineering PDF export (implemented, to be verified by the maintainer)

Code: `types/pdf.ts`, `services/` (`PdfGenerator.ts`, `pdfLayout.ts`, `deliverySpec.ts`, `pdfSettings.ts`), `lib/renderImages.ts`, `lib/imageFile.ts`, `components/PdfExportButton.tsx` (top bar) and the lazy-loaded `PdfExportModal.tsx`. pdfmake and its fonts form separate lazy chunks (about 970 KB and 850 KB), the initial bundle does not contain them. The footer copyright text is a built-in default (see 5.6).

Technical documentation for a project: pixel map drawings with a title block, screen specifications and an optional media server delivery specification page. Can be done independently of Stage 4; the PDF metadata is stored in the project file once Stage 4 exists.

### 5.1 Data structures (`src/types/pdf.ts`)
```ts
export interface PdfProjectMetadata {
  projectName: string;      // Project name, e.g. "Lexus Launch - Pixel Map"
  venue?: string;           // Venue, e.g. "Car Launch Event"
  drawnBy: string;          // Author of the drawing, e.g. "Aleksei Vlasov"
  date: string;             // Export/creation date
  version: string;          // Version, e.g. "1.2"
  companyName?: string;     // Company name
  companyLogoUrl?: string;  // URL or Base64 (data URL) of the company logo
}

export interface PdfExportOptions {
  // One screen, several screens or a separate canvas per page
  layoutMode: 'single_per_page' | 'multi_per_page' | 'canvas_per_page';
  screensPerPage?: number;       // Screens per page (e.g. 1, 2 or 4)
  selectedScreenIds: string[];   // Ids of the selected screens
  selectedCanvasIds: string[];   // Ids of the selected canvases
  includeDeliverySpec: boolean;  // Add the media server specification page (Disguise/Notch/HAP)
  paperSize: 'A4' | 'A3';        // Landscape page size
  customFrameDataUrl?: string;   // Optional user-uploaded frame (page border / title block) as a data URL
  deliverySpec?: DeliverySpec;   // Editable content of the last page, used when includeDeliverySpec is on
  metadata: PdfProjectMetadata;  // Metadata for the title block
}

// Editable content of the "File Delivery Specification" page
export interface DeliverySpecField {
  id: string;
  label: string;                 // e.g. "Media Server", "Codec"
  value: string;                 // e.g. "Disguise", "HAP"
  url?: string;                  // Optional download link (rendered under the value)
  enabled: boolean;              // Only enabled fields go into the PDF
}

export interface DeliverySpec {
  fields: DeliverySpecField[];   // Ordered list, the user can add, remove, reorder and toggle fields
  namingStructure: string;       // e.g. '"delivery"_"videoTitle"_"screenName"_version".mov'
  namingExample: string;         // e.g. "101_Intro_ScreenName_v001.mov"
  commentsEnabled: boolean;
  comments: string;              // Free multi-line text
}
```
- [x] Add the types and a `createDefaultPdfMetadata()` helper (date = today, version `1.0`, empty names)
- [x] The metadata, layout, paper size, logo, frame and delivery spec are remembered between exports in `localStorage` (`services/pdfSettings.ts`); the project name defaults to the project name of the open project and the date to today. Saving them inside the project file is not done yet

### 5.2 PDF generation service (`src/services/PdfGenerator.ts`)
Library: **pdfmake** (vector text, tables, page footer callbacks with page numbers); `jspdf + html2canvas` is the fallback if pdfmake does not fit. The library and its fonts are **lazy-loaded** (dynamic import on the first export) so they never enter the initial bundle.

**Page layout and title block**
- [x] Landscape page, **A4 or A3 selectable by the user** (`paperSize`); all geometry (margins, image area, footer height, font sizes) scales from the page size, large project title at the top (e.g. "Lexus Launch - Pixel Map")
- [x] Footer (engineering title block) on every page: `Project Name`, `Description`, `Date`, `Drawn By`, company logo, copyright and proprietary rights notice
- [x] **Custom frame:** the user can upload their own frame (page border / title block template, PNG or JPEG) that is drawn on every page instead of the built-in one; the content area is kept inside the frame margins (see 5.6 for the open detail)
- [x] Page numbers in the form `Page X of Y` (printed as `X of Y` under the `Page` label)

**Content layouts**
- [x] `single_per_page`: the test pattern image in the center of the page, under it a summary table with `Name`, `Size (mm / m)`, `Panel Size`, `Panel Resolution`, `Panel Configuration` (cols x rows), `Screen Resolution`
- [x] `multi_per_page` (2, 3 or 4 screens; 2 and 3 are stacked with the parameters to the right of each image, 4 is a 2 x 2 grid with the parameters below): patterns arranged horizontally or vertically (grid chosen by `screensPerPage`), each with its own parameters block
- [x] `canvas_per_page`: the composed image of the interactive canvas (several screens), under it the parameters of every screen on that canvas and the total resolution (e.g. `Total Resolution: 2520 x 672 px`)

**Images**
- [x] Pattern images are drawn by the same `drawPattern`, directly at print size (`lib/renderImages.ts`, long side 2500 px on A4 and 3500 px on A3, no native-size canvas); the canvas image shares `drawCanvasLayout` with the PNG export. Pattern images come from the same offscreen rendering as the PNG export, **downscaled** to a sensible size for print (long side up to about 2500 px) so the PDF stays small; canvas images reuse the canvas export renderer (`lib/exportCanvas.ts`, refactored to return a canvas)
- [x] The TL labels appear only on canvas images (see Decision 6)
- [x] Size limits and a progress indicator for many screens; rendering is sequential so the UI stays responsive

**File name**
- [x] `PixelMap-{projectName}-v{version}.pdf` (characters unsafe for file names replaced with `_`)

### 5.3 Delivery specification page ("File Delivery Specification")
Added as a separate final page when `includeDeliverySpec` is on:
The page is a list of **user-editable fields**, a naming block and a comments block. The defaults come from `src/services/deliverySpec.ts` (`createDefaultDeliverySpec()`), everything can be changed in the export modal and is remembered between exports (and saved with the project in Stage 4).

Default content (provided by the maintainer):
```
Media Server: Disguise
Format: Quicktime
Codec: HAP
Download Link: https://github.com/disguise-one/hap-encoder-adobe-cc/releases
Codec: Notch LC
Download Link: https://notchlc.notch.one/#download
Quality: 100%
Pixel aspect ratio: Square Pixels (1:1)
FPS: 25
Audio File format: WAV
Sample Rate: 44100 Hz
Still Frame Format: PNG
Naming Structure: "delivery"_"videoTitle"_"screenName"_version".mov
Example: 101_Intro_ScreenName_v001.mov
Comments: Media servers rely on file names to understand and manage updates on the content.
Please make sure the file name is consistent and use the version tag at the end of the file.
Example: 101_Intro_ScreenName_v002.mov
```
- [x] Each default line becomes a `DeliverySpecField` (`Media Server`, `Format`, `Codec` + its `Download Link`, `Quality`, `Pixel aspect ratio`, `FPS`, `Audio File format`, `Sample Rate`, `Still Frame Format`); the `Codec` entries keep their link in `url`
- [x] **Editable by the user:** the value of every field (for example the media server name, the FPS), the label, the codec list (**add a codec** = add a `Codec` field with its own download link, remove a codec), the naming structure and example, the free-text comments
- [x] **Choose what goes onto the last page:** every field, the naming block and the comments block has an on/off checkbox (`enabled`, `commentsEnabled`); disabled items are skipped, and the page is not added at all when `includeDeliverySpec` is off
- [x] Reset button: restore the default content
- [x] Links are rendered as clickable hyperlinks in the PDF (pdfmake `link`)
- [x] The page title is `File Delivery Specification`; it is always the last page, its footer and `Page X of Y` match the other pages

### 5.4 Export UI (`src/components/PdfExportModal.tsx`)
Modal "Export to PDF", opened from a button in the top bar (available in both modes):
- [x] **Content selection:** two lists shown together, checkboxes for screens and checkboxes for interactive canvases (each with Select all / none); screens and canvases can be exported in one document
- [x] **Page layout switch** for the screens: `1 / 2 / 3 / 4 screens per page` (`screensPerPage` for the multi layout); every selected canvas always gets a page of its own. Page order: screens, then canvases, then the delivery specification (`canvas_per_page` was removed as a layout mode)
- [x] **Project metadata form:** `Project Name`, `Venue`, `Drawn By`, `Version`, `Company Name`, date (defaults to today)
- [x] **Paper size:** `A4` / `A3` switch (landscape)
- [x] **Company logo:** upload **as a file only** (no URL input), converted to a Base64 data URL (PNG/JPEG only, size limit about 1 MB, preview of the logo in the form, remove button)
- [x] **Custom frame:** optional file upload (plus an inner margin in mm that keeps the content inside the frame) (PNG/JPEG, same limits as the logo), preview and remove button; without it the built-in frame is used
- [x] Checkbox `Add the file delivery specification page (Delivery Spec)`; when on, an editable section appears (collapsible): list of fields (label, value, optional link, enabled checkbox, remove button), `Add field` and `Add codec` buttons, naming structure and example inputs, comments textarea with its checkbox, `Reset to defaults`
- [x] **Actions:** `Preview PDF` (renders into an object URL shown in an embedded viewer inside the modal) and `Download PDF` (calls the generator and saves the `.pdf` file)
- [x] Validation: at least one screen or canvas selected, required fields (`Project Name`, `Drawn By`, `Version`) filled, clear error messages; the modal is accessible (focus trap, `Esc` closes, labels for all fields)
- [x] All UI text in English, plain punctuation

### 5.5 Tests and acceptance
- [x] Unit tests for pure helpers: layout calculation (how many pages for N screens and `screensPerPage`), the specification table rows for a pattern, the PDF file name, metadata defaults, default delivery spec content and filtering of disabled fields, page size dimensions for A4/A3
- [ ] Manual check: PDFs for all three layout modes (open in a PDF viewer, check page numbers `Page X of Y`, footer on every page, logo, table values match the sidebar summary), PDF with and without the delivery spec page, a large screen (for example 7680 x 2420) does not freeze the UI
- [ ] Acceptance: the exported PDF contains exactly the selected screens/canvases, the numbers in the tables match the app (name, size in mm and m, panel size, panel resolution, configuration, total resolution), and the file opens without warnings

### 5.6 Open questions for the maintainer
Answered by the maintainer:
- Paper size: A4 and A3 (landscape), selectable - done in 5.2 / 5.4
- Frame: the user must be able to upload their own frame - added to 5.2 / 5.4
- Logo: uploaded as a file only (no URL) - 5.4; `companyLogoUrl` always holds a data URL
- Delivery spec: default text and codec links received (5.3); the fields, the codec list and the comments are editable, with per-item choice of what goes onto the last page

Still open:
- What exactly the "custom frame" is: a full-page background/border image (content placed inside fixed margins that the user sets or that we assume) or only a replacement for the footer title block. The plan assumes a full-page image drawn behind the content, with adjustable inner margins (mm) in the modal
- Exact footer wording: description text, copyright holder and the proprietary rights notice (the built-in frame only)

---

## 6. Work order and dependencies

| Stage | Content | New dependencies |
|---|---|---|
| 1 | Pattern manager, Canvas generator, PNG | `lucide-react`, Tailwind |
| 2 | Extra colors, multi-file export | none |
| 3 | Interactive canvas | `konva`, `react-konva`, `vitest` (dev) |
| 3.8 | Marquee multi-selection and group move | none |
| 3.9 | Zoomable generator preview, removable panels | none |
| 4 | Project import/export | none |
| 5 | Engineering PDF export | `pdfmake` (lazy-loaded) |

Each stage ends with a working application that passes its acceptance checklist.

## 7. Future ideas (out of plan)
- Additional pattern types (gradients, color bars, pixel grid)
- Canvas export sliced per screen
- Undo/Redo for canvas actions
