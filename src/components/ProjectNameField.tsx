import { useId, useRef, useState } from 'react';
import { PROJECT_NAME_FIELD_ATTRIBUTE } from './projectNameDom';
import { resolveRename } from './ui/textHelpers';
import Tooltip from './ui/Tooltip';

interface ProjectNameFieldProps {
  name: string;
  /** The project differs from its file: a dot says so, inside the field, moving nothing. */
  unsaved: boolean;
  onRename: (name: string) => void;
}

const UNSAVED_LABEL = 'Unsaved changes';

/**
 * Inline-editable project name: borderless at rest, a hover tint and an accent border while editing.
 * Enter or blur commits, Escape cancels, a blank name restores the previous one. The field is as wide as its
 * text, from 64 to 320 px, and gives way first when the bar gets narrow.
 */
export default function ProjectNameField({ name, unsaved, onRename }: ProjectNameFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelled = useRef(false);
  const dotId = useId();
  const [truncated, setTruncated] = useState(false);
  // The draft remembers the name it was started from; when the project name changes meanwhile (an import, or a
  // commit through Save) the draft is stale and ignored, so the field shows the real name again.
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const live = draft && draft.base === name ? draft : null;

  const finish = (commit: boolean) => {
    if (commit && live) {
      const next = resolveRename(name, live.text);
      if (next) onRename(next);
    }
    setDraft(null);
  };

  const measure = () => {
    const input = inputRef.current;
    if (input) setTruncated(input.scrollWidth > input.clientWidth);
  };
  // A cut name is read in full from the tooltip
  const hint = unsaved ? UNSAVED_LABEL : truncated ? '' : 'Project name (used as the file name when saving)';
  const tooltip = [truncated ? name : '', hint].filter(Boolean).join(' - ');

  return (
    <div
      className="relative -ml-1 grid max-w-80 min-w-16 shrink grid-cols-[minmax(0,1fr)]"
      onPointerEnter={measure}
    >
      {/* Gives the column the width of the text; the input fills it */}
      <span
        aria-hidden
        className="invisible col-start-1 row-start-1 h-0 overflow-hidden border border-transparent pr-2 pl-[13px] text-body font-medium whitespace-pre"
      >
        {live?.text ?? name}
      </span>
      {/* No tooltip while editing: it would cover the text and take the Escape that cancels the edit */}
      <Tooltip
        content={draft ? '' : tooltip}
        side="bottom"
        className="col-start-1 row-start-1 min-w-0 [-webkit-app-region:no-drag]"
      >
        <input
          {...{ [PROJECT_NAME_FIELD_ATTRIBUTE]: '' }}
          ref={inputRef}
          type="text"
          value={live?.text ?? name}
          size={1}
          maxLength={100}
          spellCheck={false}
          aria-label="Project name"
          aria-describedby={unsaved ? dotId : undefined}
          onFocus={(e) => {
            cancelled.current = false;
            setDraft({ text: name, base: name });
            measure();
            e.target.select();
          }}
          onChange={(e) => setDraft({ text: e.target.value, base: name })}
          onKeyDown={(e) => {
            // Enter and Escape belong to the IME while a composition is in progress
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              inputRef.current?.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancelled.current = true;
              inputRef.current?.blur();
            }
          }}
          onBlur={() => finish(!cancelled.current)}
          className="h-control-sm w-full min-w-0 cursor-text truncate rounded-control-sm border border-transparent bg-transparent pr-2 pl-[13px] text-body font-medium text-fg-muted transition-colors duration-(--dur-1) hover:bg-hover hover:text-fg focus:border-accent focus:bg-field focus:text-fg"
        />
      </Tooltip>
      {unsaved && (
        <>
          <span
            aria-hidden
            data-unsaved-dot
            className="pointer-events-none absolute top-1/2 left-[3px] size-1.5 -translate-y-1/2 rounded-full bg-fg-muted"
          />
          <span id={dotId} className="sr-only">
            {UNSAVED_LABEL}
          </span>
        </>
      )}
    </div>
  );
}
