const defaults = {
  theme:'system',density:'normal',updates:true,
  common: true,
  history: false,
  layout: "right",
  font: 100,
  autoRead: true,
  notifications: true,
  realtime: true,
  showSender: false,
  minutes: 1,
};
let prefs = { ...defaults };
try {
  Object.assign(
    prefs,
    JSON.parse(localStorage.getItem("view-settings") || "{}"),
  );
} catch {}
const layouts = {
  right: "阅读区在右侧",
  bottom: "阅读区在下方",
  list: "仅邮件列表",
};
const sizes = { 85: "小", 100: "标准", 115: "大", 130: "较大", 150: "特大" };
function applyPrefs() {
  setTheme();
  document.body.dataset.layout = prefs.layout;
  document.body.dataset.font = prefs.font;
  document.body.style.setProperty("--bodySize", (15 * prefs.font) / 100 + "px");
  $("#common").hidden = !prefs.common;
  all(".originalBody iframe").forEach((f) => f.refit?.());
  updateHistory();
  localStorage.setItem("view-settings", JSON.stringify(prefs));
}
function setReaderSide(mode) {
  prefs.history = !!mode;
  if (mode) prefs.readerSide = mode;
  applyPrefs();
}
function profileVisible() {
  return prefs.history && prefs.readerSide === "profile" && prefs.layout !== "list";
}
let historyRequest = 0;
async function updateHistory() {
  const seq = ++historyRequest;
  const root = $("#history");
  root.hidden = !prefs.history || prefs.layout === "list";
  const profile = profileVisible();
  $("#toggleProfile")?.setAttribute("aria-expanded", String(profile));
  root.classList.toggle("profileDock", profile);
  if (root.hidden) { root.replaceChildren(); root.contextMail = null; return; }
  if (profile) {
    const current = active?.m === selected ? active : null;
    if ($("#panel #personProfile") || $("#panel #contactLoading")) return;
    if (root.contextMail === current && root.querySelector(".profileHost")) return;
    root.contextMail = current;
    renderProfileDock(root, current);
    return;
  }
  root.contextMail = null;
  root.innerHTML =
    '<div class="historyHead">往来邮件<button id="switchProfile">联系人画像</button><button title="关闭边栏">×</button></div>';
  $("#switchProfile").onclick = () => setReaderSide("profile");
  root.querySelector("[title=关闭边栏]").onclick = () => {
    prefs.history = false;
    applyPrefs();
  };
  const panel = document.createElement("section");
  root.append(panel);
  if (!active || active.m !== selected) {
    panel.innerHTML = "<p>选择邮件后查看最近往来。</p>";
    return;
  }
  const { owner, box, m } = active;
  const boxes = stores.get(owner)?.folders || [];
  const sent = boxes.find(
    (f) =>
      f.role === "\\Sent" ||
      f.id === "SENT" ||
      /^(已发送邮件|已发邮件|已发送|sent items|sent mail|sent)$/i.test(f.name),
  );
  const outgoing =
    (!!sent && sent.id === box) ||
    m.address?.toLowerCase() === accountAddress(owner).toLowerCase();
  const contact = (outgoing ? m.recipients?.[0] : m.address)?.toLowerCase();
  if (!contact) {
    panel.innerHTML = "<p>没有找到联系人地址。</p>";
    return;
  }
  panel.innerHTML =
    '<div class="contact">' +
    h(outgoing ? contact : m.name || contact) +
    "<small>" +
    h(outgoing ? "" : contact) +
    "</small></div><small>正在查找最近往来…</small>";
  const targets = [...new Set([boxes[0]?.id, sent?.id].filter(Boolean))];
  const results = await Promise.allSettled(
    targets.map((id) => getPage(owner, id, 0, undefined, false)),
  );
  if (seq !== historyRequest) return;
  const matches = [];
  for (const [i, result] of results.entries()) {
    if (result.status !== "fulfilled") continue;
    const id = targets[i],
      out = id === sent?.id;
    for (const msg of unpack(result.value)) {
      if (box === id && msg.id === m.id) continue;
      if (
        out
          ? msg.recipients?.some((a) => a.toLowerCase() === contact)
          : msg.address?.toLowerCase() === contact
      )
        matches.push({ msg, id, out });
    }
  }
  if (owner === demo)
    for (const msg of rows)
      if (msg !== m && msg.address?.toLowerCase() === contact)
        matches.push({ msg });
  matches.sort((a, b) => new Date(b.msg.date) - new Date(a.msg.date));
  panel.lastElementChild.textContent = results.some(
    (x) => x.status === "rejected",
  )
    ? "部分文件夹暂时无法读取"
    : sent
      ? "收件箱和已发送各最近 50 封"
      : "最近来信";
  panel.insertAdjacentHTML(
    "beforeend",
    matches
      .map(
        ({ msg, out }) =>
          '<button class="related"><span>' +
          h(msg.subject || "无主题") +
          "</span><small>" +
          (out ? "发给对方" : "对方来信") +
          " · " +
          new Date(msg.date).toLocaleDateString() +
          "</small></button>",
      )
      .join("") || "<p>没有其他往来邮件</p>",
  );
  panel.querySelectorAll(".related").forEach(
    (b, i) =>
      (b.onclick = async () => {
        const { msg, id } = matches[i];
        b.disabled = true;
        try {
          const body =
            owner === demo
              ? msg
              : await call("read", {
                  email: owner,
                  folder: id,
                  id: msg.id,
                  valid: msg.valid,
                });
          await call("popup", {provider:serviceFor(owner),
            subject: msg.subject || "无主题",
            sender:
              (msg.address || owner) +
              " → " +
              (body.to || owner) +
              " · " +
              new Date(msg.date).toLocaleString(),
            text: body.text,
            html: body.html,
            rich: body.rich,
            files: body.files,
            params: { email: owner, folder: id, id: msg.id, valid: msg.valid },
          });
        } finally {
          b.disabled = false;
        }
      }),
  );
}
const globalMenu = $("#appMenu"),
  menuMain = $("#menuMain"),
  menuSub = $("#menuSub"),
  menuTrigger = $("#appMenuButton");
