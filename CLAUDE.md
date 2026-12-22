# PixelMap Studio

Web app that generates procedural LED-screen test patterns on an HTML5 Canvas, exports them as PNG at native resolution, and composes several screens on an interactive canvas. An Electron desktop build (Windows, macOS) is planned.

## Agent docs and workflow

- `agent_docs/` (gitignored) is the knowledge base: `PLAN.md` (development plan, decisions, stage checklists - read it before starting a task and keep it up to date: tick checklists, record new decisions), `design-research.md`, `design-audit.md`, `frontend-design-guide.md`, `react-best-practices.md`, `electron-packaging-guide.md`, `agent-orchestration.md`.
- `mockup/index.html` is the approved single-file interactive mockup for Stage 6 (and the Projection draft for Stage 7). It is a visual reference only: implement in `src/`, do not develop the mockup further. Serve it with `npx vite mockup --port 5174 --host` (without `--host` Vite binds only to `::1` and the browser extension cannot reach it).
- The main agent is the orchestrator: plans, delegates to subagents (usually `sonnet`, effort chosen by task complexity), verifies, updates `agent_docs/PLAN.md` and reports. Subagents get a complete brief (files, rules from this file, acceptance criteria); two subagents never edit the same file at once.
- Pipeline for every work package:
  1. **Coder** subagents work in separate git worktrees, each on its own branch (`feat/...`, `fix/...`). Worktrees do not contain the gitignored `agent_docs/` and `mockup/`: pass their absolute paths in the main checkout.
  2. **Tester** subagent after each coder: reviews the diff for bugs and rule violations, runs `tsc`, lint, tests and build, exercises the app in the browser with unusual user behavior (odd input, fast repeated actions, undo of half-done gestures, extreme sizes, empty states, keyboard only) and reports findings. Findings go back to the coder; repeat until clean.
  3. **Merge** verified branches into `main`, then rerun the checks on `main`.
  4. **Designer** subagent checks UI quality: it ran the mockup audit (`agent_docs/design-audit.md`); next run is the final review of the implemented UI in `src/` at the end of Stage 6. `agent_docs/agent-orchestration.md` was written for Gemini model tiers; where it differs on commits, the commit rule below wins.
     **Constancy of elements is a mandatory check:** an element that exists in several views or states (export button, zoom toolbar, status bar, section headers, list rows) keeps the same position and size when switching Screens / Canvas, selecting, exporting or showing a message. The designer measures every such element with `getBoundingClientRect` in each view, both densities, normal and short windows, and reports any difference, even 1 px, as a must-fix defect. The brief of every designer run must include this rule.

## Stack

React 19, Vite, TypeScript (strict, `noUncheckedIndexedAccess`), Tailwind CSS 4 (dark UI), lucide-react, konva + react-konva (interactive canvas, lazy-loaded), vitest, oxlint. No state library: `useReducer` plus React contexts.

## Commands

- `npm run dev` - dev server (port 5173)
- `npm test` - vitest (unit tests of pure logic and reducers)
- `npm run lint` - oxlint
- `npm run build` - `tsc -b` and the production build

Before finishing a task run `npx tsc -b`, `npm run lint`, `npm test` (and `npm run build` for larger changes). One existing oxlint warning in `PatternCanvas.tsx` (`previewPattern` in the effect deps) is intentional.

## Project rules

