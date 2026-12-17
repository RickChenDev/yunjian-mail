const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const h = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (n) =>
  '<img src="node_modules/lucide-static/icons/' + n + '.svg" alt="">';
all("i").forEach((i) => (i.outerHTML = icon(i.dataset.i)));
const providers = {
  ms: ["Outlook", "个人、Hotmail、Microsoft 365", "O"],
  qq: ["QQ 邮箱", "QQ、Foxmail 邮箱", "Q", "qq.com"],
  netease: ["网易 163", "个人邮箱", "163", "163.com"],
  work: ["企微邮箱", "腾讯企业邮箱", "企", "exmail.qq.com"],
  gmail: ["Gmail", "Google、Workspace", "M"],
  other: ["其他邮箱", "自定义收发服务器", "@", ""],
};
let info = { accounts: [] },
  email = "",
  folder,
  folders = [],
  rows = [],
  page = 0,
  tokens = [],
  selected,
  files = [],
  epoch = 0,
  noticeTimer;
const demo = "demo@example.com",
  combined = ":combined";
const synced = () => info.accounts.filter((a) => !a.kind);
function accountAddress(owner){return info.accounts.find(a=>a.email===owner)?.address||owner}
function route(m) {
  return m.source ? { email: m.source, folder: m.box } : {};
}
const noticeNode = $("#notice");
function notice(s) {
  const el = noticeNode;
  const host = document.activeElement?.closest("dialog[open]") || all("dialog[open]").at(-1) || document.body;
  host.append(el);
  el.hidden = false;
  el.textContent = s;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.hidden = true), Math.min(8500, Math.max(2600, String(s).length * 120)));
}
async function call(op, p = {}) {
  const r = await window.mail(op, { email, folder, ...p });
  if (r.error) throw Error(r.error);
  return r.value;
}
window.onunhandledrejection = (e) => {
  notice(e.reason.message);
  e.preventDefault();
};
const close =
  '<button type="button" class="close" aria-label="关闭">×</button>';
document.addEventListener("click", (e) => {
  if (e.target.closest(".close")) {
    const d=e.target.closest("dialog");
    if(d.id==="compose")return leaveWriter();
    d.close();
  }
});
all("dialog").forEach(
  (d) =>
    (d.onclose = () => {
      if (d.open) return;
      if (d.contains($("#notice"))) {
        $("#notice").hidden = true;
        document.body.append($("#notice"));
      }
      if (d.id !== "compose") d.innerHTML = "";
    }),
);
$("#providers").innerHTML = Object.entries(providers)
  .map(
    ([k, [name, desc, logo]]) =>
      '<button data-provider="' +
      k +
      '">' + providerIcon({provider:k}) + "<span><b>" +
      name +
      "</b><small>" +
      desc +
      "</small></span>" +
      icon("chevron-right") +
      "</button>",
  )
  .join("");
