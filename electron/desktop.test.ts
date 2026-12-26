import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAppFile } from './appFiles.ts';
import { cleanFileName } from './fileNames.ts';
import { boundsToSave, parseWindowState, placeWindow, type Bounds } from './windowBounds.ts';

describe('resolveAppFile', () => {
  const root = resolve('dist');

  it('serves files of the app folder', () => {
    expect(resolveAppFile(root, 'app://bundle/')).toBe(resolve(root, 'index.html'));
    expect(resolveAppFile(root, 'app://bundle/assets/a%20b.js?x=1')).toBe(resolve(root, 'assets/a b.js'));
  });

  it('refuses everything else', () => {
    for (const url of [
      'app://other/index.html',
      'file:///etc/passwd',
      'app://bundle/..%2f..%2fpackage.json',
      'app://bundle/..%5c..%5cpackage.json',
      'app://bundle/a%00.js',
      'app://bundle/%E0%A4%A',
    ]) {
      const file = resolveAppFile(root, url);
      // On macOS a backslash is an ordinary character of a name inside the folder
      if (file !== null) expect(file.startsWith(root)).toBe(true);
    }
    expect(resolveAppFile(root, 'app://bundle/..%2f..%2fpackage.json')).toBeNull();
    expect(resolveAppFile(root, 'app://other/index.html')).toBeNull();
  });
});

describe('cleanFileName', () => {
  it('keeps a good name', () => {
    expect(cleanFileName('Grid-Main-3840x1920.png')).toBe('Grid-Main-3840x1920.png');
    // The export of the panel presets
    expect(cleanFileName('panel-presets.json')).toBe('panel-presets.json');
  });

  it('never returns a path or a name Windows cannot write', () => {
    expect(cleanFileName('..\\..\\evil.png')).toBe('_.._evil.png');
    expect(cleanFileName('/etc/passwd.pdf')).toBe('_etc_passwd.pdf');
    expect(cleanFileName('CON.smstudio')).toBe('_CON.smstudio');
    expect(cleanFileName('...png')).toBe('file.png');
  });

  it('cuts a long name to what every system can store', () => {
    // Two bytes each in UTF-8
    expect(cleanFileName(`${'\u0416'.repeat(200)}.png`)).toBe(`${'\u0416'.repeat(120)}.png`);
    // Four bytes each, after one of a single byte: none is cut in half
    expect(cleanFileName(`a${'\u{1F600}'.repeat(100)}.png`)).toBe(`a${'\u{1F600}'.repeat(59)}.png`);
  });

  it('refuses other kinds of files', () => {
    expect(cleanFileName('run.exe')).toBeNull();
    expect(cleanFileName('png')).toBeNull();
    expect(cleanFileName('a.constructor')).toBeNull();
    expect(cleanFileName(5)).toBeNull();
  });
});

describe('window place', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('restores a window that is on a display', () => {
    const saved = { x: 100, y: 50, width: 1300, height: 800 };
    expect(placeWindow(saved, [screen])).toEqual(saved);
  });

  it('centers a window whose display is gone and keeps it in bounds', () => {
    expect(placeWindow({ x: 3000, y: 50, width: 2500, height: 100 }, [screen])).toEqual({ width: 1920, height: 640 });
    expect(placeWindow(undefined, [screen])).toEqual({ width: 1440, height: 900 });
  });

  it('ignores a damaged state file', () => {
    expect(parseWindowState('{')).toBeNull();
    expect(parseWindowState('{"bounds":{"x":1}}')).toBeNull();
    expect(parseWindowState('{"bounds":{"x":1,"y":2,"width":3,"height":4}}')?.maximized).toBe(false);
  });

  it('gives whole numbers only, which is all the window takes', () => {
    const state = parseWindowState('{"bounds":{"x":120.5,"y":-0.4,"width":1440.2,"height":899.6}}');
    expect(state?.bounds).toEqual({ x: 121, y: 0, width: 1440, height: 900 });
    expect(Object.is(parseWindowState('{"bounds":{"x":-0,"y":0,"width":3,"height":4}}')?.bounds.x, 0)).toBe(true);
    for (const x of ['1e300', '-3000000000', '"5"', 'null']) {
      expect(parseWindowState(`{"bounds":{"x":${x},"y":2,"width":3,"height":4}}`)).toBeNull();
    }
  });
});

describe('remembered window bounds', () => {
  // As Chromium converts between the units of the page and pixels: the far edges are rounded outwards
  const convert = ({ x, y, width, height }: Bounds, factor: number): Bounds => {
    const [left, top] = [Math.floor(x * factor), Math.floor(y * factor)];
    return { x: left, y: top, width: Math.ceil((x + width) * factor) - left, height: Math.ceil((y + height) * factor) - top };
  };
  const readBack = (bounds: Bounds, scale: number) => convert(convert(bounds, scale), 1 / scale);
  const start = { x: 241, y: 71, width: 1440, height: 900 };

  it('would grow with every start if what is read back were saved', () => {
    let saved: Bounds = start;
    for (let i = 0; i < 4; i++) saved = readBack(saved, 1.25);
    expect(saved.width).toBeGreaterThan(start.width);
  });

  it('stays the same over any number of starts without a change', () => {
    for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
      for (const offset of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const first = { ...start, x: start.x + offset, y: start.y + offset };
        let saved: Bounds = first;
        for (let i = 0; i < 10; i++) {
          const got = readBack(saved, scale);
          saved = boundsToSave(got, saved, got);
        }
        expect(saved).toEqual(first);
      }
    }
  });

  it('keeps the size through a move, whatever the reading does there', () => {
    const got = { ...start, width: 1441, height: 901 };
    expect(boundsToSave({ x: 500, y: 90, width: 1442, height: 899 }, start, got)).toEqual({ ...start, x: 500, y: 90 });
  });

  it('takes a size the user chose, also a small change in place', () => {
    const got = { ...start, width: 1441 };
    expect(boundsToSave({ ...got, width: 1442 }, start, got)).toEqual({ ...start, width: 1442 });
    expect(boundsToSave({ x: 300, y: 71, width: 1600, height: 1000 }, start, got)).toEqual({
      x: 300,
      y: 71,
      width: 1600,
      height: 1000,
    });
  });

  it('takes the place of a window that was centered', () => {
    const got = { ...start, width: 1441 };
    expect(boundsToSave(got, { width: 1440, height: 900 }, got)).toEqual(start);
  });
});
