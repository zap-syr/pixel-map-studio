import { describe, expect, it } from 'vitest';
import {
  createDefaultSettings,
  factoryScreenDefaults,
  isSnapping,
  parseSettings,
  sameScreenValues,
  screenDefaultsFrom,
  takenFrom,
  withoutLogo,
} from './appSettings';
import { createDefaultPattern } from './defaults';

const LOGO = 'data:image/png;base64,AAAA';

describe('parseSettings', () => {
  it('gives the defaults for anything that is no settings', () => {
    for (const raw of [null, undefined, 7, 'x', [], {}]) expect(parseSettings(raw)).toEqual(createDefaultSettings());
  });

  it('keeps what fits and replaces what does not, field by field', () => {
    const parsed = parseSettings({
      scroll: 'pan',
      snapping: 'yes',
      screen: { cols: 8, rows: 0, panelResX: 1e9, colorTheme: 'pink', showLogo: false, showColorBars: 1 },
      pngName: '{name}',
      pdfName: 'a/b',
    });
    const base = createDefaultSettings();
    expect(parsed.scroll).toBe('pan');
    expect(parsed.snapping).toBe(true);
    expect(parsed.screen).toEqual({ ...base.screen, cols: 8, showLogo: false });
    expect(parsed.pngName).toBe('{name}');
    expect(parsed.pdfName).toBe(base.pdfName);
  });

  it('keeps the units, and meters for settings stored before there was a choice', () => {
    expect(createDefaultSettings().units).toBe('metric');
    expect(parseSettings({ scroll: 'pan' }).units).toBe('metric');
    expect(parseSettings({ units: 'imperial' }).units).toBe('imperial');
    expect(parseSettings({ units: 'yards' }).units).toBe('metric');
  });

  it('takes a logo only as a small PNG or JPEG', () => {
    const logo = { customLogoUrl: LOGO, customLogoName: 'crew.png' };
    expect(parseSettings({ screen: logo }).screen).toMatchObject(logo);
    expect(parseSettings({ screen: { customLogoUrl: 'data:text/html;base64,AAAA' } }).screen).not.toHaveProperty(
      'customLogoUrl',
    );
  });
});

describe('screen defaults', () => {
  it('are a screen without its id, name and removed panels', () => {
    const pattern = createDefaultPattern({ cols: 3, screenName: 'SL', removedPanels: ['1,1'], customLogoUrl: LOGO });
    const defaults = screenDefaultsFrom(pattern);
    expect(defaults).toEqual({ ...factoryScreenDefaults(), cols: 3, customLogoUrl: LOGO });
    expect(screenDefaultsFrom({ ...pattern, customLogoUrl: undefined, customLogoName: 'x' })).not.toHaveProperty(
      'customLogoName',
    );
  });

  it('taken from a screen bring its logo or take the uploaded one away', () => {
    const own = createDefaultPattern({ customLogoUrl: LOGO, customLogoName: 'a.png' });
    expect({ customLogoUrl: 'old', ...takenFrom(own) }).toMatchObject({ customLogoUrl: LOGO, customLogoName: 'a.png' });
    const plain = takenFrom(createDefaultPattern({ rows: 4 }));
    expect({ customLogoUrl: 'old', ...plain }).toMatchObject({ rows: 4, customLogoUrl: undefined });
  });

  it('can be put back without touching the logo', () => {
    const own = screenDefaultsFrom(createDefaultPattern({ cols: 7, customLogoUrl: LOGO }));
    expect({ customLogoUrl: 'kept', ...withoutLogo(own) }).toMatchObject({ cols: 7, customLogoUrl: 'kept' });
  });

  it('are the same whatever their logo is', () => {
    const base = factoryScreenDefaults();
    expect(sameScreenValues(base, { ...base, customLogoUrl: LOGO })).toBe(true);
    expect(sameScreenValues({ ...base, customLogoUrl: LOGO }, base)).toBe(true);
    expect(sameScreenValues(base, { ...base, rows: 2 })).toBe(false);
  });
});

describe('cabling defaults', () => {
  const read = (cabling: unknown) => parseSettings({ cabling }).cabling;

  it('are read field by field, and what does not fit is the default', () => {
    const own = { family: 'brompton', device: null, backup: true, supply: { voltage: 120, phases: 1 } };
    expect(read(own)).toMatchObject({ family: 'brompton', backup: true, supply: { voltage: 120, phases: 1, breakerA: 16 } });
    const bad = { family: 'nobody', backup: 'yes', supply: { voltage: -5, phases: 2, loadPercent: 400 } };
    expect(read(bad)).toEqual(createDefaultSettings().cabling);
    expect(read('x')).toEqual(createDefaultSettings().cabling);
  });
});

it('turns snapping over while Alt is held', () => {
  expect(isSnapping(true, false)).toBe(true);
  expect(isSnapping(true, true)).toBe(false);
  expect(isSnapping(false, false)).toBe(false);
  expect(isSnapping(false, true)).toBe(true);
});
