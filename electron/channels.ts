/** IPC channel names, shared by the main process and the preload. */
export const CHANNELS = {
  saveFile: 'pixelmap:save-file',
  beginBatch: 'pixelmap:begin-batch',
  writeBatchFile: 'pixelmap:write-batch-file',
  openProject: 'pixelmap:open-project',
  openDroppedProject: 'pixelmap:open-dropped-project',
  readProject: 'pixelmap:read-project',
  saveProject: 'pixelmap:save-project',
  takeExternalProject: 'pixelmap:take-external-project',
  externalProject: 'pixelmap:external-project',
  closeStep: 'pixelmap:close-step',
  closeStarted: 'pixelmap:close-started',
  closeReply: 'pixelmap:close-reply',
  closeWindow: 'pixelmap:close-window',
  command: 'pixelmap:command',
  flush: 'pixelmap:flush',
  flushed: 'pixelmap:flushed',
} as const;
