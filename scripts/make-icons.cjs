// Makes build/icons/icon.ico and icon.icns from the SVG sources next to them: `npm run icons`.
// Runs in Electron, whose Chromium draws the SVGs, so no image library is needed.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { app, BrowserWindow } = require('electron');

const dir = join(__dirname, '..', 'build', 'icons');

/** Windows has a drawing of its own for every small size. */
const WINDOWS = [16, 20, 24, 32, 48, 64, 128, 256].map((size) => ({
  size,
  source: size < 64 ? `icon-windows-${size}.svg` : 'icon-windows.svg',
  margin: 0,
}));

/** On the macOS grid the plate covers 824 of 1024; the two smallest sizes are drawn on whole pixels. */
const plate = (size) => ({ size, source: 'icon-macos-light.svg', margin: Math.round((size * 100) / 1024) });
const small = (size) => ({ size, source: `mark-small-${size}.svg`, margin: 0 });
const MAC = [
  ['icp4', small(16)],
  ['icp5', small(32)],
  ['ic11', small(32)], // 16 pt at 2x
  ['ic12', plate(64)], // 32 pt at 2x
  ['ic07', plate(128)],
  ['ic13', plate(256)], // 128 pt at 2x
  ['ic08', plate(256)],
  ['ic14', plate(512)], // 256 pt at 2x
  ['ic09', plate(512)],
  ['ic10', plate(1024)], // 512 pt at 2x
];

/** RGBA pixels and PNG of one drawing. */
async function draw(window, { size, source, margin }) {
  const svg = readFileSync(join(dir, source)).toString('base64');
  const result = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, ${margin}, ${margin}, ${size - 2 * margin}, ${size - 2 * margin});
      const bytes = context.getImageData(0, 0, ${size}, ${size}).data;
      let binary = '';
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      resolve({ rgba: btoa(binary), png: canvas.toDataURL('image/png').split(',')[1] });
    };
    image.onerror = () => reject(new Error('Cannot draw ${source}'));
    image.src = 'data:image/svg+xml;base64,${svg}';
  })`);
  return { rgba: Buffer.from(result.rgba, 'base64'), png: Buffer.from(result.png, 'base64') };
}

/** A 32-bit bitmap as an .ico holds it: bottom-up BGRA, followed by the (unused) 1-bit mask. */
function bitmap(size, rgba) {
  const maskRow = Math.ceil(size / 32) * 4;
  const data = Buffer.alloc(40 + size * size * 4 + maskRow * size);
  data.writeUInt32LE(40, 0);
  data.writeInt32LE(size, 4);
  data.writeInt32LE(size * 2, 8);
  data.writeUInt16LE(1, 12);
  data.writeUInt16LE(32, 14);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const to = 40 + (y * size + x) * 4;
      data[to] = rgba[from + 2];
      data[to + 1] = rgba[from + 1];
      data[to + 2] = rgba[from];
      data[to + 3] = rgba[from + 3];
    }
  }
  return data;
}

function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + i * 16;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

function icns(entries) {
  const blocks = entries.map(([type, png]) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(8 + blocks.reduce((sum, block) => sum + block.length, 0), 4);
  return Buffer.concat([head, ...blocks]);
}

async function main() {
  await app.whenReady();
  const window = new BrowserWindow({ show: false });
  await window.loadURL('about:blank');

  const windows = [];
  for (const spec of WINDOWS) {
    const { rgba, png } = await draw(window, spec);
    // PNG only for the largest size, as Windows expects
    windows.push({ size: spec.size, data: spec.size === 256 ? png : bitmap(spec.size, rgba) });
  }
  writeFileSync(join(dir, 'icon.ico'), ico(windows));

  const mac = [];
  for (const [type, spec] of MAC) mac.push([type, (await draw(window, spec)).png]);
  writeFileSync(join(dir, 'icon.icns'), icns(mac));

  // With a folder as argument, the drawings are also written there to be looked at
  const preview = process.argv[2];
  if (preview) {
    for (const spec of WINDOWS) writeFileSync(join(preview, `win-${spec.size}.png`), (await draw(window, spec)).png);
    for (const [type, spec] of MAC) writeFileSync(join(preview, `mac-${type}-${spec.size}.png`), (await draw(window, spec)).png);
  }
}

main().then(
  () => app.quit(),
  (error) => {
    console.error(error);
    app.exit(1);
  },
);