all("[data-provider]").forEach(
  (b) => (b.onclick = () => add(b.dataset.provider)),
);
const credentialHelp = {
  qq: [
    "获取授权码",
    "设置 → 账号与安全 → 安全设置 → 生成授权码",
    "首次使用请开启 IMAP/SMTP 服务。旧版入口在「设置 → 帐户」。",
  ],
  netease: [
    "获取授权码",
    "设置 → POP/SMTP/IMAP → IMAP/SMTP 服务",
    "开启服务，按提示完成手机验证，复制客户端授权码。",
  ],
  work: [
    "获取专用密码",
    "设置 → 邮箱绑定 → 客户端专用密码 → 生成新密码",
    "还需在「设置 → 收发信设置 → 开启服务」中开启 IMAP/SMTP。若不可选，请管理员检查客户端访问权限。",
  ],
  gmail: [
    "获取应用密码",
    "Google 账号 → 应用密码",
    "需开启两步验证。部分组织或账号不提供应用密码。",
  ],
  mail126: [
    "获取授权码",
    "设置 → POP/SMTP/IMAP → IMAP/SMTP 服务",
    "按网页提示验证身份并获取客户端授权码。",
  ],
};
function add(k) {
  const appPassword = k === "gmail";
  const d = $("#add"),
    [name, desc, logo, defaultDomain] = providers[k],
    domain = appPassword ? "gmail.com" : defaultDomain,
    ms = k === "ms",
    oauth = ms;
  const field = (key, label, value = "", type = "text") =>
    "<label>" +
    label +
    '<input required autocomplete="off" type="' +
    type +
    '" name="' +
    key +
    '" value="' +
    h(value) +
    '"></label>';
  const advanced =
    "<details " +
    (!domain ? "open" : "") +
    '><summary>收发服务器 · 加密连接</summary><div class="servers">' +
    field("imap", "IMAP 服务器", domain ? "imap." + domain : "") +
    field("ip", "端口", 993, "number") +
    field("smtp", "SMTP 服务器", domain ? "smtp." + domain : "") +
    field("sp", "端口", 465, "number") +
    "</div></details>";

  const ready = info.client;
  const msLogin =
    '<div class="msLogin"><div class="msBrand">'+providerIcon({provider:ms?"ms":k})+'<div><b>Outlook</b><small>Outlook.com、Hotmail、Live 和 Microsoft 365</small></div></div>' +
    (ready
      ? '<p>选择微软账号并确认授权，邮件将自动同步到云笺的全部收件箱。</p><button class="primary" id="desktop" type="submit">使用 Microsoft 账号登录</button>'
      : "<p>微软登录服务暂不可用，请稍后重试。</p>") +
    "</div>";
  const helpKey = k === "other" ? "" : k;
  const shortcut = (key) => {
    if (!credentialHelp[key])
      return "<p>请在服务商的安全设置中生成客户端专用密码。下方可选择常用邮箱官网。</p>";
    const [caption, steps, tips] = credentialHelp[key];
    return (
      '<button type="button" id="credentialPage">' +
      caption +
      icon("external-link") +
      "</button><b>" +
      steps +
      "</b><small>" +
      tips +
      "</small>"
    );
  };
  const selector =
    k === "other"
      ? '<select id="service"><option value="">选择邮箱官网</option><option value="qq">QQ 邮箱</option><option value="netease">网易 163</option><option value="mail126">网易 126</option><option value="work">企微邮箱</option><option value="gmail">Gmail</option></select>'
      : "";
  d.innerHTML =
    "<h3>添加邮箱 · " +
    providerIcon({provider:k})+name +
    (appPassword ? " · 应用密码" : "") +
    close +
    "</h3><form>" +
    (ms
      ? msLogin
      : field("email", "邮箱地址", "", "email") +
          selector +
          '<div class="access" id="access">' +
          shortcut(helpKey) +
          "</div>" +
          field(
            "pass",
            appPassword
              ? "Google 应用密码"
              : k === "work"
                ? "客户端专用密码"
                : domain
                  ? "客户端授权码"
                  : "客户端授权码或专用密码",
            "",
            "password",
          ) +
          advanced +
          '<button class="primary">验证并添加</button>') +
    '</form><p id="err"></p>';
  if (!d.open) d.showModal();
  if ($("#service"))
    $("#service").onchange = (e) => {
      $("#access").innerHTML = shortcut(e.target.value);
    };
  if ($("#access"))
    $("#access").onclick = async (e) => {
      if (!e.target.closest("#credentialPage")) return;
      const kind = helpKey || $("#service").value;
      await call("credentialPage", { kind });
      form.elements.pass.focus();
    };

  const form = $("#add form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (ms && !ready) return;
    const data = Object.fromEntries(new FormData(form));
    for (const key in data) if (key !== "pass") data[key] = data[key].trim();
    if (ms) {
      data.microsoft = true;
      d.addEventListener("close", () => call("cancel"), { once: true });
    }
    if (!oauth) {
      data.provider=k
      if (appPassword) data.pass = data.pass.replace(/\s/g, "");
      if (k === "work")
        data.pass = data.pass.trim().replace(/[\u200b\ufeff]/g, "");
      data.ip = +data.ip;
      data.sp = +data.sp;
    }
    const btn = e.submitter || form.querySelector(".primary"),
      err = $("#err");
    btn.disabled = true;
    err.classList.remove("error");
    err.textContent = oauth ? "请在浏览器中完成登录和授权…" : "正在验证收发服务器…";
    try {
      info = await call("add", data);
      resetCache();
      if (d.contains(form)) d.close();
      await openBox(combined);
    } catch (ex) {
      err.classList.add("error");
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  };
}
// Keep the visual order independent of the default sending account.
const orderKey = "sidebar-account-order";
let accountOrder = JSON.parse(localStorage.getItem(orderKey) || "[]");
function orderedAccounts() {
  const rank = new Map(accountOrder.map((key, i) => [key, i]));
  return synced().sort((a, b) =>
    (rank.get(a.email) ?? rank.size) - (rank.get(b.email) ?? rank.size));
}
function saveOrder(keys) {
  localStorage.setItem(orderKey, JSON.stringify(keys));
  accountOrder = keys;
}

const accountList = $("#accounts");
accountList.addEventListener("pointerdown", (event) => {
  const source = event.target.closest("button[data-owner]");
  if (!source || !event.isPrimary || event.button !== 0 || event.target.closest(".arrow")) return;
  const buttons = all("#accounts > button[data-owner]");
  if (buttons.length < 2) return;
  const tree = $("#tree");
  const from = buttons.indexOf(source);
  const marker = document.createElement("div");
  marker.className = "accountDropLine";
  const controller = new AbortController();
  const options = {signal: controller.signal};
  let dragging = false, frame, to = from, y = event.clientY;

  function position(final = false) {
    if (!source.isConnected) return finish();
    const bounds = tree.getBoundingClientRect();
    const speed = y < bounds.top + 20 ? -8 : y > bounds.bottom - 20 ? 8 : 0;
    if (!final && speed) tree.scrollTop += speed;
    const rects = buttons.map(b => b.getBoundingClientRect());
    to = rects.findLastIndex(r => y >= r.top);
    to = Math.max(0, to);
    const next = to > from ? to + 1 : to;
    const top = rects[next]?.top ?? accountList.getBoundingClientRect().bottom;
    marker.hidden = to === from || top < bounds.top - 1 || top > bounds.bottom + 1;
    marker.style.top = Math.round(top - 1) + "px";
    marker.style.left = bounds.left + "px";
    marker.style.width = tree.clientWidth + "px";
    if (!final) frame = requestAnimationFrame(() => position());
  }
  function finish(e) {
    if (e?.pointerId != null && e.pointerId !== event.pointerId) return;
    controller.abort();
    if (!dragging) return;
    cancelAnimationFrame(frame);
    if (e?.type === "pointerup" && source.isConnected) {
      y = e.clientY;
      position(true);
    }
    source.classList.remove("sortingAccount");
    marker.remove();
    if (accountList.hasPointerCapture(event.pointerId)) accountList.releasePointerCapture(event.pointerId);
    if (e?.type !== "pointerup" || !source.isConnected || to === from) return;
    const keys = buttons.map(b => b.dataset.owner);
    const moved = treeFor(keys[from]);
    moved.group = treeFor(keys[to]).group || "";
    localStorage.setItem("mail-tree", JSON.stringify([...treeData]));
    keys.splice(to, 0, keys.splice(from, 1)[0]);
    saveOrder(keys);
    sidebar();
  }
  window.addEventListener("pointermove", e => {
    if (e.pointerId !== event.pointerId) return;
    y = e.clientY;
    if (dragging || Math.abs(y - event.clientY) < 5 || !source.isConnected) return;
    dragging = true;
    accountList.setPointerCapture(event.pointerId);
    source.classList.add("sortingAccount");
    document.body.append(marker);
    position();
  }, options);
  window.addEventListener("pointerup", finish, options);
  window.addEventListener("pointercancel", finish, options);
  window.addEventListener("blur", finish, options);
  window.addEventListener("keydown", e => { if (e.key === "Escape") finish(); }, options);
});

function sidebar() {
  const accounts = groupAccounts(orderedAccounts());
  const target = selected ? routeOf(selected) : null;
  const currentOwner = target?.email ?? email;
  const currentBox = target?.folder ?? folder;
  if (email === demo) accounts.unshift({email: demo, label: "示例邮箱"});
  $("#tree").append($("#folders"));
  $("#combined").title = "每个同步账号最近 50 封邮件";
  $("#combined").hidden = !synced().length;
  $("#combined").classList.toggle("active", email === combined);
  $("#accounts").innerHTML =
    accounts
      .map(
        (a, i) =>
          '<button class="' +
          (currentOwner === a.email ? "active" : "") +
          '">' +
          providerIcon(a) +
          "<span>" +
          h(a.label || a.email) +
          "</span></button>",
      )
      .join("") ||
    '<button id="empty">' + icon("circle-plus") + "添加第一个邮箱</button>";
  all("#accounts > button").forEach(
    (b, i) =>
      (b.onclick = () => {
        const a = accounts[i];
        return !a ? home() : openBox(a.email);
      }),
  );
  $("#folders").innerHTML = folders
    .map(
      (f) =>
        '<button class="' +
        (currentOwner === email && currentBox === f.id ? "active" : "") +
        '">' +
        icon(
          /收件|inbox/i.test(f.name)
            ? "inbox"
            : /发送|sent/i.test(f.name)
              ? "send"
              : /草稿|draft/i.test(f.name)
                ? "file-pen"
                : "folder",
        ) +
        "<span>" +
        h(f.name) +
        "</span><em>" +
        (f.count || "") +
        "</em></button>",
    )
    .join("");
  all("#folders button").forEach(
    (b, i) => (b.onclick = () => openBox(email,folders[i].id)),
  );
  const activeAccount = all("#accounts > button")[accounts.findIndex(a => a.email === email)];
  decorateFolders(email, $("#folders"), folders);
  bindDrops($("#folders"),email,folders);
  drawPins();
  if (activeAccount) activeAccount.after($("#folders"));
  else $("#tree").append($("#folders"));
  all("#accounts > button").forEach((b, i) => {
    const a = accounts[i];
    if (!a || a.email === demo) return;
    b.dataset.owner = a.email;
    const c = stores.get(a.email);
    b.title = (providers[a.provider]?.[0]||"邮箱")+" · "+a.address;
    b.oncontextmenu = (e) => accountMenu(e, a);
    if (treeFor(a.email).name)
      b.querySelector("span").textContent = treeFor(a.email).name;
    if (!c?.folders.length) return;
    const arrow = document.createElement("i");
    arrow.className = "arrow";
    const open = expanded.has(a.email) || email === a.email;
    arrow.textContent = open ? "▾" : "▸";
    b.prepend(arrow);
    arrow.onclick = (e) => {
      e.stopPropagation();
      if (email === a.email) {
        $("#folders").hidden = !$("#folders").hidden;
        arrow.textContent = $("#folders").hidden ? "▸" : "▾";
        return;
      }
      if (open) expanded.delete(a.email);
      else expanded.add(a.email);
      sidebar();
    };
    if (!open || email === a.email) return;
    const list = document.createElement("div");
    list.className = "subtree";
    for (const f of c.folders) {
      const btn = document.createElement("button");
      btn.innerHTML =
        icon(
          f.id === c.folders[0].id
            ? "inbox"
            : /发送|sent/i.test(f.name)
              ? "send"
              : /草稿|draft/i.test(f.name)
                ? "file-pen"
                : "folder",
        ) +
        "<span>" +
        h(f.name) +
        "</span><em>" +
        (f.count || "") +
        "</em>";
      btn.classList.toggle("active", currentOwner === a.email && currentBox === f.id);
      btn.onclick = () => openBox(a.email, f.id);
      list.append(btn);
    }
    decorateFolders(a.email, list, c.folders);
    bindDrops(list,a.email,c.folders);
    b.after(list);
  });
  paintAccounts(accounts);
  badges();
  paintHealth();
  toggleTools();
  if (target) {
    const account = $("#accounts > button.active");
    const item = $("#tree .subtree button.active, #folders button.active");
    if (item?.hidden) item.hidden = false;
    revealIn($("#tree"), item || account, account);
  }
  $("#write").disabled = !email && !synced().length;
}
function revealIn(container, item, heading) {
  if (!item || !item.offsetHeight) return;
  const bounds = container.getBoundingClientRect();
  const row = item.getBoundingClientRect();
  const first = heading?.getBoundingClientRect() ?? row;
  const top = row.bottom - first.top <= bounds.height ? first.top : row.top;
  if (top < bounds.top) container.scrollTop += top - bounds.top;
  else if (row.bottom > bounds.bottom) container.scrollTop += row.bottom - bounds.bottom;
}
function clearReader() {
  const hadSelection = !!selected;
  active = selected = null;
  if (hadSelection) sidebar();
  updateHistory();
  $("article").innerHTML = '<div class="blank">' + icon("mail-open") + "选择邮件查看内容</div>";
}
function clearList(message) {
  rows = [];
  orderedRows = [];
  selectedSet.clear();
  $("#batch").hidden = $("#pages").hidden = true;
  $("#rows").textContent = message;
  clearReader();
  toggleTools();
}
function home() {
  linkedReturn=null;navigationTrail.length=0;
  clearTimeout(searchTimer);
  $("#search").value = "";
  clearList("");
  archiveOpen=false;selectedSet.clear();criteria={};
  filter = "";
  active = null;
  selected = null;
  epoch++;
  email = "";
  folders = [];
  folder = null;
  sidebar();
  $("#goBack").hidden = !synced().length;
  $("#home").hidden = false;
  $("#desk").hidden = true;
  $("#actions").hidden = true;
  $("#title").textContent = "添加邮箱";
}
$("#plus").onclick = $("#addmore").onclick = home;
$("#manage").onclick = () => {
  const d = $("#settings");
  d.innerHTML =
    "<h3>账户管理" +
    close +
    "</h3>" +
    (info.accounts.length ? "" : "<p class=empty>尚未添加邮箱</p>") +
    info.accounts
      .map(
        (a) =>
          '<div class="bar">' +
          providerIcon(a) +
          "<span>" +
          h(a.label || a.email) +
          (a.kind ? " · 旧版网页登录，已停用" : "") +
          "</span><button>移除</button></div>",
      )
      .join("") +
    '<div class="dialogFoot"><button class="standard close">关闭</button><button class="primary" id="new">添加邮箱</button></div>';
  all("#settings .bar button").forEach(
    (b, i) =>
      (b.onclick = async () => {
        const a = info.accounts[i];
        if (
          !await mailDialog("移除邮箱",
            "从本机移除 " +
              (a.label || a.email) +
              " 并清除该账号本地登录信息、缓存、待发任务和草稿？请先备份草稿。不会删除服务器邮件。", "移除邮箱", {danger:true},
          )
        )
          return;
        info = await call("remove", { email: a.email });
        saveOrder(accountOrder.filter(key => key !== a.email));
        resetCache();
        d.close();
        email === combined ? start() : email === a.email ? home() : sidebar();
      }),
  );

  for(const a of synced()){
    if(!a.ms||a.google||!/@qq\.com$/i.test(a.address)||synced().some(b=>!b.ms&&b.email.toLowerCase()===a.address.toLowerCase()))continue
    const row=document.createElement("div")
    row.className="bar"
    row.innerHTML="<span>此地址当前连接的是 Outlook，可单独连接 QQ 邮箱。</span><button class='standard'>添加 QQ 邮箱</button>"
    row.querySelector("button").onclick=()=>{d.close();add("qq");$("#add form").elements.email.value=a.address;$("#add form").elements.pass.focus()}
    d.querySelector(".dialogFoot").before(row)
  }
  $("#new").onclick = () => {
    d.close();
    home();
  };
  d.showModal();
};
const sample = [
  [
    "林夏",
    "冬季新品拍摄方案确认",
    "你好，\n\n周四上午十点在一号摄影棚集合，先拍产品静物，再拍户外场景。请帮忙确认时间，方便的话也带上两套浅色背景纸。\n\n谢谢！\n林夏",
  ],
  ["陈一凡", "周五设计评审 · 会议安排", "评审改到下午两点，地点在三楼会议室。"],
  [
    "云笺团队",
    "欢迎体验云笺",
    "这是本地示例邮箱。点击左上角的 + 添加真实邮箱。",
  ],
  ["许青", "十二月读书会书单", "本周的主题是城市与建筑。期待你的分享。"],
  ["顾远", "关于下周的出行计划", "车票已经确认，请提前半小时到达车站。"],
].map(([name, subject, text], id) => ({
  id,
  name,
  subject,
  text,
  address: "team" + id + "@example.com",
  date: new Date(Date.now() - id * 3600000),
  read: id > 1,
  files: [],
  to: demo,
  html:
    id === 0
      ? '<p>你好，</p><p>周四上午十点在一号摄影棚集合，先拍产品静物，再拍户外场景。请帮忙确认时间，方便的话也带上两套浅色背景纸。</p><p>详情请查看 <a href="https://example.com/">拍摄日程</a>。</p><p>谢谢！<br>林夏</p>'
      : undefined,
}));
$("#demo").onclick = () => openBox(demo);
const stores = new Map(),
  freshFor = 60000;
const unpack = (r) => r.rows || r;
const pageKey = (box, index, token) => JSON.stringify([box, index, token]);
function bounded(map, key, value, limit) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
}
function resetCache() {
  linkedReturn=null;folderOffsets.clear();
  navigationTrail.length = 0;
  for (const owner of inboxHistory.keys())
    if (!synced().some((a) => a.email === owner)) inboxHistory.delete(owner);
  if (synced().length === 1) expanded.add(synced()[0].email);
  stores.clear();
  for (const a of synced()) {
    const state = {
      folders: a.preview?.folders || [],
      pages: new Map(),
      bodies: new Map(),
      requests: new Map(),
      time: 0,
    };
    if (a.preview) {
      const box = state.folders[0].id;
      state.pages.set(pageKey(box, 0), {
        box,
        result: a.preview.result,
        time: 0,
      });
      delete a.preview;
    }
    stores.set(a.email, state);
  }
}
function saveInbox(owner, state) {
  if (stores.get(owner) !== state || !state.folders.length) return;
  const result = state.pages.get(pageKey(state.folders[0].id, 0))?.result;
  if (result)
    call("preview", { email: owner, folders: state.folders, result }).catch(
      () => {},
    );
}
function request(state, key, fetcher) {
  if (!state.requests.has(key))
    state.requests.set(
      key,
      fetcher().finally(() => state.requests.delete(key)),
    );
  return state.requests.get(key);
}
async function getFolders(owner, force) {
  const state = stores.get(owner);
  if (!force && Date.now() - state.time < freshFor) return state.folders;
  return request(state, "folders", async () => {
    const list = await call("folders", { email: owner });
    if (!list.length) throw Error("没有可用文件夹");
    state.folders = list;
    state.time = Date.now();
    return list;
  });
}
async function getPage(owner, box, index, token, force) {
  const state = stores.get(owner),
    key = pageKey(box, index, token);
  const hit = state.pages.get(key);
  if (!force && hit && Date.now() - hit.time < freshFor) return hit.result;
  return request(state, key, async () => {
    const result = await call("list", {
      email: owner,
      folder: box,
      offset: index * 50,
      token,
    });
    bounded(state.pages, key, { box, result, time: Date.now() }, 32);
    if (!index && state.folders[0]?.id === box && stores.get(owner) === state) {
      saveInbox(owner, state);
      observeInbox(owner, box, unpack(result));
      warmInbox(owner, state, box, unpack(result)).catch(() => {});
    }
    return result;
  });
}
// Keep the first visible message in place when a new row appears above it.
function listAnchor() {
  const list=$("#rows"), top=list.getBoundingClientRect().top;
  const nodes=all("#rows .row"), index=nodes.findIndex(el=>el.getBoundingClientRect().bottom>top);
  const offset=list.scrollTop, key=offset && orderedRows[index] && uid(orderedRows[index]);
  const delta=key ? nodes[index].getBoundingClientRect().top-top : 0;
  const folded=listGroups.get(rows)?.folded;
  return function redraw(){
    if(folded)listGroups.set(rows,{folded});
    render(true);
    const node=key && all("#rows .row")[orderedRows.findIndex(m=>uid(m)===key)];
    list.scrollTop=node ? list.scrollTop+node.getBoundingClientRect().top-list.getBoundingClientRect().top-delta : offset;
  };
}
async function refreshCurrent(){
  const n=epoch, owner=email, box=folder, index=page;
  if(!rows.length || owner===demo)return archiveOpen?archivePage(index):openBox(owner,box,true);
  if(!archiveOpen && owner===combined)return pollInboxes();
  let result;
  if(archiveOpen)result=await call("search",{...criteria,q:$("#search").value.trim(),offset:index*50});
  else {
    const latest=await getFolders(owner,true);
    if(n!==epoch)return;
    if(!latest.some(f=>f.id===box))return openBox(owner);
    folders=latest;
    result=await getPage(owner,box,index,tokens[index],true);
  }
  if(n!==epoch)return;
  const redraw=listAnchor();
  rows=unpack(result).map(m=>selected && uid(m)===uid(selected) ? Object.assign(selected,m) : m);
  tokens[index+1]=result.next;
  $("#next").disabled=result.rows?!result.next:rows.length<50;
  sidebar();redraw();
}
let refreshing = false;
$("#refresh").onclick = async () => {
  if (refreshing) return;
  refreshing = true;
  $("#refresh").disabled = true;
  $("#refresh").lastChild.textContent = "刷新中…";
  try {
    await refreshCurrent();
  } catch(err) {
    notice("收取失败，已保留当前列表。"+err.message);
  } finally {
    refreshing = false;
    $("#refresh").lastChild.textContent = "收取";
    toggleTools();
  }
};
async function openBox(id, keep, force = false) {
  clearTimeout(searchTimer);
  if (!id || (id === combined && !synced().length)) return home();
  if (
    !force && !archiveOpen && !filter && !$("#search").value &&
    (keep === undefined || keep === folder) &&
    email === id &&
    rows.length &&
    page === 0 &&
    (id === combined || folder === folders[0]?.id)
  ) {
    const state = stores.get(id);
    if (
      id === demo ||
      (id === combined
        ? synced().every((a) => {
            const c = stores.get(a.email);
            return (
              Date.now() -
                (c.pages.get(pageKey(c.folders[0]?.id, 0))?.time || 0) <
              freshFor
            );
          })
        : Date.now() - (state.pages.get(pageKey(folder, 0))?.time || 0) <
          freshFor)
    )
      return;
  }
  rememberOffset();
  linkedReturn=null;
  if (!force) recordMailbox(id,keep);
  const n = ++epoch;
  $("#folders").hidden = false;
  if (stores.has(id)) expanded.add(id);
  email = id;
  folder = null;
  selected = null;
  rows = [];
  folders = [];
  $("#home").hidden = true;
  $("#desk").hidden = false;
  $("#actions").hidden = false;
  $("#pages").hidden = true;
  $("article").textContent = "";
  $("#title").textContent = id;
  if (id === combined) return load(combined, 0, force);
  if (id === demo) {
    folders = ["收件箱", "已发送", "草稿箱", "归档"].map((name, id) => ({
      name,
      id,
      count: id ? 0 : sample.filter((m) => !m.read).length,
    }));
    return load(keep ?? 0);
  }
  const state = stores.get(id);
  folders = state.folders;
  if (folders.length)
    return load(
      folders.some((f) => f.id === keep) ? keep : folders[0].id,
      0,
      force,
    );
  sidebar();
  clearList("正在连接…");
  try {
    const f = await getFolders(id, force);
    if (n !== epoch) return;
    folders = f;
    return load(f.some(box => box.id === keep) ? keep : f[0].id, 0, false);
  } catch (e) {
    if (n === epoch) $("#rows").textContent = e.message;
  }
}
function paintPage(result, index, redraw) {
  rows = unpack(result);
  tokens[index + 1] = result.next;
  $("#prev").disabled = !index;
  $("#next").disabled = result.rows ? !result.next : rows.length < 50;
  $("#pages span").textContent = "第 " + (index + 1) + " 页";
  $("#pages").hidden = false;
  if(redraw)return redraw();
  const offset=$("#rows").scrollTop;
  render();
  if(!archiveOpen && !selected)$("#rows").scrollTop=offset || folderOffsets.get(folderKey(email,folder,index)) || 0;
}
async function load(id, index = 0, force = false) {
  clearTimeout(searchTimer);
  rememberOffset();
  $("#batch").hidden = true;
  archiveOpen=false;selectedSet.clear();criteria={};
  filter = "";
  active = null;
  const n = ++epoch,
    owner = email;
  folder = id;
  page = index;
  selected = null;
  rows = [];
  if (!index) tokens = [];
  sidebar();
  $("#title").textContent =
    email === combined
      ? $("#combined").textContent.trim()
      : folders.find((f) => f.id === id).name;
  $("#search").value = "";
  $("#rows").scrollTop = 0;
  clearList("正在加载…");
  if (owner === combined) return merge(n, force);
  if (owner === demo) return paintPage(id === 0 ? sample : [], index);
  const state = stores.get(owner),
    token = tokens[index];
  let hit = state.pages.get(pageKey(id, index, token));
  if(!hit){
    const local=await call("cachedPage",{email:owner,folder:id,offset:index*50}).catch(()=>null);
    if(epoch!==n)return;
    if(local?.rows?.length)hit={result:local,time:0,box:id};
  }
  if (hit) paintPage(hit.result, index);
  else $("#rows").textContent = "正在加载…";
  try {
    const next = await getFolders(owner, force);
    if (stores.get(owner) !== state) return;
    if (n !== epoch) {
      if (next.some((f) => f.id === id))
        await getPage(owner, id, index, token, force);
      return;
    }
    folders = next;
    sidebar();
    if (!next.some((f) => f.id === id)) return load(next[0].id);
    const result = await getPage(owner, id, index, token, force);
    if (n === epoch && result !== hit?.result) {
      const redraw=hit && listAnchor();
      paintPage(result,index,redraw);
    }
  } catch (e) {
    if (n !== epoch) return;
    if (hit) notice("暂时无法收取新邮件，仍可查看本地邮件。"+e.message);
    else $("#rows").textContent = e.message;
  }
}
async function merge(n, force) {
  const owners = synced().map((a) => a.email),
    snap = new Map(stores);
  const errors = [];
  function display() {
    if (n !== epoch) return;
    sidebar();
    let hits = 0;
    const redraw=rows.length?listAnchor():null;
    rows = owners
      .flatMap((owner) => {
        const state = stores.get(owner),
          box = state.folders[0]?.id;
        const entry = state.pages.get(pageKey(box, 0));
        if (!entry) return [];
        hits++;
        return unpack(entry.result).map((m) => ({ ...m, source: owner, box }));
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    if (!hits && !errors.length) {
      $("#rows").textContent = "正在加载…";
      return;
    }
    if(redraw)redraw();
    else {
      render();
      $("#rows").scrollTop=folderOffsets.get(folderKey(combined,combined,0))||0;
    }
    if (errors.length)
      $("#rows").insertAdjacentHTML(
        "afterbegin",
        "<div class=\"hint needsAttention\">每个邮箱最近 50 封" +
          errors.map((e) => "<br>" + h(e)).join("") +
          "</div>",
      );
  }
  display();
  await Promise.all(
    owners.map(async (owner) => {
      try {
        const list = await getFolders(owner, force);
        if (stores.get(owner) !== snap.get(owner)) return;
        await getPage(owner, list[0].id, 0, undefined, force);
      } catch (e) {
        errors.push(owner + " · 同步失败，显示可用缓存。" + e.message);
      }
      display();
    }),
  );
}

$("#combined").onclick = () => openBox(combined);
$("#prev").onclick = () => archiveOpen?archivePage(page-1):load(folder, page - 1);
$("#next").onclick = () => archiveOpen?archivePage(page+1):load(folder, page + 1);
$("#search").oninput = searchInput;
let filter = "",
  ascending = false,
  active = null;
const localNotes = {},
  expanded = new Set();
const ownerOf = (m) => m.source || email;
const metaKey = (m) => JSON.stringify([m.box ?? folder, m.id, m.valid]);
function metadata(m) {
  const a = info.accounts.find((a) => a.email === ownerOf(m));
  return (a?.annotations || localNotes)[metaKey(m)] || {};
}
function toggleTools() {
  updateHistory();
  const enabled =
    !!active && active.m === selected && !!email && !!$("#mailBody");
  all("#toolbar [data-do]").forEach((b) => {
    b.disabled = selectedSet.size ? b.dataset.do !== "trash" : !enabled;
    if (b.dataset.do === "trash") b.title = selectedSet.size ? "删除选中的 " + selectedSet.size + " 封邮件" : "删除当前邮件";
  });
  backState();
  $("#clearView").textContent = criteria.located ? "返回列表" : "清空筛选";
  $("#clearView").hidden = !(archiveOpen || filter || $("#search").value);
  $("#refresh").disabled = !email || refreshing;
  all("[data-filter]").forEach((b) => {
    b.disabled = !email && !synced().length;
    b.classList.toggle("active", b.dataset.filter === filter || (b.dataset.filter === "unread" && archiveOpen && !!criteria.inbox && !!criteria.unread));
  });
  $("#combined").classList.toggle("active", email === combined && !filter && !archiveOpen);
}
function drawStar() {
  if (!$("#pinTitle")) return;
  const v = metadata(selected);
  $("#pinTitle").textContent = v.star ? "★" : "☆";
  $("#pinTitle").classList.toggle("on", !!v.star);
  $("#markers").textContent = [
    v.tag && "标签 · " + v.tag,
    v.note && "记事 · " + v.note,
  ]
    .filter(Boolean)
    .join("　");
}
async function annotate(m, change) {
  const key = metaKey(m),
    value = { ...metadata(m), ...change };
  const owner = ownerOf(m),
    a = info.accounts.find((a) => a.email === owner);
  if (a) {
    await call("annotate", { email: owner, key, value });
    a.annotations ??= {};
    a.annotations[key] = value;
  } else localNotes[key] = value;
  render();
  if (m === selected) drawStar();
}
function tools(title, body, wide = false) {
  const d = $("#tools");
  d.classList.toggle("wide", wide);
  d.innerHTML = "<h3>" + h(title) + close + "</h3>" + body;
  d.showModal();
  return d;
}
function showMenu(button) {
  const menu = $("#menu");
  if (menu.matches(":popover-open")) return menu.hidePopover();
  const v = metadata(selected);
  const items = [
    ["quick", "快速回复"],
    ["reply", "回复"],
    ["all", "回复全部"],
    ["forward", "转发"],
    ["attach", "作为附件转发"],
    ["edit", "再次编辑"],
    null,
    ["flag", selected.read ? "标为未读" : "标为已读"],
    ["pin", v.star ? "取消置顶" : "星标置顶"],
    ["tag", "标签…"],
    ["spam", "标为垃圾邮件"],
    ["move", "移动到…"],
    ["trash", "删除"],
    null,
    ["popup", "在新窗口打开"],
    ["note", "添加到记事"],
    ["export", "导出邮件…"],
    ["print", "打印预览"],
    ["details", "详细信息"],
  ];
  menu.innerHTML = items
    .map((x) =>
      x ? '<button data-cmd="' + x[0] + '">' + x[1] + "</button>" : "<hr>",
    )
    .join("");
  menu.showPopover();
  const r = button.getBoundingClientRect();
  menu.style.left = Math.max(0, r.right - menu.offsetWidth) + "px";
  menu.style.top =
    Math.max(0, Math.min(innerHeight - menu.offsetHeight - 4, r.bottom)) + "px";
  menu.onclick = (e) => {
    const b = e.target.closest("button");
    if (b) {
      menu.hidePopover();
      perform(b.dataset.cmd);
    }
  };
}
async function moveMail(ctx, mode) {
  const { m, owner, box } = ctx;
  if (owner === demo) return notice("示例邮件不能移动");
  const state = stores.get(owner);
  const targets = state.folders.filter((f) => f.id !== box);
  let dest = targets.find((f) =>
    mode === "trash"
      ? f.role === "\\Trash" ||
        /^(已删除邮件?|回收站|垃圾箱|trash|deleted items|deleted|已删除)$/i.test(
          f.name,
        )
      : f.role === "\\Junk" ||
        /^(垃圾邮件|junk email|junk|spam)$/i.test(f.name),
  );
  if (mode === "move" || !dest) {
    const d = tools(
      mode === "move"
        ? "移动到"
        : mode === "trash"
          ? "选择已删除文件夹"
          : "选择垃圾邮件文件夹",
      targets
        .map((f) => '<button class="dest">' + h(f.name) + "</button>")
        .join("") || "<p>没有其他文件夹</p>",
    );
    all(".dest").forEach(
      (b, i) =>
        (b.onclick = () => {
          d.close();
          commit(targets[i]);
        }),
    );
    return;
  }
  await commit(dest);
  async function commit(f) {
    if (!await mailDialog("移动邮件", "将“" + (m.subject || "无主题") + "”移到「" + f.name + "」？", "移动"))
      return;
    waitForMove([{m,p:routeOf(m),target:f.id}], f.name);
  }
}
function quotedText(content) {
  if (content.text?.trim() || !content.html) return content.text || "";
  const box = document.createElement("template");
  box.innerHTML = content.html;
  box.content.querySelectorAll("style,script,head,title").forEach(node => node.remove());
  box.content.querySelectorAll("p,div,tr,li,br").forEach(node => node.after("\n"));
  return box.content.textContent.trim();
}
async function perform(cmd) {
  if (!active || selected !== active.m || !$("#mailBody")) return;
  const ctx = active,
    { m, content: c, owner, box } = ctx;
  const params = { email: owner, folder: box, id: m.id, valid: m.valid };
  const subject = m.subject || "无主题",
    sender = (m.name || "") + " <" + (m.address || "") + ">";
  const summary =
    sender +
    "\n发给 " +
    (c.to || accountAddress(owner)) +
    (c.cc ? "\n抄送 " + c.cc : "") +
    "\n" +
    new Date(m.date).toLocaleString();
  if (cmd === "quick" && $(".inlineReply input")) return $(".inlineReply input").focus();
  const original = () =>
    "\n\n---------- 原始邮件 ----------\n发件人 " +
    summary +
    "\n主题 " +
    subject +
    "\n\n" +
    quotedText(c);
  const reply = c.reply || m.address || "";
  if (["reply", "all", "forward", "attach", "edit", "quick"].includes(cmd)) {
    let attachment;
    if (cmd === "attach") {
      if (owner === demo) return notice("示例邮件没有原始文件");
      attachment = await call("attachMail", params);
      if (active !== ctx) return;
    }
    compose(m);
    const f = $("#letter").elements;
    const titles = {
      reply: "回复",
      quick: "快速回复",
      all: "回复全部",
      forward: "转发正文",
      attach: "作为附件转发",
      edit: "再次编辑",
    };
    $("#letter h3").firstChild.textContent = titles[cmd];
    f.to.value =
      cmd === "all"
        ? [
            ...new Set(
              [reply, ...(c.recipients || [])].filter(
                (a) => a && a.toLowerCase() !== accountAddress(owner).toLowerCase(),
              ),
            ),
          ].join(", ")
        : cmd === "edit"
          ? (c.recipients || []).join(", ")
          : ["forward", "attach"].includes(cmd)
            ? ""
            : reply;
    f.subject.value =
      cmd === "edit"
        ? subject
        : cmd === "attach" || cmd === "forward"
          ? "Fwd: " + subject
          : /^re:/i.test(subject)
            ? subject
            : "Re: " + subject;
    f.body.value =
      cmd === "edit"
        ? quotedText(c)
        : ["attach", "quick"].includes(cmd)
          ? ""
          : original();
    if (attachment) {
      files.push(attachment);
      drawFiles(false);
    }
    if (f.to.value) {
      queueMicrotask(() => {
        const editor = $("#editor");
        editor.focus();
        getSelection().collapse(editor, 0);
      });
    } else f.to.focus();
    return;
  }
  if (cmd === "flag") return flag(m, !m.read);
  if (cmd === "pin") return annotate(m, { star: !metadata(m).star });
  if (cmd === "note" || cmd === "tag") {
    const note = cmd === "note";
    const d = tools(
      note ? "邮件记事" : "邮件标签",
      '<p>仅保存在本机，留空可清除。</p><textarea maxlength="' +
        (note ? 3000 : 40) +
        '" id="value"></textarea><button class="primary" id="storeValue">保存</button>',
    );
    $("#value").classList.toggle("short", !note);
    $("#value").value = metadata(m)[cmd] || "";
    $("#storeValue").onclick = async () => {
      await annotate(m, { [cmd]: $("#value").value.trim() });
      d.close();
    };
    return;
  }
  if (["trash", "move", "spam"].includes(cmd)) return moveMail(ctx, cmd);
  if (cmd === "export") {
    if (owner === demo) return notice("示例邮件没有原始文件");
    if (await call("export", params)) notice("已导出原始邮件");
  }
  if (cmd === "popup")
    await call("popup", {provider:serviceFor(owner),
      subject,
      sender: summary,
      text: c.text,
      html: c.html,
      rich: c.rich,
      files: c.files,
      params,
    });
  if (cmd === "details")
    tools(
      "详细信息",
      '<div class="preview">' +
        h(summary + "\n回复地址 " + reply + "\n所属邮箱 " + owner) +
        "</div>",
    );
  if (cmd === "print") {
    tools(
      "打印预览",
      '<button id="printNow" class="primary">打印</button><h2>' +
        h(subject) +
        '</h2><div class="preview">' +
        h(summary) +
        '</div><hr><div id="printBody" class="bodytext"></div>',
      true,
    );
    displayBody($("#printBody"), c);
    $("#printNow").onclick = () => window.print();
  }

}
function wireReader(m, content, owner, box) {
  displayBody($("#mailBody"), content);
  active = { m, content, owner, box };
  updateHistory();
  toggleTools();
  drawStar();
  $("#more").onclick = (e) => showMenu(e.currentTarget);
  $("#pinTitle").onclick = () => perform("pin");
  $("#detail").onclick = () => perform("details");
  $("#reply").onclick = () => perform("quick");
  $("#flag").onclick = () => perform("flag");
}
function openMessageLink(e) {
  const link = e.target.closest("a");
  if (!link) return;
  e.preventDefault();
  const href = link.getAttribute("href");
  if (!href) return;
  if (/^mailto:/i.test(href)) {
    const addr = decodeURIComponent(href.slice(7).split("?")[0]);
    if (!/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(addr)) return notice("邮箱地址无效");
    if ($("#tools").open) $("#tools").close();
    compose();
    $("#letter").elements.to.value = addr;
    return;
  }
  call("external", { url: href });
}
document.addEventListener("click", (e) => {
  if (e.target.closest(".bodytext a")) openMessageLink(e);
});
all("[data-do]").forEach((b) => (b.onclick = () => b.dataset.do === "trash" && selectedSet.size ? bulk(5) : perform(b.dataset.do)));
$("#sort").onclick = () => {
  ascending = !ascending;
  $("#sort").textContent = ascending ? "日期 ↑" : "日期 ↓";
  render();
};
all("[data-filter]").forEach(
  (b) =>
    (b.onclick = async () => {
      const mode = b.dataset.filter;
      clearTimeout(searchTimer);
      if (mode === "unread" && email !== demo) return openUnreadInbox();
      if (filter === mode) return exitView();
      if (archiveOpen || (email !== combined && email !== demo)) await openBox(combined);
      $("#search").value = "";
      selectedSet.clear();
      if (email !== combined && email !== demo) return;
      clearReader();
      filter = mode;
      $("#title").textContent = b.textContent.trim();
      toggleTools();
      render();
    }),
);
// Keep folds local to the loaded list, including when returning from a linked mail.
const listGroups = new WeakMap();
function mailGroup(m) {
  if (metadata(m).star) return "置顶";
  const date = new Date(m.date);
  return date.toDateString() === new Date().toDateString() ? "今天" : date.toLocaleDateString("zh-CN");
}
function render(keepPosition = false) {
  const visible = rows.filter(
    (m) =>
      !waitingMoves.has(uid(m)) && (m === selected || !filter || (filter === "unread" ? !m.read : metadata(m)[filter])) && (archiveOpen ||
      [
        m.name,
        m.subject,
        m.address,
        m.source,
        metadata(m).tag,
        metadata(m).note,
      ]
        .join(" ")
        .toLowerCase()
        .includes($("#search").value.toLowerCase())),
  );
  visible.sort(
    (a, b) =>
      Number(!!metadata(b).star) - Number(!!metadata(a).star) ||
      (ascending ? 1 : -1) * (new Date(a.date) - new Date(b.date)),
  );
  const groups = new Map();
  const folded = listGroups.get(rows)?.folded || new Set();
  listGroups.set(rows, { folded, visible });
  for (const m of visible) {
    const key = mailGroup(m);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const readingKey = selected && uid(selected);
  $("#rows").innerHTML =
    [...groups]
      .map(
        ([name, items]) =>
          '<button type="button" class="groupday" aria-expanded="' + !folded.has(name) +
          '" title="' + (folded.has(name) ? "展开" : "收起") + '该组邮件">' +
          icon("chevron-right") +
          h(name) +
          "（" +
          items.length +
          " 封）</button>" +
          (folded.has(name) ? [] : items)
            .map((m) => {
              const v = metadata(m);
              return (
                '<button class="row ' +
                (readingKey === uid(m) ? "active " : "") +
                (m.read ? "" : "unread") +
                '" title="' +
                h((m.source || email) + " · " + (m.subject || "无主题")) +
                '"><div>' + (m.source?accountIcon(m.source):"")+"<span>" +
                h(m.name || m.address || "未知发件人") +
                "</span><small>" +
                new Date(m.date).toLocaleTimeString("zh-CN", {
                  hour: "2-digit",
                  minute: "2-digit",
                }) +
                "</small></div><span>" +
                h((v.tag ? "[" + v.tag + "] " : "") + (m.subject || "无主题")) +
                '</span><i class="pin ' +
                (v.star ? "on" : "") +
                '" title="星标置顶">' +
                (v.star ? "★" : "☆") +
                "</i>" +
                (m.source
                  ? '<small class="source">' + h(m.source) + "</small>"
                  : "") +
                "</button>"
              );
            })
            .join(""),
      )
      .join("") || "<p>没有匹配的邮件</p>";
  const ordered = [];
  const headers = all("#rows .groupday");
  let index = 0;
  for (const [name, items] of groups) {
    if (!folded.has(name)) ordered.push(...items);
    const i = index++;
    headers[i].onclick = () => {
      const scroll = $("#rows").scrollTop;
      if (folded.has(name)) folded.delete(name);
      else folded.add(name);
      render(true);
      $("#rows").scrollTop = scroll;
      const header = all("#rows .groupday")[i];
      header.focus({ preventScroll: true });
      revealIn($("#rows"), header);
    };
  }
  bindRows(ordered);decorateList(ordered);
  if (!keepPosition && selected) revealIn($("#rows"), $("#rows .row.active"));
}

async function flag(m, value) {
  const owner = m.source || email,
    box = m.box ?? folder,
    cache = stores.get(owner);
  if (owner !== demo)
    await call("flag", {
      email: owner,
      folder: box,
      id: m.id,
      valid: m.valid,
      read: value,
    });
  if (cache !== stores.get(owner)) return;
  const changed = m.read !== value;
  m.read = value;
  const f = (cache?.folders || folders).find((x) => x.id === box);
  if (changed && f?.count != null)
    f.count = Math.max(0, f.count + (value ? -1 : 1));
  if (cache) {
    for (const entry of cache.pages.values())
      if (entry.box === box)
        for (const r of unpack(entry.result))
          if (r.id === m.id && r.valid === m.valid) r.read = value;
    saveInbox(owner, cache);
  }
  for (const r of rows)
    if (
      (r.source || email) === owner &&
      (r.box ?? folder) === box &&
      r.id === m.id &&
      r.valid === m.valid
    )
      r.read = value;
  sidebar();
  render();
  if (m === selected && $("#flag"))
    $("#flag").textContent = m.read ? "标为未读" : "标为已读";
}
async function read(m,restoring=false,keepOffset=false) {
  const n = ++epoch;
  active = null;
  selected = m;
  listGroups.get(rows)?.folded.delete(mailGroup(m));
  const location = routeOf(m);
  expanded.add(location.email);
  const sourceStore = stores.get(location.email);
  if (sourceStore && !sourceStore.folders.some(f => f.id === location.folder)) {
    getFolders(location.email, false).then(list => {
      if (n !== epoch || selected !== m) return;
      if (email === location.email) folders = list;
      sidebar();
    }).catch(() => {});
  }
  if (location.email === email) $("#folders").hidden = false;
  sidebar();
  render(keepOffset);
  const el = $("article");
  const owner = m.source || email,
    box = m.box ?? folder,
    cache = stores.get(owner);
  const key = JSON.stringify([box, m.id, m.valid]);
  let content = cache?.bodies.get(key);
  if (!content) el.textContent = "正在读取…";
  try {
    if (!content) {
      content =
        email === demo
          ? m
          : await request(cache, "body" + key, () =>
              call("read", {
                email: owner,
                folder: box,
                id: m.id,
                valid: m.valid,
              }),
            );
      if (
        cache &&
        content.text?.length < 500000 &&
        (content.html?.length || 0) < 750000
      )
        bounded(cache.bodies, key, content, 24);
    }
  } catch (e) {
    if (n === epoch) el.textContent = e.message;
    return;
  }
  if (n !== epoch) return;
  el.innerHTML =
    '<div class="mailTitle">' +
    h(m.subject || "无主题") +
    '<button id="pinTitle" class="pinTitle" title="星标置顶">☆</button></div><div class="paper"><div class="paperhead"><div class="readerTools"><button id="flag">' +
    (m.read ? "标为未读" : "标为已读") +
    '</button><button id="reply" title="快速回复">' +
    icon("reply") +
    '</button><button id="more" title="更多操作">▼</button></div><div id="menu" popover="auto"></div><b>' +
    h(m.name || m.address) +
    " </b>" +
    '<span class="senderAddress">' + h(m.name && m.address ? "<" + m.address + ">" : "") + "</span>" +
    "<br><time>" +
    new Date(m.date).toLocaleString() +
    "</time>"+accountIcon(owner)+"发给 " +
    h(content.to || accountAddress(owner)) +
    '<button id="detail">详细信息</button><div id="markers"></div></div>' +
    '<div id="attachments"></div>' +
    '<div id="mailBody" class="bodytext"></div></div>';
  el.scrollTop = 0;
  wireReader(m, content, owner, box);
  rememberReading(m,owner,box,content);
  inlineReply(m,content,owner);
  mailExtras(m,owner,box);
  if (document.body.dataset.layout === "list") perform("popup");

  attachFiles(content.files, {
    email: owner,
    folder: box,
    id: m.id,
    valid: m.valid,
  });
  if (!restoring && !m.read && prefs.autoRead) await flag(m, true).catch(()=>notice("已打开本地缓存，未能同步已读状态"));
}
$("#write").onclick = () => compose();
$("#goBack").onclick = () => start();
function compose(m) {
  $("#letter h3").firstChild.textContent = "写邮件";
  const form = $("#letter");
  form.reset();
  files = [];
  $("#files").innerHTML = "";
  $("#from").innerHTML = '<span>发件人</span><div class="senderChip">' +
    (email === demo ? "本地示例 · 无法发送" : accountIcon(email) + h(email)) + "</div>";
  if (email === combined || !email || archiveOpen)
    $("#from").innerHTML =
      '<span>发件人</span><select id="sender" aria-label="发件人"><button type="button"><selectedcontent></selectedcontent></button>' +
      synced()
        .map(
          (a) =>
            '<option value="' + h(a.email) + '" ' +
            (a.email === m?.source ? "selected" : "") +
            ">" +
            providerIcon(a)+h(a.email) +
            "</option>",
        )
        .join("") +
      "</select>";
  form.elements.to.value = m?.address || "";
  form.elements.subject.value = m ? "Re: " + (m.subject || "") : "";
  $("#send").disabled = $("#pick").disabled = email === demo;
  $("#compose").showModal();
  beginLetter();
  if(!m)form.elements.to.focus();
}
$("#pick").onclick = () => withFiles(async()=>{
  const picked=await call("pick",{email:senderKey()});
  if(!picked?.length)return;
  files.push(...picked);
  drawFiles();
});
function drawFiles(changed=true) {
  if(changed)markDraft();
  $("#files").innerHTML = files
    .map((f) => '<button type="button" title="移除附件 '+h(f.name)+'">' + h(f.name) + " ×</button>")
    .join("");
  all("#files button").forEach(
    (b, i) =>
      (b.onclick = () => {
        files.splice(i, 1);
        drawFiles();
      }),
  );
}
$("#letter").onsubmit = submitLetter;
function start() {
  if (synced().length) return openBox(combined);

  home();
}
window.addEventListener("DOMContentLoaded", () =>
  call("info").then((data) => {
    info = data;
    if (!info.client)
      $("#providers [data-provider=ms] small").textContent =
        "微软登录服务暂不可用";
    resetCache();
    const opening=start();
    restoreReading(opening);
  }),
);


function providerIcon(account){
 const kind=account?.provider
 if(!kind||!Object.hasOwn(providers,kind)||kind==="other")return icon(account?.kind?"globe":"mail")
 return '<img class="serviceIcon" data-service="'+kind+'" src="service-'+kind+'.svg" alt="'+providers[kind][0]+'">'
}
function serviceFor(owner){return info.accounts.find(a=>a.email===owner)?.provider}
function accountIcon(owner){
 const a=info.accounts.find(a=>a.email===owner)
 return a?providerIcon(a):""
}
function setupDividers(){
 const body=document.body,nav=$("aside"),column=$("#column"),desk=$("#desk"),history=$("#history")
 const sizes=JSON.parse(localStorage.getItem("paneSizes")||"{}")
 const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
 let drag=null
 function divider(name){
 const d=document.createElement("div")
 d.className="paneDivider";d.tabIndex=0
 d.setAttribute("role","separator")
 d.setAttribute("aria-label",name)
 d.title=name+" · 拖动调整，双击恢复默认"
 body.append(d)
 d.onpointerdown=e=>{
 if(e.button!==0||drag)return
 e.preventDefault()
 d.setPointerCapture(e.pointerId)
 drag={d,id:e.pointerId,start:d.horizontal?e.clientY:e.clientX,initial:d.value}
 body.classList.add("resizing")
 }
 d.onpointermove=e=>{
 if(drag?.d!==d||drag.id!==e.pointerId)return
 adjust(d,drag.initial+(d===side?-1:1)*((d.horizontal?e.clientY:e.clientX)-drag.start))
 }
 d.onlostpointercapture=()=>{if(drag?.d===d){drag=null;body.classList.remove("resizing");save()}}
 d.ondblclick=()=>{delete sizes[d.key];layout();save()}
 d.onkeydown=e=>{
 const keys=d.horizontal?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"]
 if(!keys.includes(e.key))return
 e.preventDefault();adjust(d,d.value+(d===side?-1:1)*(e.key===keys[0]?-10:10));save()
 }
 return d
 }
 const left=divider("邮箱栏宽度"),middle=divider("邮件列表大小"),side=divider("阅读区边栏宽度")
 function save(){localStorage.setItem("paneSizes",JSON.stringify(sizes))}
 function adjust(d,value){sizes[d.key]=clamp(Math.round(value),d.min,d.max);layout()}
 function set(d,key,base,min,max,horizontal=false){
 d.key=key;d.min=min;d.max=Math.max(min,Math.floor(max));d.value=clamp(sizes[key]||Math.round(base),min,d.max)
 d.horizontal=horizontal
 d.setAttribute("aria-orientation",horizontal?"horizontal":"vertical")
 for(const [k,v] of [["min",min],["max",d.max],["now",d.value]])d.setAttribute("aria-value"+k,v)
 body.style.setProperty("--"+key,d.value+"px")
 }
 function layout(){
 const w=body.clientWidth,top=$("header").getBoundingClientRect().bottom
 const compact=body.dataset.layout==="right" && w<735
 body.classList.toggle("compactReader",compact)
 const bottom=compact||body.dataset.layout==="bottom",right=!compact&&body.dataset.layout==="right"
 const profile=history.classList.contains("profileDock")
 const overlay=profile ? w<(right?1050:860) : w<(right?850:710)
 history.classList.toggle("sideOverlay",overlay)
 side.hidden=desk.hidden||history.hidden||overlay||(!bottom&&!right)
 if(profile)set(side,"profile-width",clamp(w*.245,320,390),300,Math.min(540,w-(right?740:550)))
 else set(side,"history-width",clamp(w*.17,175,285),150,Math.min(w*.36,w-(right?688:588)))
 const extra=side.hidden?0:side.value
 side.style.cssText="left:"+(w-extra-2)+"px;top:"+top+"px;bottom:0"
 const room=w-extra
 set(left,"nav-width",clamp(w*.15,182,230),148,Math.min(w*.48,room-(right?540:440)))
 left.style.cssText="left:"+(left.value-3)+"px;top:"+top+"px;bottom:0"
 middle.hidden=desk.hidden||(!bottom&&!right)
 if(middle.hidden)return
 if(bottom){
 const height=desk.clientHeight
 set(middle,"list-height",height*.36,Math.min(200,Math.floor(height*.44)),height-145,true)
 middle.style.cssText="top:"+(top+middle.value-3)+"px;left:"+left.value+"px;right:"+extra+"px"
 }else{
 set(middle,"list-width",clamp(w*.24,265,390),250,room-left.value-290)
 middle.style.cssText="left:"+(left.value+middle.value-3)+"px;top:"+top+"px;bottom:0"
 }
 }
 const observer=new ResizeObserver(layout)
 for(const el of [body,desk,history])observer.observe(el)
 const changes=new MutationObserver(layout)
 changes.observe(body,{attributes:true,attributeFilter:["data-layout"]})
 changes.observe(desk,{attributes:true,attributeFilter:["hidden"]})
 changes.observe(history,{attributes:true,attributeFilter:["hidden","class"]})
 layout()
}
window.addEventListener("DOMContentLoaded",setupDividers)
