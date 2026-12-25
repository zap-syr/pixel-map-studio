/** The file type is named in the configuration of the installers, in the NSIS script and in the app: all agree. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROJECT_FILE_EXTENSION } from '../src/types/project.ts';

interface Config {
  appId: string;
  fileAssociations?: unknown;
  win: { fileAssociations: { ext: string; name: string }[] };
  mac: {
    fileAssociations?: unknown;
    extendInfo: {
      UTExportedTypeDeclarations: {
        UTTypeIdentifier: string;
        UTTypeTagSpecification: { 'public.filename-extension': string[] };
      }[];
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

  it('has the extension the app writes, on both systems', () => {
    const extension = PROJECT_FILE_EXTENSION.slice(1);
    expect(config.win.fileAssociations[0]?.ext).toBe(extension);
    const [exported] = config.mac.extendInfo.UTExportedTypeDeclarations;
    expect(exported?.UTTypeTagSpecification['public.filename-extension']).toEqual([extension]);
  });

  it('lets the NSIS script touch no registry key but those of its own file type', () => {
    const script = read('../build/installer.nsh');
    // The key of the extension is shared with other programs, and electron-builder removes that of the ProgID
    expect(script).not.toMatch(/^\s*DeleteRegKey\b/m);
    const keys = [...script.matchAll(/Software\\Classes\\([^\\"]+)/g)].map((match) => match[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(['${PROGID}', PROJECT_FILE_EXTENSION]).toContain(key);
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
