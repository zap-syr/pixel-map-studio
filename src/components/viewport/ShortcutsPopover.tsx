import { useEffect, useId, useRef, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { useAppSettings } from '../../store/appSettingsStore';
import { viewStore } from '../../store/viewStore';
import FloatingLayer from '../ui/FloatingLayer';
import IconButton from '../ui/IconButton';
import { formatShortcut, isMacPlatform } from '../ui/textHelpers';
import { scrollRows } from './shortcutRows';

/** One line of the shortcuts list: the gesture or keys, and what they do. */
export interface ShortcutRow {
  keys: string;
  action: string;
}

interface ShortcutsPopoverProps {
  /** Heading and accessible name of the popover. */
  title: string;
  rows: ReadonlyArray<ShortcutRow>;
}

/** "?" button that opens a short list of gestures and shortcuts of the viewport (replaces the long hint line). */
export default function ShortcutsPopover({ title, rows }: ShortcutsPopoverProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const mac = isMacPlatform();
  const { scroll } = useAppSettings();
  /** Opened from Help: the list takes the focus, so that it is read out and Tab leaves it. */
  // Counted, as Help can ask for a list that is already open
  const [asked, setAsked] = useState(0);

  useEffect(
    () =>
      viewStore.addShortcutList(() => {
        setOpen(true);
        setAsked((n) => n + 1);
      }),
    [],
  );

  useEffect(() => {
    if (!asked) return;
    // Once the layer is placed, which also ends the focus on the button of the menu
    const frame = requestAnimationFrame(() => layerRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [asked]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || layerRef.current?.contains(target)) return;
      setOpen(false);
    };
    // Capture phase, like the tooltip: the key is consumed only while the popover is showing
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <>
      <IconButton
        ref={triggerRef}
        label="Shortcuts"
        icon={<CircleHelp size={16} aria-hidden />}
        pressed={open}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        tooltipSide="top"
        // 24 px so the button fits the 28 px status bar with its border (the default 28 px would overflow it)
        className="size-6!"
      />
      {open && (
        <FloatingLayer
          ref={layerRef}
          anchorRef={triggerRef}
          side="top"
          align="end"
          maxWidth={360}
          id={id}
          role="dialog"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={(e) => {
            // It has nothing to tab to, and lies at the end of the page: Tab goes on from its button
            if (e.key !== 'Tab') return;
            setOpen(false);
            triggerRef.current?.focus();
          }}
          className="rounded-panel border border-popover bg-raised p-3 shadow-popover outline-none"
        >
          <h2 className="mb-2 text-caption font-semibold text-fg">{title}</h2>
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5 text-caption">
            {scrollRows(rows, scroll, mac).map((row) => (
              <div key={row.keys} className="contents">
                <dt>
                  <kbd className="rounded-chip bg-panel px-1.5 py-px font-sans whitespace-nowrap text-fg-muted">
                    {formatShortcut(row.keys, mac)}
                  </kbd>
                </dt>
                <dd className="text-fg">{row.action}</dd>
              </div>
            ))}
          </dl>
        </FloatingLayer>
      )}
    </>
  );
}
