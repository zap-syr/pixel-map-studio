// Installers: `npm run dist:win` on Windows, `npm run dist:mac` on macOS.

// Without a certificate the macOS app gets an ad-hoc signature, which Apple Silicon needs to start it at all.
// Setting CSC_LINK (with CSC_KEY_PASSWORD) switches real signing on, and the Apple ID variables notarization.
const signed = Boolean(process.env.CSC_LINK || process.env.CSC_NAME);
const notarized = signed && Boolean(process.env.APPLE_ID || process.env.APPLE_API_KEY);

/** @type {import('electron-builder').Configuration} */
export default {
  appId: 'io.github.zapsyr.pixelmapstudio',
  productName: 'PixelMap Studio',
  copyright: 'Copyright (c) 2026 Aleksei Vlasov',
  directories: { output: 'release', buildResources: 'build' },
  // Vite bundles every runtime package into dist/, so node_modules stay out
  files: ['dist/**', 'dist-electron/**', 'package.json', '!**/node_modules/**'],
  electronLanguages: ['en-US'],
  // There are no native modules
  npmRebuild: false,
  // Releases are made by the GitHub workflow, never by the build
  publish: null,
  // A double click on a project file opens it, with the icon of the app. NSIS writes this for the user or for
  // the computer, as the installation is made; build/installer.nsh has what electron-builder leaves out
  fileAssociations: [
    {
      ext: 'pixelmap',
      name: 'PixelMap Studio project',
      description: 'PixelMap Studio project',
      role: 'Editor',
      rank: 'Owner',
    },
  ],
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
  },
  nsis: {
    // Fixed names keep the releases/latest/download links valid
    artifactName: 'PixelMapStudio-Setup.${ext}',
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    // Preselects "anyone who uses this computer" (Program Files) on a clean PC, "only for me" stays on the same page.
    // An existing installation keeps its own mode preselected
    selectPerMachineByDefault: true,
    installerIcon: 'build/icons/icon.ico',
    uninstallerIcon: 'build/icons/icon.ico',
    uninstallDisplayName: 'PixelMap Studio ${version}',
    deleteAppDataOnUninstall: false,
    differentialPackage: false,
  },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    icon: 'build/icons/icon.icns',
    category: 'public.app-category.utilities',
    ...(signed ? {} : { identity: '-', hardenedRuntime: false }),
    ...(notarized ? {} : { notarize: false }),
  },
  dmg: {
    artifactName: 'PixelMapStudio-macOS-${arch}.${ext}',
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
