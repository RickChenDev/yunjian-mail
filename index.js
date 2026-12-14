const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  powerMonitor,
  ipcMain,
  safeStorage,
  shell,
  dialog,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { randomUUID } = require("node:crypto");
const { oauth, imap, ms, check } = require("./mail");
app.setName("YunjianMail");
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}
let win,
  accounts = [],
  vault;
const { readers, runDesktop } = require("./desktop-tools");
const picks = new Map();
const device = require("./device");
let pending;
let desktopNotifications;
let liveEnabled = false;
function sendEvent(action, value) {
  if (win && !win.isDestroyed())
    win.webContents.send("desktop-event", action, value);
}
const live = require("./live-inbox").liveInbox(
  (owner, uidNext) => sendEvent("delivery", { owner, uidNext }),
  (status) => sendEvent("liveStatus", status),
);
const loginOptions = { path: process.execPath, args: ["--start-in-tray"] };
const loginName = "YunjianMail";
function loginEnabled() {
  const settings = app.getLoginItemSettings(loginOptions);
  // On Windows the named Run entry can be enabled even when Electron drops
  // its arguments from launchItems and returns openAtLogin=false.
  if (process.platform === "win32" && Array.isArray(settings.launchItems)) {
    return settings.launchItems.some(
      (item) =>
        item.scope === "user" &&
        item.name === loginName &&
        item.enabled === true &&
        path.normalize(item.path).toLowerCase() ===
          path.normalize(loginOptions.path).toLowerCase(),
    );
  }
  return settings.openAtLogin && settings.executableWillLaunchAtLogin !== false;
}
function save() {
  fs.writeFileSync(
    vault + ".tmp",
    safeStorage.encryptString(JSON.stringify(accounts)),
  );
  fs.renameSync(vault + ".tmp", vault);
}

