const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");
module.exports = function notifications(win) {
  let timer,
    popup,
    dismiss,
    enabled = false,
    details = false,
    pending = new Map();
  function close() {
    clearTimeout(dismiss);
    if (popup && !popup.isDestroyed()) popup.destroy();
    popup = null;
    pending.clear();
  }
  function display(test) {
    const existing = popup;
    if (existing && !existing.isDestroyed()) existing.destroy();
    clearTimeout(dismiss);
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    const width = Math.min(356, area.width - 20),
      height = 122;
    const toast = (popup = new BrowserWindow({
      width,
      height,
      x: area.x + area.width - width - 14,
      y: area.y + area.height - height - 14,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: "#f5f9fd",
      title: "云笺邮箱 · 桌面通知",
      webPreferences: {
        preload: path.join(__dirname, "notification-preload.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    }));
    const latest = [...pending.values()].at(-1);
    const heading = test
      ? "桌面通知测试"
      : pending.size === 1
        ? "收到一封新邮件"
        : "收到 " + pending.size + " 封新邮件";
    const text = test
      ? "这是一条测试提醒，点击可返回云笺邮箱。"
      : details
        ? [latest.sender, latest.subject].filter(Boolean).join(" · ")
        : "点击查看收件箱";
    toast.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    toast.webContents.on("will-navigate", (e) => e.preventDefault());
    toast
      .loadFile("notification.html")
      .then(() => {
        if (toast !== popup || toast.isDestroyed()) return;
        toast.webContents.send("desktop-content", { heading, text,provider:!test&&details&&new Set([...pending.values()].map(m=>m.provider)).size===1?latest.provider:null });
        toast.showInactive();
        dismiss = setTimeout(close, 8500);
      })
      .catch(() => {
        if (toast === popup) close();
      });
  }
  function onAction(event, action) {
    if (
      !popup ||
      event.sender !== popup.webContents ||
      event.senderFrame !== popup.webContents.mainFrame
    )
      return;
    const owners = new Set([...pending.values()].map((x) => x.owner));
    close();
    if (action !== "open" || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (owners.size)
      win.webContents.send(
        "desktop-event",
        "open",
        owners.size === 1 ? [...owners][0] : null,
      );
  }
  ipcMain.on("desktop-action", onAction);
  win.once("closed", () => {
    clearInterval(timer);
    close();
    ipcMain.off("desktop-action", onAction);
  });
  return function (op, p) {
    if (op === "notificationSettings") {
      clearInterval(timer);
      enabled = p.enabled === true;
      details = p.details === true;
      close();
      if (enabled) {
        const minutes = [1, 3, 5, 10, 15].includes(p.minutes) ? p.minutes : 1;
        timer = setInterval(() => {
          if (!win.isDestroyed()) win.webContents.send("desktop-event", "poll");
        }, minutes * 60000);
      }
    } else if (op === "testNotification") {
      close();
      display(true);
    } else if (op === "notifyMail" && enabled && p.items?.length) {
      for (const m of p.items.slice(0, 50)) {
        pending.set(JSON.stringify([p.owner, m.id, m.valid]), {
          owner: p.owner,provider:p.provider,
          sender: details ? String(m.sender || "").slice(0, 56) : "",
          subject: details ? String(m.subject || "无主题").slice(0, 120) : "",
        });
      }
      display(false);
    }
  };
};
