import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import {
  LOGO_RESET_PATCH,
  countEnabledElements,
  getBatchTargets,
  getElementState,
  logoUploadPatch,
  summarizeLogo,
} from './patternElements';

const a = createDefaultPattern({ id: 'a' });
const b = createDefaultPattern({ id: 'b', showDiagonals: false });
const c = createDefaultPattern({ id: 'c', showDiagonals: false });

describe('getElementState', () => {
  it('is on, off or mixed across the targets', () => {
    expect(getElementState([a, a], 'showDiagonals')).toBe('on');
    expect(getElementState([b, c], 'showDiagonals')).toBe('off');
    expect(getElementState([a, b], 'showDiagonals')).toBe('mixed');
    expect(getElementState([a], 'showLogo')).toBe('on');
  });

  it('counts the enabled toggles of a screen', () => {
    expect(countEnabledElements(a)).toBe(7);
    expect(countEnabledElements(b)).toBe(6);
  });
});

describe('getBatchTargets', () => {
  it('edits the active screen when fewer than two are selected', () => {
    expect(getBatchTargets([a, b, c], [], b)).toEqual([b]);
    expect(getBatchTargets([a, b, c], ['b'], b)).toEqual([b]);
  });

  it('edits the selected screens in list order', () => {
    expect(getBatchTargets([a, b, c], ['c', 'a'], a)).toEqual([a, c]);
  });

  it('ignores selected ids that no longer exist', () => {
    expect(getBatchTargets([a, b], ['a', 'gone'], a)).toEqual([a]);
  });
});

describe('summarizeLogo', () => {
  it('shows the default logo when nothing is uploaded', () => {
    expect(summarizeLogo([a, b])).toEqual({ kind: 'default', name: 'Default app logo' });
    expect(summarizeLogo([])).toEqual({ kind: 'default', name: 'Default app logo' });
  });

  it('shows the file name of a shared custom logo', () => {
    const withLogo = (id: string) => createDefaultPattern({ id, ...logoUploadPatch('data:image/png;base64,QUJD', 'brand.png') });
    expect(summarizeLogo([withLogo('x'), withLogo('y')])).toEqual({
      kind: 'custom',
      name: 'brand.png',
      url: 'data:image/png;base64,QUJD',
    });
  });

  it('falls back to a generic name when the file name is unknown', () => {
    const p = createDefaultPattern({ customLogoUrl: 'data:image/png;base64,QUJD' });
    expect(summarizeLogo([p]).name).toBe('Custom logo');
  });

  it('reports mixed logos', () => {
    const custom = createDefaultPattern({ id: 'x', customLogoUrl: 'data:image/png;base64,QUJD' });
    expect(summarizeLogo([custom, a])).toEqual({ kind: 'mixed', name: 'Mixed logos' });
  });
});

describe('logo patches', () => {
  it('upload sets url and name, a blank name is dropped', () => {
    expect(logoUploadPatch('data:x', ' logo.jpg ')).toEqual({ customLogoUrl: 'data:x', customLogoName: 'logo.jpg' });
    expect(logoUploadPatch('data:x', '  ').customLogoName).toBeUndefined();
  });

  it('reset clears both fields', () => {
    const patched = { ...createDefaultPattern(), ...logoUploadPatch('data:x', 'logo.jpg'), ...LOGO_RESET_PATCH };
    expect(patched.customLogoUrl).toBeUndefined();
    expect(patched.customLogoName).toBeUndefined();
  });
});
