import { useRef, useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { readImageAsDataUrl } from '../lib/imageFile';
import { LOGO_RESET_PATCH, logoUploadPatch, summarizeLogo } from '../lib/patternElements';
import { usePatterns } from '../store/usePatterns';
import type { PatternConfig } from '../types/pattern';
import Button from './ui/Button';
import Tooltip from './ui/Tooltip';

/** The placeholder logo drawn into patterns until an image is uploaded (four squares, like the app mark). */
function DefaultLogoMark() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden>
      <rect x="2" y="2" width="9" height="9" rx="2" className="fill-fg" />
      <rect x="13" y="2" width="9" height="9" rx="2" className="fill-primary" />
      <rect x="2" y="13" width="9" height="9" rx="2" className="fill-field-line" />
      <rect x="13" y="13" width="9" height="9" rx="2" className="fill-fg-subtle" />
    </svg>
  );
}

interface LogoControlProps {
  /** Screens the logo applies to (the active screen, or the multi-selection). */
  targets: readonly PatternConfig[];
}

/**
 * Logo picker under the Pattern elements switches: thumbnail, file name, Upload (PNG or JPEG up to 1 MB) and
 * Reset (only offered when a custom logo is set). An upload error shows below the row, in the space the
 * section's bottom padding already provides, so nothing moves.
 */
export default function LogoControl({ targets }: LogoControlProps) {
  const { updatePattern } = usePatterns();
  const fileRef = useRef<HTMLInputElement | null>(null);
  // Decoding a large image takes a moment: a later upload or Reset must win over it
  const lastAction = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const summary = summarizeLogo(targets);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset the input so choosing the same file again fires another change event
    e.target.value = '';
    if (!file) return;
    const action = ++lastAction.current;
    try {
      const url = await readImageAsDataUrl(file);
      if (action !== lastAction.current) return;
      setError(null);
      for (const t of targets) updatePattern(t.id, logoUploadPatch(url, file.name));
    } catch (err) {
      if (action !== lastAction.current) return;
      setError(err instanceof Error ? err.message : 'The image could not be loaded.');
    }
  };

  const reset = () => {
    lastAction.current++;
    setError(null);
    for (const t of targets) updatePattern(t.id, LOGO_RESET_PATCH);
  };

  return (
    <div className="relative">
      <div className="flex min-h-control items-center gap-2 rounded-control bg-field py-1 pr-1 pl-2">
        <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-chip bg-raised">
          {summary.url ? <img src={summary.url} alt="" className="size-full object-contain" /> : <DefaultLogoMark />}
        </span>
        <Tooltip content={summary.name} onlyWhenTruncated className="min-w-0 flex-1">
          <span className="w-full min-w-0 truncate text-caption text-fg-muted">{summary.name}</span>
        </Tooltip>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => void onFile(e)}
          className="hidden"
          aria-label="Logo image file"
          data-testid="logo-file-input"
        />
        <Button variant="secondary" size="sm" icon={<Upload size={16} aria-hidden />} onClick={() => fileRef.current?.click()}>
          Upload
        </Button>
        {summary.kind !== 'default' && (
          <Button variant="ghost" size="sm" onClick={reset}>
            Reset
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="absolute inset-x-0 top-full pt-1 text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
