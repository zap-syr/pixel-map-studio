// The desktop app against the Vite dev server: `npm run electron:dev`. Extra arguments go to Vite's port:
// `npm run electron:dev -- 5187`. A change under electron/ needs a restart.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { buildElectron } from './build-electron.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv[2]) || undefined;

await buildElectron();
const server = await createServer({ root, server: { port } });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('The dev server has no local address');

const electron = createRequire(import.meta.url)('electron');
const child = spawn(electron, [root], { stdio: 'inherit', env: { ...process.env, SCREENMAP_DEV_URL: url } });
child.on('close', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
