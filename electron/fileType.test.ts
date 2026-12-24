/** The file type is named in the configuration of the installers, in the NSIS script and in the app: all agree. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Config {
  appId: string;
  fileAssociations?: unknown;
  win: { fileAssociations: { ext: string; name: string }[] };
  mac: {
    fileAssociations?: unknown;
    extendInfo: {
      UTExportedTypeDeclarations: { UTTypeIdentifier: string }[];
      CFBundleDocumentTypes: { LSItemContentTypes: string[] }[];
    };
  };
}

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const url = new URL('../electron-builder.config.mjs', import.meta.url).href;
const config = ((await import(/* @vite-ignore */ url)) as { default: Config }).default;

describe('the file type of a project', () => {
  it('has a ProgID by the rules of Windows, the one the NSIS script writes to', () => {
    const [association, ...others] = config.win.fileAssociations;
    expect(others).toEqual([]);
    expect(association?.name).toMatch(/^[A-Za-z0-9]+\.[A-Za-z0-9]+\.\d+$/);
    expect(read('../build/installer.nsh')).toContain(`!define PROGID "${association?.name}"`);
  });

  it('has no key deleted by the NSIS script but its own ProgIDs', () => {
    // Keys of the extension are shared with other programs
    const deleted = read('../build/installer.nsh').match(/^\s*DeleteRegKey\b.*$/gm) ?? [];
    expect(deleted.length).toBeGreaterThan(0);
    for (const line of deleted) expect(line.trim()).toMatch(/^DeleteRegKey \S+ "Software\\Classes\\\$\{(OLD_)?PROGID\}"$/);
  });

  it('gives the file type the AppUserModelID of the process', () => {
    expect(read('./main.ts')).toContain(`app.setAppUserModelId('${config.appId}')`);
  });

  it('has one entry on macOS, for the type it exports', () => {
    const { UTExportedTypeDeclarations: exported, CFBundleDocumentTypes: documents } = config.mac.extendInfo;
    expect([exported.length, documents.length]).toEqual([1, 1]);
    expect(documents[0]?.LSItemContentTypes).toEqual([exported[0]?.UTTypeIdentifier]);
    expect(exported[0]?.UTTypeIdentifier.startsWith(`${config.appId}.`)).toBe(true);
    // electron-builder would add entries of its own for these
    expect([config.fileAssociations, config.mac.fileAssociations]).toEqual([undefined, undefined]);
  });
});
