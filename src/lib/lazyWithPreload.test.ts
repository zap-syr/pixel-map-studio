import { createElement, Suspense } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { lazyWithPreload } from './lazyWithPreload';

const View = ({ name }: { name: string }) => createElement('p', null, name);

const render = (Component: ReturnType<typeof lazyWithPreload<{ name: string }>>) =>
  renderToStaticMarkup(createElement(Suspense, { fallback: 'loading' }, createElement(Component, { name: 'canvas' })));

describe('lazyWithPreload', () => {
  it('does not load anything until asked to', () => {
    const load = vi.fn(async () => ({ default: View }));
    lazyWithPreload(load);
    expect(load).not.toHaveBeenCalled();
  });

  it('shows the fallback while the chunk is not there', () => {
    expect(render(lazyWithPreload(async () => ({ default: View })))).toContain('loading');
  });

  it('renders at once after a preload', async () => {
    const Component = lazyWithPreload(async () => ({ default: View }));
    await Component.preload();
    expect(render(Component)).toBe('<p>canvas</p>');
  });
});
