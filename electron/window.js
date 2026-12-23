import { BrowserWindow, protocol } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const root = join(import.meta.dirname, '..', 'app');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export const HOME = 'submaker://app/index.html';

export function declareScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'submaker', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
}

export function serveApp() {
  protocol.handle('submaker', async (request) => {
    const file = normalize(join(root, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(root + sep)) return new Response(null, { status: 403 });
    try {
      return new Response(await readFile(file), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

export const overlayFor = (tone) => ({ color: '#00000000', symbolColor: tone === 'dark' ? '#f1eeea' : '#161616', height: 46 });

export function createWindow(options = {}) {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'SubMaker',
    backgroundColor: '#c6c2be',
    titleBarStyle: 'hidden',
    titleBarOverlay: overlayFor('light'),
    ...options,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      ...options.webPreferences,
    },
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  return window;
}
