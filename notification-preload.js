const { ipcRenderer } = require("electron");
ipcRenderer.on("desktop-content", (_, { heading, text, provider }) => {
  if(["ms","work","qq","netease","gmail"].includes(provider)){
    const icon=document.querySelector("header img")
    icon.src="service-"+provider+".svg"
    icon.style.filter="none"
  }
  document.querySelector("strong").textContent = heading;
  document.querySelector("span").textContent = text;
});
window.addEventListener("DOMContentLoaded", () => {
  document.querySelector("#open").onclick = () =>
    ipcRenderer.send("desktop-action", "open");
  document.querySelector("#dismiss").onclick = () =>
    ipcRenderer.send("desktop-action", "dismiss");
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") ipcRenderer.send("desktop-action", "dismiss");
  });
});
