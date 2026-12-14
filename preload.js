const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("onDesktopEvent", (fn) => {
  ipcRenderer.on("desktop-event", (_, action, owner) => fn(action, owner));
});
contextBridge.exposeInMainWorld("mail", (op, p) =>
  ipcRenderer.invoke("mail", op, p),
);
