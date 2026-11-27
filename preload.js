const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  loadDb: () => ipcRenderer.invoke('db:load'),
  saveDb: (content) => ipcRenderer.invoke('db:save', content),
  paths: () => ipcRenderer.invoke('app:paths'),
  openFile: (opts) => ipcRenderer.invoke('file:open', opts),
  chooseFolder: (title) => ipcRenderer.invoke('folder:choose', title),
  saveFile: (args) => ipcRenderer.invoke('file:save', args),
  saveAs: (args) => ipcRenderer.invoke('file:saveAs', args),
  openPath: (p) => ipcRenderer.invoke('shell:open', p),
  setWatch: (cfg) => ipcRenderer.invoke('watch:set', cfg),
  scanNow: () => ipcRenderer.invoke('watch:scanNow'),
  testarRelogio: (cfg) => ipcRenderer.invoke('relogio:testar', cfg),
  buscarProdutividade: (args) => ipcRenderer.invoke('prod:buscar', args),
  onWatchFile: (fn) => ipcRenderer.on('watch:file', (_e, file) => fn(file))
});
