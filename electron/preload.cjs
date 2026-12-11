const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ma', {
  version: () => ipcRenderer.invoke('app:version'),
  openPath: (p) => ipcRenderer.invoke('app:openPath', p),
  showItem: (p) => ipcRenderer.invoke('app:showItem', p),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  saveText: (payload) => ipcRenderer.invoke('dialog:saveText', payload)
});
