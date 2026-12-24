import { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { randomId } from '../../lib/id';
import { createDefaultDeliverySpec, createDeliverySpecField } from '../../services/deliverySpec';
import { getAddressProblem, getWebLink } from '../../services/pdfLayout';
import type { PdfSettings } from '../../services/pdfSettings';
import type { DeliverySpec, DeliverySpecField } from '../../types/pdf';
import TextField from '../TextField';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import StableLabel from '../ui/StableLabel';
import { fieldClass } from '../ui/styles';
import PdfSection from './PdfSection';

const inputClass = `min-h-control py-1 ${fieldClass}`;
/** Grouped block (delivery spec editor): field surface inside the dialog panel. */
const boxClass = 'rounded-control border border-line bg-field';

function DeliverySpecEditor({ spec, onChange }: { spec: DeliverySpec; onChange: (spec: DeliverySpec) => void }) {
  const updateField = (index: number, patch: Partial<DeliverySpecField>) =>
    onChange({ ...spec, fields: spec.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  const removeField = (index: number) => onChange({ ...spec, fields: spec.fields.filter((_, i) => i !== index) });
  const addField = (label: string) =>
    onChange({ ...spec, fields: [...spec.fields, createDeliverySpecField(label, randomId())] });

  return (
    <div className={`flex flex-col gap-3 p-3 ${boxClass}`}>
      <p className="text-caption text-fg-subtle">
        Tick the lines that go onto the last page. Every value can be edited; a link is printed as a clickable URL.
      </p>
      <ul className="flex flex-col gap-2">
        {spec.fields.map((f, i) => (
          <li key={f.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-2">
            <Checkbox
              checked={f.enabled}
              onChange={(enabled) => updateField(i, { enabled })}
              aria-label={`Include ${f.label || 'field'} on the last page`}
              className="mt-1"
            />
            <div className="grid min-w-0 grid-cols-2 gap-1.5">
              <input
                value={f.label}
                onChange={(e) => updateField(i, { label: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Field name"
                placeholder="Name"
                className={inputClass}
              />
              <input
                value={f.value}
                onChange={(e) => updateField(i, { value: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`${f.label || 'Field'} value`}
                placeholder="Value"
                className={inputClass}
              />
              <input
                value={f.url ?? ''}
                onChange={(e) => updateField(i, { url: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`${f.label || 'Field'} download link`}
                placeholder="Download link (optional)"
                className={`${inputClass} col-span-2`}
              />
            </div>
            <IconButton
              danger
              label={`Remove ${f.label || 'field'}`}
              icon={<Trash2 size={16} aria-hidden />}
              onClick={() => removeField(i)}
              className="mt-0.5"
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => addField('')}>
          Add field
        </Button>
        <Button size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => addField('Codec')}>
          Add codec
        </Button>
        <Button size="sm" icon={<RotateCcw size={16} aria-hidden />} onClick={() => onChange(createDefaultDeliverySpec())}>
          Reset to defaults
        </Button>
      </div>

      <Checkbox checked={spec.namingEnabled} onChange={(namingEnabled) => onChange({ ...spec, namingEnabled })}>
        Naming structure and example
      </Checkbox>
      <TextField
        label="Naming structure"
        value={spec.namingStructure}
        onChange={(namingStructure) => onChange({ ...spec, namingStructure })}
      />
      <TextField
        label="Example"
        value={spec.namingExample}
        onChange={(namingExample) => onChange({ ...spec, namingExample })}
      />

      <Checkbox checked={spec.commentsEnabled} onChange={(commentsEnabled) => onChange({ ...spec, commentsEnabled })}>
        Comments
      </Checkbox>
      <textarea
        value={spec.comments}
        onChange={(e) => onChange({ ...spec, comments: e.target.value })}
        aria-label="Comments"
        rows={5}
        className={`scroll-stable ${inputClass}`}
      />
    </div>
  );
}

type DeliveryPatch = Partial<Pick<PdfSettings, 'includeDeliverySpec' | 'linkText' | 'linkUrl' | 'deliverySpec'>>;

interface PdfDeliverySectionProps {
  settings: PdfSettings;
  onChange: (patch: DeliveryPatch) => void;
}

export default function PdfDeliverySection({ settings, onChange }: PdfDeliverySectionProps) {
  const [specOpen, setSpecOpen] = useState(false);
  const { includeDeliverySpec: included, linkText, linkUrl } = settings;
  const problem = included ? getAddressProblem(linkUrl) : null;
  const hint = !included
    ? 'Printed on the delivery specification page.'
    : (problem ??
      (getWebLink(linkUrl)
        ? 'Printed as "Download - link text", clickable.'
        : 'Without an address the download line is not printed.'));
  const open = included && specOpen;

  return (
    <PdfSection title="Delivery specification">
      <Checkbox
        checked={included}
        onChange={(includeDeliverySpec) => {
          onChange({ includeDeliverySpec });
          if (includeDeliverySpec) setSpecOpen(true);
        }}
      >
        Add delivery specification page
      </Checkbox>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Test pictures: link text"
          value={linkText}
          onChange={(value) => onChange({ linkText: value })}
          disabled={!included}
        />
        <TextField
          label="Test pictures: address"
          value={linkUrl}
          onChange={(value) => onChange({ linkUrl: value })}
          placeholder="https://..."
          disabled={!included}
        />
      </div>
      {/* One reserved line, so a warning moves nothing */}
      <p role="status" className={`h-4 truncate text-caption ${problem ? 'text-warning' : 'text-fg-subtle'}`}>
        {hint}
      </p>
      <Button size="sm" className="self-start" disabled={!included} onClick={() => setSpecOpen((o) => !o)}>
        <StableLabel
          label={`${open ? 'Hide' : 'Edit'} specification`}
          options={['Hide specification', 'Edit specification']}
        />
      </Button>
      {open && (
        <DeliverySpecEditor spec={settings.deliverySpec} onChange={(deliverySpec) => onChange({ deliverySpec })} />
      )}
    </PdfSection>
  );
}
