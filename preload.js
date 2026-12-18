// Puente seguro entre la interfaz y Windows: solo estas funciones quedan disponibles
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  saveFile: (o) => ipcRenderer.invoke('save-file', o),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  openTemp: (o) => ipcRenderer.invoke('open-temp', o),
  version: () => ipcRenderer.invoke('app-version'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, d) => cb(d))
});
