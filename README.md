<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="PixelMap Studio" width="440">
  </picture>
</h1>

<p align="center">
  Test patterns, pixel maps and drawings for LED walls and projection surfaces.
</p>

<p align="center">
  <a href="https://github.com/zap-syr/pixel-map-studio/releases/latest">Releases</a> |
  <a href="CHANGELOG.md">Changelog</a> |
  <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <img src="docs/images/led-screen.webp" width="100%" alt="PixelMap Studio showing the test pattern of an LED screen of 16 x 9 panels with numbered panels, color bars and cut-out corners, with the screen list and panel settings on the left">
</p>

PixelMap Studio is made for video engineers, LED and projection technicians and media server operators. Describe the screens and surfaces of a show, and get the pictures to put on them, the pixel layout for the media server and a drawing set to hand to the client or the crew.

- **LED walls:** test patterns built from panels, at the exact resolution of the wall
- **Canvas:** several screens arranged into one pixel map, with the position of each
- **Projection:** surfaces in meters, blended projectors, one test image per projector
- **Output:** PNG at native resolution and PDF drawings, all kept in one project file

## LED screens

A screen is described the way it is built: panel size, pixel pitch (the distance between LED centers, which sets the resolution of a panel) and the number of panels across and down. The program works out the resolution and the size in meters.

- Panel sizes of 500 x 500, 500 x 1000 and 1000 x 500 mm and pixel pitches from P0.93 to P5.9 as presets, or your own values
- Panel numbers (row, column), diagonals, corner and center circles, screen name, color bars with gray steps and black and white levels, and a logo, each switched on or off per screen
- Ten color themes
- Panels removed with `Ctrl+click` for arches, steps and openings; they are transparent in the exported picture
- Screens sorted into groups; elements switched and pictures exported for several screens at once

<p align="center">
  <img src="docs/images/exported-pattern.png" width="720" alt="Exported test pattern of 2304 x 1536 pixels named BACK WALL in magenta, with stepped top corners and a doorway made of removed panels">
</p>
<p align="center"><sub>An exported pattern at its own resolution, 2304 x 1536 px. The removed panels are transparent.</sub></p>

## Canvas: the pixel map

The canvas is the picture the media server or processor sends out: every screen placed where it sits in that signal.

- Drag screens in; they snap to the origin, to each other and to panel lines
- Type the position of a screen, or nudge it pixel by pixel
- The position of the top left corner (`TL:x,y`) is written on each screen and the total resolution is shown below the layout
- Several canvases per project, each exported as one PNG with a black or transparent background

<p align="center">
  <img src="docs/images/canvas.webp" width="100%" alt="Canvas view with a header, two side screens, a main screen and a small DJ booth screen arranged into one layout of 5376 x 3456 pixels">
</p>
<p align="center"><sub>Five screens in one pixel map, with the position of each and the total resolution.</sub></p>

## Projection

A surface is entered in meters. Its resolution is fitted to a width, a height, a number of pixels per meter, or to a grid of identical projectors.

- A metric test pattern: checkerboard, grid lines, meter scale, center cross, surface name and size
- Up to 8 projectors across and 4 down, in WUXGA, Full HD, WQXGA, 4K UHD or a custom resolution
- **Overlap**, the strip that two neighboring projectors both light, calculated from the surface or set by hand
- **Blend ramps**, the fade across that strip so that it is not twice as bright, with a choice of curve and gamma
- **Throw ratio** (distance to the wall divided by image width, as listed for a lens): enter it to get the distance, or enter the distance to get the ratio you need

<p align="center">
  <img src="docs/images/projection-surface.webp" width="100%" alt="Projection surface of 24 x 6.5 meters covered by three projectors in different colors, with meter scale, center cross and overlap zones of 3.6 meters">
</p>
<p align="center"><sub>A 24 x 6.5 m wall split between three projectors, with the width of each image and overlap.</sub></p>

<p align="center">
  <img src="docs/images/projectors.webp" width="100%" alt="Projectors view with the three projector images side by side, the blend curve chart and the throw ratio and distance fields">
</p>
<p align="center"><sub>What each projector gets: its own part of the picture with blend ramps, ready to export.</sub></p>

## PDF drawings

Turn the project into a drawing set on A4 or A3 landscape, with a live preview that matches the downloaded file.

- A cover page with the project title and pictures, or one full page picture
- Screen pages (1 to 4 screens per page) with resolution, size, panel count and panel data
- Canvas pages with the layout and the position of every screen
- Projection surface pages, with a table of projectors for a split surface
- Your own pages with your own pictures, such as masks or content templates
- A file delivery specification for content makers: media server, codecs, frame rate, file naming, comments and download links
- A title block on every sheet with project, client, venue, author, version, date, company logo and page number

<p align="center">
  <img src="docs/images/pdf-export.webp" width="100%" alt="PDF export dialog with the content list and page settings on the left and a preview of the cover page on the right">
</p>
<p align="center"><sub>Choose the content, fill in the title block and check the pages before downloading.</sub></p>

<p align="center">
  <img src="docs/images/pdf-page.webp" width="100%" alt="PDF sheet titled STAGE FRONT with the canvas layout, a table of screen positions and resolutions and a title block">
</p>
<p align="center"><sub>A canvas page of the PDF.</sub></p>

## Projects

A project holds the screens, canvases, surfaces, cover and custom pages in one `.pixelmap` file. The work is also saved automatically while you edit. Open a file with the button or drop it into the window, then replace the current project with it or add its content to the current one. Deleted screens, canvases and surfaces can be brought back with Undo right after the deletion.

There are no accounts, no analytics and no uploads: your projects and pictures stay on your computer.

## At a glance

| Item | Limit or option |
|---|---|
| PNG export | Native resolution, up to 16384 px per side (about 268 million pixels in total) |
| Projectors per surface | Up to 8 across x 4 down, all identical |
| Overlap | 0 to 50% of the projector image |
| PDF paper | A4 or A3, landscape |
| Custom PDF pages | Up to 200, with up to 4 pictures each |
| Own logo on patterns | PNG or JPEG |

## Keyboard and mouse

On macOS, use `Cmd` in place of `Ctrl`.

| Action | Input |
|---|---|
| Zoom at the cursor / pan | Mouse wheel / middle button drag |
| Zoom in, zoom out | `+`, `-` |
| Fit to window, actual size | `Shift+1`, `Shift+0` |
| Remove or restore a panel | `Ctrl+click` (drag for several) |
| Select screens on the canvas | Drag on empty space, `Shift+click`, `Ctrl+A` |
| Move selected screens | Arrow keys: 1 px, with `Shift`: 10 px |
| Move without snapping | `Alt` while dragging |
| Remove selected screens from the canvas | `Delete` |
| Rename in a list | Double-click or `F2` |
| Duplicate screens or surfaces in a list | `Ctrl+D` |
| Undo a deletion, while the notice is shown | `Ctrl+Z` |
| Open, save a project | `Ctrl+O`, `Ctrl+S` |

## Desktop versions

Desktop versions for Windows and macOS are published on the [Releases page](https://github.com/zap-syr/pixel-map-studio/releases/latest).

## License

[MIT](LICENSE)
