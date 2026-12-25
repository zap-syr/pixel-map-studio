# ScreenMap Studio

Web app that generates procedural LED-screen test patterns on an HTML5 Canvas, exports them as PNG at native resolution, and composes several screens on an interactive canvas. An Electron desktop build (Windows, macOS) is planned.

This file holds only what rarely changes: rules, workflow, domain model, conventions. Progress is not recorded here: the current state is in `agent_docs/HANDOVER.md`, stages, decisions and checklists are in `agent_docs/PLAN.md`.

## Agent docs and workflow

- `agent_docs/` (gitignored) is the knowledge base: `HANDOVER.md` (current state and next steps, read it first in a new session), `PLAN.md` (development plan, decisions, stage checklists - read it before starting a task and keep it up to date: tick checklists, record new decisions), `design-research.md`, `design-audit.md`, `frontend-design-guide.md`, `react-best-practices.md`, `electron-packaging-guide.md`, `agent-orchestration.md`.
- `mockup/index.html` is the approved single-file interactive mockup for Stage 6 (and the Projection draft for Stage 7). It is a visual reference only: implement in `src/`, do not develop the mockup further. Serve it with `npx vite mockup --port 5174 --host` (without `--host` Vite binds only to `::1` and the browser extension cannot reach it).
- The main agent is the orchestrator: plans, delegates to subagents (usually `sonnet`, effort chosen by task complexity), verifies, updates `agent_docs/PLAN.md` and reports. Subagents get a complete brief (files, rules from this file, acceptance criteria); two subagents never edit the same file at once.
- Pipeline for every work package:
  1. **Coder** subagents work in separate git worktrees, each on its own branch (`feat/...`, `fix/...`). Worktrees do not contain the gitignored `agent_docs/` and `mockup/`: pass their absolute paths in the main checkout.
  2. **Tester** subagent after each coder: reviews the diff for bugs and rule violations, runs `tsc`, lint, tests and build, exercises the app in the browser with unusual user behavior (odd input, fast repeated actions, undo of half-done gestures, extreme sizes, empty states, keyboard only) and reports findings. Findings go back to the coder; repeat until clean.
  3. **Merge** verified branches into `main`, then rerun the checks on `main`.
  4. **Designer** subagent reviews every larger UI change in `src/`. `agent_docs/agent-orchestration.md` was written for Gemini model tiers; where it differs on commits, the commit rule below wins.
     **Constancy of elements is a mandatory check:** an element that exists in several views or states (export button, zoom toolbar, status bar, section headers, list rows) keeps the same position and size when switching Screens / Canvas, selecting, exporting or showing a message. The designer measures every such element with `getBoundingClientRect` in each view, both densities, normal and short windows, and reports any difference, even 1 px, as a must-fix defect. The brief of every designer run must include this rule.

## Stack

React 19, Vite, TypeScript (strict, `noUncheckedIndexedAccess`), Tailwind CSS 4 (dark UI), lucide-react, konva + react-konva (interactive canvas), pdfmake (PDF export), pdfjs-dist (PDF preview), vitest, oxlint. No state library: `useReducer` plus React contexts.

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
- Project file (`types/project.ts`, `lib/projectFile.ts`): `{name}.smstudio`, JSON text with `app`, `version`, `name`, `patterns`, `canvases`. Files of the former name (`.pixelmap`, app id `pixelmap-studio`) are read, never written. Hand-written validation, invalid fields fall back to defaults with warnings. Autosave to `localStorage`.

## Structure

Only the folders and what is not obvious from the code; do not list single files here.

- `src/lib/` - pure logic, covered by tests. `src/types/` - shared types.
- `src/services/` - PDF export: document definition, images, pdfmake in a web worker, pages of the live preview.
- `src/store/` - `projectReducer` delegates pattern actions to `patternsReducer`; the contexts are provided by `ProjectProvider`. UI state that must survive a Screens / Canvas switch lives in the UI providers or at module level, because the sidebars unmount.
- `src/components/` - Screens view and shared parts at the top level, Canvas view (lazy) in `canvas/`, both viewports' status bar and zoom toolbar in `viewport/`, shared controls in `ui/`.
- `ListSection` and `ExportFooter` are shared by both sidebars on purpose: this keeps lists, headers and the export button at identical positions. Do not fork them per view.

## Conventions

- Keep drawing and calculation logic in `lib/` as pure functions with unit tests; components stay thin.
- State changes go through reducer actions; add a reducer test for every new action.
- When a new field changes how a pattern is drawn, update `patternTexture` cache key, the project file validation and the tests.
- Use the controls from `components/ui/` instead of native selects, native `title` tooltips or ad hoc controls. All UI uses the design tokens from `src/index.css`; Tailwind's default palette colors (gray, sky, red and so on) are not used. Konva colors come from the `--canvas-*` tokens.
- One place per fact: do not show the same value twice in one view.
- Mouse gestures: wheel zooms, middle button pans (both the preview and the interactive canvas), left drag on empty canvas space draws the marquee, `Alt` disables snapping, `Ctrl+click` removes or restores a panel in the generator preview.
- Heavy optional dependencies (konva, pdfmake and its fonts, pdfjs-dist) must be lazy-loaded so they stay out of the initial bundle.
