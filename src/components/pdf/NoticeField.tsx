import { useId } from 'react';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_NOTICE } from '../../services/pdfLayout';
import { NOTICE_MAX_LENGTH } from '../../types/pdf';
import Button from '../ui/Button';
import { fieldClass, labelClass, unavailableClass } from '../ui/styles';

/** The notice of the title block and the way back to its default text. The parent gives the gap between the two. */
export default function NoticeField({
  value,
  onChange,
  rows = 5,
  stacked = false,
  fieldClassName = '',
}: {
  value: string;
  onChange: (notice: string) => void;
  rows?: number;
  /** The button under the hint, where one line is too narrow for both. */
  stacked?: boolean;
  /** For a textarea of a set height, which counts over the rows. */
  fieldClassName?: string;
}) {
  const noticeId = useId();
  const hintId = useId();
  const isDefault = value === DEFAULT_NOTICE;

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noticeId} className={labelClass}>
          Notice text
        </label>
        <textarea
          id={noticeId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={NOTICE_MAX_LENGTH}
          rows={rows}
          aria-describedby={hintId}
          className={`scroll-stable resize-none py-1 ${fieldClass} ${fieldClassName}`}
        />
      </div>
      <div className={`flex gap-2 ${stacked ? 'flex-col items-start' : 'items-center justify-between'}`}>
        <span id={hintId} className="min-w-0 truncate text-caption text-fg-subtle">
          {'{company}'} prints the company name
        </span>
        <Button
          size="sm"
          icon={<RotateCcw size={16} aria-hidden />}
          aria-disabled={isDefault}
          className={unavailableClass}
          onClick={() => !isDefault && onChange(DEFAULT_NOTICE)}
        >
          Reset to default
        </Button>
      </div>
    </>
  );
}
