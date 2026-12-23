import { app, screen } from 'electron';
import { HOME, createWindow, declareScheme, serveApp } from './window.js';
import { connect } from './bridge.js';
import { inherit, readSettings, writeSettings } from './storage.js';

declareScheme();
app.setAppUserModelId('fr.gloxiou.submaker');

let window = null;

const onScreen = (frame) =>
  frame && screen.getAllDisplays().some(({ workArea: area }) => frame.x < area.x + area.width - 80 && frame.x + frame.width > area.x + 80 && frame.y >= area.y - 10 && frame.y < area.y + area.height - 60);

async function open() {
  await inherit().catch((error) => console.error(error));
  serveApp();
  connect();
  const { frame } = await readSettings();
  window = createWindow(onScreen(frame) ? { x: frame.x, y: frame.y, width: frame.width, height: frame.height } : {});
  if (frame?.maximized) window.maximize();
  window.once('ready-to-show', () => window.show());
  let saved = false;
  window.on('close', async (event) => {
    if (saved) return;
    event.preventDefault();
    saved = true;
    try {
      await writeSettings({ ...(await readSettings()), frame: { ...window.getNormalBounds(), maximized: window.isMaximized() } });
    } finally {
      window.close();
    }
  });
  await window.loadURL(HOME);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(open);
} else app.quit();
