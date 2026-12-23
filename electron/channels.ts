/** IPC channel names, shared by the main process and the preload. */
export const CHANNELS = {
  saveFile: 'pixelmap:save-file',
  beginBatch: 'pixelmap:begin-batch',
  writeBatchFile: 'pixelmap:write-batch-file',
  flush: 'pixelmap:flush',
  flushed: 'pixelmap:flushed',
} as const;