const previews = new Map();
function previewPath(email) {
  const hash = require("node:crypto")
    .createHash("sha256")
    .update(email)
    .digest("hex");
  return path.join(app.getPath("userData"), "inbox-" + hash + ".bin");
}
function discard(email) {
  previews.delete(email);
  const file = previewPath(email);
  for (const f of [file, file + ".tmp"]) fs.rmSync(f, { force: true });
}
function writePreview(email, data) {
  const file = previewPath(email);
  try {
    const serialized = JSON.stringify(data);
    if (serialized.length > 2000000) return;
    fs.writeFileSync(file + ".tmp", safeStorage.encryptString(serialized));
    fs.renameSync(file + ".tmp", file);
  } catch {
    console.warn("无法更新本地邮件列表缓存");
  }
}
function microsoftId() {
  return (
    [
      process.env.YUNJIAN_CLIENT_ID,
      require("./package.json").outlookClientId,
      ...accounts.filter((a) => !a.secret).map((a) => a.client_id),
    ].find(validClientId) || ""
  );
}
function validClientId(id) {
  return (
    typeof id === "string" &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
  );
}
// The Microsoft sign-in address can also be a real, independent IMAP mailbox.
// Keep the raw address in the account and scope all IPC routes and caches by provider.
function mailboxKey(a){
 return a.client_id&&!a.secret?"Outlook · "+a.email:a.email
}
function providerOf(a){
  if(a.client_id)return a.secret?"gmail":"ms"
  const host=(a.imap||"").toLowerCase()
  if(/(^|\.)exmail\.qq\.com$|(^|\.)exmail\.weixin\.qq\.com$/.test(host))return "work"
  if(/(^|\.)gmail\.com$|(^|\.)googlemail\.com$/.test(host))return "gmail"
  if(/(^|\.)(163|126|yeah)\.(com|net)$/.test(host))return "netease"
  if(/(^|\.)(qq|foxmail)\.com$/.test(host))return "qq"
  if(/(^|\.)(outlook|office365)\.com$/.test(host))return "ms"
  return a.provider||"other"
}
function info() {
  return {
    accounts: accounts.map(a=>({
      provider:providerOf(a),
      google:!!a.secret, email:mailboxKey(a), address:a.email, ms:!!a.client_id,kind:a.kind,label:a.label,
      preview:previews.get(mailboxKey(a)),annotations:a.annotations||{}
    })),
    google:
      !!process.env.YUNJIAN_GOOGLE_ID && !!process.env.YUNJIAN_GOOGLE_SECRET,
    client: microsoftId(),
  };
}
function fileResult(parent, op, name, bytes) {
  if (op === "previewFile") {
    check(
      bytes.length <= 32 * 1024 * 1024,
      "预览上限为 32 MB，请另存为后查看。",
    );
    return bytes;
  }
  return dialog
    .showSaveDialog(parent, {
      defaultPath: path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_"),
    })
    .then(async (r) => {
      if (!r.canceled) await fs.promises.writeFile(r.filePath, bytes);
      return !r.canceled;
    });
}
async function run(op, p) {
  if (op === "startupState") return loginEnabled();
  if (op === "setStartup") {
    check(
      app.isPackaged && process.platform === "win32",
      "请在 Windows 桌面版设置开机启动",
    );
    check(typeof p.enabled === "boolean", "无效的启动选项");
    app.setLoginItemSettings({
      ...loginOptions,
      name: loginName,
      openAtLogin: p.enabled,
      enabled: p.enabled,
    });
    check(
      loginEnabled() === p.enabled,
      "开机启动未生效，请检查 Windows 启动应用设置",
    );
    return p.enabled;
  }
  if (op === "notificationSettings") {
    liveEnabled = p.enabled === true && p.realtime === true;
    live.sync(liveEnabled ? accounts : []);
  }
  if (["notificationSettings", "testNotification", "notifyMail"].includes(op))
    return desktopNotifications(op, {...p,provider:providerOf(accounts.find(a=>mailboxKey(a)===p.owner)||{})});
  if (op === "info") return info();
  if (op === "workchat") {
    for (const base of [process.env.ProgramData, process.env.APPDATA].filter(
      Boolean,
    )) {
      const link = path.join(
        base,
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
        "企业微信",
        "企业微信.lnk",
      );
      if (!fs.existsSync(link)) continue;
      const { target } = shell.readShortcutLink(link);
      if (
        path.basename(target).toLowerCase() !== "wxwork.exe" ||
        !fs.existsSync(target)
      )
        continue;
      const error = await shell.openPath(target);
      check(!error, error);
      return;
    }
    throw Error("未找到企业微信的开始菜单快捷方式");
  }
  if (op === "external") {
    const url = require("./reading").safeURL(p.url);
    check(url, "不支持的链接");
    const r = await dialog.showMessageBox(win, {
      type: "question",
      message: "在浏览器中打开 " + new URL(url).hostname + "？",
      detail: url,
      buttons: ["打开", "取消"],
      cancelId: 1,
      defaultId: 1,
    });
    if (!r.response) await shell.openExternal(url);
    return;
  }
  if (op === "translate") return require("./translate").translate(p.text);
  if (
    [
      "popup",
      "version",
      "checkVersion",
      "exmailSite",
      "quit",
      "imports",
      "removeImport",
      "viewImport",
    ].includes(op)
  )
    return runDesktop(win, op, p);
  if (op === "credentialPage") {
    const sites = {
      qq: "https://mail.qq.com/",
      netease: "https://mail.163.com/",
      work: "https://exmail.qq.com/login",
      gmail: "https://myaccount.google.com/apppasswords",
      mail126: "https://mail.126.com/",
    };
    check(Object.hasOwn(sites, p.kind), "请选择已支持的邮箱服务");
    return shell.openExternal(sites[p.kind]);
  }
  if (op === "google")
    return shell.openExternal("https://console.cloud.google.com/auth/clients");
  if (op === "cancel") {
    pending?.abort();
    return;
  }
  if (op === "qr") {
    pending?.abort();
    const controller = (pending = new AbortController());
    const request = await device.start(microsoftId(), controller.signal);
    controller.poll = request.poll;
    return { image: request.image, code: request.code };
  }
  if (op === "add") {
    let a;
    if (p.device) {
      const task = pending;
      check(task?.poll, "请重新扫码");
      const poll = task.poll;
      delete task.poll;
      a = await poll();
      task.signal.throwIfAborted();
    } else if (p.microsoft) {
      pending?.abort();
      const controller = (pending = new AbortController());
      try {
        a = await oauth(
          microsoftId(),
          (url) => shell.openExternal(url),
          undefined,
          controller.signal,
        );
        controller.signal.throwIfAborted();
        showMailbox();
      } finally {
        if (pending === controller) pending = null;
      }
    } else if (p.client_id)
      a = await oauth(p.client_id, (url) => shell.openExternal(url), p.secret);
    else if (p.google)
      a = await oauth(
        process.env.YUNJIAN_GOOGLE_ID,
        (url) => shell.openExternal(url),
        process.env.YUNJIAN_GOOGLE_SECRET,
      );
    else {
      const { email, pass, imap: host, smtp, ip, sp, user } = p;
      check(
        /^[^\s,<>@]+@[^\s,<>@]+$/.test(email) &&
          pass &&
          [ip, sp].every((x) => Number.isInteger(x) && x > 0 && x < 65536) &&
          [host, smtp].every((x) => /^[\w.-]+$/.test(x)),
        "请检查邮箱、授权码、服务器和端口",
      );
      a = { email, pass, imap: host, smtp, ip, sp, user: user || email,provider:p.provider };
      await imap(a, "verify", {});
    }
    const matches=b=>mailboxKey(b).toLowerCase()===mailboxKey(a).toLowerCase()
    const previous=accounts
    const prior=accounts.find(matches)
    a.annotations=prior?.annotations||{}
    accounts=[a,...accounts.filter(b=>!matches(b))]
    try{save()}catch(e){accounts=previous;throw e}
    if(prior)discard(mailboxKey(prior))
    discard(mailboxKey(a));
    if (liveEnabled) live.sync(accounts);
    return info();
  }
  if (op === "remove") {
    if (
      p.email.startsWith("web:") &&
      accounts.some((x) => mailboxKey(x) === p.email)
    ) {
      const s = require("electron").session.fromPartition(
        "persist:web-" + p.email.slice(4),
      );
      await s.clearStorageData();
      await s.clearCache();
    }
    discard(p.email);
    accounts = accounts.filter((a) => mailboxKey(a) !== p.email);
    save();
    if (liveEnabled) live.sync(accounts);
    return info();
  }
  if (op === "clear") {
    picks.clear();
    return;
  }
  const a = accounts.find((b) => mailboxKey(b) === p.email);
  check(a && !a.kind, "请先添加真实邮箱");
  if (op === "updateCredential") {
    check(
      !a.client_id && typeof p.password === "string" && p.password.trim(),
      "请填写客户端专用密码",
    );
    const replacement = { ...a, pass: p.password.trim() };
    await imap(replacement, "verify", {});
    check(accounts.includes(a), "账户已变化");
    accounts = accounts.map((old) => (old === a ? replacement : old));
    save();
    if (liveEnabled) live.sync(accounts);
    return true;
  }
  if (op === "createFolder")
    check(
      typeof p.name === "string" && /^[^\x00-\x1f/\\]{1,100}$/.test(p.name),
      "文件夹名称无效",
    );
  if (op === "readAll")
    check(typeof p.folder === "string" && p.folder.length, "无效文件夹");
  if (op === "preview") {
    const { folders, result } = p;
    check(folders?.length && Array.isArray(result.rows || result), "无效预览");
    const data = { folders, result };
    previews.set(mailboxKey(a), data);
    writePreview(mailboxKey(a), data);
    return;
  }
  if (op === "annotate") {
    a.annotations ??= {};
    check(p.key.startsWith("["), "无效邮件标识");
    if (p.value.star || p.value.tag || p.value.note)
      a.annotations[p.key] = p.value;
    else delete a.annotations[p.key];
    save();
    return;
  }
  if (op === "export" || op === "attachMail") {
    const buf = a.client_id
      ? await ms(a, "raw", p, save)
      : await imap(a, "raw", p);
    check(Buffer.isBuffer(buf), "邮件获取失败");
    const filename = "邮件.eml";
    if (op === "export") {
      const r = await dialog.showSaveDialog(win, { defaultPath: filename });
      if (!r.canceled) fs.writeFileSync(r.filePath, buf);
      return !r.canceled;
    }
    const id = randomUUID();
    picks.set(id, { filename, content: buf });
    return { id, name: filename };
  }
  if (op === "pick") {
    const r = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
    });
    return r.filePaths.map((f) => {
      const id = randomUUID();
      picks.set(id, f);
      return { id, name: path.basename(f) };
    });
  }
  if (op === "send") {
    check(
      p.to.length && p.to.every((x) => /^[^\s,;<>@]+@[^\s,;<>@]+$/.test(x)),
      "请检查收件地址",
    );
    let size = 0;
    p.files = p.files.map((id) => {
      const f = picks.get(id);
      check(f, "附件已失效");
      size += typeof f === "string" ? fs.statSync(f).size : f.content.length;
      check(
        size <= (a.client_id && !a.secret ? 2500000 : 20000000),
        "附件总量超限，Outlook 限 2.5 MB，其他限 20 MB",
      );
      return typeof f === "string"
        ? { filename: path.basename(f), content: fs.readFileSync(f) }
        : f;
    });
  }
  check(
    [
      "folders",
      "createFolder",
      "readAll",
      "list",
      "read",
      "download",
      "previewFile",
      "flag",
      "send",
      "move",
    ].includes(op),
    "无效操作",
  );
  const operation = op === "previewFile" ? "download" : op;
  const result = a.client_id
    ? await ms(a, operation, p, save)
    : await imap(a, operation, p);
  if (op === "move") {
    discard(mailboxKey(a));
    return true;
  }
  if (op === "download" || op === "previewFile")
    return fileResult(win, op, p.name, result);
  if (op === "send") {
    picks.clear();
    return typeof result === "string" ? result : "";
  }
  return result;
}
let tray,
  quitting = false;
