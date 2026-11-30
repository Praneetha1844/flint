// The only bridge between the page and the main process. Two narrow functions; nothing else is exposed.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("flint", {
  pickFolder: () => ipcRenderer.invoke("flint:pick-folder"),
  saveKey: (provider, key) => ipcRenderer.invoke("flint:save-key", provider, key),
});
