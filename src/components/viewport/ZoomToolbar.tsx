import { Minus, Plus } from 'lucide-react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Tooltip from '../ui/Tooltip';

interface ZoomToolbarProps {
  /** Current scale, 1 = 100%. */
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onActualSize: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
  /** Tooltip of the Fit button (what it fits: the window, the content). */
  fitTooltip: string;
}

/**
 * Floating pill at the bottom center of a viewport: zoom out, zoom percent, zoom in, Fit and 100%. The same
 * toolbar serves the Screens preview and the Canvas, so both look and behave alike. The percent has a fixed
 * width, so the pill never changes size while zooming.
 */
export default function ZoomToolbar({ scale, onZoomIn, onZoomOut, onFit, onActualSize, canZoomIn, canZoomOut, fitTooltip }: ZoomToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Zoom"
      className="absolute bottom-3 left-1/2 flex h-9 -translate-x-1/2 items-center gap-0.5 rounded-full border border-popover bg-panel/90 px-1.5 shadow-popover backdrop-blur-sm"
    >
      <IconButton label="Zoom out" shortcut="-" icon={<Minus size={16} aria-hidden />} disabled={!canZoomOut} onClick={onZoomOut} />
      <span className="w-12 text-center text-caption font-medium text-fg tabular">
        {Math.round(scale * 100)}%
      </span>
      <IconButton label="Zoom in" shortcut="+" icon={<Plus size={16} aria-hidden />} disabled={!canZoomIn} onClick={onZoomIn} />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <Tooltip content={fitTooltip} shortcut="Shift+1">
        <Button variant="ghost" size="sm" onClick={onFit}>
          Fit
        </Button>
      </Tooltip>
      <Tooltip content="Actual size" shortcut="Shift+0">
        <Button variant="ghost" size="sm" onClick={onActualSize}>
          100%
        </Button>
      </Tooltip>
    </div>
  );
}