- **Language:** chat with the user in Russian. Everything in the project is English: UI text, code, comments, exception messages, `agent_docs/`, docs.
- **Punctuation:** plain ASCII. A hyphen instead of a long dash, commas (or `|` or `/`) instead of the middle dot between values, no typographic ellipsis or curly quotes.
- **File edits:** use the Edit and Write tools only. Do not change files with shell scripts (python, sed, heredocs). The shell is for running commands (build, git, dev server).
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`). No signature and no `Co-Authored-By` lines. **Never commit right after a change:** the user tests the implementation first and either confirms or sends remarks to fix. Commit only after an explicit go-ahead. Exception approved by the owner for the subagent pipeline: coders commit on their own feature branches, and the orchestrator merges a branch into `main` once the tester reports it clean. Push only when the user asks.
- **Browser:** never download or save files from the browser without the user's permission. Do not click export buttons; the user verifies exported files (PNG, project, PDF) themselves.
- **Comments:** short, explain why, match the density of the surrounding code.

## Domain model

- `PatternConfig` (`types/pattern.ts`): screen name, `cols x rows` panels, panel resolution in px, physical panel size in mm, color theme, `removedPanels` (keys `"row,col"`, 1-based, like the labels).
- Final resolution = `cols * panelResX` by `rows * panelResY`; exported PNGs are always pixel-exact. Physical screen size = panel size * count.
- The generator preview draws a "virtual" geometry (`getPreviewPanelRes`) so only the cells follow the panel proportions in mm; circles and texts are never distorted.
- Removed panels are transparent in output; the preview marks them with a hatched hole. Resolution and size stay those of the full grid.
- Canvases (`types/canvas.ts`): items reference patterns by id, each pattern at most once per canvas. TL offset is the position relative to the top-left of the canvas bounds and is computed, never stored.
- Project file (`types/project.ts`, `lib/projectFile.ts`): `{name}.pixelmap`, JSON text with `app`, `version`, `name`, `patterns`, `canvases`. Hand-written validation, invalid fields fall back to defaults with warnings. Autosave to `localStorage`.

## Structure

- `src/lib/` - pure logic, covered by tests: `calc`, `canvasCalc` (bounds, snapping, marquee hit test, position offsets), `canvasColors` (Konva colors read from the `--canvas-*` tokens), `canvasLibrary` (rows of the Canvas screens library), `copyName` (names of duplicated screens and canvases), `listScroll` (scrolls a row into view inside its list only), `panels`, `drawPattern` (layered drawing), `patternTexture` (cached textures, key must include every field that affects drawing), `exportPng`, `exportCanvas`, `renderImages` (print-size images for the PDF), `imageFile` (logo and frame uploads), `projectFile`, `themes`, `defaults`, `dnd`, `presets` (panel size and pixel pitch), `patternGeometry` (corner circles, center stack, color bars, logo box), `logoImage` (decoded custom logo cache), `screenGroups` (group and order operations), `screenReorder` (Alt+Arrow one-row moves), `screenLabels` (status bar metrics, Settings note), `numberInput` (number field validation and clamping), `viewZoom` and `zoomShortcuts` (zoom math and keys), `domFocus` (`isTextInput`), `density`, `shortcuts`, `domains`.
- `src/services/` - PDF export: `PdfGenerator` (pdfmake document), `pdfLayout`, `deliverySpec`, `pdfSettings` (`localStorage`).
- `src/store/` - `projectReducer` (canvas and project actions, delegates pattern actions to `patternsReducer`), contexts `PatternsContext`, `CanvasesContext`, `ProjectContext`, all provided by `ProjectProvider`; hooks `usePatterns`, `useCanvases`, `useProject`; `canvasExportStore` (module-level state of canvas PNG exports, survives the sidebar unmounting).
- `src/components/` - UI. Generator: `Sidebar`, `PatternList`, `PatternForm`, `PatternCanvas` (zoom, pan, Ctrl+click panel removal). Canvas view (lazy): `CanvasSidebar` (sections in `components/canvas/`: canvases list with batch export and project screens library scroll, Selection with Position fields and the footer are pinned below), `InteractiveCanvas` (react-konva; marquee selection, group move, snapping; Konva colors come from `--canvas-*` tokens via `useCanvasColors`). `SidebarFrame` holds the pinned Screens | Canvas switch above both sidebars. `ListSection` (header, Select all row, fixed-height list) is shared by the Screens and Canvases lists, so both sit at identical positions. `ExportFooter` (primary export at the very bottom, messages float above it) is shared by both sidebars for the same reason. Top bar: `TopBar` (domain switcher from `lib/domains.ts`), `ProjectNameField`, `ProjectMenu` (Open/Save, Ctrl+O/S, import dialog), `PdfExportButton` (opens the lazy `PdfExportModal`), `SettingsMenu` (density). Shared fields: `NumberField`, `TextField`.
- `src/components/ui/` - shared controls built on the design tokens in `src/index.css`: `Select`, `SegmentedControl`, `Tooltip`, `Button`, `IconButton`, `Switch`, `Checkbox`, `Menu`, `ListRow`, `FloatingLayer` (portal positioning with flip/shift). Use them instead of native selects or ad hoc controls; all UI uses the token classes; Tailwind's default palette colors (gray, sky, red and so on) are not used.
- `src/components/viewport/` - shared by both views: `ViewportStatusBar` (one-line metrics and notices, the only place for the resolution summary), `ZoomToolbar` (floating zoom pill), `ShortcutsPopover` ("?" gestures list, rows in `shortcutRows`). Both views keep their status bar inside `PatternCanvas` / `InteractiveCanvas`.
- `src/hooks/` (`useZoomShortcuts`: Shift+1, Shift+0, + and -; `useCanvasLayout`: bounds, resolution and selection geometry of the active canvas; `useCanvasColors`: Konva colors from the tokens), `src/types/`.

## Conventions

- Keep drawing and calculation logic in `lib/` as pure functions with unit tests; components stay thin.
- State changes go through reducer actions; add a reducer test for every new action.
- When a new field changes how a pattern is drawn, update `patternTexture` cache key, the project file validation and the tests.
- Mouse gestures: wheel zooms, middle button pans (both the preview and the interactive canvas), left drag on empty canvas space draws the marquee, `Alt` disables snapping, `Ctrl+click` removes or restores a panel in the generator preview.
- Heavy optional dependencies (konva, pdfmake and its fonts) must be lazy-loaded so they stay out of the initial bundle.

## Status

Stages 1-5 and sections 3.8, 3.9 are implemented. Stage 5 (engineering PDF export): `services/PdfGenerator.ts` builds the pdfmake document, pdfmake is lazy-loaded, the dialog is `components/PdfExportModal.tsx`, settings are remembered in `localStorage`. Open items for the maintainer (manual checks, footer wording) are listed in `agent_docs/PLAN.md`.

Stage 6 (studio UI redesign and LED Wall enhancements, from `mockup/index.html` and `agent_docs/design-audit.md`) is implemented; the maintainer's manual check is open.

Next: Undo for deleting screens and canvases (see `agent_docs/PLAN.md`), then Stage 7 (Projection), which is in mockup/design discovery only.
