// Pont entre la page et l'application de bureau (voir src/desktop.ts).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  open: () => ipcRenderer.invoke('file:open'),
  save: (text, path, saveAs, name) => ipcRenderer.invoke('file:save', { text, path, saveAs, name }),
  setDirty: (dirty) => ipcRenderer.send('app:dirty', dirty),
  close: () => ipcRenderer.send('app:close'),
  ready: () => ipcRenderer.send('app:ready'),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, cmd) => fn(cmd)),
  onOpenFile: (fn) => ipcRenderer.on('file:opened', (_e, file) => fn(file)),
});
