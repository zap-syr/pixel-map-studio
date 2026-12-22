import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Settings } from 'lucide-react';
import { applyDensity, loadDensity, saveDensity, type Density } from '../lib/density';
import FloatingLayer from './ui/FloatingLayer';
import IconButton from './ui/IconButton';
import SegmentedControl from './ui/SegmentedControl';
import { labelClass, popoverClass } from './ui/styles';

const DENSITY_OPTIONS: ReadonlyArray<{ value: Density; label: string }> = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
];

/** Gear button with a small settings popover; for now it holds the UI density (applied instantly, remembered). */
export default function SettingsMenu() {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [density, setDensity] = useState<Density>(loadDensity);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const changeDensity = (next: Density) => {
    setDensity(next);
    applyDensity(next);
    saveDensity(next);
  };

  // Move the focus onto the selected density once the popover is placed
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      // Back to the trigger, so the default Tab action continues from there
      close(true);
    }
  };

  return (
    <>
      <IconButton
        ref={triggerRef}
        label="Settings"
        tooltipSide="bottom"
        icon={<Settings size={16} aria-hidden />}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={open ? 'bg-hover text-fg' : ''}
      />
      {open && (
        <FloatingLayer
          ref={panelRef}
          anchorRef={triggerRef}
          align="end"
          maxWidth={320}
          id={panelId}
          role="dialog"
          aria-label="Settings"
          onKeyDown={onPanelKeyDown}
          className={`w-60 ${popoverClass}`}
        >
          <div className="flex flex-col gap-2 p-2">
            <span id={`${panelId}-density`} className={labelClass}>
              Density
            </span>
            <SegmentedControl
              fullWidth
              size="sm"
              value={density}
              options={DENSITY_OPTIONS}
              onChange={changeDensity}
              aria-labelledby={`${panelId}-density`}
            />
          </div>
        </FloatingLayer>
      )}
    </>
  );
}