function showMailbox() {
  if (!win || win.isDestroyed() || quitting) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function setupTray(icon) {
  try {
    if (icon.isEmpty()) throw Error("托盘图标加载失败");
    tray = new Tray(icon.resize({ width: 32, height: 32 }));
    tray.setToolTip("云笺邮箱");
    tray.on("click", showMailbox);
    tray.on("double-click", showMailbox);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "打开云笺邮箱", click: showMailbox },
        { type: "separator" },
        { label: "退出云笺邮箱", click: () => app.quit() },
      ]),
    );
  } catch (err) {
    tray?.destroy();
    tray = null;
    console.warn("无法建立系统托盘，将最小化到任务栏", err.message);
  }
}
app.on("second-instance", showMailbox);
app.on("before-quit", () => {
  quitting = true;
  liveEnabled = false;
  live.sync([]);
});
app.on("will-quit", () => {
  tray?.destroy();
  tray = null;
});
app.on("window-all-closed", () => app.quit());
app.whenReady().then(() => {
  vault = path.join(app.getPath("userData"), "accounts.bin");
  if (fs.existsSync(vault)) {
    try {
      accounts = JSON.parse(safeStorage.decryptString(fs.readFileSync(vault)));
    } catch {
      dialog.showErrorBox("云笺", "账户文件无法解密，已保留原文件。");
      return app.quit();
    }
  }
  function restorePreviews() {
    for (const a of accounts) {
      if (a.kind) continue;
      try {
        const data = JSON.parse(
          safeStorage.decryptString(fs.readFileSync(previewPath(mailboxKey(a)))),
        );
        if (
          data.folders?.length &&
          Array.isArray(data.result?.rows || data.result)
        )
          previews.set(mailboxKey(a), data);
      } catch {}
    }
  }
  restorePreviews();
  ipcMain.handle("mail", async (e, op, p) => {
    try {
      if (readers.has(e.sender) && e.senderFrame === e.sender.mainFrame) {
        const { localParts, params, ...payload } = readers.get(e.sender);
        if (op === "popupContent") return { value: payload };
        if (op === "previewFile" || op === "download") {
          const f = payload.files?.find((item) => item.id === p.file);
          check(f, "无效附件");
          return {
            value: localParts
              ? await fileResult(
                  BrowserWindow.fromWebContents(e.sender),
                  op,
                  f.name,
                  localParts[f.id],
                )
              : await run(op, { ...params, file: f.id, name: f.name }),
          };
        }

        if (["external", "translate"].includes(op))
          return { value: await run(op, p) };
      }
      check(
        e.sender === win.webContents &&
          e.senderFrame === win.webContents.mainFrame,
        "无效请求",
      );
      return { value: await run(op, p) };
    } catch (err) {
      return {
        error: err.authenticationFailed
          ? "IMAP 登录被拒绝，请检查收发信设置和客户端访问权限。"
          : err.message.slice(0, 350),
      };
    }
  });
  if (process.argv.includes("--preview-test")) {
    const test = safeStorage.encryptString("test");
    check(safeStorage.decryptString(test) === "test", "safeStorage");
  }
  const icon = nativeImage.createFromPath(path.join(__dirname, "yunjian.png"));
  const inTray = process.argv.includes("--start-in-tray");
  win = new BrowserWindow({
    show: !inTray,
    icon,
    width: 1260,
    height: 830,
    minWidth: 980,
    minHeight: 680,
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#426f96", symbolColor: "#ffffff", height: 26 },
    backgroundColor: "#f5f7fb",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  desktopNotifications = require("./notification")(win);
  setupTray(icon);
  if (inTray && !tray) showMailbox();
  powerMonitor.on("resume", () => {
    live.resume();
    sendEvent("poll");
  });
  win.on("session-end", () => {
    quitting = true;
  });
  win.on("close", (event) => {
    if (quitting) return pending?.abort();
    event.preventDefault();
    if (tray && !tray.isDestroyed()) win.hide();
    else win.minimize();
  });
  win.on("closed", () => {
    win = null;
    if (!quitting) app.quit();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile("index.html");
  if (process.argv.includes("--preview-test") && !accounts.length) {
    win.webContents.once("did-finish-load", async () => {
      const wc = win.webContents;
      const wait = () => new Promise((r) => setTimeout(r, 450));
      await wait();
      fs.writeFileSync("preview.png", (await wc.capturePage()).toPNG());
      for (const expr of [
        "document.querySelector('[data-provider]').click()",
        "document.querySelector('#add').open && document.querySelector('#add').close()",
        "document.querySelector('#demo').click()",
        "document.querySelector('.row').click()",
        "document.querySelector('#write').click()",
        "document.querySelector('#compose').open",
      ]) {
        console.log(expr, await wc.executeJavaScript(expr));
        await wait();
        if (expr.includes(".row"))
          fs.writeFileSync("reader.png", (await wc.capturePage()).toPNG());
      }
      fs.writeFileSync("compose.png", (await wc.capturePage()).toPNG());
      app.quit();
    });
  }
});
