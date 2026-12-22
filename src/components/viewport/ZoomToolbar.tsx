import { Minus, Plus } from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Menu, { type MenuEntry } from '../ui/Menu';
import Tooltip from '../ui/Tooltip';

interface ZoomToolbarProps {
  /** Current scale, 1 = 100%. */
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onActualSize: () => void;
  /** Sets an exact scale, chosen in the percent menu. */
  onZoomTo: (scale: number) => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
  /** Tooltip of the Fit button (what it fits: the window, the content). */
  fitTooltip: string;
  /** There is nothing to zoom: the toolbar keeps its place and size, but does nothing. */
  disabled?: boolean;
}

// Look of a button at its zoom limit (same as a disabled one)
const LIMIT_CLASS =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-fg-disabled';

/**
 * Floating pill at the bottom center of a viewport: zoom out, zoom percent, zoom in, Fit and 100%. The same
 * toolbar serves the Screens preview and the Canvas, so both look and behave alike. The percent has a fixed
 * width, so the pill never changes size while zooming.
 */
export default function ZoomToolbar({
  scale,
  onZoomIn,
  onZoomOut,
  onFit,
  onActualSize,
  onZoomTo,
  canZoomIn,
  canZoomOut,
  fitTooltip,
  disabled = false,
}: ZoomToolbarProps) {
  // A huge image fits below half a percent, which must not read as nothing
  const percent = scale > 0 && scale < 0.005 ? '<1' : Math.round(scale * 100);
  const zoomIn = canZoomIn && !disabled;
  const zoomOut = canZoomOut && !disabled;
  const levels: MenuEntry[] = [
    { type: 'item', id: '200', label: '200%', onSelect: () => onZoomTo(2) },
    { type: 'item', id: '100', label: '100%', shortcut: 'Shift+0', onSelect: onActualSize },
    { type: 'item', id: '50', label: '50%', onSelect: () => onZoomTo(0.5) },
    { type: 'item', id: 'fit', label: 'Fit', shortcut: 'Shift+1', onSelect: onFit },
  ];
  return (
    <div
      role="toolbar"
      aria-label="Zoom"
      className="absolute bottom-3 left-1/2 flex h-9 -translate-x-1/2 items-center gap-0.5 rounded-full border border-popover bg-panel/90 px-1.5 shadow-popover backdrop-blur-sm"
    >
      {/* aria-disabled instead of disabled: a disabled button drops the keyboard focus when the limit is reached */}
      <IconButton
        label="Zoom out"
        shortcut="-"
        icon={<Minus size={16} aria-hidden />}
        aria-disabled={!zoomOut}
        className={LIMIT_CLASS}
        onClick={zoomOut ? onZoomOut : undefined}
      />
      <Menu
        label="Zoom level"
        align="center"
        items={levels}
        renderTrigger={(props) => (
          <Tooltip content="Zoom level">
            <button
              {...props}
              type="button"
              disabled={disabled}
              aria-label={disabled ? 'Zoom level, nothing to zoom' : `Zoom level ${percent}%`}
              className="h-control-sm w-12 cursor-pointer rounded-control-sm text-center text-caption font-medium text-fg tabular hover:bg-hover disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent aria-expanded:bg-hover"
            >
              {disabled ? '-' : `${percent}%`}
            </button>
          </Tooltip>
        )}
      />
      <IconButton
        label="Zoom in"
        shortcut="+"
        icon={<Plus size={16} aria-hidden />}
        aria-disabled={!zoomIn}
        className={LIMIT_CLASS}
        onClick={zoomIn ? onZoomIn : undefined}
      />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <Tooltip content={fitTooltip} shortcut="Shift+1">
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onFit}>
          Fit
        </Button>
      </Tooltip>
      <Tooltip content="Actual size" shortcut="Shift+0">
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onActualSize}>
          100%
        </Button>
      </Tooltip>
    </div>
  );
}
