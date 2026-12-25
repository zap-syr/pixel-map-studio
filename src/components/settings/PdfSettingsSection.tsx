import { useEffect, useRef, useState } from 'react';
import { DEFAULT_NOTICE } from '../../services/pdfLayout';
import { loadPdfSettings, savePdfSettings, watchPdfSettings, type PdfSettings } from '../../services/pdfSettings';
import type { PdfProjectMetadata } from '../../types/pdf';
import LogoUpload from '../pdf/LogoUpload';
import NoticeField from '../pdf/NoticeField';
import { PAPER_CHOICES } from '../pdf/paperChoices';
import TextField from '../TextField';
import SegmentedControl from '../ui/SegmentedControl';
import { labelClass } from '../ui/styles';
import SectionFrame from './SectionFrame';

/**
 * The part of the export options that is the same for every project. It is read from and written to the place the
 * export dialog uses, so a change in either shows in both; the two are never open together.
 */
export default function PdfSettingsSection() {
  const [settings, setSettings] = useState(() => loadPdfSettings());
  const stored = useRef(true);
  useEffect(
    () =>
      watchPdfSettings(() => {
        stored.current = true;
        setSettings(loadPdfSettings());
      }),
    [],
  );

  const change = (patch: Partial<PdfSettings>, meta?: Partial<PdfProjectMetadata>) => {
    // What could not be stored is only here
    const base = stored.current ? loadPdfSettings() : settings;
    const next = { ...base, ...patch, metadata: { ...base.metadata, ...meta } };
    stored.current = savePdfSettings(next);
    setSettings(next);
  };
  const setMeta = (meta: Partial<PdfProjectMetadata>) => change({}, meta);

  const { paperSize, metadata } = settings;

  const reset = () => {
    const before = { paperSize, notice: metadata.notice };
    change({ paperSize: 'A4' }, { notice: DEFAULT_NOTICE });
    return () => change({ paperSize: before.paperSize }, { notice: before.notice });
  };

  return (
    <SectionFrame
      title="PDF"
      values={[paperSize, metadata.notice, metadata.companyName, metadata.drawnBy, metadata.companyLogoUrl]}
      isDefault={paperSize === 'A4' && metadata.notice === DEFAULT_NOTICE}
      onReset={reset}
      message="PDF is back to the defaults. Company name, logo and Drawn by are kept."
    >
      <p className="text-caption text-fg-muted">
        The same values as in Export to PDF: a change in either place shows in both.
      </p>
      <div className="mt-4 flex gap-7.5">
        {/* The message of a failed logo upload hangs under this column, in the free line above the footnote */}
        <div className="relative flex w-75 shrink-0 flex-col gap-2.5 self-start">
          <TextField label="Company name" value={metadata.companyName ?? ''} onChange={(companyName) => setMeta({ companyName })} />
          <TextField label="Drawn by" value={metadata.drawnBy} onChange={(drawnBy) => setMeta({ drawnBy })} />
          <div className="flex flex-col gap-1.5">
            <span className={labelClass}>Company logo</span>
            <LogoUpload
              value={metadata.companyLogoUrl}
              onChange={(companyLogoUrl) => setMeta({ companyLogoUrl })}
              revision={metadata.companyLogoUrl}
              messageUnderParent
            />
          </div>
          <div className="mt-1.5 flex flex-col gap-1">
            <span id="settings-paper" className={labelClass}>
              Paper size (landscape)
            </span>
            <div className="w-40">
              <SegmentedControl
                aria-labelledby="settings-paper"
                fullWidth
                value={paperSize}
                options={PAPER_CHOICES}
                onChange={(value) => change({ paperSize: value })}
              />
            </div>
          </div>
        </div>
        <div className="flex w-75 shrink-0 flex-col gap-2">
          <NoticeField value={metadata.notice} onChange={(notice) => setMeta({ notice })} fieldClassName="h-37" stacked />
        </div>
      </div>
      <div className="mt-8 flex flex-col gap-1.5 text-caption text-fg-subtle">
        <p>Project name, client, venue, version and date belong to one export and stay in Export to PDF.</p>
        <p>Reset section puts back the notice and the paper size. It never clears your company name, logo or Drawn by.</p>
      </div>
    </SectionFrame>
  );
}
