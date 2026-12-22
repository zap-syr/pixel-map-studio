import { useRef, useState } from 'react';
import { PROJECT_NAME_FIELD_ATTRIBUTE } from './projectNameDom';
import { resolveRename } from './ui/textHelpers';
import Tooltip from './ui/Tooltip';

interface ProjectNameFieldProps {
  name: string;
  onRename: (name: string) => void;
}

/**
 * Inline-editable project name: borderless at rest, a hover tint and an accent border while editing.
 * Enter or blur commits, Escape cancels, a blank name restores the previous one.
 */
export default function ProjectNameField({ name, onRename }: ProjectNameFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelled = useRef(false);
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

  return (
    // No tooltip while editing: it would cover the text and take the Escape that cancels the edit
    <Tooltip
      content={draft ? '' : 'Project name (used as the file name when saving)'}
      side="bottom"
      className="w-48 min-w-16 shrink [-webkit-app-region:no-drag]"
    >
      <input
        {...{ [PROJECT_NAME_FIELD_ATTRIBUTE]: '' }}
        ref={inputRef}
        type="text"
        value={live?.text ?? name}
        maxLength={100}
        spellCheck={false}
        aria-label="Project name"
        onFocus={(e) => {
          cancelled.current = false;
          setDraft({ text: name, base: name });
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
        className="h-control-sm w-full min-w-0 cursor-text truncate rounded-control-sm border border-transparent bg-transparent px-2 text-body font-medium text-fg-muted transition-colors duration-(--dur-1) hover:bg-hover hover:text-fg focus:border-accent focus:bg-field focus:text-fg"
      />
    </Tooltip>
  );
}
