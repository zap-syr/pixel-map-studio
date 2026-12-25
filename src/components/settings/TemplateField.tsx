import { useId, useRef, useState } from 'react';
import { MAX_TEMPLATE_LENGTH, insertField, templateError } from '../../lib/nameTemplate';
import { fieldClass, labelClass } from '../ui/styles';

interface TemplateFieldProps {
  label: string;
  /** The name in use: the last one that could be used. */
  value: string;
  fields: readonly string[];
  onChange: (template: string) => void;
  /** The file name the template gives now. */
  example: string;
}

/**
 * The template of a file name with the fields that can be put into it. A text that cannot be used says why in the
 * line of those fields, so nothing moves; the name in use comes back when the field is left.
 */
export default function TemplateField({ label, value, fields, onChange, example }: TemplateFieldProps) {
  const id = useId();
  const messageId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const error = draft === null ? null : templateError(draft, fields);
  // A text that can be used is the value itself, which may have changed since (a reset)
  const shown = draft !== null && error !== null ? draft : value;

  const type = (text: string) => {
    setDraft(text);
    if (templateError(text, fields) === null) onChange(text);
  };

  const insert = (field: string) => {
    const input = inputRef.current;
    if (!input) return;
    const next = insertField(shown, field, input.selectionStart ?? shown.length, input.selectionEnd ?? shown.length);
    if (next.text.length > MAX_TEMPLATE_LENGTH) return;
    type(next.text);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(next.cursor, next.cursor);
    });
  };

  return (
    <div className="flex w-157.5 flex-col">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={shown}
        maxLength={MAX_TEMPLATE_LENGTH}
        spellCheck={false}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setDraft(null)}
        aria-invalid={error !== null}
        aria-describedby={messageId}
        className={`mt-0.5 h-control ${fieldClass} ${error ? 'border-danger! focus:border-danger!' : ''}`}
      />
      <div className="mt-1.5 flex h-6 items-center gap-1.5">
        {error === null &&
          fields.map((field) => (
            <button
              key={field}
              type="button"
              aria-label={`Insert {${field}}`}
              // The field keeps its focus and cursor, and with them what was typed
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(field)}
              className="h-6 shrink-0 cursor-pointer rounded-full border border-popover bg-raised px-2.5 text-caption font-medium text-fg hover:bg-hover"
            >
              {`{${field}}`}
            </button>
          ))}
        <p role="status" id={messageId} className={`min-w-0 truncate text-caption ${error ? 'text-danger' : 'ml-auto text-fg-subtle'}`}>
          {error ?? `Example: ${example}`}
        </p>
      </div>
    </div>
  );
}
