import { createElement, lazy, useState, type ComponentType } from 'react';

/**
 * `React.lazy` with a `preload()`. A lazy component suspends on its first render even when its chunk is already
 * there, and React then holds the fallback for a moment; after a preload the component is rendered directly.
 */
export function lazyWithPreload<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let loaded: ComponentType<Props> | null = null;
  const preload = async () => {
    const module = await load();
    loaded = module.default;
    return module;
  };
  const Lazy = lazy(preload);

  function Preloadable(props: Props) {
    // Chosen once per mount: another type on a later render would mount the component again
    const [Component] = useState<ComponentType<Props>>(() => loaded ?? (Lazy as unknown as ComponentType<Props>));
    return createElement(Component, props);
  }

  return Object.assign(Preloadable, { preload });
}
