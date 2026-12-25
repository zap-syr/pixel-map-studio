import { createContext } from 'react';
import type { Split } from '../lib/outputMap/edit';
import type { AddOutputsRequest } from '../lib/outputMap/formats';
import type { MediaOutput, OutputMap } from '../types/outputMap';

export interface OutputsContextValue {
  maps: OutputMap[];
  /** Null while there is no map. */
  activeMap: OutputMap | null;
  /** Selected slices of the active map. */
  selectedSliceIds: string[];
  addMap: () => void;
  duplicateMap: (id: string) => void;
  /** `checked`: the map is ticked for export, so that an undo ticks it again. */
  removeMap: (id: string, checked: boolean) => void;
  renameMap: (id: string, name: string) => void;
  selectMap: (id: string) => void;
  addOutputs: (request: AddOutputsRequest) => void;
  updateOutput: (outputId: string, patch: Partial<Omit<MediaOutput, 'id' | 'slices'>>) => void;
  moveOutput: (outputId: string, step: -1 | 1) => void;
  removeOutput: (outputId: string) => void;
  /** What is not placed of the screen goes into the first free place. */
  addScreen: (patternId: string) => void;
  placeScreens: (outputId: string, entries: { patternId: string; x: number; y: number }[]) => void;
  removeScreen: (patternId: string) => void;
  autoPlace: () => void;
  moveSlice: (sliceId: string, outputId: string, x: number, y: number) => void;
  moveSlices: (sliceIds: string[], dx: number, dy: number) => void;
  setPosition: (sliceId: string, position: { x?: number; y?: number }) => void;
  rotate: (sliceIds: string[]) => void;
  removeSlices: (sliceIds: string[]) => void;
  split: (sliceId: string, split: Split) => void;
  acceptGrid: (patternId: string) => void;
  select: (sliceIds: string[]) => void;
  toggle: (sliceId: string) => void;
  selectAll: () => void;
}

export const OutputsContext = createContext<OutputsContextValue | null>(null);
