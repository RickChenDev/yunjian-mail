// Account presentation is local to this Windows profile.
const mailTones = [
  ["海蓝", "#2563b6", "#85bbff"],
  ["青绿", "#087d71", "#56d6bf"],
  ["紫罗兰", "#7650ba", "#c3abff"],
  ["琥珀", "#ac600b", "#ffc569"],
  ["玫红", "#b33769", "#ff9cc4"],
  ["靛蓝", "#4859b7", "#a5b4ff"],
];
function mailTone(key, personal = true) {
  const chosen = personal && treeFor(key).tone;
  let hash = 0;
  for (const ch of String(key)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return mailTones[chosen] || mailTones[hash % mailTones.length];
}
function applyTone(el, tone) {
  el.style.setProperty("--mail-light", tone[1]);
  el.style.setProperty("--mail-dark", tone[2]);
}
function groupAccounts(list) {
  const groups = new Map();
  for (const a of list) {
    const group = treeFor(a.email).group || "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(a);
  }
  return [...groups.values()].flat();
}
function paintAccounts(list) {
  const grouped = list.some((a) => treeFor(a.email).group);
  let last;
  all("#accounts > button").forEach((b, i) => {
    const a = list[i];
    if (!a) return;
    applyTone(b, mailTone(a.email));
    b.classList.add("mailAccount");
    const name = treeFor(a.email).group || "未分组";
    if (grouped && last !== name) {
      const section = document.createElement("div");
      section.className = "mailSection";
      section.textContent = name;
      b.before(section);
    }
    last = name;
  });
}
function paintSender(b, m) {
  applyTone(b, mailTone(ownerOf(m)));
  if (!showAvatars) return;
  const badge = document.createElement("b");
  badge.className = "mailAvatar";
  badge.setAttribute("aria-hidden", "true");
  const key = (m.address || m.name || "?").toLowerCase().trim();
  const domain = key.split("@")[1];
  const logo = workspaceLogos[domain];
  if (typeof logo === "string" && logo.startsWith("data:image/png;base64,")) {
    const img = document.createElement("img");
    img.src = logo;
    img.alt = "";
    badge.append(img);
  } else {
    badge.textContent =
      Array.from((m.name || key).trim())[0]?.toUpperCase() || "?";
  }
  applyTone(badge, mailTone(domain || key, false));
  badge.title = "查看联系人画像";
  badge.onclick = (e) => {
    e.stopPropagation();
    profileForRow(m, ownerOf(m));
  };
  b.append(badge);
}
let showAvatars = localStorage.getItem("sender-icons") !== "off";
let workspaceLogos = JSON.parse(localStorage.getItem("domain-icons") || "{}");
function workspaceSettings(owner) {
  const list = orderedAccounts();
  if (email === demo) list.unshift({ email: demo, label: "示例邮箱" });
  if (!list.length) return notice("请先添加邮箱");
  const d = panel(
    "账号分组与颜色",
    '<form class="deskForm"><label>账号<select id="wsAccount"></select></label><label>分组<input maxlength="24" id="wsGroup" list="wsKnown" placeholder="留空取消分组"></label><datalist id="wsKnown"></datalist><fieldset><legend>账号颜色</legend></fieldset><small>分组只整理左侧账号。拖动账号到另一组可以改变分组。</small><button class="primary">保存</button></form>',
  );
  const sel = $("#wsAccount");
  list.forEach((a) =>
    sel.add(new Option(a.label || a.address || a.email, a.email)),
  );
  if (list.some((a) => a.email === owner)) sel.value = owner;
  for (const g of new Set([
    "工作",
    "个人",
    ...list.map((a) => treeFor(a.email).group).filter(Boolean),
  ]))
    $("#wsKnown").append(new Option(g, g));
  const form = d.querySelector("form");
  form.querySelector("fieldset").innerHTML = [["自动"], ...mailTones]
    .map(
      ([name, c], i) =>
        '<label><input type="radio" name="tone" value="' +
        (i - 1) +
        '"><i style="background:' +
        (c || "transparent") +
        '"></i>' +
        name +
        "</label>",
    )
    .join("");
  sel.onchange = () => {
    const a = treeFor(sel.value);
    $("#wsGroup").value = a.group || "";
    form.elements.tone.value = String(a.tone ?? -1);
  };
  sel.onchange();
  form.onsubmit = (e) => {
    e.preventDefault();
    const a = treeFor(sel.value);
    a.group = $("#wsGroup").value.trim();
    a.tone = +form.elements.tone.value;
    saveTree();
    render();
    d.close();
  };
}
function iconSettings() {
  const d = panel(
    "发件人头像与企业标识",
    '<form class="deskForm"><label><input id="showFaces" type="checkbox">显示本地生成的头像</label><label>企业邮箱域名<input type="text" id="companyDomain" placeholder="example.com" list="savedDomains"></label><datalist id="savedDomains"></datalist><label>本地标识<input type="file" accept="image/png,image/jpeg,image/webp" id="companyIcon"></label><small>仅在本机按域名匹配，不验证发件人身份。选择已保存的域名并留空图片可移除标识。</small><button class="primary">保存</button></form>',
  );
  $("#showFaces").checked = showAvatars;
  Object.keys(workspaceLogos).forEach((k) =>
    $("#savedDomains").append(new Option(k, k)),
  );
  d.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const domain = $("#companyDomain").value.trim().toLowerCase();
    const file = $("#companyIcon").files[0],
      enabled = $("#showFaces").checked;
    if ((domain || file) && !/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(domain))
      return notice("请填写域名，例如 example.com");
    const logos = { ...workspaceLogos };
    try {
      if (file) {
        if (file.size > 2000000 || !/^image\/(png|jpeg|webp)$/.test(file.type))
          return notice("请选择 2 MB 内的 PNG、JPEG 或 WebP");
        const image = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const scale = 64 / Math.max(image.width, image.height),
          w = image.width * scale,
          h = image.height * scale;
        canvas
          .getContext("2d")
          .drawImage(image, (64 - w) / 2, (64 - h) / 2, w, h);
        image.close();
        logos[domain] = canvas.toDataURL();
      } else if (domain) delete logos[domain];
      if (!e.target.isConnected || !d.open) return;
      localStorage.setItem("domain-icons", JSON.stringify(logos));
      localStorage.setItem("sender-icons", enabled ? "on" : "off");
      showAvatars = enabled;
      workspaceLogos = logos;
      render();
      d.close();
    } catch {
      notice("无法保存标识，请检查图片或本地空间");
    }
  };
}
const commandTools = all(
  "#toolbar > button:not(#moreTools,#commands,#appMenuButton,#addmore,#write,#refresh)",
);
function toolId(b) {
  return b.id || b.dataset.do;
}
let hiddenTools = JSON.parse(localStorage.getItem("hidden-tools") || "[]");
const extra = $("#extraTools"), moreTools = $("#moreTools");
const candidates = [...commandTools, $("#addmore")];
const overflowTools = () => candidates.filter(b =>
  !b.classList.contains("toolHidden") && getComputedStyle(b).display === "none");
