const fs = require("node:fs"),
  path = require("node:path");
require("electron"); // Ensure the runtime has been downloaded on fresh installs.
const dest = path.resolve(process.argv[2] || "../outputs/Yunjian");
const app = dest + "/resources/app";
const files = [
  "package.json",
  "LICENSE",
  "index.js",
  "yunjian.png",
  "mail.js",
  "device.js",
  "gmail.js",
  "ui.js",
  "service-qq.svg","service-work.svg","service-ms.svg","service-gmail.svg","service-netease.svg",
  "tree-menu.js",
  "attachments.js",
  "notification.js",
  "notification-preload.js",
  "notification.html",
  "inbox-alerts.js",
  "live-inbox.js",
  "main-menu.js",
  "desktop-tools.js",
  "body.js",
  "separate.html",
  "separate.js",
  "classic.css",
  "reading.js",
  "translate.js",
  "preload.js",
  "style.css",
  "index.html",
];
if (!fs.existsSync(dest + "/Yunjian.exe")) {
  fs.cpSync("node_modules/electron/dist", dest, {
    recursive: true,
    filter: (f) => !f.endsWith("default_app.asar"),
  });
  fs.renameSync(dest + "/electron.exe", dest + "/Yunjian.exe");
}
fs.mkdirSync(app, { recursive: true });
fs.cpSync("models", app + "/models", { recursive: true });
for (const f of files) fs.copyFileSync(f, app + "/" + f);
const pkgs = require("./package-lock.json").packages;
for (const [name, meta] of Object.entries(pkgs)) {
  if (
    !name ||
    meta.dev ||
    !fs.existsSync(name) ||
    name.slice(13).includes("/node_modules/")
  )
    continue;
  if (name.endsWith("lucide-static")) {
    fs.mkdirSync(app + "/" + name + "/icons", { recursive: true });
    for (const f of [
      "feather",
      "messages-square",
      "list",
      "reply-all",
      "forward",
      "x",
      "printer",
      "languages",
      "star",
      "bookmark",
      "notebook-pen",
      "plus",
      "settings",
      "mail-open",
      "mail",
      "send",
      "square-pen",
      "refresh-cw",
      "paperclip",
      "chevron-right",
      "arrow-right",
      "external-link",
      "globe",
      "circle-plus",
      "inbox",
      "file-pen",
      "folder",
      "reply",
      "download",
    ]) {
      const p = name + "/icons/" + f + ".svg";
      fs.copyFileSync(p, app + "/" + p);
    }
    fs.copyFileSync(name + "/LICENSE", app + "/" + name + "/LICENSE");
  } else
    fs.cpSync(name, app + "/" + name, {
      recursive: true,
      filter: (f) =>
        !/(?:^|\/)(?:napi-v3\/(?:linux|darwin)|win32\/arm64)(?:\/|$)/.test(
          f.split(path.sep).join("/"),
        ),
    });
}
require(app + "/mail.js");
require(app + "/gmail.js");
fs.copyFileSync("docs/guide.md", path.join(dest, "使用说明.md"));
console.log(dest);

