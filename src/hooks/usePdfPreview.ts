import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTextEntry } from '../lib/domFocus';
import { createLatestRunner, isAbortError, type LatestRunner } from '../lib/latestRunner';
import { createPdfBuilder, type PdfBuildInput } from '../services/pdfBuilder';
import { pdfFileName, planPdfPages, validatePdfOptions } from '../services/pdfLayout';

/** Text is rebuilt after a pause in typing; a click is rebuilt almost at once. */
const TYPING_DELAY_MS = 300;
const CLICK_DELAY_MS = 80;

export interface PdfFile {
  blob: Blob;
  fileName: string;
  /** What still prevents the download (missing fields); the preview is built anyway. */
  problems: string[];
}

interface PdfPreviewState {
  /** Null when nothing is selected, or before the first build. */
  file: PdfFile | null;
  /** The input the file or the error belongs to. */
  settled: PdfBuildInput | null;
  error: string | null;
}

const hasNoContent = ({ options, patterns, canvases }: PdfBuildInput) =>
  planPdfPages({ ...options, includeDeliverySpec: false }, patterns, canvases).length === 0;

/** Builds the PDF again after every change of the input; only the latest input counts. */
export function usePdfPreview({ options, patterns, canvases }: PdfBuildInput) {
  const [state, setState] = useState<PdfPreviewState>({ file: null, settled: null, error: null });
  const runnerRef = useRef<LatestRunner<PdfBuildInput, PdfFile | null> | null>(null);
  const inputRef = useRef<PdfBuildInput | null>(null);
  const started = useRef(false);
  const input = useMemo(() => ({ options, patterns, canvases }), [options, patterns, canvases]);
  const empty = hasNoContent(input);

  useEffect(() => {
    const builder = createPdfBuilder();
    const runner = createLatestRunner<PdfBuildInput, PdfFile | null>({
      run: async (next, signal) => {
        if (hasNoContent(next)) return null;
        return {
          blob: await builder.build(next, signal),
          fileName: pdfFileName(next.options.metadata),
          problems: validatePdfOptions(next.options, next.patterns, next.canvases),
        };
      },
      onResult: (file) => setState({ file, settled: inputRef.current, error: null }),
      onError: (err) =>
        // The last good file stays on screen next to the message
        setState((s) => ({
          ...s,
          settled: inputRef.current,
          error: err instanceof Error ? err.message : 'The PDF could not be created.',
        })),
    });
    runnerRef.current = runner;
    return () => {
      runner.cancel();
      builder.dispose();
      runnerRef.current = null;
      started.current = false;
    };
  }, []);

  useEffect(() => {
    const active = document.activeElement;
    const typing = active instanceof HTMLElement && isTextEntry(active);
    const delay = !started.current || hasNoContent(input) ? 0 : typing ? TYPING_DELAY_MS : CLICK_DELAY_MS;
    started.current = true;
    inputRef.current = input;
    runnerRef.current?.request(input, delay);
  }, [input]);

  /** The file for the current settings, building it first if needed; null when there is none to save. */
  const getCurrentFile = useCallback(async (): Promise<PdfFile | null> => {
    const runner = runnerRef.current;
    if (!runner) return null;
    // A failed build is tried again: show that it runs
    setState((s) => (s.error ? { ...s, settled: null, error: null } : s));
    try {
      return await runner.flush();
    } catch (err) {
      // A build error is already shown by the preview
      if (!isAbortError(err)) console.error(err);
      return null;
    }
  }, []);

  return {
    file: empty ? null : (state.file?.blob ?? null),
    building: !empty && state.settled !== input,
    error: empty ? null : state.error,
    empty,
    getCurrentFile,
  };
}
