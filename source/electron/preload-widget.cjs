const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("choppaWidget", {
  getAppearance: () => ipcRenderer.invoke("widget:appearance"),
  getAppearanceOptions: () => ipcRenderer.invoke("widget:appearance-options"),
  saveAppearance: (appearance) => ipcRenderer.invoke("widget:save-appearance", appearance),
  complete: (messages) => ipcRenderer.invoke("widget:complete", messages),
  close: () => ipcRenderer.invoke("widget:close"),
  onAppearanceChanged: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Appearance listener must be a function.");
    const listener = (_event, appearance) => callback(appearance);
    ipcRenderer.on("appearance:changed", listener);
    return () => ipcRenderer.removeListener("appearance:changed", listener);
  },
});
