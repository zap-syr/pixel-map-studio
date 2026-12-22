import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import { describeEditedScreen, getCanvasMetrics, getScreenMetrics } from './screenLabels';

describe('describeEditedScreen', () => {
  it('names a single screen without a prefix', () => {
    const note = describeEditedScreen({ name: 'CENTER', selectedCount: 1 });
    expect(note).toMatchObject({ prefix: '', name: 'CENTER', suffix: '', text: 'CENTER' });
  });

  it('puts the comma right after the name for a multi-selection', () => {
    const note = describeEditedScreen({ name: 'CENTER', selectedCount: 3 });
    expect(note.text).toBe('Editing CENTER, 3 selected');
    expect(note.text).not.toContain(' ,');
    expect(note.suffix).toBe(', 3 selected');
  });

  it('names the group that hides the edited screen', () => {
    expect(describeEditedScreen({ name: 'WING', selectedCount: 1, hiddenInGroup: 'Stage left' }).text).toBe('WING (in Stage left)');
    expect(describeEditedScreen({ name: 'WING', selectedCount: 2, hiddenInGroup: 'Group 1' }).text).toBe(
      'Editing WING, 2 selected (in Group 1)',
    );
  });

  it('falls back to Untitled for a blank name', () => {
    expect(describeEditedScreen({ name: '  ', selectedCount: 1 }).name).toBe('Untitled');
  });
});

describe('getScreenMetrics', () => {
  it('lists resolution, physical size and panel count', () => {
    const p = createDefaultPattern({ cols: 8, rows: 4, panelResX: 384, panelResY: 384, physicalWidthMm: 1000, physicalHeightMm: 1000 });
    expect(getScreenMetrics(p)).toEqual(['3072 x 1536 px', '8 x 4 m', '32 panels']);
  });

  it('counts the removed panels', () => {
    const p = createDefaultPattern({ cols: 2, rows: 2, removedPanels: ['1,1'] });
    expect(getScreenMetrics(p)[2]).toBe('3 of 4 panels');
  });

  it('uses the singular for one panel', () => {
    expect(getScreenMetrics(createDefaultPattern({ cols: 1, rows: 1 }))[2]).toBe('1 panel');
  });
});

describe('getCanvasMetrics', () => {
  const resolution = { width: 4200, height: 2016 };

  it('says so for an empty canvas', () => {
    expect(getCanvasMetrics({ resolution: { width: 0, height: 0 }, screenCount: 0, selectedCount: 0 })).toEqual([
      'No screens on the canvas',
    ]);
  });

  it('shows the total and the screen count', () => {
    expect(getCanvasMetrics({ resolution, screenCount: 3, selectedCount: 0 })).toEqual(['Total 4200 x 2016 px', '3 screens']);
    expect(getCanvasMetrics({ resolution, screenCount: 1, selectedCount: 0 })[1]).toBe('1 screen');
  });

  it('describes a single selected screen and a multi-selection', () => {
    expect(
      getCanvasMetrics({
        resolution,
        screenCount: 3,
        selectedCount: 1,
        selectedName: 'CENTER',
        selectionSize: { width: 1920, height: 1080 },
      })[2],
    ).toBe('Selected CENTER, 1920 x 1080 px');
    expect(
      getCanvasMetrics({ resolution, screenCount: 3, selectedCount: 2, selectionSize: { width: 3840, height: 1080 } })[2],
    ).toBe('2 selected, 3840 x 1080 px');
  });
});
