// Signal and power wiring of LED screens. Only what the user decides is stored: loads, ports of
// automatic chains, limits, totals and warnings are computed in lib/cabling. Plain JSON, `null` not `undefined`.

/** "row,col", 1-based, counted in front view: the same numbers as the panel labels on the test pattern. */
export type PanelKey = string;

/** The two wirings of a screen: signal and mains. */
export type CablingMode = 'data' | 'power';
export type ControllerFamily = 'novastar-legacy' | 'novastar-mx' | 'brompton' | 'custom';
export type BitDepth = 8 | 10 | 12;

/** One controller model per project, with as many units of it as the screens need. */
export interface ControllerSetup {
  family: ControllerFamily | null; // null until the user chooses one
  device: string | null;           // Built-in device of the family; null is the family's default device
  frameRate: number;               // Hz
  bitDepth: BitDepth;
  lowLatency: boolean;
  backup: boolean;                 // Every chain also gets a port at its far end
  portPx: number | null;           // The user's own limit of a port: required for custom, else replaces the preset
  custom: {
    ports: number;                 // Physical output ports of one unit
    totalPx: number | null;        // Pixels of one unit, null for no limit
    countsRectangle: boolean;      // A port's load is the rectangle around its chain, empty places included
  };
  units: number;                   // Units in the project, at least 1; letters A, B, ... from two on
}

export type RouteDirection = 'columns' | 'rows';
export type RoutePattern = 'snake' | 'same';
export type StartCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

export interface RouteSettings {
  direction: RouteDirection;
  pattern: RoutePattern;
  corner: StartCorner; // In front view
  keepWhole: boolean;  // A column (or row) is not shared between chains; off fills every chain to its limit
}

export interface PortRef {
  unit: number; // 1-based
  port: number; // Physical number of the main port, 1-based
}

export interface DataChain {
  panels: PanelKey[];   // In cable order, the first one is fed by the main port
  port: PortRef | null; // null is assigned automatically
}

export interface PowerChain {
  panels: PanelKey[];     // In cable order, the first one takes the mains lead
  circuit: number | null; // Number kept through edits (C1, C2, ...); null takes the lowest free one
  phase: number | null;   // 0 to 2, chosen by hand; null is balanced automatically
}

export interface DataRouting {
  settings: RouteSettings;
  startUnit: number | null; // Unit the screen starts on, null for automatic
  edited: boolean;          // Changed by hand: `chains` holds the plan. Off: chains are computed and this is empty
  chains: DataChain[];
}

export interface PowerRouting {
  settings: RouteSettings;
  edited: boolean;
  chains: PowerChain[];
}

/** Power data of one panel, copied into the project so an old project keeps its numbers. */
export interface PanelPower {
  preset: string;               // Name of the preset the values came from, printed; empty for new values
  maxW: number | null;          // Without it there is no result
  avgW: number | null;
  weightKg: number | null;
  connectorA: number;           // Rating of the panel's mains connector
  powerFactor: number;
  makerChain230: number | null; // Maker's panels per chain at 220 to 240 V
  makerChain120: number | null; // Maker's panels per chain at 100 to 127 V
  source: string;               // Free text, printed
}

/** A preset of the user, kept outside the project. */
export interface PanelPowerPreset {
  id: string;
  name: string;
  power: Omit<PanelPower, 'preset'>;
}

export interface SupplySetup {
  voltage: number;     // Voltage of a circuit
  phases: 1 | 3;
  breakerA: number;
  cableA: number;
  loadPercent: number; // Share of the lowest rating a circuit may draw
}

export interface ScreenCabling {
  data: DataRouting | null;   // null: not routed
  power: PowerRouting | null; // null: not routed
  panelPower: PanelPower;
  useMakerFigure: boolean;    // Take the maker's panels per chain although the calculation allows fewer
}

/** What the settings of the app give the cabling of a new project. */
export interface CablingDefaults {
  family: ControllerFamily | null;
  device: string | null;
  backup: boolean;
  supply: SupplySetup;
}

export interface CablingSetup {
  controller: ControllerSetup;
  supply: SupplySetup;
  screens: Record<string, ScreenCabling>; // By pattern id
}