function fitTools() {
  const bar = $("#toolbar");
  for (const b of candidates) b.classList.remove("widthHidden");
  moreTools.hidden = !overflowTools().length;
  for (const b of [...candidates].reverse()) {
    if (bar.scrollWidth <= bar.clientWidth) break;
    if (!b.offsetWidth) continue;
    moreTools.hidden = false;
    b.classList.add("widthHidden");
  }
  if (extra.matches(":popover-open")) extra.hidePopover();
}
extra.onbeforetoggle = e => {
  if (e.newState !== "open") return;
  extra.replaceChildren(...overflowTools().map(source => {
    const item = document.createElement("button");
    item.textContent = source.textContent.trim();
    item.disabled = source.disabled;
    item.onclick = () => {
      extra.hidePopover();
      source.click();
    };
    return item;
  }));
  const rect = moreTools.getBoundingClientRect();
  extra.style.right = innerWidth - rect.right + "px";
  extra.style.top = rect.bottom + 4 + "px";
};
new ResizeObserver(fitTools).observe($("#toolbar"));
new MutationObserver(fitTools).observe($("#actions"), {attributes:true, attributeFilter:["hidden"]});
function updateToolbar() {
  for (const b of commandTools)
    b.classList.toggle("toolHidden", hiddenTools.includes(toolId(b)));
  fitTools();
}
function customizeTools() {
  const d = panel(
    "自定义工具栏",
    '<form class="deskForm"><fieldset><legend>选择常用操作</legend></fieldset><small>隐藏的操作仍可通过 Ctrl + K 使用。窗口较窄时部分操作会自动折叠。</small><button type="button" id="toolDefaults">全部显示</button><button class="primary">保存</button></form>',
  );
  const form = d.querySelector("form");
  commandTools.forEach((b) => {
    const label = document.createElement("label"),
      check = document.createElement("input");
    check.type = "checkbox";
    check.value = toolId(b);
    check.checked = !hiddenTools.includes(check.value);
    label.append(check, b.textContent.trim());
    form.querySelector("fieldset").append(label);
  });
  $("#toolDefaults").onclick = () => {
    for (const c of form.querySelectorAll("input")) c.checked = true;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    hiddenTools = [...form.querySelectorAll("input:not(:checked)")].map(
      (c) => c.value,
    );
    localStorage.setItem("hidden-tools", JSON.stringify(hiddenTools));
    updateToolbar();
    d.close();
  };
}
function quickCommands() {
  const entries = [
    ["业务跟进", () => dealDesk()],
    ["今日工作", () => todayView()],
    ["日历", () => planner("month")],
    ["待办", () => planner("todo")],
    ["联系人画像 · 通讯录", () => contactsUI()],
    ["账号分组与颜色", () => workspaceSettings(email)],
    ["筛选", filters],
    ["发件箱", showOutbox],
    ["同步中心", library],
    ["签名和发送设置", writerSettings],
    ["稍后提醒", showMailReminders],
    ["收信规则", rulesUI],
    ["账号偏好", accountPrefs],
    ["附件中心", fileHub],
    ["重要联系人", editVipContacts],
    ["自定义工具栏", customizeTools],
    ["发件人头像与企业标识", iconSettings],
    ["设置", preferences],
    ["AI 设置", aiSettings],
    ...[$("#write"), $("#refresh"), ...commandTools, $("#addmore")]
      .filter((b) => !b.disabled)
      .map((b) => [b.textContent.trim(), () => b.click()]),
    ...orderedAccounts().map((a) => [
      "切换邮箱 · " + (a.address || a.email),
      () => openBox(a.email),
    ]),
  ];
  const d = panel(
    "快速命令",
    '<input id="cmdInput" aria-label="查找命令" placeholder="搜索操作或账号，按 ↑ ↓ 选择，回车执行"><div id="cmdResults"></div>',
  );
  const input = $("#cmdInput"),
    results = $("#cmdResults");
  let pos = 0;
  function choose(i) {
    const items = [...results.querySelectorAll("button")];
    if (!items.length) return;
    pos = (i + items.length) % items.length;
    items.forEach((b, j) => b.classList.toggle("chosen", pos === j));
    items[pos].scrollIntoView({ block: "nearest" });
  }
  input.oninput = () => {
    results.replaceChildren();
    for (const [name, run] of entries) {
      if (!name.toLowerCase().includes(input.value.trim().toLowerCase()))
        continue;
      const b = document.createElement("button");
      b.textContent = name;
      b.onclick = () => {
        d.close();
        run();
      };
      results.append(b);
    }
    if (!results.children.length) results.textContent = "没有匹配的命令";
    choose(0);
  };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") results.querySelector(".chosen")?.click();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp")
      choose(pos + (e.key === "ArrowUp" ? -1 : 1));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  input.oninput();
  input.focus();
}
$("#commands").onclick = quickCommands;
document.addEventListener(
  "keydown",
  (e) => {
    if (
      !e.ctrlKey ||
      e.key.toLowerCase() !== "k" ||
      $("dialog[open]") ||
      e.isComposing
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    quickCommands();
  },
  true,
);
updateToolbar();
