import { createExportStore } from './exportStore';

export { DONE_VISIBLE_MS, type ExportJob as CanvasExportJob, type ExportState as CanvasExportState } from './exportStore';

const store = createExportStore();

export const getCanvasExportState = store.getState;
export const useCanvasExportState = store.useState;
export const dismissCanvasExportError = store.dismissError;
export const runCanvasExport = store.run;
