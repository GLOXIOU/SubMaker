const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  list: () => ipcRenderer.invoke('cabinets:list'),
  save: (cabinet) => ipcRenderer.invoke('cabinets:save', cabinet),
  remove: (id) => ipcRenderer.invoke('cabinets:remove', id),
  readSettings: () => ipcRenderer.invoke('settings:read'),
  writeSettings: (settings) => ipcRenderer.invoke('settings:write', settings),
  exportPdf: (name, html) => ipcRenderer.invoke('export:pdf', name, html),
  exportText: (name, extension, text) => ipcRenderer.invoke('export:text', name, extension, text),
  saveSheet: (id, extension, bytes) => ipcRenderer.invoke('sheets:save', id, extension, bytes),
  readSheet: (id) => ipcRenderer.invoke('sheets:read', id),
  removeSheet: (id) => ipcRenderer.invoke('sheets:remove', id),
  fetchLink: (address) => ipcRenderer.invoke('links:fetch', address),
  listSongs: () => ipcRenderer.invoke('songs:list'),
  saveSong: (name, bytes) => ipcRenderer.invoke('songs:save', name, bytes),
  readSong: (name) => ipcRenderer.invoke('songs:read', name),
  removeSong: (name) => ipcRenderer.invoke('songs:remove', name),
  reveal: (path) => ipcRenderer.invoke('export:reveal', path),
  tone: (tone) => ipcRenderer.send('window:tone', tone),
});
