// Bundles the scripts of the desktop app into dist-electron/ with the Vite that builds the web app.
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { appInfoDefine } from './app-info.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const external = ['electron', ...builtinModules, ...builtinModules.map((name) => `node:${name}`)];

export async function buildElectron() {
  // A build each: a sandboxed preload cannot require a chunk shared with the main process. fileWorker is the script
  // of the utility process that makes the file calls
  for (const [index, name] of ['main', 'preload', 'fileWorker'].entries()) {
    await build({
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'warn',
      define: appInfoDefine,
      build: {
        outDir: 'dist-electron',
        emptyOutDir: index === 0,
        target: 'node24',
        minify: false,
        lib: { entry: `electron/${name}.ts`, formats: ['cjs'], fileName: () => `${name}.cjs` },
        rolldownOptions: { external, platform: 'node' },
      },
    });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildElectron();
