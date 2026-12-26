import { describe, expect, it } from 'vitest';
import { addRecent, macLabel, MAX_RECENT, recentLabels, samePath } from './recentList.ts';

let ids = 0;
const newId = () => `id-${++ids}`;
const add = (paths: string[], windows = true) =>
  paths.reduce<ReturnType<typeof addRecent>>((list, path) => addRecent(list, path, newId, windows), []);

describe('the list of recent files', () => {
  it('has the newest first and at most ten', () => {
    const paths = Array.from({ length: MAX_RECENT + 2 }, (_, i) => `D:\\Shows\\${i}.smstudio`);
    const list = add(paths);
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]?.path).toBe(paths.at(-1));
    expect(list.map((entry) => entry.path)).not.toContain(paths[1]);
  });

  it('has a file once, whatever the case and slashes on Windows, and keeps its id', () => {
    const before = add(['D:\\Shows\\Tour.smstudio', 'D:\\Shows\\Other.smstudio']);
    const list = addRecent(before, 'd:/shows/TOUR.smstudio', newId, true);
    expect(list.map((entry) => entry.path)).toEqual(['d:/shows/TOUR.smstudio', 'D:\\Shows\\Other.smstudio']);
    expect(list[0]?.id).toBe(before[1]?.id);
  });

  it('tells files of another case apart elsewhere', () => {
    expect(add(['/shows/Tour.smstudio', '/shows/tour.smstudio'], false)).toHaveLength(2);
    expect(samePath('/shows//Tour.smstudio', '/shows/Tour.smstudio', false)).toBe(true);
    expect(samePath('\\\\server\\share\\a.smstudio', '//Server/Share/a.smstudio', true)).toBe(true);
  });
});

describe('the names of recent files', () => {
  const names = (paths: string[], windows = true) =>
    recentLabels(paths, windows).map(({ name, folder }) => (folder ? `${name} | ${folder}` : name));

  it('leaves out the extension of project files and shows every other', () => {
    const paths = ['D:\\a\\Tour.smstudio', 'D:\\a\\Gala.SMSTUDIO', 'D:\\a\\Launch.json', 'D:\\a\\Old.pixelmap'];
    expect(names(paths)).toEqual(['Tour', 'Gala', 'Launch.json', 'Old.pixelmap']);
    expect(names(['D:\\a\\.smstudio'])).toEqual(['.smstudio']);
  });

  it('adds the shortest telling end of the folder to equal names only', () => {
    const paths = ['D:\\Tours\\Berlin\\Show.smstudio', 'D:\\Tours\\Paris\\show.smstudio', 'D:\\Tours\\Gala.smstudio'];
    expect(names(paths)).toEqual(['Show | Berlin', 'show | Paris', 'Gala']);
  });

  it('takes more of the folder where its end is shared', () => {
    const paths = ['D:\\2026\\Tour\\Show.smstudio', 'D:\\2027\\Tour\\Show.smstudio', 'E:\\Show.smstudio'];
    expect(names(paths)).toEqual(['Show | 2026\\Tour', 'Show | 2027\\Tour', 'Show | E:']);
    expect(names(['D:\\Tour\\Show.smstudio', 'D:\\X\\Tour\\Show.smstudio'])).toEqual([
      'Show | D:\\Tour',
      'Show | X\\Tour',
    ]);
  });

  it('works with the paths of macOS', () => {
    expect(names(['/Users/a/Berlin/Show.smstudio', '/Show.smstudio'], false)).toEqual(['Show | Berlin', 'Show | /']);
  });

  it('cuts long labels of the system menu, keeping the folder', () => {
    expect(macLabel({ name: 'Stadium North Stand - Ribbon, Main Wall' })).toBe('Stadium North Stand - Ribbon...');
    expect(macLabel({ name: 'Exactly thirty one characters..' })).toBe('Exactly thirty one characters..');
    expect(macLabel({ name: 'Show', folder: 'Berlin' })).toBe('Show - Berlin');
    const long = macLabel({ name: 'Stadium North Stand - Ribbon', folder: 'A folder with a very long name' });
    expect(long).toBe('Stadium N... - A folder with...');
    expect(long.length).toBeLessThanOrEqual(31);
  });
});
