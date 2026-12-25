# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [1.1.0] - 2026-12-25

Projects now work like documents: Save writes to the same file, and changes are
not lost without a question.

### Added
- Menus File, View and Help with keyboard shortcuts, on macOS in the system menu
  bar: New project, Open, Add from file, Save, Save as, Export PDF, zoom,
  density, full screen, release notes and the version of the program
- Save writes to the file the project was opened from or last saved to
- A dot at the project name while there are changes that are not in the file
- The question "Save changes?" before New and Open, and in the desktop versions
  before the window is closed
- Desktop versions: `.smstudio` files open with a double click
- A warning before a file is overwritten that has changed on the disk since it
  was opened
- Desktop versions: a menu with Cut, Copy, Paste and Select all on a right click
  in text fields

### Changed
- PixelMap Studio is now called ScreenMap Studio
- Project files are saved as `.smstudio`. Files with the former extension
  `.pixelmap` still open
- The desktop versions install as a new program. Before you remove PixelMap
  Studio 1.0.0, save open work to a project file and note your PDF export
  settings: they are not carried over
- The density setting moved from the gear button to the View menu
- Enter confirms the value of a field and leaves it
- The LED Wall / Projection switch stays in the center of the window at any
  width
- Open replaces the current project and Add from file adds to it; only a file
  dropped into the window still asks which of the two to do
- The Windows installer suggests installing for all users, in Program Files
- In a browser, a batch export says that the downloads have started instead of
  "Done"

### Fixed
- The window could not be dragged after scrolling in the PDF export dialog
- Panels and scroll bars flickered when switching between Screens and Canvas or
  LED Wall and Projection
- The cursor did not change while the canvas was dragged with the middle button
- The list of screens lost its scroll position when switching views
- On macOS, a gap stayed at the left of the top bar in full screen
- On Windows with a display scaling such as 125%, the window grew by a few
  pixels with every start
- In a browser, the last change could be lost when the page was closed or
  reloaded right after it
- In a browser, the page stayed blank when opened from another computer over
  plain http

## [1.0.0] - 2026-12-23

First release. PixelMap Studio makes test patterns, pixel maps and PDF drawings
for LED walls and projection surfaces, for video engineers, LED and projection
technicians and media server operators.

### Added

#### LED screens
- Screens built from panels: panel size and pixel pitch presets (P0.93 to
  P5.9) or your own values, columns and rows, with the resolution and the size
  in meters worked out for you
- Test pattern with panel numbers, diagonals, corner and center circles, screen
  name, color bars with gray steps, and a logo (the built-in one or your own
  PNG or JPEG), each switched on or off per screen
- Ten color themes
- Removable panels for arches, steps and openings, transparent in the export
- Screen groups, list reordering, and switching pattern elements for several
  screens at once

#### Canvas
- Several screens arranged into one pixel map, several canvases per project
- Snapping to the origin, to other screens and to panel lines, typed positions
  and nudging by 1 or 10 px
- Position of every screen (`TL:x,y`) and the total resolution

#### Projection
- Surfaces in meters, with the resolution fitted to a width, a height, pixels
  per meter or projectors
- Metric test pattern: checkerboard, grid lines, meter scale, center cross,
  name and size, with a choice of cell size and origin
- Up to 8 x 4 projectors with automatic or manual overlap and custom names
- Blend ramps with curve and gamma, throw ratio and distance to the wall

#### PNG export
- Pixel-exact pictures of screens, canvases, surfaces and single projectors,
  one by one or in a batch, up to 16384 px per side

#### PDF drawings
- A4 and A3 landscape drawing sets with a live preview and a title block with
  your company logo
- Cover, screen, canvas and projection surface pages, and custom pages with
  your own pictures
- File delivery specification page with codecs, file naming and download links

#### Projects
- `.pixelmap` project files, opened by button or drag and drop, replacing the
  current project or added to it
- Automatic saving while you work and Undo after a deletion

#### Desktop versions
- PixelMap Studio for Windows and macOS
