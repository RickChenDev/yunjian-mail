const { app, dialog, safeStorage, BrowserWindow, shell } = require("electron");
const path = require("node:path"),
  fs = require("node:fs/promises"),
  crypto = require("node:crypto");
const { simpleParser } = require("mailparser");
const readers = new Map();
async function popup(payload) {
  const child = new BrowserWindow({
    width: 900,
    height: 760,
    minWidth: 530,
    minHeight: 390,
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#426f96", symbolColor: "#ffffff", height: 26 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const wc = child.webContents;
  readers.set(wc, payload);
  child.once("closed", () => readers.delete(wc));
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-navigate", (e) => e.preventDefault());
  await child.loadFile("separate.html");
}
const version = require("./package.json").version;
async function checkVersion(win, online) {
  let data;
  if (online) {
    const url = new URL(process.env.YUNJIAN_UPDATE_URL);
    if (url.protocol !== "https:") throw Error("更新地址必须使用 HTTPS");
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error("无法获取版本信息");
    data = await r.json();
  } else {
    const r = await dialog.showOpenDialog(win, {
      title: "选择新版云笺的 package.json",
      properties: ["openFile"],
      filters: [{ name: "版本文件", extensions: ["json"] }],
    });
    if (r.canceled) return;
    data = JSON.parse(await fs.readFile(r.filePaths[0], "utf8"));
  }
  if (data.name !== "yunjian-mail" || !/^\d+\.\d+\.\d+$/.test(data.version))
    throw Error("请选择云笺邮箱的版本文件");
  const current = version.split(".").map(Number);
  const diff = data.version
    .split(".")
    .map((x, i) => Number(x) - current[i])
    .find((x) => x !== 0);
  return { version: data.version, newer: diff > 0 };
}
function archive() {
  return path.join(app.getPath("userData"), "local-mail");
}
function filename(id) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("本地邮件编号无效");
  return path.join(archive(), id + ".bin");
}
async function getLocal(id) {
  return JSON.parse(safeStorage.decryptString(await fs.readFile(filename(id))));
}
async function storeFile(file) {
  const stat = await fs.stat(file);
  if (
    !stat.isFile() ||
    stat.size > 40000000 ||
    !file.toLowerCase().endsWith(".eml")
  )
    throw Error("仅支持 40 MB 内的 EML 文件");
  const raw = await fs.readFile(file);
  const id = crypto.createHash("sha256").update(raw).digest("hex");
  const m = await simpleParser(raw, {
    skipImageLinks: true,
    skipTextToHtml: true,
  });
  const header = {
    id,
    subject: m.subject || "无主题",
    sender: m.from?.text || "未知发件人",
    date: m.date || stat.mtime,
  };
  const entry = { ...header, raw: raw.toString("base64") };
  await fs.mkdir(archive(), { recursive: true });
  await fs.writeFile(
    filename(id),
    safeStorage.encryptString(JSON.stringify(entry)),
  );
  return header;
}
async function imports(win, kind) {
  const added = [];
  await fs.mkdir(archive(), { recursive: true });
  let failed = 0;
  if (kind === "pick" || kind === "folder") {
    const folder = kind === "folder";
    const r = await dialog.showOpenDialog(win, {
      title: "导入本地邮件",
      properties: folder ? ["openDirectory"] : ["openFile", "multiSelections"],
      filters: [{ name: "邮件", extensions: ["eml"] }],
    });
    if (r.canceled) return;
    const names = folder
      ? (await fs.readdir(r.filePaths[0], { withFileTypes: true }))
          .filter((f) => f.isFile() && /\.eml$/i.test(f.name))
          .map((f) => path.join(r.filePaths[0], f.name))
      : r.filePaths;
    for (const name of names)
      try {
        added.push((await storeFile(name)).id);
      } catch {
        failed++;
      }
  }
  const items = [];
  for (const file of await fs.readdir(archive())) {
    if (!file.endsWith(".bin")) continue;
    try {
      const { id, subject, sender, date } = await getLocal(file.slice(0, -4));
      items.push({ id, subject, sender, date });
    } catch {
      failed++;
    }
  }
  return {
    items: items.sort((a, b) => new Date(b.date) - new Date(a.date)),
    added,
    failed,
  };
}
async function runDesktop(win, op, p) {
  switch (op) {
    case "popup":
      return popup(p);
    case "version":
      return { current: version, online: !!process.env.YUNJIAN_UPDATE_URL };
    case "checkVersion":
      return checkVersion(win, p.online);
    case "exmailSite":
      return shell.openExternal("https://exmail.qq.com/");
    case "quit":
      setImmediate(() => app.quit());
      return;
    case "imports":
      return imports(win, p.kind);
    case "removeImport":
      await fs.unlink(filename(p.id));
      return;
    case "viewImport": {
      const data = await getLocal(p.id);
      const m = await simpleParser(Buffer.from(data.raw, "base64"), {
        skipImageLinks: true,
        skipTextToHtml: true,
      });
      return popup({
        subject: data.subject,
        localParts: m.attachments.map((a) => a.content),
        files: m.attachments.map((a, id) => ({
          name: a.filename || "附件",
          size: a.size,
          id,
        })),
        sender: data.sender + "\n" + new Date(data.date).toLocaleString(),
        ...require("./reading").parsed(m),
      });
    }
  }
}
module.exports = { readers, runDesktop, storeFile };
