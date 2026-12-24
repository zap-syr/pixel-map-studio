// What the app says about itself (name, version, copyright, license), all from package.json. Put into the web
// app, the main process and the tests at build time as `__APP_INFO__` (see src/lib/appInfo.ts).
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const appInfoDefine = {
  __APP_INFO__: JSON.stringify({
    name: pkg.productName,
    version: pkg.version,
    copyright: pkg.copyright,
    license: pkg.license,
  }),
};
