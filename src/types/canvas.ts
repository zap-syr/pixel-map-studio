/** A screen placed on an interactive canvas. */
export interface CanvasItem {
  id: string;          // Id of the instance on the canvas
  patternId: string;   // Reference to PatternConfig
  x: number;           // Top-left position, canvas px
  y: number;
}

export interface CanvasProject {
  id: string;
  name: string;
  items: CanvasItem[];
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
