# PixelMap Studio

Web app that generates procedural LED-screen test patterns on an HTML5 Canvas, exports them as PNG at native resolution, and composes several screens on an interactive canvas. The development plan, decisions and stage checklists live in `PLAN.md` - read it before starting a task and keep it up to date (tick checklists, record new decisions).

## Stack

React 19, Vite, TypeScript (strict, `noUncheckedIndexedAccess`), Tailwind CSS 4 (dark UI), lucide-react, konva + react-konva (interactive canvas, lazy-loaded), vitest, oxlint. No state library: `useReducer` plus React contexts.

## Commands

- `npm run dev` - dev server (port 5173)
- `npm test` - vitest (unit tests of pure logic and reducers)
- `npm run lint` - oxlint
- `npm run build` - `tsc -b` and the production build

Before finishing a task run `npx tsc -b`, `npm run lint`, `npm test` (and `npm run build` for larger changes). One existing oxlint warning in `PatternCanvas.tsx` (`previewPattern` in the effect deps) is intentional.

## Project rules

- **Language:** chat with the user in Russian. Everything in the project is English: UI text, code, comments, exception messages, `PLAN.md`, docs.
- **Punctuation:** plain ASCII. A hyphen instead of a long dash, commas (or `|` or `/`) instead of the middle dot between values, no typographic ellipsis or curly quotes.
- **File edits:** use the Edit and Write tools only. Do not change files with shell scripts (python, sed, heredocs). The shell is for running commands (build, git, dev server).
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`). No signature and no `Co-Authored-By` lines. **Never commit right after a change:** the user tests the implementation first and either confirms or sends remarks to fix. Commit only after an explicit go-ahead.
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

- `src/lib/` - pure logic, covered by tests: `calc`, `canvasCalc` (bounds, snapping, marquee hit test), `panels`, `drawPattern` (layered drawing), `patternTexture` (cached textures, key must include every field that affects drawing), `exportPng`, `exportCanvas`, `projectFile`, `themes`, `defaults`.
- `src/store/` - `projectReducer` (canvas and project actions, delegates pattern actions to `patternsReducer`), contexts `PatternsContext`, `CanvasesContext`, `ProjectContext`, all provided by `ProjectProvider`; hooks `usePatterns`, `useCanvases`, `useProject`.
- `src/components/` - UI. Generator: `Sidebar`, `PatternList`, `PatternForm`, `PatternCanvas` (zoom, pan, Ctrl+click panel removal). Canvas mode (lazy): `CanvasMode`, `CanvasSidebar`, `InteractiveCanvas` (react-konva; marquee selection, group move, snapping). Top bar: `TopBar`, `ProjectMenu`.
- `src/hooks/`, `src/types/`.

## Conventions

- Keep drawing and calculation logic in `lib/` as pure functions with unit tests; components stay thin.
- State changes go through reducer actions; add a reducer test for every new action.
- When a new field changes how a pattern is drawn, update `patternTexture` cache key, the project file validation and the tests.
- Mouse gestures: wheel zooms, middle button pans (both the preview and the interactive canvas), left drag on empty canvas space draws the marquee, `Alt` disables snapping, `Ctrl+click` removes or restores a panel in the generator preview.
- Heavy optional dependencies (konva, later pdfmake) must be lazy-loaded so they stay out of the initial bundle.

## Status

Stages 1-5 and sections 3.8, 3.9 are implemented. Stage 5 (engineering PDF export): `services/PdfGenerator.ts` builds the pdfmake document, pdfmake is lazy-loaded, the dialog is `components/PdfExportModal.tsx`, settings are remembered in `localStorage`. Open items for the maintainer (manual checks, footer wording) are listed in `PLAN.md`.
