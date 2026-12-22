import type { ComponentProps, HTMLAttributes, ReactNode, Ref } from 'react';
import ViewportStatusBar from '../viewport/ViewportStatusBar';
import ZoomToolbar from '../viewport/ZoomToolbar';

interface StageFrameProps {
  containerRef: Ref<HTMLDivElement>;
  /** Mouse handlers of the picture area. */
  containerProps: HTMLAttributes<HTMLDivElement>;
  toolbar: ComponentProps<typeof ZoomToolbar>;
  status: ComponentProps<typeof ViewportStatusBar>;
  children: ReactNode;
}

/** Picture area, zoom toolbar and status bar of a projection stage, the same in both views. */
export default function StageFrame({ containerRef, containerProps, toolbar, status, children }: StageFrameProps) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} {...containerProps} className="absolute inset-0 select-none overflow-hidden">
          {children}
        </div>
        <ZoomToolbar {...toolbar} />
      </div>
      <ViewportStatusBar {...status} />
    </div>
  );
}
