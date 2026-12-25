// Installers: `npm run dist:win` on Windows, `npm run dist:mac` on macOS.

import { readFileSync } from 'node:fs';

// The name and the copyright, which the app shows in About too
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Without a certificate the macOS app gets an ad-hoc signature, which Apple Silicon needs to start it at all.
// Setting CSC_LINK (with CSC_KEY_PASSWORD) switches real signing on, and the Apple ID variables notarization.
const signed = Boolean(process.env.CSC_LINK || process.env.CSC_NAME);
const notarized = signed && Boolean(process.env.APPLE_ID || process.env.APPLE_API_KEY);

// The project file: the name Explorer and Finder show, and the identifier of the type on macOS
const FILE_TYPE_NAME = 'ScreenMap Studio project';
const FILE_TYPE_UTI = 'io.github.zapsyr.screenmapstudio.project';

/** @type {import('electron-builder').Configuration} */
export default {
  appId: 'io.github.zapsyr.screenmapstudio',
  productName: pkg.productName,
  copyright: pkg.copyright,
  directories: { output: 'release', buildResources: 'build' },
  // Vite bundles every runtime package into dist/, so node_modules stay out
  files: ['dist/**', 'dist-electron/**', 'package.json', '!**/node_modules/**'],
  electronLanguages: ['en-US'],
  // There are no native modules
  npmRebuild: false,
  // Releases are made by the GitHub workflow, never by the build
  publish: null,
  // What the app never uses is switched off in the Electron binary
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icons/icon.ico',
    // A double click on a project file opens it, with the icon of the app. NSIS writes this for the user or for
    // the computer, as the installation is made. `name` is the ProgID (no spaces, with a version) and
    // `description` the type shown in Explorer; build/installer.nsh has what electron-builder leaves out
    fileAssociations: [{ ext: 'smstudio', name: 'ScreenMapStudio.Project.1', description: FILE_TYPE_NAME }],
  },
  nsis: {
    // Fixed names keep the releases/latest/download links valid
    artifactName: 'ScreenMapStudio-Setup.${ext}',
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    // Preselects "anyone who uses this computer" (Program Files) on a clean PC, "only for me" stays on the same page.
    // An existing installation keeps its own mode preselected
    selectPerMachineByDefault: true,
    installerIcon: 'build/icons/icon.ico',
    uninstallerIcon: 'build/icons/icon.ico',
    uninstallDisplayName: 'ScreenMap Studio ${version}',
    deleteAppDataOnUninstall: false,
    differentialPackage: false,
  },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    icon: 'build/icons/icon.icns',
    category: 'public.app-category.utilities',
    // The file type is written out here: what `fileAssociations` makes has the extension only, with no identifier,
    // and beside an entry of our own it would be a second one
    extendInfo: {
      UTExportedTypeDeclarations: [
        {
          UTTypeIdentifier: FILE_TYPE_UTI,
          UTTypeDescription: FILE_TYPE_NAME,
          UTTypeConformsTo: ['public.json', 'public.data'],
          UTTypeTagSpecification: { 'public.filename-extension': ['smstudio'] },
        },
      ],
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: FILE_TYPE_NAME,
          CFBundleTypeRole: 'Editor',
          LSHandlerRank: 'Owner',
          LSItemContentTypes: [FILE_TYPE_UTI],
          CFBundleTypeIconFile: 'icon.icns',
        },
      ],
    },
    ...(signed ? {} : { identity: '-', hardenedRuntime: false }),
    ...(notarized ? {} : { notarize: false }),
  },
  dmg: {
    artifactName: 'ScreenMapStudio-macOS-${arch}.${ext}',
    // The default adds the processor to the name of the volume
    title: '${productName} ${version}',
    // The size of the window is that of the picture; background@2x.png next to it is found by its name
    background: 'build/dmg/background.png',
    iconSize: 128,
    iconTextSize: 13,
    contents: [
      { x: 180, y: 214 },
      { x: 480, y: 214, type: 'link', path: '/Applications' },
    ],
    writeUpdateInfo: false,
  },
};
