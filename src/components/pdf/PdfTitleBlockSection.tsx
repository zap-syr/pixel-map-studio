import { useId, useRef } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { readImageAsDataUrl } from '../../lib/imageFile';
import { DEFAULT_NOTICE, getMissingMetadata, type RequiredMetadata } from '../../services/pdfLayout';
import { NOTICE_MAX_LENGTH, type PdfProjectMetadata } from '../../types/pdf';
import LogoMark from '../LogoMark';
import TextField from '../TextField';
import Button from '../ui/Button';
import StableLabel from '../ui/StableLabel';
import { fieldClass, labelClass } from '../ui/styles';
import PdfSection from './PdfSection';
import UploadErrorMessage from './UploadErrorMessage';
import { useUploadError } from './uploadError';

// aria-disabled instead of disabled: a disabled button drops the keyboard focus it has just been used with
const UNAVAILABLE_CLASS =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-raised';

/** File picker for the logo: PNG or JPEG, with a preview and a remove button. */
function LogoUpload({
  value,
  onChange,
  revision,
}: {
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
  revision: unknown;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { message, alertRef, fail, clear } = useUploadError(revision);
  return (
    <div className="relative flex items-center gap-3">
      <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-control-sm border border-field-line bg-white">
        {value ? (
          <img src={value} alt="Logo preview" className="max-h-full max-w-full object-contain" />
        ) : (
          // Without an upload the title block prints the logo of the app
          <span className="flex flex-col items-center text-caption text-fg-subtle">
            <LogoMark className="size-5" />
            default
          </span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Logo image file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          readImageAsDataUrl(file).then((url) => {
            clear();
            onChange(url);
          }, fail);
        }}
      />
      <Button size="sm" icon={<Upload size={16} aria-hidden />} onClick={() => inputRef.current?.click()}>
        <StableLabel label={`${value ? 'Replace' : 'Upload'} logo`} options={['Replace logo', 'Upload logo']} />
      </Button>
      <Button
        size="sm"
        icon={<Trash2 size={16} aria-hidden />}
        aria-disabled={!value}
        className={UNAVAILABLE_CLASS}
        onClick={() => value && onChange(undefined)}
      >
        Remove
      </Button>
      {message && <UploadErrorMessage ref={alertRef} message={message} />}
    </div>
  );
}

interface PdfTitleBlockSectionProps {
  meta: PdfProjectMetadata;
  onChange: (patch: Partial<PdfProjectMetadata>) => void;
  revision: unknown;
}

export default function PdfTitleBlockSection({ meta, onChange, revision }: PdfTitleBlockSectionProps) {
  const noticeId = useId();
  const hintId = useId();
  // Short text under the field itself; the footer of the dialog keeps the full sentences
  const missing = getMissingMetadata(meta);
  const requiredError = (field: RequiredMetadata) => (missing.includes(field) ? 'Required' : '');
  const defaultNotice = meta.notice === DEFAULT_NOTICE;

  return (
    <PdfSection title="Title block">
      <TextField
        label="Project name"
        value={meta.projectName}
        onChange={(projectName) => onChange({ projectName })}
        error={requiredError('projectName')}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Client (optional)" value={meta.client} onChange={(client) => onChange({ client })} />
        <TextField label="Venue (optional)" value={meta.venue ?? ''} onChange={(venue) => onChange({ venue })} />
        <TextField
          label="Drawn by"
          value={meta.drawnBy}
          onChange={(drawnBy) => onChange({ drawnBy })}
          error={requiredError('drawnBy')}
        />
        <TextField
          label="Version"
          value={meta.version}
          onChange={(version) => onChange({ version })}
          error={requiredError('version')}
        />
        <TextField
          label="Company name"
          value={meta.companyName ?? ''}
          onChange={(companyName) => onChange({ companyName })}
        />
        <label className={`flex min-w-0 flex-col gap-1.5 ${labelClass}`}>
          Date
          <input
            type="date"
            value={meta.date}
            onChange={(e) => onChange({ date: e.target.value })}
            className={`h-control ${fieldClass}`}
          />
        </label>
      </div>
      <LogoUpload
        value={meta.companyLogoUrl}
        onChange={(companyLogoUrl) => onChange({ companyLogoUrl })}
        revision={revision}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noticeId} className={labelClass}>
          Notice text
        </label>
        <textarea
          id={noticeId}
          value={meta.notice}
          onChange={(e) => onChange({ notice: e.target.value })}
          maxLength={NOTICE_MAX_LENGTH}
          rows={5}
          aria-describedby={hintId}
          className={`scroll-stable resize-none py-1 ${fieldClass}`}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span id={hintId} className="min-w-0 truncate text-caption text-fg-subtle">
          {'{company}'} prints the company name
        </span>
        <Button
          size="sm"
          icon={<RotateCcw size={16} aria-hidden />}
          aria-disabled={defaultNotice}
          className={UNAVAILABLE_CLASS}
          onClick={() => !defaultNotice && onChange({ notice: DEFAULT_NOTICE })}
        >
          Reset to default
        </Button>
      </div>
    </PdfSection>
  );
}
