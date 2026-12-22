import { useEffect, useState } from 'react';
import { releaseSurfaceRaster } from '../../lib/projectionRaster';
import { useSurfaces } from '../../store/useSurfaces';
import type { ProjectionView } from '../../types/app';
import ProjectorStage from './ProjectorStage';
import StageSlide from './StageSlide';
import SurfaceStage from './SurfaceStage';

interface Switch {
  view: ProjectionView;
  /** Counts the switches, so each one starts its own slide. */
  count: number;
  /** Set while the images slide over from the view before. */
  slide: { from: ProjectionView; surfaceId: string } | null;
}

/** The stage of the current view of the Projection domain, with the slide between the two views. */
export default function ProjectionStage({ view }: { view: ProjectionView }) {
  const { activeSurface } = useSurfaces();
  const [state, setState] = useState<Switch>({ view, count: 0, slide: null });

  if (state.view !== view) {
    const moves =
      activeSurface.mode === 'projectors' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setState({
      view,
      count: state.count + 1,
      slide: moves ? { from: state.view, surfaceId: activeSurface.id } : null,
    });
  } else if (state.slide && state.slide.surfaceId !== activeSurface.id) {
    // The slide unmounts without finishing; kept, it would replay when the surface is chosen again
    setState({ ...state, slide: null });
  }

  // Both views draw from one raster, so it is only freed when the domain is left
  useEffect(() => releaseSurfaceRaster, []);

  const slide = state.slide ? (
      <StageSlide
        key={state.count}
        from={state.slide.from}
        surface={activeSurface}
        onDone={() => setState((current) => ({ ...current, slide: null }))}
      />
    ) : null;

  return view === 'surfaces' ? <SurfaceStage slide={slide} /> : <ProjectorStage slide={slide} />;
}
