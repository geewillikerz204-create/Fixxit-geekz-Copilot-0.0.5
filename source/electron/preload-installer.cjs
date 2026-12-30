const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("installer", {
  initialState: () => ipcRenderer.invoke("installer:initial-state"),
  choosePath: (current) => ipcRenderer.invoke("installer:choose-path", current),
  choosePackage: () => ipcRenderer.invoke("installer:choose-package"),
  getState: (path) => ipcRenderer.invoke("installer:state", path),
  previewUpdate: (packagePath, path) => ipcRenderer.invoke("installer:preview-update", packagePath, path),
  execute: (request) => ipcRenderer.invoke("installer:execute", request),
  onProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("installer:progress", listener);
    return () => ipcRenderer.removeListener("installer:progress", listener);
  },
  onAutoUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.once("installer:auto-update", listener);
  },
});
