import { app, BrowserWindow } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
<rect x="6" y="6" width="244" height="244" rx="52" fill="#171617"/>
<g fill="none" stroke="#ecd3a3" stroke-width="17" stroke-linejoin="miter">
<path d="M52 104V58h152v140H52"/><path d="M100 198v-94h62v52"/></g>
<path d="M92 112v76L62 166v-32z" fill="#e5482d"/></svg>`;
const sizes = [256, 128, 64, 48, 32, 24, 16];

app.whenReady().then(async () => {
  const page = new BrowserWindow({ show: false });
  await page.loadURL('data:text/html,<canvas></canvas>');
  const images = await page.webContents.executeJavaScript(`(async () => {
    const image = new Image();
    image.src = 'data:image/svg+xml;base64,${Buffer.from(art).toString('base64')}';
    await image.decode();
    return ${JSON.stringify(sizes)}.map((size) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, size, size);
      return canvas.toDataURL('image/png').split(',')[1];
    });
  })()`);
  const files = images.map((image) => Buffer.from(image, 'base64'));
  const head = Buffer.alloc(6 + 16 * files.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(files.length, 4);
  let offset = head.length;
  files.forEach((file, i) => {
    const at = 6 + 16 * i;
    head[at] = head[at + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(file.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += file.length;
  });
  const build = join(import.meta.dirname, '..', 'build');
  await writeFile(join(build, 'icon.ico'), Buffer.concat([head, ...files]));
  await writeFile(join(build, 'icon.png'), files[0]);
  app.quit();
});
