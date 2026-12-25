// Output maps: how LED screens are cut and placed inside the outputs of a media server. JSON-serializable.

/** Clockwise degrees; only these, so a slice stays pixel for pixel. */
export type SliceRotation = 0 | 90 | 180 | 270;

export interface GridSize {
  cols: number;
  rows: number;
}

/** A block of whole panels of a screen; `col` and `row` are 1-based, like the panel labels. */
export interface PanelSpan extends GridSize {
  col: number;
  row: number;
}

/** A part of a screen placed in an output. Its pixel sizes come from the screen and are never stored. */
export interface OutputSlice extends PanelSpan {
  id: string;
  /** Reference to PatternConfig; one screen may have several slices. */
  patternId: string;
  /**
   * Top-left corner in output pixels, after rotation, of the slice as stored; a slice clipped by a shrunk grid
   * shows a part of that box. Integers, may lie outside the output.
   */
  x: number;
  y: number;
  rotation: SliceRotation;
  /** Grid of the screen when the slice was made, to tell that it changed since. */
  grid: GridSize;
}

/** One physical video output of the media server. */
export interface MediaOutput {
  id: string;
  name: string;
  width: number;
  height: number;
  refreshHz: number;
  /** Later slices lie on top of earlier ones. */
  slices: OutputSlice[];
}

export interface OutputMap {
  id: string;
  name: string;
  /** In the numbering order of the media server. */
  outputs: MediaOutput[];
}