const action = (name, run, checked, disabled = false) => ({
  name,
  run,
  checked,
  disabled,
});
const group = (name, children) => ({ name, children });
const change = (key, value) => () => {
  prefs[key] = value;
  applyPrefs();
};
function optionsOf(key, values) {
  return Object.entries(values).map(([value, label]) =>
    action(
      label,
      change(key, key === "font" ? Number(value) : value),
      String(prefs[key]) === value,
    ),
  );
}
function dialogOptions(values, chosen) {
  return Object.entries(values)
    .map(
      ([k, v]) =>
        '<option value="' +
        k +
        '" ' +
        (String(chosen) === k ? "selected" : "") +
        ">" +
        v +
        "</option>",
    )
    .join("");
}
function preferences(section) {
  const d = tools(
    "设置",
    '<div id="prefNav"><button id="generalTab">常规设置</button><button id="aiTab">AI 设置</button></div><div id="generalPane"><div class="preferences"><h4>外观与布局</h4><label>主题<select id="opttheme">'+dialogOptions({system:"跟随系统",light:"浅色",dark:"深色"},prefs.theme)+'</select></label><label>列表密度<select id="optdensity">'+dialogOptions({compact:"紧凑",normal:"标准",roomy:"宽松"},prefs.density)+'</select></label><label>界面布局<select id="optlayout">' +
      dialogOptions(layouts, prefs.layout) +
      '</select></label><label>邮件文字大小<select id="optfont">' +
      dialogOptions(sizes, prefs.font) +
      "</select></label><h4>常规</h4>" +
      [
        ["updates","自动检查 GitHub 更新（启动时和每 6 小时）"],["common", "显示常用文件夹"],
        ["history", "显示阅读区右侧边栏"],
        ["autoRead", "打开邮件后自动标为已读"],
      ]
        .map(
          ([k, v]) =>
            '<label><input type="checkbox" id="opt' +
            k +
            '" ' +
            (prefs[k] ? "checked" : "") +
            ">" +
            v +
            "</label>",
        )
        .join("") +
      '<label><input type="checkbox" id="startAtLogin" disabled>开机启动，登录 Windows 后自动收起到托盘</label>' +
      '<section class="alertPreferences"><div><b>桌面通知</b><button class="standard" id="testNotification">测试通知</button></div>' +
      '<label><input type="checkbox" id="optnotifications" ' +
      (prefs.notifications ? "checked" : "") +
      ">收到新邮件时在桌面右下角提醒</label>" +
      '<label><input type="checkbox" id="optshowSender" ' +
      (prefs.showSender ? "checked" : "") +
      ">显示发件人和邮件主题</label>" +
      '<label><input type="checkbox" id="optrealtime" ' +
      (prefs.realtime ? "checked" : "") +
      ">实时收信（支持 IMAP IDLE 的邮箱）</label>" +
      '<label>定时检查间隔<select id="optminutes">' +
      dialogOptions(
        { 1: "1 分钟", 3: "3 分钟", 5: "5 分钟", 10: "10 分钟", 15: "15 分钟" },
        prefs.minutes,
      ) +
      "</select></label>" +
      '<small id="liveStatus"></small></section>' +
      '</div><div class="dialogFoot"><button id="resetPrefs" class="standard">恢复默认</button><button class="standard close">取消</button><button id="savePrefs" class="primary">确定</button></div></div><div id="aiPane" hidden></div>',
  );
  const general=$("#generalPane"), ai=$("#aiPane");
  function switchPage(useAI) {
    general.hidden=useAI;
    ai.hidden=!useAI;
    $("#generalTab").setAttribute("aria-pressed",String(!useAI));
    $("#aiTab").setAttribute("aria-pressed",String(useAI));
    if (useAI && !ai.childNodes.length) {
      ai.textContent="正在读取设置…";
      loadAISettings(ai,d).catch(error=>{ ai.replaceChildren(); notice(error.message); });
    }
  }
  $("#generalTab").onclick=()=>switchPage(false);
  $("#aiTab").onclick=()=>switchPage(true);
  switchPage(section==="ai");
  const startup = $("#startAtLogin");
  let original;
  call("startupState")
    .then((value) => {
      original = value;
      startup.checked = value;
      startup.disabled = false;
    })
    .catch(() => {
      startup.title = "无法读取系统启动设置";
    });
  function refreshControls() {
    $("#optshowSender").disabled =

        !$("#optnotifications").checked;
    displayLiveStatus();
  }
  $("#optrealtime").onchange = refreshControls;
  $("#optnotifications").onchange = refreshControls;
  refreshControls();
  $("#testNotification").onclick = () => call("testNotification");
  $("#resetPrefs").onclick = () => {
    startup.checked = false;
    for (const [k, v] of Object.entries(defaults)) {
      const el = $("#opt" + k);
      if (el.type === "checkbox") el.checked = v;
      else el.value = v;
    }
    refreshControls();
  };
  $("#savePrefs").onclick = async () => {
    for (const k in defaults) {
      const el = $("#opt" + k);
      prefs[k] =
        el.type === "checkbox"
          ? el.checked
          : k === "font" || k === "minutes"
            ? +el.value
            : el.value;
    }
    applyPrefs();
    if (prefs.updates) checkUpdates(true); else updateBadge("");
    configureAlerts();
    if (!startup.disabled && startup.checked !== original) {
      const saveButton = $("#savePrefs");
      saveButton.disabled = startup.disabled = true;
      try {
        await call("setStartup", { enabled: startup.checked });
      } catch (e) {
        startup.checked = original;
        notice("其他设置已保存。" + e.message);
        return;
      } finally {
        saveButton.disabled = startup.disabled = false;
      }
      if (!d.open || !startup.isConnected) return;
    }
    d.close();
  };
}
async function importLocal(kind, collection) {
  const result = await call("imports", { kind });
  if (!result) return;
  if (collection) {
    collection.ids = [...new Set([...collection.ids, ...result.added])];
    saveTree();
  }
  const items = collection
    ? result.items.filter((m) => collection.ids.includes(m.id))
    : result.items;
  const d = tools(
    collection ? "本地邮件 · " + collection.name : "本地邮件",
    "<p>共 " +
      items.length +
      " 封，仅在本机保存。" +
      (result.failed ? "有 " + result.failed + " 个文件未导入。" : "") +
      "</p>" +
      items
        .map(
          (m, i) =>
            '<div class="bar localItem"><button data-open="' +
            i +
            '"><span>' +
            h(m.subject) +
            "</span><small>" +
            h(m.sender) +
            '</small></button><button class="standard" data-remove="' +
            i +
            '">移除</button></div>',
        )
        .join("") +
      '<div class="dialogFoot"><button class="standard close">关闭</button><button id="moreImport" class="primary">导入 EML 文件</button></div>',
    true,
  );
  all("[data-open]").forEach(
    (b) =>
      (b.onclick = () => call("viewImport", { id: items[b.dataset.open].id })),
  );
  all("[data-remove]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (collection) {
          collection.ids = collection.ids.filter(
            (id) => id !== items[b.dataset.remove].id,
          );
          saveTree();
        } else {
          if (!await mailDialog("移除导入副本", "移除本地导入的副本？原始文件会保留。", "移除", {danger:true})) return;
          await call("removeImport", { id: items[b.dataset.remove].id });
        }
        b.closest(".localItem").remove();
        const remaining = all(".localItem").length;
        d.querySelector("p").textContent =
          "共 " + remaining + " 封，仅在本机保存。";
      }),
  );
  $("#moreImport").onclick = () => {
    d.close();
    setTimeout(() => importLocal("pick", collection), 50);
  };
}
function versions() { return checkUpdates(false); }
function menuItems() {
  const available = !!email || !!synced().length;
  const accounts = synced();
  const create = (account) => () => {
    compose();
    if (account && $("#sender")) $("#sender").value = account;
  };
  return [
    group("写邮件", [
      action("新建邮件", create(), undefined, !available),
      ...accounts.map((a) =>
        action(a.email, async () => {
          if (email !== combined) await openBox(combined);
          create(a.email)();
        }),
      ),
      action("添加邮箱…", home),
    ]),
    group("收取", [
      action(
        "收取全部邮箱",
        () => openBox(combined, undefined, true),
        undefined,
        !accounts.length,
      ),
      action("刷新当前文件夹", () => $("#refresh").click(), undefined, !email),
      ...accounts.map((a) =>
        action(a.email, () => openBox(a.email, undefined, true)),
      ),
    ]),
    null,
    action("常用文件夹", change("common", !prefs.common), prefs.common),
    action(
      "联系人画像边栏",
      () => {
        const close = profileVisible();
        if (prefs.layout === "list") prefs.layout = "right";
        setReaderSide(close ? null : "profile");
      },
      profileVisible(),
    ),
    action(
      "往来邮件边栏",
      () => {
        if (prefs.layout === "list") prefs.layout = "right";
        setReaderSide(prefs.history && !profileVisible() && !$("#history").hidden ? null : "mail");
      },
      prefs.history && !profileVisible() && prefs.layout !== "list",
    ),
    group("界面布局", optionsOf("layout", layouts)),
    group("邮件文字大小", optionsOf("font", sizes)),
    null,
    group("导入", [
      action("从 EML 文件导入…", () => importLocal("pick")),
      action("从文件夹导入…", () => importLocal("folder")),
      action("查看本地邮件", () => importLocal("list")),
    ]),
    group("工具", [
      action("搜索邮件", () => $("#search").focus(), undefined, !email),
      action(
        "导出当前邮件…",
        () => perform("export"),
        undefined,
        !active || email === demo,
      ),
      action("打印预览", () => perform("print"), undefined, !active),
      action("打开企业微信", () => call("workchat")),
    ]),
    null,
    action("业务跟进…", () => dealDesk()),
    action("账号管理…", () => $("#manage").click()),
    action("设置…", preferences),
    action("数据与安全…", () => safetyPage()),
    group("帮助", [
      action("使用说明", () =>
        tools(
          "使用说明",
          "<p>左侧选择邮箱或文件夹，中间按日期浏览邮件，点击邮件即可阅读。阅读区的下拉菜单包含转发、标签、记事、导出和移动等操作。</p><p>全部收件箱汇总每个账号最近 50 封。往来邮件边栏列出当前账号收件箱和已发送各最近 50 封中与该联系人的往来。仅列表布局会在独立窗口打开正文。</p><p>导入的 EML 文件保存在本机，原文件不会被修改。</p>",
        ),
      ),
      action("快捷键", () =>
        tools(
          "快捷键",
          '<div class="preview">Alt + ←　返回上一列表<br>↑ / ↓　阅读上一封、下一封<br>Ctrl + Z　撤销倒计时中的操作<br>Ctrl + K　快速命令<br>Ctrl + Alt + M　唤出云笺<br>Ctrl + R　回复 · Ctrl + Shift + F　转发<br>Ctrl + N　写邮件<br>Ctrl + F　搜索邮件<br>F5　收取邮件<br>Alt + M　主菜单<br>Esc　关闭菜单或弹窗</div>',
        ),
      ),
      action("体验示例邮箱", () => openBox(demo)),
    ]),
    action("AI 助手…", aiHome),
    action(availableUpdate ? "更新到 " + availableUpdate + "…" : "检查新版本…", versions),
    action("关于云笺邮箱…", async () => {
      const r = await call("version");
      tools(
        "关于云笺邮箱",
        "<h2>云笺邮箱</h2><p>Windows 桌面版　" +
          h(r.current) +
          "</p><p>多账户收发邮件、独立阅读与附件预览。</p>",
      );
    }),
    null,
    action("注册腾讯企业邮", () => call("exmailSite")),
    null,
    action("退出", () => call("quit")),
  ];
}
function fillMenu(el, items) {
  el.replaceChildren();
  for (const item of items) {
    if (!item) {
      el.append(document.createElement("hr"));
      continue;
    }
    const b = document.createElement("button");
    b.disabled = item.disabled || false;
    b.setAttribute(
      "role",
      item.checked === undefined ? "menuitem" : "menuitemcheckbox",
    );
    if (item.checked !== undefined)
      b.setAttribute("aria-checked", String(item.checked));
    b.innerHTML =
      "<i>" +
      (accountIcon(item.name)||(item.checked ? "✓" : "")) +
      "</i><span>" +
      h(item.name) +
      "</span><i>" +
      (item.children ? "›" : "") +
      "</i>";
    b.title = item.name;
    const reveal = () => {
      if (el !== menuMain) return;
      menuMain.querySelector(".chosen")?.classList.remove("chosen");
      menuSub.hidden = !item.children;
      if (!item.children) return;
      b.classList.add("chosen");
      fillMenu(menuSub, item.children);
      const r = b.getBoundingClientRect();
      menuSub.style.top =
        Math.max(
          2,
          Math.min(innerHeight - menuSub.offsetHeight - 6, r.top - 3),
        ) + "px";
      menuSub.style.right = innerWidth - r.left - 2 + "px";
    };
    b.onmouseenter = reveal;
    b.onclick = () => {
      if (item.children) {
        reveal();
        menuSub.querySelector("button:enabled")?.focus();
        return;
      }
      globalMenu.hidePopover();
      return item.run();
    };
    b.onkeydown = (e) => {
      if (["ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const arr = [...el.querySelectorAll("button:enabled")];
        arr[
          (arr.indexOf(b) + (e.key === "ArrowUp" ? -1 : 1) + arr.length) %
            arr.length
        ]?.focus();
      }
      if (e.key === "ArrowLeft" && item.children) b.click();
      if (e.key === "ArrowRight" && el === menuSub) {
        menuSub.hidden = true;
        menuMain.querySelector(".chosen")?.focus();
      }
    };
    el.append(b);
  }
}
menuTrigger.setAttribute("popovertarget", "appMenu");
globalMenu.addEventListener("beforetoggle", (e) => {
  menuTrigger.setAttribute("aria-expanded", String(e.newState === "open"));
  if (e.newState === "open") {
    menuSub.hidden = true;
    fillMenu(menuMain, menuItems());
  }
});
document.addEventListener("keydown", (e) => {
  if ($("dialog[open]")) return;
  const k = e.key.toLowerCase();
  if (e.altKey && k === "m") {
    e.preventDefault();
    globalMenu.togglePopover();
    if (globalMenu.matches(":popover-open"))
      menuMain.querySelector("button")?.focus();
  } else if (e.ctrlKey && k === "n") {
    e.preventDefault();
    $("#write").click();
  } else if (e.ctrlKey && k === "f" && email) {
    e.preventDefault();
    $("#search").focus();
  } else if (e.key === "F5") {
    e.preventDefault();
    $("#refresh").click();
  }
});
applyPrefs();
