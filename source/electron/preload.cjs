const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("copilot", {
  getAiCore: () => ipcRenderer.invoke("ai-core:get"),
  getAppearanceOptions: () => ipcRenderer.invoke("appearance:options"),
  openExternal: (url) => ipcRenderer.invoke("system:open-external", url),
  getShoppingStores: () => ipcRenderer.invoke("shopping:stores"),
  getShoppingSearchUrl: (storeId, query) =>
    ipcRenderer.invoke("shopping:search-url", storeId, query),
  chooseLibraryFolder: () => ipcRenderer.invoke("library:choose-folder"),
  listLibraryItems: (filter) => ipcRenderer.invoke("library:list-items", filter),
  readLibraryImage: (itemId) => ipcRenderer.invoke("library:read-image", itemId),
  openLibraryItem: (itemId) => ipcRenderer.invoke("library:open-item", itemId),
  runPowerShell: (command) => ipcRenderer.invoke("terminal:run-powershell", command),
  listNotebooks: () => ipcRenderer.invoke("notebooks:list"),
  saveNotebook: (notebook) => ipcRenderer.invoke("notebooks:save", notebook),
  deleteNotebook: (id) => ipcRenderer.invoke("notebooks:delete", id),
  listProviders: () => ipcRenderer.invoke("providers:list"),
  providerHealth: () => ipcRenderer.invoke("providers:health"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:save", settings),
  complete: (messages, responseFormat) => ipcRenderer.invoke("provider:complete", messages, responseFormat),
  openWidget: () => ipcRenderer.invoke("widget:open"),
  onAppearanceChanged: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Appearance listener must be a function.");
    const listener = (_event, appearance) => callback(appearance);
    ipcRenderer.on("appearance:changed", listener);
    return () => ipcRenderer.removeListener("appearance:changed", listener);
  },
  generateImage: (prompt) => ipcRenderer.invoke("image:generate", prompt),
  readGeneratedImage: (filePath) => ipcRenderer.invoke("image:read", filePath),
  readGeneratedAudio: (filePath) => ipcRenderer.invoke("audio:read", filePath),
  testProvider: () => ipcRenderer.invoke("provider:test"),
  listConversations: () => ipcRenderer.invoke("conversations:list"),
  saveConversation: (conversation) =>
    ipcRenderer.invoke("conversations:save", conversation),
  deleteConversation: (id) => ipcRenderer.invoke("conversations:delete", id),
  chooseUpdateSource: () => ipcRenderer.invoke("updates:choose-source"),
  checkForUpdates: () => ipcRenderer.invoke("updates:check"),
  getUpdateHistory: () => ipcRenderer.invoke("updates:history"),
  installAvailableUpdate: () => ipcRenderer.invoke("updates:install"),
  onUpdateAvailable: (callback) => {
    const listener = (_event, update) => callback(update);
    ipcRenderer.on("updates:available", listener);
    return () => ipcRenderer.removeListener("updates:available", listener);
  },
  onUpdateCheckError: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on("updates:check-error", listener);
    return () => ipcRenderer.removeListener("updates:check-error", listener);
  },
});
