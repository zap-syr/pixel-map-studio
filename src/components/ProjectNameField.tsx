import { useRef, useState } from 'react';
import { resolveRename } from './ui/textHelpers';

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
  // null while not editing: the field then always shows the current project name (also after an import)
  const [draft, setDraft] = useState<string | null>(null);

  const finish = (commit: boolean) => {
    if (commit && draft !== null) {
      const next = resolveRename(name, draft);
      if (next) onRename(next);
    }
    setDraft(null);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={draft ?? name}
      maxLength={100}
      spellCheck={false}
      aria-label="Project name"
      title="Project name (used as the file name when saving)"
      onFocus={(e) => {
        cancelled.current = false;
        setDraft(name);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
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
      className="h-control-sm w-48 min-w-16 shrink cursor-text truncate rounded-control-sm border border-transparent bg-transparent px-2 text-body font-medium text-fg-muted transition-colors duration-(--dur-1) hover:bg-hover hover:text-fg focus:border-accent focus:bg-field focus:text-fg"
    />
  );
}
