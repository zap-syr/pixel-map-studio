# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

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
