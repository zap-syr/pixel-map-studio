/** Asks before a batch export of the desktop app replaces files; Cancel is the default. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { replaceText } from '../lib/questionTexts';
import { onReplaceQuestion } from '../lib/replaceQuestion';
import type { ReplaceQuestion } from '../types/desktop';
import Button from './ui/Button';
import Dialog from './ui/Dialog';

interface Asked extends ReplaceQuestion {
  resolve: (replace: boolean) => void;
}

export default function ReplaceFilesDialog() {
  const [asked, setAsked] = useState<Asked | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    onReplaceQuestion((question) => new Promise((resolve) => setAsked({ ...question, resolve })));
    return () => onReplaceQuestion(null);
  }, []);

  if (!asked) return null;
  const answer = (replace: boolean) => {
    setAsked(null);
    asked.resolve(replace);
  };
  const { title, text } = replaceText(asked.count);
  const rest = asked.count - asked.files.length;

  // Outside the title bar and everything that could clip it
  return createPortal(
    <div className="select-none">
      <Dialog title={title} description={text} onCancel={() => answer(false)} initialFocusRef={cancelRef}>
        {/* Focusable, so a long list can be scrolled from the keyboard */}
        <ul
          tabIndex={0}
          aria-label="Files to replace"
          className="scroll-stable max-h-32 text-caption break-all text-fg-muted"
        >
          {asked.files.map((file) => (
            <li key={file}>{file}</li>
          ))}
          {rest > 0 && <li>and {rest} more</li>}
        </ul>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => answer(true)}>Replace</Button>
          <Button ref={cancelRef} variant="primary" onClick={() => answer(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
