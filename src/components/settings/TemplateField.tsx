import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { leaveField } from '../../lib/domFocus';
import { MAX_TEMPLATE_LENGTH, insertField, templateError, usableTemplate } from '../../lib/nameTemplate';
import { fieldClass, labelClass } from '../ui/styles';
import Tooltip from '../ui/Tooltip';

interface TemplateFieldProps {
  label: string;
  /** The template in use. */
  value: string;
  fields: readonly string[];
  onChange: (template: string) => void;
  /** The file name a template gives now. */
  example: (template: string) => string;
}

/**
 * The template of a file name with the fields that can be put into it. What is typed is applied on Enter or on
 * leaving the field, the example follows the typing. A text that cannot be used says why in the line of those
 * fields, so nothing moves; leaving it brings back the template that was in use. Escape does that for any text.
 */
export default function TemplateField({ label, value, fields, onChange, example }: TemplateFieldProps) {
  const id = useId();
  const messageId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  // The focus leaves in the same event as Escape, before the next render: what to apply is read from here
  const typed = useRef<string | null>(null);
  const shown = draft ?? value;
  const error = draft === null ? null : templateError(draft, fields);
  const message = error ?? `Example: ${example(usableTemplate(draft, value, fields))}`;

  const edit = (text: string | null) => {
    typed.current = text;
    setDraft(text);
  };

  const apply = () => {
    const next = usableTemplate(typed.current, value, fields);
    edit(null);
    if (next !== value) onChange(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // An unusable text stays on screen with its reason, so it can be corrected (see lib/fieldKeys.ts)
    if (e.key === 'Enter' && error !== null) e.preventDefault();
    // Claimed only when there is something to revert, else the window closes on Escape
    if (e.key !== 'Escape' || shown === value) return;
    e.preventDefault();
    edit(null);
    leaveField(e.currentTarget);
  };

  const insert = (field: string) => {
    const input = inputRef.current;
    if (!input) return;
    const next = insertField(shown, field, input.selectionStart ?? shown.length, input.selectionEnd ?? shown.length);
    if (next.text.length > MAX_TEMPLATE_LENGTH) return;
    edit(next.text);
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
        onChange={(e) => edit(e.target.value)}
        onBlur={apply}
        onKeyDown={onKeyDown}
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
        <Tooltip content={message} onlyWhenTruncated className={`min-w-0 ${error ? '' : 'ml-auto'}`}>
          <p role="status" id={messageId} className={`min-w-0 truncate text-caption ${error ? 'text-danger' : 'text-fg-subtle'}`}>
            {message}
          </p>
        </Tooltip>
      </div>
    </div>
  );
}
