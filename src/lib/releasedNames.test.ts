/**
 * The file names of 1.1.0. With the default templates they must not change: people match exported files by name.
 * The one exception: an empty Version leaves nothing, where 1.1.0 wrote "v1.0".
 */
import { describe, expect, it } from 'vitest';
import { createDefaultPdfMetadata, pdfFileName } from '../services/pdfLayout';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import { canvasFileName } from './exportCanvas';
import { patternFileName } from './exportPng';
import { projectorFileName, surfaceFileName } from './exportProjection';
import { projectFileName } from './projectFile';

describe('the file names of 1.1.0', () => {
  it('names screens and canvases, unnamed ones too', () => {
    const screen = (screenName: string) =>
      patternFileName(createDefaultPattern({ screenName, cols: 2, rows: 1, panelResX: 100, panelResY: 50 }));
    expect(screen('Main wall')).toBe('Grid-Main_wall-200x50.png');
    expect(screen(' ')).toBe('Grid-pattern-200x50.png');
    const canvas = (name: string) => canvasFileName({ id: 'c', name, items: [] }, 1920, 1080);
    expect(canvas('Canvas 1')).toBe('Grid-Canvas_1-1920x1080.png');
    expect(canvas('')).toBe('Grid-canvas-1920x1080.png');
  });

  it('names surfaces, and projectors without their spaces', () => {
    const surface = createDefaultSurface({
      name: 'Stage wall', widthM: 6.5, heightM: 4, across: 1, down: 1, projectorRes: 'wuxga',
    });
    expect(surfaceFileName(surface, 'metric')).toMatch(/^Projection-Stage_wall-6\.5x4m-\d+x\d+\.png$/);
    // Feet came later: only the size is written differently, the surface name follows the same rules
    expect(surfaceFileName(surface, 'imperial')).toMatch(/^Projection-Stage_wall-21ft4inx13ft1in-\d+x\d+\.png$/);
    expect(surfaceFileName({ ...surface, name: ' ' }, 'imperial')).toMatch(/^Projection-surface-21ft4inx13ft1in-/);
    expect(projectorFileName({ surface, index: 0 })).toBe('Projection-Stage_wall-PJ1-1755x1080.png');
    const named = { ...surface, name: '', projectorNames: { 0: 'Front left' } };
    expect(projectorFileName({ surface: named, index: 0 })).toBe('Projection-surface-Frontleft-1755x1080.png');
  });

  it('names the PDF and the project file', () => {
    const meta = createDefaultPdfMetadata('Summer tour', new Date(2026, 9, 3));
    expect(pdfFileName(meta)).toBe('ScreenMap-Summer_tour-v1.0.pdf');
    expect(pdfFileName({ ...meta, projectName: ' ' })).toBe('ScreenMap-project-v1.0.pdf');
    expect(projectFileName('Summer tour')).toBe('Summer_tour.smstudio');
    expect(projectFileName('')).toBe('project.smstudio');
  });
});
