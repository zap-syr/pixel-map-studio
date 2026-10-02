import CanvasSidebar from './CanvasSidebar';
import InteractiveCanvas from './InteractiveCanvas';

/** The whole "Interactive Canvas" mode; loaded lazily so Konva is not part of the initial bundle. */
export default function CanvasMode() {
  return (
    <div className="flex min-h-0 flex-1">
      <CanvasSidebar />
      <main className="min-w-0 flex-1">
        <InteractiveCanvas />
      </main>
    </div>
  );
}
