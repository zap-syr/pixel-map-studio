import { useEffect, useRef } from 'react';
import { Info, TriangleAlert, X } from 'lucide-react';
import type { OutputCheck } from '../../lib/outputMap/checks';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Tooltip from '../ui/Tooltip';

interface ChecksPanelProps {
  mapName: string;
  checks: readonly OutputCheck[];
  onSelect: (check: OutputCheck) => void;
  /** Takes the screen's grid as it is now. */
  onAccept: (patternId: string) => void;
  onClose: () => void;
}

const LEVEL = {
  error: { icon: TriangleAlert, color: 'text-danger', name: 'Error' },
  warning: { icon: TriangleAlert, color: 'text-warning', name: 'Warning' },
  note: { icon: Info, color: 'text-fg-muted', name: 'Note' },
} as const;

/** All checks of a map in one list, over the stage; a row selects its slice. */
export default function ChecksPanel({ mapName, checks, onSelect, onAccept, onClose }: ChecksPanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  // Opened from the status bar: the list takes the focus, so that it is read out and the keys work in it
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Checks of ${mapName}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
      }}
      className="absolute bottom-14 left-4 z-10 flex max-h-[min(16rem,calc(100%-4.5rem))] w-[min(35rem,calc(100%-2rem))] flex-col rounded-panel border border-popover bg-raised p-1 shadow-popover outline-none"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 py-1 pr-1 pl-3">
        <h2 className="min-w-0 truncate text-body font-semibold text-fg">Checks of {mapName}</h2>
        <IconButton label="Close" icon={<X size={16} aria-hidden />} onClick={onClose} />
      </div>
      <ul className="min-h-0 overflow-y-auto">
        {checks.length === 0 && <li className="px-3 py-1.5 text-caption text-fg-muted">Nothing to report.</li>}
        {checks.map((check) => {
          const { icon: Icon, color, name } = LEVEL[check.level];
          return (
            <li key={check.id} className="flex items-center gap-2 rounded-control-sm pr-1 hover:bg-hover">
              <button
                type="button"
                onClick={() => onSelect(check)}
                className="flex min-h-control-sm min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-1 text-left text-caption text-fg focus-visible:outline-offset-[-2px]"
              >
                <Icon size={14} aria-hidden className={`shrink-0 ${color}`} />
                <span className="sr-only">{name}:</span>
                <span className="min-w-0 break-words">{check.text}</span>
              </button>
              {check.kind === 'grid-changed' && (
                <Tooltip content="Take the grid as it is now: slices are cut down to it, one with no panel left is removed">
                  <Button size="sm" variant="secondary" onClick={() => onAccept(check.patternId)}>
                    Accept
                  </Button>
                </Tooltip>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
