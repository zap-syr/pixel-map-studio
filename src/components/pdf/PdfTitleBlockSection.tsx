import { getMissingMetadata, type RequiredMetadata } from '../../services/pdfLayout';
import type { PdfProjectMetadata } from '../../types/pdf';
import TextField from '../TextField';
import { fieldClass, labelClass } from '../ui/styles';
import LogoUpload from './LogoUpload';
import NoticeField from './NoticeField';
import PdfSection from './PdfSection';

interface PdfTitleBlockSectionProps {
  meta: PdfProjectMetadata;
  onChange: (patch: Partial<PdfProjectMetadata>) => void;
  revision: unknown;
}

export default function PdfTitleBlockSection({ meta, onChange, revision }: PdfTitleBlockSectionProps) {
  // Short text under the field itself; the footer of the dialog keeps the full sentences
  const missing = getMissingMetadata(meta);
  const requiredError = (field: RequiredMetadata) => (missing.includes(field) ? 'Required' : '');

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
      <NoticeField value={meta.notice} onChange={(notice) => onChange({ notice })} />
    </PdfSection>
  );
}
