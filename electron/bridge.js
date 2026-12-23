import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import { fetchLink } from './links.js';
import { overlayFor } from './window.js';
import { listCabinets, readSettings, removeCabinet, saveCabinet, sheets, songs, writeSettings } from './storage.js';

const LABELS = { pdf: 'PDF', dxf: 'DXF' };
const clean = (name) => String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 90) || 'Caisson';
const written = new Set();

async function choose(window, name, extension) {
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    defaultPath: `${clean(name)}.${extension}`,
    filters: [{ name: LABELS[extension] ?? extension, extensions: [extension] }],
  });
  return canceled ? null : filePath;
}

export async function renderPdf(html) {
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await page.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
    return await page.webContents.printToPDF({ pageSize: 'A4', landscape: true, printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 }, preferCSSPageSize: true });
  } finally {
    page.destroy();
  }
}

export function connect() {
  const store = async (event, name, extension, content) => {
    if (!LABELS[extension]) throw new Error('format inconnu');
    const path = await choose(BrowserWindow.fromWebContents(event.sender), name, extension);
    if (!path) return null;
    await writeFile(path, content);
    written.add(path);
    return path;
  };
  ipcMain.handle('cabinets:list', () => listCabinets());
  ipcMain.handle('cabinets:save', (_, cabinet) => saveCabinet(cabinet));
  ipcMain.handle('cabinets:remove', (_, id) => removeCabinet(id));
  ipcMain.handle('settings:read', () => readSettings());
  ipcMain.handle('settings:write', (_, settings) => writeSettings(settings));
  ipcMain.handle('sheets:save', (_, id, extension, bytes) => sheets.save(id, extension, bytes));
  ipcMain.handle('sheets:read', (_, id) => sheets.read(id));
  ipcMain.handle('sheets:remove', (_, id) => sheets.remove(id));
  ipcMain.handle('links:fetch', (_, address) => fetchLink(address));
  ipcMain.handle('songs:list', () => songs.list());
  ipcMain.handle('songs:save', (_, name, bytes) => songs.save(name, bytes));
  ipcMain.handle('songs:read', (_, name) => songs.read(name));
  ipcMain.handle('songs:remove', (_, name) => songs.remove(name));
  ipcMain.handle('export:pdf', async (event, name, html) => store(event, name, 'pdf', await renderPdf(String(html))));
  ipcMain.handle('export:text', (event, name, extension, text) => store(event, name, extension, String(text)));
  ipcMain.handle('export:reveal', (_, path) => {
    if (written.has(path)) shell.showItemInFolder(path);
  });
  ipcMain.on('window:tone', (event, tone) => BrowserWindow.fromWebContents(event.sender)?.setTitleBarOverlay(overlayFor(tone)));
}
