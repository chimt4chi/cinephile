// The only bridge between the page and the desktop shell. Not exposed to the embedded player.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cinephileDesktop', {
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  latestRelease: () => ipcRenderer.invoke('update:latest'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  prepareUpdate: () => ipcRenderer.invoke('update:prepare'),
  cancelUpdate: () => ipcRenderer.invoke('update:cancel'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateProgress: (handler) => {
    const listener = (_event, progress) => handler(progress);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },
});
