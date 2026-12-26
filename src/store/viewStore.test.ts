import { describe, expect, it, vi } from 'vitest';
import { createViewStore, type ViewportControls } from './viewStore';

const viewport = (flags: Partial<ViewportControls> = {}): ViewportControls => ({
  zoomIn: () => {},
  zoomOut: () => {},
  fit: () => {},
  actualSize: () => {},
  zoomable: true,
  canZoomIn: true,
  canZoomOut: true,
  ...flags,
});

describe('view store', () => {
  it('offers no zoom and no shortcuts without a view', () => {
    expect(createViewStore('comfortable').getState()).toMatchObject({
      zoomable: false,
      zoomIn: false,
      zoomOut: false,
      shortcuts: false,
    });
  });

  it('follows the viewport on screen, also when the one before leaves after it came', () => {
    const store = createViewStore('comfortable');
    const first = viewport({ canZoomIn: false });
    const second = viewport({ canZoomOut: false });
    const leave = store.addViewport(first);
    store.addViewport(second);
    leave();
    expect(store.viewport()).toBe(second);
    expect(store.getState()).toMatchObject({ zoomable: true, zoomIn: true, zoomOut: false });
  });

  it('keeps no limit where there is nothing to zoom', () => {
    const store = createViewStore('comfortable');
    store.addViewport(viewport({ zoomable: false }));
    expect(store.getState()).toMatchObject({ zoomable: false, zoomIn: false, zoomOut: false });
  });

  it('keeps the section the settings were asked for until they are asked again', () => {
    const store = createViewStore('comfortable');
    store.setSettingsOpen(true, 'cabling');
    expect(store.getState()).toMatchObject({ settingsOpen: true, settingsSection: 'cabling' });
    store.setSettingsOpen(false);
    store.setSettingsOpen(true);
    expect(store.getState().settingsSection).toBeNull();
  });

  it('tells its listeners of a change only', () => {
    const store = createViewStore('comfortable');
    const entry = viewport();
    const listener = vi.fn();
    store.subscribe(listener);
    store.addViewport(entry);
    store.changed();
    store.setDensity('comfortable');
    expect(listener).toHaveBeenCalledOnce();
    entry.canZoomIn = false;
    store.changed();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
