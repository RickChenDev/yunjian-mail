let archiveOpen = false,
  criteria = {},
  searchTimer,
  statusLine = "等待同步";
function panel(title, html) {
  const d = $("#panel");
  d.oncancel = null;
  d.innerHTML =
    "<h3>" +
    h(title) +
    close +
    '</h3><section class="panelContent">' +
    html +
    "</section>";
  if (!d.open) d.showModal();
  return d;
}
function panelBack(back) {
  if (!back) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "panelBack";
  button.innerHTML = icon("chevron-right") + "返回";
  $("#panel").oncancel = e => { e.preventDefault(); back(); };
  button.onclick = () => back();
  $("#panel h3").prepend(button);
}
function showStatus(s) {
  statusLine =
    syncText(s.text) + (s.count ? " · 本轮同步 "+s.count+" 封" :
      /^同步完成/.test(s.text) && !s.errors ? " · 本轮无更新" : "") +
      (s.errors ? " · "+s.errors+" 个账号需要处理" : "");
  $("#statusLine").title=statusLine+" · 点击查看同步中心";
  $("#statusLine").textContent = statusLine;
  $("#statusLine").classList.toggle("needsAttention", !!s.errors);
  if ($("#syncStage")) syncSummary(s.text, s.count, s.errors);
}
function exitView() {
  clearTimeout(searchTimer);
  if(linkedReturn)return previousList();
  if (linkedOrigins.has(criteria)) return linkedOrigins.get(criteria)();
  $("#search").value = "";
  criteria = {};
  if (!email) return home();
  if (archiveOpen || filter) return openBox(email, folder);
  render();
}
document.getElementById("clearView").onclick = exitView;
function searchInput() {
  clearTimeout(searchTimer);
  if (email === demo) {
    clearReader();
    return render();
  }
  if (!$("#search").value.trim()) return exitView();
  $("#clearView").hidden = false;
  searchTimer = setTimeout(() => archivePage(0), 260);
}
function openUnreadInbox() {
  $("#search").value = "";
  criteria = { inbox: true, unread: true };
  return archivePage();
}
async function archivePage(index = 0) {
  clearTimeout(searchTimer);
  if (!synced().length) return notice("请先添加邮箱以使用全局搜索");
  const query = $("#search").value, options = criteria;
  if(!archiveOpen && !filter && email && email!==demo)linkedOrigins.set(options,rememberMailList(""));
  if (email === demo || !email) {
    await openBox(combined);
    if (email !== combined) return;
    criteria = options;
    $("#search").value = query;
  }
  linkedReturn=null;
  const current = ++epoch;
  archiveOpen = true;
  filter = "";
  clearList("正在搜索…");
  let result;
  try {
    result = await call("search", {
      ...criteria,
      q: $("#search").value.trim(),
      offset: index * 50,
    });
  } catch (error) {
    if (current === epoch) {
      $("#title").textContent = "搜索失败";
      $("#rows").textContent = error.message;
    }
    return;
  }
  if (current !== epoch) return;
  $("#title").textContent = criteria.located ? folderLabel(criteria.owner, criteria.box) : criteria.inbox && criteria.unread ? "收件箱未读" : criteria.contact
    ? "往来 · " + criteria.contact
    : "搜索结果 · 全部已同步邮件";
  $("article").innerHTML = '<div class="blank">选择一封邮件</div>';
  page = index;
  $("#rows").scrollTop = 0;
  paintPage(result, index);
}
function ownerOptions(owner) {
  return (
    '<option value="">全部账号</option>' +
    synced()
      .map(
        (a) =>
          "<option " +
          (owner === a.email ? "selected" : "") +
          ">" +
          h(a.email) +
          "</option>",
      )
      .join("")
  );
}
function filters() {
  const d = panel(
    "全局搜索",
    '<form id="criteria" class="fields"><label>关键词<input name="q" value="' +
      h($("#search").value) +
      '"></label><label>邮箱<select name="owner">' +
      ownerOptions(archiveOpen ? criteria.owner : email) +
      '</select></label><label>文件夹<select name="box"></select></label><label>发件人<input name="sender" placeholder="发件人姓名或邮箱"></label><label>标签<input name="tag"></label><label>起始日期<input type="date" name="from"></label><label>结束日期<input type="date" name="to"></label><label><input type="checkbox" name="unread">仅未读</label><label><input type="checkbox" name="attached">有附件</label><label><input type="checkbox" name="bothWays">包含发给对方的邮件</label><div class="panelActions"><button type="button" id="resetSearch">清空条件</button><button class="primary">查找</button></div></form>',
  );
  const f = $("#criteria"),
    v = f.elements;
  v.owner.onchange = () =>
    (v.box.innerHTML =
      '<option value="">所有文件夹</option><option value="@inboxes">各账号收件箱</option>' +
      (stores.get(v.owner.value)?.folders || [])
        .map(
          (b) => '<option value="' + h(b.id) + '">' + h(b.name) + "</option>",
        )
        .join(""));
  v.owner.onchange();
  v.bothWays.checked = !!criteria.contact;
  v.sender.value = criteria.contact || criteria.sender || "";
  v.bothWays.onchange = () => {
    v.sender.placeholder = v.bothWays.checked ? "完整邮箱地址，包含双方往来" : "发件人姓名或邮箱";
  };
  v.bothWays.onchange();
  v.box.value = criteria.inbox ? "@inboxes" : criteria.box ?? "";
  v.tag.value = criteria.tag || "";
  for (const key of ["unread", "attached"]) v[key].checked = !!criteria[key];
  if (criteria.after) v.from.value = localDay(criteria.after * 1000);
  if (criteria.before) v.to.value = localDay(criteria.before * 1000 - 1);
  $("#resetSearch").onclick = () => {
    d.close();
    exitView();
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!synced().length) return notice("请先添加邮箱以使用全局搜索");
    if (v.from.value && v.to.value && v.from.value > v.to.value) {
      v.to.focus();
      return notice("结束日期不能早于起始日期");
    }
    d.close();
    const { q, owner, box, sender, tag, from, to } = Object.fromEntries(
      new FormData(f),
    );
    criteria = {
      owner,
      box: box === "@inboxes" ? "" : box,
      inbox: box === "@inboxes",
      [v.bothWays.checked ? "contact" : "sender"]: sender.trim(),
      tag,
      unread: v.unread.checked,
      attached: v.attached.checked,
      after: from ? +new Date(from + "T00:00:00") / 1000 : 0,
      before: to ? +new Date(to + "T23:59:59") / 1000 + 1 : 0,
    };
    $("#search").value = q;
    archivePage();
  };
}
const mb = (n) => (Number(n) / 1e6).toFixed(1) + " MB";
function syncText(text) {
  if(text==="离线 · 显示缓存")return "暂时无法连接，正在显示本地邮件";
  if(text==="账号同步异常，点击查看")return "同步异常";
  return text || "等待同步";
}
function syncSummary(text, count, errors) {
  $("#syncStage").textContent = text === "账号同步异常，点击查看" ? "部分账号需要处理" : syncText(text);
  $("#syncCount").classList.toggle("needsAttention", !!errors);
  $("#syncCount").textContent = (count ? "本轮同步 " + count + " 封" : "本轮尚未同步到邮件") + (errors ? " · 请查看下方 "+errors+" 个异常账号" : "");
}
async function library(op = "library") {
  const current = $("#panel[open] .panelContent");
  const s = await call(op);
  if (current !== $("#panel[open] .panelContent")) return;
  drawLibrary(s);
}
let syncHealth = [];
const syncIssues = {
  auth:"登录已过期，请重新登录", permission:"访问受限，请检查邮箱权限", limit:"邮箱服务暂时限制访问，请稍后重试",
  network:"连接失败，请检查网络", timeout:"连接超时，请检查网络后重试", tls:"安全连接失败，请检查系统时间及服务器地址",
  space:"磁盘剩余不足 5 GB，请释放空间",storage:"无法访问邮件库，请检查目录权限",partial:"同步不完整，请重试"
};
function healthLabel(x) {
  if (!x.enabled) return "未开启同步";
  if (x.paused) return "已暂停";
  if (x.active) return "同步中";
  if (x.queued) return "等待重试";
  return x.problem ? "异常" : x.success ? "同步成功" : "等待首次同步";
}
function lastSync(x) {
  return x.success ? "上次成功 " + new Date(x.success).toLocaleString("zh-CN", {month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}) : "暂无成功记录";
}
function paintHealth(data = syncHealth) {
  syncHealth = data;
  for (const b of all("#accounts > button[data-owner]")) {
    const x = data.find(v => v.owner === b.dataset.owner);
    b.querySelector(".syncDot")?.remove();
    if (!x) continue;
    b.dataset.ownerTip ??= b.title;
    const dot = document.createElement("i");
    dot.className = "syncDot";
    dot.dataset.state = !x.enabled ? "off" : x.problem ? "error" : x.paused ? "off" : x.active || x.queued ? "busy" : x.success ? "ok" : "off";
    const hint = [healthLabel(x), lastSync(x), x.enabled && syncIssues[x.problem]].filter(Boolean).join(" · ");
    dot.title = hint + "，点击查看同步中心";
    dot.onclick = e => {e.stopPropagation();library();};
    b.title = b.dataset.ownerTip + "\n" + hint;
    b.append(dot);
  }
  for (const cell of all("#syncPane [data-health]")) {
    const x = data.find(v => v.owner === cell.dataset.health);
    if (!x) continue;
    const message = x.enabled && x.problem ? (x.folder ? x.folder + " · " : "") + (syncIssues[x.problem] || "同步异常") : "";
    cell.innerHTML = '<small>' + h(healthLabel(x)) + " · " + h(lastSync(x)) + '</small>' +
      (message ? '<div class="syncIssue">' + h(message) + '</div>' : "");
    if (!message || x.active || x.queued || x.paused) continue;
    const reset = ["auth","permission"].includes(x.problem);
    const button = document.createElement("button");
    button.textContent = reset ? "重新登录" : "重试";
    button.onclick = async () => {
      const account = info.accounts.find(a => a.email === x.owner);
      if (!account) return notice("请刷新账号列表");
      if (reset) {
        $("#panel").close();
        return renewCredential(account);
      }
      button.disabled = true;
      try {paintHealth(await call("retrySync",{email:x.owner}));}
      catch(e){notice(e.message);button.disabled=false;}
    };
    cell.append(button);
  }
}
window.onDesktopEvent((action, data) => {
  if (action === "health") paintHealth(data);
});
function drawLibrary(s) {
  const rows = s.health?.length ? s.health.map(({owner}) =>
    s.stats.find(x => x.owner === owner) || {owner,count:0,bytes:0}) : s.stats;
  const stats = rows.map(x => `
    <tr><td><span class="syncOwner">${accountIcon(x.owner) || icon("mail")}<span title="${h(x.owner)}">${h(x.owner)}</span></span><div data-health="${h(x.owner)}"></div></td>
    <td>${Number(x.count).toLocaleString()}</td><td>${mb(x.bytes)}</td></tr>`).join("");
  const d = panel("同步中心", `
    <section id="syncPane">
      <div class="syncBanner">
        ${icon("folder-sync")}
        <div aria-live="polite"><strong id="syncStage"></strong><small id="syncCount"></small></div>
        <div class="syncActions">
          ${s.paused ? "" : '<button data-op="pause">暂停同步</button>'}
          <button data-op="resume" class="primary">${s.paused ? "继续同步" : "立即同步"}</button>
        </div>
      </div>
      <div class="sectionTitle"><h4>账号同步情况</h4>
        <button data-op="library">${icon("refresh-cw")}刷新状态</button>
      </div>
      <table><thead><tr><th>邮箱账号</th><th>本地邮件（封）</th><th>正文大小</th></tr></thead>
        <tbody>${stats || '<tr><td colspan="3">暂无本地邮件</td></tr>'}</tbody></table>
      <h4>本地存储</h4>
      <div class="storageRows">
        <div><span>加密邮件库</span><b>${mb(s.bytes)}</b><button data-op="reindex" title="重新建立本地邮件索引，不修改原邮件">修复邮件搜索</button></div>
        <div><span>附件缓存</span><b>${s.cached} 个</b><button data-op="purge">清理附件缓存</button></div>
        <div><span>数据目录</span><input aria-label="数据目录" readonly value="${h(s.root)}" title="${h(s.root)}"><button data-op="relocate" title="将现有邮件库迁移到新目录">更改存储位置</button></div>
      </div>
      <p class="panelNote">同步所有文件夹的历史正文，附件按需下载。剩余空间不足 5 GB 时自动暂停。</p>
    </section>`);
  paintHealth(s.health || []);
  syncSummary(s.paused ? "已暂停同步" : s.stage, s.syncedCount, s.errors);
  const pane = $("#syncPane");
  const path = pane.querySelector("input");
  path.onblur = () => { path.scrollLeft = 0; };
  path.onfocus = () => path.select();
  const actions = pane.querySelectorAll("[data-op]");
  for (const b of actions) b.onclick = async () => {
    if (b.dataset.op === "purge" && !await mailDialog("清理附件缓存", "清除已下载的附件缓存？服务器文件不受影响。", "清理", {danger:true})) return;
    actions.forEach(btn => btn.disabled = true);
    pane.setAttribute("aria-busy", "true");
    try {
      await library(b.dataset.op);
    } finally {
      pane.removeAttribute("aria-busy");
      actions.forEach(btn => btn.disabled = false);
    }
  };
}
function panelNav(entries) {
  return '<div class="panelNav">' + entries.map(([id, glyph, label]) =>
    '<button id="' + id + '">' + icon(glyph) + label + '</button>').join("") + '</div>';
}
window.addEventListener("DOMContentLoaded", () => {
  $("#aiHub").onclick = aiHome;
  $("#advanced").onclick = filters;
  $("#statusLine").onclick = () => library();
  call("library").then(s => {
    paintHealth(s.health || []);
    showStatus({ text: s.stage, count: s.syncedCount, errors: s.errors });
  });
  $("#combined").title = "点击查看收件箱，使用筛选搜索全部历史";
  $("#search").addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      exitView();
    } else if (e.key === "Enter" && email !== demo && e.target.value.trim()) {
      e.preventDefault();
      archivePage();
    }
  });
});

let writer = { contacts: [], signatures: {}, templates: [], delay: 10 },
  draftId,
  saveTimer,
  dirty = false,
  closing = false;
const senderKey = () => $("#sender")?.value || email;
function cleanRich(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  for (const el of t.content.querySelectorAll("*")) {
    if (
      !/^(DIV|SPAN|P|BR|B|I|U|S|STRONG|EM|OL|UL|LI|BLOCKQUOTE|FONT|TABLE|THEAD|TBODY|TR|TH|TD|A|IMG|HR)$/.test(
        el.tagName,
      )
    ) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    for (const a of [...el.attributes]) {
      if (
        (a.name === "src" &&
          el.tagName === "IMG" &&
          /^data:image\/(jpeg|png|gif|webp);base64,/i.test(a.value)) ||
        (a.name === "href" && /^https?:\/\//i.test(a.value)) ||
        /^(color|face|size|border|width|height)$/.test(a.name)
      )
        continue;
      if (a.name === "style" && !/url|@|\\/i.test(a.value)) {
        const css = el.style;
        for (const key of [...css])
          if (
            !/^(font[-\w]*|color|text-align|text-decoration|background-color|border[-\w]*)$/.test(
              key,
            )
          )
            css.removeProperty(key);
      } else el.removeAttribute(a.name);
    }
  }
  return t.innerHTML;
}
const recipients = (s) => s.split(/[,，;；\s]+/).filter(Boolean);
const addressFields = ["to", "cc", "bcc"];
function addresses(raw) {
  return recipients(raw.replace(/(?:^|[,，;；\n])[^<>@,，;；\n]*<([^<>]+)>/g, ",$1"));
}
function addressValues(input) {
  const chips = [...input.parentNode.querySelectorAll(".addressChip")];
  return [...new Set([...chips.map(b => b.dataset.address), ...addresses(input.value)])];
}
function commitAddresses(input) {
  const host = input.parentNode;
  const list = addressValues(input);
  input.value = "";
  const existing = host.querySelectorAll(".addressChip").length;
  for (const address of list.slice(existing)) {
    const chip = document.createElement("span");
    chip.className = "addressChip";
    chip.dataset.address = address;
    chip.title = address;
    chip.textContent = address;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "移除 " + address);
    chip.append(remove);
    remove.onclick = () => {
      chip.remove();
      commitAddresses(input);
      input.focus();
      markDraft();
    };
    host.insertBefore(chip, input);
  }
  for(const chip of host.querySelectorAll(".addressChip")){
    const bad=!/^[^@\s<>]+@[^@\s<>]+$/.test(chip.dataset.address);
    chip.classList.toggle("invalidAddress",bad);
    chip.title=bad?"地址格式不正确，点击修改":chip.dataset.address;
    chip.onclick=bad?e=>{
      if(e.target!==chip)return;
      if(input.value)commitAddresses(input);
      chip.remove();
      input.value=chip.dataset.address;
      input.focus();input.select();
    }:null;
  }
  input.required = input.name === "to" && !list.length;
  input.placeholder = input.required ? "输入邮箱，按回车或逗号确认" : "";
}
function setupAddresses(form) {
  for (const name of addressFields) {
    const input = form.elements[name];
    input.onblur = () => { if (input.value) commitAddresses(input); };
    input.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === "Enter" || /^[,，;；]$/.test(e.key)) {
        e.preventDefault();
        commitAddresses(input);
      } else if (e.key === "Backspace" && !input.value && input.previousElementSibling) {
        e.preventDefault();
        input.previousElementSibling.querySelector("button").click();
      }
    };
    input.oninput = e => {
      if (!e.isComposing && (/[,，;；\s]$/.test(input.value) ||
          e.inputType === "insertReplacementText" || e.inputType === undefined && e.isTrusted && [...$("#contacts").options].some(o => o.value === input.value)))
        commitAddresses(input);
    };
    input.onpaste = e => {
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      input.setRangeText(text.replace(/[\r\n]+/g, ","), input.selectionStart, input.selectionEnd, "end");
      commitAddresses(input);
      markDraft();
    };
  }
}
function letterData() {
  const f = $("#letter").elements;
  return {
    draft: draftId,
    email: senderKey(),
    to: addressValues(f.to),
    cc: addressValues(f.cc),
    bcc: addressValues(f.bcc),
    subject: f.subject.value,
    html: cleanRich($("#editor").innerHTML),
    text: $("#editor").innerText,
    files: [...files],
  };
}
let savingDraft=null, pickingFiles=false, leavingWriter=false;
function markDraft() {
  if (!draftId || closing || email === demo) return;
  dirty = true;
  clearTimeout(saveTimer);
  if(!pickingFiles)saveTimer = setTimeout(saveLetter, 900);
}
async function saveLetter() {
  if(savingDraft)await savingDraft;
  if (!dirty || !draftId || closing || pickingFiles) return;
  const p = letterData();
  dirty = false;
  $("#draftHint").textContent="正在保存草稿…";
  savingDraft=call("draftSave",p).then(()=>{
    if(p.draft!==draftId)return;
    $("#draftHint").classList.remove("needsAttention");
    $("#draftHint").textContent="已保存本地草稿 " + new Date().toLocaleTimeString();
  }).catch(e=>{
    if(p.draft!==draftId)return;
    dirty=true;
    $("#draftHint").classList.add("needsAttention");
    $("#draftHint").textContent="草稿保存失败，内容仍在编辑器中。"+e.message;
  });
  await savingDraft;
  savingDraft=null;
}
async function leaveWriter(){
  if(leavingWriter||closing||pickingFiles)return;
  leavingWriter=true;
  clearTimeout(saveTimer);
  try{
    await saveLetter();
    if(dirty){
      if(!await mailDialog("草稿尚未保存","关闭后将丢失未保存的修改。可以取消并继续编辑。","放弃修改",{danger:true}))return;
      dirty=false;
    }
    $("#compose").close();
  }finally{leavingWriter=false;}
}
async function withFiles(task){
  if(pickingFiles||closing||leavingWriter||email===demo)return;
  pickingFiles=true;
  const pick=$("#pick"),send=$("#send"), hint=$("#draftHint");
  const before=hint.textContent;
  pick.disabled=send.disabled=true;
  pick.setAttribute("aria-busy","true");
  hint.textContent="正在添加附件，请稍候…";
  try{await task();}
  catch(e){notice("附件未添加。"+e.message);}
  finally{
    pickingFiles=false;
    pick.disabled=send.disabled=false;
    pick.removeAttribute("aria-busy");
    if(hint.textContent.startsWith("正在添加"))hint.textContent=before;
    if(dirty)markDraft();
  }
}
function signature() {
  $("#signature").innerHTML = cleanRich(writer.signatures[senderKey()] || "");
}
async function beginLetter() {
  draftId = crypto.randomUUID();
  dirty = closing = false;
  $("#editor").innerHTML = "";
  $("#draftHint").classList.remove("needsAttention");
  $("#draftHint").textContent = email === demo ? "示例模式，不保存草稿" : "编辑后自动保存到本地";
  $("#when").value = "";
  for (const chip of all("#letter .addressChip")) chip.remove();
  signature();
  if ($("#sender"))
    $("#sender").onchange = () => {
      signature();
      markDraft();
    };
  queueMicrotask(() => {
    for (const name of addressFields) commitAddresses($("#letter").elements[name]);
    if ($("#letter").elements.body.value) {
      $("#editor").textContent = $("#letter").elements.body.value;
    }
    signature();
  });
  const list = await call("contacts");
  $("#contacts").innerHTML = [
    ...new Set([...writer.contacts.map((x) => x.address), ...list]),
  ]
    .map((a) => '<option value="' + h(a) + '">')
    .join("");
}
async function submitLetter(e) {
  e.preventDefault();
  if (email === demo || closing || leavingWriter || pickingFiles || $(".mailDialog[open]")) return;
  for(const name of addressFields)commitAddresses($("#letter").elements[name]);
  const invalid=$("#letter .invalidAddress");
  if(invalid){
    invalid.click();
    return notice("邮箱地址格式不正确，请修改选中的地址。");
  }
  const p = letterData(),
    delay = Number(writer.delay),
    when = $("#when").value;
  p.time = when ? +new Date(when) : Date.now() + delay * 1000;
  if (when && p.time <= Date.now()) {$("#when").focus();return notice("发送时间已过，请重新选择");}
  if (!p.to.length) {$("#address-to").focus();return notice("请先填写收件人");}
  if(!$("#when").validity.valid){$("#when").focus();return notice("请填写完整的发送时间，或清空后立即发送");}
  const details = [["发件人", p.email], ["收件人", p.to.join(", ")]];
  if (p.cc.length) details.push(["抄送", p.cc.join(", ")]);
  if (p.bcc.length) details.push(["密送", p.bcc.join(", ")]);
  details.push(["主题", p.subject || "无主题"], ["发送时间", when ? when.replace("T"," ") : delay ? delay + " 秒后发送" : "立即发送"]);
  if (!await mailDialog("确认发送邮件", sendingWarnings(p), when ? "定时发送" : "发送", {details})) return;
  if (when && p.time <= Date.now()) return mailNotice("定时时间已过，请重新选择时间");
  if (!when) p.time = Date.now() + delay * 1000;
  p.originalHtml = p.html;
  p.html += cleanRich($("#signature").innerHTML);
  p.text += "\n" + $("#signature").innerText;
  closing = true;
  clearTimeout(saveTimer);
  $("#send").disabled = true;
  $("#letter").inert=true;
  $("#draftHint").textContent="正在提交到发件箱…";
  try {
    await call("enqueue", p);
    $("#compose").close();
    toastUndo(p.draft, when ? "已加入定时发件箱" : "已加入发件箱", when ? Math.min(8, Math.ceil((p.time-Date.now())/1000)) : delay);
  } catch (ex) {
    closing = false;
    mailNotice("邮件未提交，内容已保留。"+ex.message);
    markDraft();
  } finally {
    $("#letter").inert=false;
    $("#send").disabled = false;
  }
}
function toastUndo(id, msg, seconds) {
  undoWindow(msg, seconds, async () => {
    await call("queueCancel", { draft:id });
    await showOutbox();
  });
}
async function showOutbox() {
  const items = await call("outbox"),
    labels = {
      draft: "本地草稿",
      pending: "等待发送",
      sending: "提交中",
      unknown: "结果不确定，请先核对",
      missed: "错过定时，请确认",
    };
  const d = panel(
    "草稿与发件箱",
    panelNav([["contactsBtn","users","通讯录"],["signBtn","settings","签名和发送设置"]]) +
    '<h4>本地草稿与发送队列</h4><p class="panelNote">退出云笺后定时任务暂停。错过时间的邮件需要重新确认。</p>' +
      items
        .map(
          (m, i) =>
            '<div class="stat dispatchRow"><span><span class="dispatchState' +
            (["unknown","missed"].includes(m.state) ? " needsAttention" : "") + '">' +
            h(labels[m.state]) + '</span> · <strong>' +
            h(m.subject || "无主题") + '</strong><br><small>' +
            h(m.email) +
            (m.state !== "draft"
              ? " · " + new Date(m.time).toLocaleString()
              : "") +
            "</small></span>" +
            (m.state === "sending"
              ? ""
              : '<button data-task="' +
                i +
                '">' +
                (m.state === "draft" ? "继续编辑" : "转回草稿") +
                "</button>") +
            (m.state === "draft"
              ? '<button data-del="' + i + '">删除</button>'
              : "") +
            "</div>",
        )
        .join(""),
  );
  if (!items.length) d.querySelector(".panelContent").insertAdjacentHTML("beforeend", '<p class="emptyState">这里会显示已保存的草稿和待发送的邮件。</p>');
  $("#contactsBtn").onclick = () => contactsUI("", showOutbox);
  $("#signBtn").onclick = () => writerSettings(showOutbox);
  d.querySelectorAll("[data-task]").forEach(
    (b) =>
      (b.onclick = async () => {
        const m = items[b.dataset.task];
        if (m.state !== "draft") {
          await call("queueCancel", m);
          return showOutbox();
        }
        if (!synced().some((a) => a.email === m.email))
          return mailNotice("请先添加原发件账号");
        const saved = await call("draftOpen", m);
        d.close();
        const old = email;
        email = combined;
        compose({ source: saved.email });
        email = old === demo ? combined : old;
        draftId = m.draft;
        const f = $("#letter").elements;
        for (const n of ["to", "cc", "bcc"]) f[n].value = saved[n].join(", ");
        f.subject.value = saved.subject;
        $("#editor").innerHTML = cleanRich(saved.originalHtml ?? saved.html);
        files = saved.files;
        drawFiles(false);
        $("#editor").focus();
        signature();
      }),
  );
  d.querySelectorAll("[data-del]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (await mailDialog("删除本地草稿", "删除后无法恢复，确定删除这封草稿吗？", "删除", {danger:true})) {
          await call("draftDelete", items[b.dataset.del]);
          showOutbox();
        }
      }),
  );
}
const saveWriter = () => call("writerSave", { settings: writer });
async function contactsUI(q = "", back, position = 0) {
  const d = panel("联系人", '<span id="dirLoad">正在读取本地联系人…</span>');
  const marker = $("#dirLoad"),
    directory = await call("directory");
  if (!marker.isConnected || !d.open) return;
  const byAddress = new Map();
  for (const p of [
    ...writer.contacts,
    ...directory.saved,
    ...directory.people,
  ]) {
    const key = p.address.toLowerCase();
    if (!byAddress.has(key))
      byAddress.set(key, {
        address: p.address,
        name: "",
        group: "",
        alias: "",
        company: "",
        position: "",
      });
    const entry = byAddress.get(key);
    for (const field of ["name", "group", "alias", "company", "position"])
      if (!entry[field] && p[field]) entry[field] = p[field];
  }
  const people = [...byAddress.values()].filter((x) =>
    Object.values(x).join(" ").toLowerCase().includes(q.trim().toLowerCase()),
  );
  panel(
    "联系人 · " + people.length,
    '<div class="chipbar"><input type="search" aria-label="查找联系人" id="cq" placeholder="姓名、地址、公司或职位" value="' +
      h(q) +
      '"><button id="findPeople">查询</button><button id="newPerson">新建</button><button id="allDeals">业务跟进</button></div>' +
      people
        .map(
          (x, i) =>
            '<div class="stat"><button data-profile="' + i + '" title="查看联系人画像" data-person="' +
            i +
            '">' +
            "<strong>" + h(x.alias || x.name || x.address) + "</strong><small>" +
            h([x.alias || x.name ? x.address : "", x.company, x.position, x.group].filter(Boolean).join(" · ")) +
            "</small></button>" +
            '<button data-write-person="' +
            i +
            '">写信</button>' +
            '<button data-edit="' +
            i +
            '">编辑</button></div>',
        )
        .join(""),
  );
  panelBack(back);
  const list = d.querySelector(".panelContent");
  list.scrollTop = position;
  const returnToList = () => {
    const offset = list.scrollTop;
    return () => contactsUI(q, back, offset);
  };
  d.querySelectorAll("[data-profile]").forEach(
    (b) => (b.onclick = () => showProfile(people[b.dataset.profile], null, returnToList())),
  );
  $("#allDeals").onclick=()=>dealDesk("","进行中",returnToList());
  $("#findPeople").onclick = () => contactsUI($("#cq").value, back);
  $("#cq").onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) $("#findPeople").click();
  };
  if (!people.length)
    d.querySelector(".panelContent").insertAdjacentHTML(
      "beforeend",
      "<p>未找到联系人，可新建或等待邮件同步完成。</p>",
    );
  function person(x = {}) {
    const restore = returnToList();
    panel(
      x.address ? "编辑联系人" : "新建联系人",
      '<form id="person" class="fields">' +
        ["name", "address", "group"]
          .map(
            (n, i) =>
              "<label>" +
              ["姓名", "邮箱", "分组"][i] +
              '<input name="' +
              n +
              '" ' +
              (i === 1 ? 'type="email" required' : "") +
              ' value="' +
              h(x[n] || "") +
              '"></label>',
          )
          .join("") +
        '<button class="primary">保存</button></form>',
    );
    panelBack(restore);
    $("#person").onsubmit = async (e) => {
      e.preventDefault();
      const a = Object.fromEntries(new FormData(e.target));
      writer.contacts = writer.contacts.filter(
        (v) => v.address !== x.address && v.address !== a.address,
      );
      writer.contacts.unshift(a);
      await saveWriter();
      restore();
    };
  }
  $("#newPerson").onclick = () => person();
  d.querySelectorAll("[data-edit]").forEach(
    (b) => (b.onclick = () => person(people[b.dataset.edit])),
  );
  d.querySelectorAll("[data-write-person]").forEach(
    (b) =>
      (b.onclick = () => {
        d.close();
        compose();
        $("#letter").elements.to.value = people[b.dataset.writePerson].address;
      }),
  );
}
function writerSettings(back) {
  if (!synced().length) {
    panel("签名和发送设置", '<p id="noSignature" class="emptyState">请先添加发件账号，再设置签名。</p>');
    return panelBack(back);
  }
  const d = panel(
    "签名和发送设置",
    '<div class="fields"><select id="sigOwner">' +
      ownerOptions(senderKey()) +
      '</select><p>签名支持 HTML 和内嵌图片，可从正文复制格式。</p><textarea id="sig" rows="6"></textarea><label>插入签名图片<input id="sigImage" type="file" accept="image/png,image/jpeg"></label><label>默认延迟<select id="delaySetting">' +
      [0, 5, 10, 15, 30].map(v => '<option value="' + v + '">' + (v ? v + " 秒后发送" : "立即发送") + "</option>").join("") +
      '</select></label><button class="primary" id="saveSig">保存</button></div>',
  );
  panelBack(back);
  const sel = $("#sigOwner");
  sel.options[0].remove();
  sel.onchange = () => ($("#sig").value = writer.signatures[sel.value] || "");
  sel.onchange();
  $("#sigImage").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 500000) return mailNotice("签名图片请控制在 500 KB 以内");
    const reader = new FileReader();
    reader.onload = () =>
      ($("#sig").value += '<img width="180" src="' + reader.result + '">');
    reader.readAsDataURL(file);
  };
  $("#delaySetting").value = writer.delay;
  $("#saveSig").onclick = async () => {
    writer.signatures[sel.value] = cleanRich($("#sig").value);
    writer.delay = +$("#delaySetting").value;
    await saveWriter();
    signature();
    if (back) back(); else d.close();
  };
}
function inlineReply(m, c, owner) {
  if (owner === demo) return;
  const el = document.createElement("div");
  el.className = "chipbar inlineReply";
  el.innerHTML = '<input placeholder="快速回复…"><button>回复</button>';
  $("#mailBody").after(el);
  el.querySelector("button").onclick = async () => {
    const value = el.querySelector("input").value;
    if (!value.trim()) {
      el.querySelector("input").focus();
      return notice("请先输入回复内容");
    }
    const to = c.reply || m.address;
    if (!to) return notice("这封邮件没有可用的回复地址");
    if (!await mailDialog("确认回复", "", "发送回复", {details:[["发件人", owner], ["收件人", to], ["回复内容", value]]})) return;
    if (!el.isConnected || selected !== m) return mailNotice("当前邮件已变化，请重新确认回复。");
    const draft = crypto.randomUUID(),
      sig = cleanRich(writer.signatures[owner] || "");
    const send = el.querySelector("button"), input=el.querySelector("input");
    if (send.disabled) return;
    send.disabled=input.disabled=true;
    send.textContent="提交中…";
    try {
    await call("enqueue", {
      email: owner,
      draft,
      to: [to],
      cc: [],
      bcc: [],
      files: [],
      subject: "Re: " + (m.subject || ""),
      text: value,
      html: h(value) + sig,
      time: Date.now() + writer.delay * 1000,
    });
    el.querySelector("input").value = "";
    toastUndo(draft, "回复已排队", writer.delay);
    } catch (err) { notice("回复未提交，内容已保留。"+err.message); } finally { send.disabled=input.disabled=false;send.textContent="回复"; }
  };
}
function addDropped(list,paste){
  return withFiles(()=>addAttachments([...list],paste));
}
async function addAttachments(list, paste) {
  const data = [];
  for (const f of list) {
    if (f.size > 20000000) throw Error("文件超过 20 MB");
    const url = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });
    if (paste && /^image\/(png|jpeg|gif|webp)$/.test(f.type))
      document.execCommand("insertImage", false, url);
    else data.push({ name: f.name, content: url.split(",")[1] });
  }
  if (data.length) {
    files.push(...(await call("addFiles", { files: data })));
    drawFiles();
  }
  markDraft();
}
function setupWriter() {
  const f = $("#letter"),
    ed = $("#editor");
  f.addEventListener("input", markDraft);
  $("#compose").oncancel=e=>{e.preventDefault();leaveWriter();};
  $("#compose").addEventListener("close", async () => {
    if($("#compose").open)return;
    clearTimeout(saveTimer);
    await saveLetter();
    await call("clear");
  });
  $("#format").innerHTML =
    '<select id="font"><option>微软雅黑</option><option>宋体</option><option>Arial</option></select><select id="size">' +
    [2, 3, 4, 5, 6]
      .map(
        (n) =>
          '<option value="' +
          n +
          '">' +
          [0, 0, 10, 12, 14, 18, 24][n] +
          " pt</option>",
      )
      .join("") +
    '</select><input type="color" id="ink">' +
    [
      "粗体",
      "斜体",
      "下划线",
      "列表",
      "有序",
      "引用",
      "表格",
      "链接",
      "图片",
      "模板",
    ]
      .map(
        (v, i) =>
          '<button type="button" data-fmt="' + i + '">' + v + "</button>",
      )
      .join("") +
    '<input id="imagePick" type="file" accept="image/*" hidden>';
  setupAddresses(f);
  $("#pick").insertAdjacentHTML("afterend",
    '<input id="when" type="datetime-local" aria-label="定时发送" title="定时发送，留空使用默认发送设置"><button type="button" id="polish">AI 润色</button>');
  $("#polish").onclick = polish;
  const cmd = (name, value) => {
    ed.focus();
    document.execCommand(name, false, value);
    markDraft();
  };
  $("#font").onchange = (e) => cmd("fontName", e.target.value);
  $("#size").onchange = (e) => cmd("fontSize", e.target.value);
  $("#ink").onchange = (e) => cmd("foreColor", e.target.value);
  $("#imagePick").onchange = (e) => {
    ed.focus();
    addDropped(e.target.files, true);
  };
  all("[data-fmt]").forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = async () => {
      const i = +b.dataset.fmt;
      if (i < 5)
        return cmd(
          [
            "bold",
            "italic",
            "underline",
            "insertUnorderedList",
            "insertOrderedList",
          ][i],
        );
      if (i === 5) return cmd("formatBlock", "blockquote");
      if (i === 6)
        return cmd(
          "insertHTML",
          '<table border="1"><tr><td>列一</td><td>列二</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><br>',
        );
      if (i === 7) {
        const selection = getSelection();
        const range = selection.rangeCount && ed.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
        const url = await mailPrompt("完整链接", "https://");
        if (range) { ed.focus(); selection.removeAllRanges(); selection.addRange(range); }
        if (/^https?:\/\//.test(url))
          cmd(
            "insertHTML",
            '<a href="' +
              h(url) +
              '">' +
              h(String(getSelection()) || url) +
              "</a>",
          );
        return;
      }
      if (i === 8) return $("#imagePick").click();
      const d = panel(
        "邮件模板",
        '<button id="saveTemplate">保存当前正文为模板</button>' +
          writer.templates
            .map(
              (x, j) =>
                '<div class="stat"><button data-t="' +
                j +
                '">' +
                h(x.name) +
                "</button></div>",
            )
            .join(""),
      );
      $("#saveTemplate").onclick = async () => {
        const name = await mailPrompt("模板名称");
        if (name) {
          writer.templates.push({ name, html: cleanRich(ed.innerHTML) });
          await saveWriter();
          d.close();
        }
      };
      d.querySelectorAll("[data-t]").forEach(
        (t) =>
          (t.onclick = () => {
            d.close();
            cmd("insertHTML", cleanRich(writer.templates[t.dataset.t].html));
          }),
      );
    };
  });
  f.ondragover = (e) => e.preventDefault();
  f.ondrop = (e) => {
    e.preventDefault();
    addDropped(e.dataTransfer.files, false);
  };
  ed.onpaste = (e) => {
    e.preventDefault();
    const c = e.clipboardData;
    if (c.files.length) return addDropped(c.files, true);
    const html = c.getData("text/html");
    if (html) cmd("insertHTML", cleanRich(html));
    else cmd("insertText", c.getData("text/plain"));
  };
}
window.addEventListener("DOMContentLoaded", async () => {
  setupWriter();
  Object.assign(writer, await call("writerRead"));
});
window.onDesktopEvent((action, msg) => {
  if (action === "outbox") notice(msg);
});

let organizer = { accounts: {}, rules: [], vip: [] },
  orderedRows = [],
  anchorIndex = 0,
  dragSet = [];
const selectedSet = new Set(),
  isVip = (a) => organizer.vip.includes((a || "").toLowerCase());
const routeOf = (m) => ({
  email: ownerOf(m),
  folder: m.box ?? folder,
  id: m.id,
  valid: m.valid,
});
const uid = (m) => JSON.stringify(routeOf(m));
function bindRows(ordered) {
  orderedRows = ordered;
  const buttons = all("#rows .row");
  const batch = $("#batch");
  for (const k of selectedSet)
    if (!ordered.some((m) => uid(m) === k)) selectedSet.delete(k);
  batch.hidden = !selectedSet.size;
  toggleTools();
  if (!batch.hidden) {
    batch.innerHTML =
      "<b>" +
      selectedSet.size +
      " 封</b>" +
      ["已读", "未读", "星标", "标签", "移动", "删除", "取消"]
        .map((n, i) => '<button data-act="' + i + '">' + n + "</button>")
        .join("");
    all("#batch button").forEach(
      (b) => (b.onclick = () => bulk(+b.dataset.act)),
    );
  }
  buttons.forEach((b, i) => {
    const m = ordered[i],
      key = uid(m),
      marked = selectedSet.has(key);
    b.classList.toggle("marked", marked);
    b.classList.toggle("vip", isVip(m.address));
    b.insertAdjacentHTML(
      "afterbegin",
      '<input class="rowCheck" type="checkbox" aria-label="选择邮件" ' +
        (marked ? "checked" : "") +
        ">",
    );
    b.onclick = (e) => {
      if (e.target.closest(".pin"))
        return annotate(m, { star: !metadata(m).star });
      if (e.shiftKey) {
        for (const item of ordered.slice(
          Math.min(anchorIndex, i),
          Math.max(anchorIndex, i) + 1,
        ))
          selectedSet.add(uid(item));
      } else if (e.ctrlKey || e.target.matches(".rowCheck")) {
        marked ? selectedSet.delete(key) : selectedSet.add(key);
        anchorIndex = i;
      } else {
        selectedSet.clear();
        anchorIndex = i;
        return read(m);
      }
      render();
    };
    b.draggable = ownerOf(m) !== demo;
    b.ondragstart = (e) => {
      dragSet = marked ? ordered.filter((x) => selectedSet.has(uid(x))) : [m];
      e.dataTransfer.setData("application/x-yunjian", "move");
      e.dataTransfer.effectAllowed = "move";
    };
    b.ondragend = () => {
      dragSet = [];
    };
  });
}
function bindDrops(container, owner, boxes) {
  [...container.querySelectorAll("button")].forEach((b, i) => {
    const dest = boxes[i];
    if (!dest) return;
    b.ondragover = (e) => {
      if (
        dragSet.length &&
        dragSet.every(
          (x) => ownerOf(x) === owner && (x.box ?? folder) !== dest.id,
        )
      ) {
        e.preventDefault();
        b.classList.add("dropHere");
      }
    };
    b.ondragleave = () => b.classList.remove("dropHere");
    b.ondrop = (e) => {
      e.preventDefault();
      b.classList.remove("dropHere");
      if (dragSet.length) bulk(4, [...dragSet], dest);
    };
  });
}
async function bulk(
  action,
  items = orderedRows.filter((m) => selectedSet.has(uid(m))),
  dest,
) {
  if (action === 6) {
    selectedSet.clear();
    render();
    return;
  }
  if (!items.length) return;
  const owner = ownerOf(items[0]),
    boxes = stores.get(owner)?.folders || [];
  if (action >= 4 && items.some((m) => ownerOf(m) === demo))
    return notice("示例邮件不能移动");
  if (action === 4 && !dest) {
    if (items.some((m) => ownerOf(m) !== owner))
      return notice("移动时请选择同一账号的邮件");
    const targets = boxes.filter(b => items.every(m => routeOf(m).folder !== b.id));
    if (!targets.length) return notice("没有可用的目标文件夹");
    const d = panel(
      "移动到",
      targets
        .map(
          (b, i) => '<button data-box="' + i + '">' + h(b.name) + "</button>",
        )
        .join(""),
    );
    d.querySelectorAll("[data-box]").forEach(
      (b) =>
        (b.onclick = () => {
          d.close();
          bulk(4, items, targets[b.dataset.box]);
        }),
    );
    return;
  }
  const tag = action === 3 ? await mailPrompt("输入标签，留空清除") : null;
  if (action === 3 && tag == null) return;
  if (
    action >= 4 &&
    !await mailDialog(dest ? "移动邮件" : "删除邮件",
      "将 " +
        items.length +
        " 封邮件移动到 " +
        (dest?.name || "已删除文件夹") +
        "？", dest ? "移动" : "删除", {danger:!dest},
    )
  )
    return;
  const revision = epoch;
  const ops = items.map((m) => ({ m, p: routeOf(m) }));
  if (action >= 4) {
    for (const op of ops) {
      const target = dest || stores.get(op.p.email)?.folders.find(f =>
        f.role === "\\Trash" || /^(trash|deleted items|已删除邮件|已删除|回收站)$/i.test(f.name));
      if (!target || target.id === op.p.folder || (dest && owner !== op.p.email))
        return notice("请先选择有效的目标文件夹");
      op.target = target.id;
    }
    return waitForMove(ops, dest?.name || "已删除文件夹");
  }
  let failed = 0;
  for (const { m, p } of ops)
    try {
      if (epoch !== revision) { failed++; continue; }
      if (action < 2) await flag(m, action === 0);
      if (action === 2 || action === 3)
        await annotate(m, action === 2 ? { star: true } : { tag });
      if (revision === epoch) selectedSet.delete(uid(m));
    } catch {
      failed++;
    }
  render();
  sidebar();
  notice("成功 " + (items.length - failed) + " 封，失败 " + failed + " 封");
}
document.addEventListener("keydown", (e) => {
  if (
    e.ctrlKey &&
    e.key.toLowerCase() === "a" &&
    !$("dialog[open]") &&
    !e.target.closest("input,textarea,[contenteditable],article")
  ) {
    e.preventDefault();
    orderedRows.forEach((m) => selectedSet.add(uid(m)));
    render();
  }
});
const saveOrg = () => call("organizeSave", { options: organizer });
function updateMailAlarms(tasks) {
  const button = $("#mailAlarms");
  const due = tasks.filter(t => t.when <= Date.now()).length;
  button.hidden = !tasks.length;
  button.classList.toggle("due", !!due);
  button.textContent = due ? "提醒到期 " + due + " 项" : "稍后提醒 " + tasks.length + " 项";
  button.title = "查看所有稍后提醒（共 " + tasks.length + " 项）";
}
document.getElementById("mailAlarms").onclick = showMailReminders;
async function showMailReminders() {
  const tasks = (await call("reminders")).sort((a,b) => a.when - b.when);
  updateMailAlarms(tasks);
  const d = panel(
    "稍后提醒 · " + tasks.length,
    tasks
        .map(
          (t, i) =>
            '<div class="stat"><button data-r="' +
            i +
            '">' +
            h(t.row.subject || "无主题") +
            "</button>" +
            (t.when <= Date.now() ? "已到期 · " : "待提醒 · ") + new Date(t.when).toLocaleString() +
            '<button data-done="' +
            i +
            '">完成</button></div>',
        )
        .join(""),
  );
  if (!tasks.length) d.querySelector(".panelContent").insertAdjacentHTML("beforeend", '<p class="emptyState">暂无稍后提醒。在邮件上选择「稍后提醒」即可添加。</p>');
  d.querySelectorAll("[data-r]").forEach(
    (b) =>
      (b.onclick = () => {
        openLinked(tasks[b.dataset.r].row,showMailReminders);
      }),
  );
  d.querySelectorAll("[data-done]").forEach(
    (b) =>
      (b.onclick = async () => {
        await call("remind", { key: tasks[b.dataset.done].key });
        showMailReminders();
      }),
  );
}
async function editVipContacts() {
  const value = await mailPrompt("重要联系人邮箱，逗号分隔", organizer.vip.join(", "));
  if (value == null) return;
  organizer.vip = recipients(value.toLowerCase());
  await saveOrg();
  render();
}
async function fileHub(offset = 0, q = "") {
  const result = await call("search", { attached: true, q, offset });
  const d = panel(
    "附件中心",
    '<div class="chipbar"><input id="fileQ" placeholder="搜索附件名或邮件" value="' +
      h(q) +
      '"><button id="fileSearch">搜索</button><button id="filePrev" ' +
      (!offset ? "disabled" : "") +
      '>上页</button><button id="fileNext" ' +
      (!result.next ? "disabled" : "") +
      '>下页</button></div><div id="hub"></div>',
  );
  $("#fileQ").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) $("#fileSearch").click(); };
  $("#fileSearch").onclick = () => fileHub(0, $("#fileQ").value);
  $("#filePrev").onclick = () => fileHub(offset - 50, q);
  $("#fileNext").onclick = () => fileHub(offset + 50, q);
  const hub = $("#hub");
  if (!result.rows.length) hub.innerHTML = '<p class="emptyState">没有找到带附件的邮件。</p>';
  for (const r of result.rows) {
    if (!hub.isConnected) return;
    const params = routeOf(r),
      body = await call("read", params);
    const block = document.createElement("section");
    block.innerHTML =
      "<b>" + h(r.subject || "无主题") + "</b> · " + h(r.source);
    hub.append(block);
    attachFiles(body.files, params, block);
  }
}
function accountPrefs() {
  const d = panel(
    "独立账号设置",
    '<div class="fields"><select id="orgOwner">' +
      ownerOptions(email) +
      '</select><label><input id="orgSync" type="checkbox">后台同步</label><label><input id="orgNotify" type="checkbox">来信通知</label><button id="orgSave" class="primary">保存</button></div><p>账号名称可在左侧右键修改。签名和发送延迟在发件箱中设置。</p>',
  );
  const sel = $("#orgOwner");
  if(!synced().length){ d.querySelector(".panelContent").innerHTML='<p class="emptyState">添加邮箱后可设置各账号的同步和通知选项。</p>';return; }
  sel.options[0].remove();
  sel.onchange = () => {
    const v = organizer.accounts[sel.value] || {};
    $("#orgSync").checked = v.sync !== false;
    $("#orgNotify").checked = v.notify !== false;
  };
  sel.onchange();
  $("#orgSave").onclick = async () => {
    if (!sel.value) return;
    organizer.accounts[sel.value] = {
      sync: $("#orgSync").checked,
      notify: $("#orgNotify").checked,
    };
    await saveOrg();
    d.close();
  };
}
function mailExtras(m, owner, box) {
  const el = document.createElement("div");
  el.className = "chipbar mailExtra";
  el.innerHTML = "<button>查看会话</button><button>稍后提醒</button>";
  $("#mailBody").before(el);
  el.insertAdjacentHTML("beforeend", "<button>AI 摘要与回复</button>");
  el.lastElementChild.onclick = aiHome;
  addProfileButton(el, m, owner);
  const glyphs = ["message-square", "clock", "sparkles", "contact", "list-plus", "calendar-plus"];
  [...el.children].forEach((b,i)=>{ if(glyphs[i]) b.insertAdjacentHTML("afterbegin",icon(glyphs[i])); });
  if (owner === demo) {
    el.children[0].hidden = el.children[1].hidden = true;
    return;
  }
  el.children[0].onclick = async () => {
    const thread = await call("threadKey", {
      email: owner,
      folder: box,
      id: m.id,
      valid: m.valid,
    });
    if (!thread) return notice("该邮件尚未完成历史同步");
    criteria = { thread, owner };
    $("#search").value = "";
    archivePage();
  };
  el.children[1].onclick = () => remindRow(m, owner, box);
}
function remindRow(m, owner, box, back) {
  const d = panel(
    "稍后提醒",
    '<input id="rtime" type="datetime-local"><button id="saveR">保存</button>',
  );
  $("#saveR").onclick = async () => {
    const when = +new Date($("#rtime").value);
    if (!(when > Date.now())) {$("#rtime").focus();return notice("请选择晚于当前时间的提醒时间");}
    const key = uid(m);
    await call("remind", {
      key,
      message: { key, when, row: { ...m, source: owner, box } },
    });
    d.close();
    updateMailAlarms(await call("reminders"));
    if(back)back();
  };
}
function matchesRule(rule, m, body) {
  const str =
    rule.field === "sender"
      ? [m.address, m.name].join(" ")
      : rule.field === "to"
        ? body.to || m.recipients || ""
        : rule.field === "body"
          ? body.text || body.html
          : rule.field === "file"
            ? body.files?.map((f) => f.name).join(" ")
            : m.subject;
  return !!str && String(str).toLowerCase().includes(rule.word.toLowerCase());
}
async function onArrival(m) {
  const p = routeOf(m),
    rules = organizer.rules.filter(
      (x) => x.enabled && x.owner === p.email && Date.parse(m.date) >= x.since,
    );
  if (!rules.length || !(await call("rulesReady", p))) return;
  const body = await call("read", p);
  for (const r of rules)
    if (matchesRule(r, m, body)) {
      if (r.target) {
        if (r.target !== p.folder) {
          await call("move", { ...p, target: r.target });
          stores.get(p.email)?.pages.clear();
        }
        break;
      }
      await annotate(m, { tag: r.tag });
    }
}
function rulesUI() {
  const d = panel(
    "收信规则",
    "<p>仅对完成首次同步后收到的新邮件执行。新规则默认关闭。</p>" +
      organizer.rules
        .map(
          (r, i) =>
            '<div class="stat">' +
            h(r.owner + " · " + r.word + " → " + (r.tag || "移动文件夹")) +
            '<button data-enable="' +
            i +
            '">' +
            (r.enabled ? "停用" : "启用") +
            '</button><button data-rm="' +
            i +
            '">移除</button></div>',
        )
        .join("") +
      '<form class="fields" id="ruleF"><label>邮箱账号<select name="owner">' +
      ownerOptions(email) +
      '</select></label><label>匹配字段<select name="field"><option value="sender">发件人</option><option value="to">收件人</option><option value="subject">主题</option><option value="body">正文</option><option value="file">附件名</option></select></label><label>包含关键词<input required name="word" placeholder="输入要匹配的文字"></label><label>执行操作<select name="target"></select></label><label>标签名称<input name="tag" placeholder="标签名称"></label><div class="panelActions"><button id="tryRule" type="button">模拟匹配当前页</button><button class="primary">添加规则</button></div></form>',
  );
  const f = $("#ruleF"),
    v = f.elements;
  if(!synced().length){ f.innerHTML='<p class="emptyState">添加邮箱后可设置收信规则。</p>';return; }
  v.owner.options[0].remove();
  v.owner.onchange = () =>
    (v.target.innerHTML =
      '<option value="">添加本地标签</option>' +
      (stores.get(v.owner.value)?.folders || [])
        .map(
          (x) =>
            '<option value="' + h(x.id) + '">移动到 ' + h(x.name) + "</option>",
        )
        .join(""));
  v.owner.onchange();
  $("#tryRule").onclick = async () => {
    const rule = Object.fromEntries(new FormData(f));
    let count = 0;
    for (const m of orderedRows.filter((m) => ownerOf(m) === rule.owner))
      if (matchesRule(rule, m, await call("read", routeOf(m)))) count++;
    notice("匹配 " + count + " 封，未执行任何修改");
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const rule = Object.fromEntries(new FormData(f));
    if (!rule.owner || (!rule.target && !rule.tag.trim()) || !rule.word.trim())
      return mailNotice("请选择邮箱并填写关键词和操作");
    organizer.rules.push({ ...rule, enabled: false });
    await saveOrg();
    rulesUI();
  };
  d.querySelectorAll("[data-enable]").forEach(
    (b) =>
      (b.onclick = async () => {
        const r = organizer.rules[b.dataset.enable];
        if (
          !r.enabled &&
          r.target &&
          !await mailDialog("启用收信规则", "启用后将自动移动服务器上的新邮件，是否确认？", "启用")
        )
          return;
        r.enabled = !r.enabled;
        r.since = Date.now();
        await saveOrg();
        rulesUI();
      }),
  );
  d.querySelectorAll("[data-rm]").forEach(
    (b) =>
      (b.onclick = async () => {
        organizer.rules.splice(+b.dataset.rm, 1);
        await saveOrg();
        rulesUI();
      }),
  );
}
window.addEventListener("DOMContentLoaded", async () => {
  Object.assign(organizer, await call("organize"));
  updateMailAlarms(await call("reminders"));
  setInterval(async () => {
    const tasks = await call("reminders");
    updateMailAlarms(tasks);
    for (const m of tasks)
      if (!m.fired && m.when <= Date.now()) {
        await call("alertReminder");
        await call("remind", { key: m.key, message: { ...m, fired: true } });
      }
  }, 30000);
});

const darkMode = matchMedia("(prefers-color-scheme:dark)");
function setTheme() {
  document.body.classList.toggle(
    "dark",
    prefs.theme === "dark" || (prefs.theme === "system" && darkMode.matches),
  );
  document.body.dataset.density = prefs.density;
}
darkMode.onchange = setTheme;
function badges() {
  let total = 0;
  all("#accounts > button[data-owner]").forEach((b) => {
    const n = Number(stores.get(b.dataset.owner)?.folders[0]?.count || 0);
    total += n;
    if (n)
      b.insertAdjacentHTML(
        "beforeend",
        '<small class="badge">' + n + "</small>",
      );
  });
  const button = $("#unreadTotal"), link = $("[data-filter=unread]");
  button.hidden = !total;
  button.dataset.count = total > 99 ? "99+" : total;
  button.textContent = "收件箱未读";
  button.title = link.title = "任务栏数字为收件箱未读总数（" + total + " 封），点击查看已同步的未读邮件";
  button.setAttribute("aria-label", button.title);
  if (total) link.dataset.count = total;
  else delete link.dataset.count;
  button.onclick = openUnreadInbox;
  call("badge", { count: total }).catch(() => {});
}
function highlight(root, q) {
  if (!q || !root) return;
  const it = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (it.nextNode()) nodes.push(it.currentNode);
  for (const node of nodes.slice(0, 400)) {
    if (node.parentElement.closest("style,script,mark")) continue;
    const i = node.data.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) continue;
    const mid = node.splitText(i);
    mid.splitText(q.length);
    const mark = root.ownerDocument.createElement("mark");
    mid.replaceWith(mark);
    mark.append(mid);
  }
}
function decorateList(ordered) {
  all(".row").forEach((b, i) => {
    const m = ordered[i];
    paintSender(b, m);
    if (archiveOpen) highlight(b, $("#search").value.trim());
    b.oncontextmenu = e => {
      const {email: owner, folder: box} = routeOf(m);
      const items = [
        {name: m.read ? "标为未读" : "标为已读", glyph: m.read ? "mail" : "mail-open",
          run: () => flag(m, !m.read)},
      ];
      if (owner !== demo) items.push(
        {name:"稍后提醒", glyph:"clock", run:() => remindRow(m, owner, box)},
        {name:"移动到…", glyph:"folder", run:() => bulk(4, [m])},
        null,
        {name:"删除", glyph:"x", danger:true, run:() => bulk(5, [m])},
      );
      contextMenu(e, items);
    };
  });
}
function verification(text) {
  return text.match(
    /(?:验证码|安全码|动态码|verification code|security code|one.time password|OTP)[^\d]{0,24}(\d{4,8})(?!\d)/i,
  )?.[1];
}
const readerOffsets=new Map();
function rememberReading(m, owner, box, content) {
  if (owner === demo) return;
  const key = JSON.stringify([owner, box, m.id, m.valid]),
    last = JSON.parse(localStorage.getItem("reading-position") || "{}");
  const el = $("article"),
    frame = $("#mailBody iframe");
  const offset=readerOffsets.get(key) ?? (last.key===key ? last.scroll : 0);
  localStorage.setItem(
    "reading-position",
    JSON.stringify({ key, scroll: offset }),
  );
  function restore() {
    if (selected !== m) return;
    if (archiveOpen)
      highlight(
        frame?.contentDocument?.body || $("#mailBody"),
        $("#search").value.trim(),
      );
    el.scrollTop=offset;
  }
  if (frame) frame.addEventListener("load", restore, { once: true });
  else requestAnimationFrame(restore);
  let timer;
  el.onscroll = () => {
    if(selected!==m)return;
    bounded(readerOffsets,key,el.scrollTop,40);
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (selected === m)
        localStorage.setItem(
          "reading-position",
          JSON.stringify({ key, scroll: el.scrollTop }),
        );
    }, 150);
  };
  const code = verification(
    [
      m.subject,
      content.text,
      (content.html || "").replace(/<[^>]*>/g, " "),
    ].join(" "),
  );
  if (code) {
    const b = document.createElement("button");
    b.className = "copyCode";
    b.textContent = "复制验证码 " + code;
    b.onclick = async () => {
      await navigator.clipboard.writeText(code);
      b.textContent = "已复制";
    };
    $("#markers").append(b);
  }
}
async function restoreReading(opening) {
  const last = JSON.parse(localStorage.getItem("reading-position") || "{}");
  if (!last.key || !synced().length) return;
  const snapshot = epoch;
  await opening;
  if (epoch !== snapshot || selected || $("dialog[open]")) return;
  const m = rows.find(
    (r) =>
      JSON.stringify([ownerOf(r), r.box ?? folder, r.id, r.valid]) === last.key,
  );
  if (m && m.read) await read(m, true);
}
function zoomMail(e) {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const size = Math.max(
    60,
    Math.min(
      220,
      Number(document.body.dataset.font || 100) + (e.deltaY < 0 ? 10 : -10),
    ),
  );
  document.body.dataset.font = size;
  document.body.style.setProperty("--bodySize", size * 0.15 + "px");
  $("#mailBody iframe")?.refit?.();
}
document.addEventListener(
  "keydown",
  (e) => {
    if (
      $("dialog[open]") ||
      e.target.closest("input,textarea,[contenteditable]")
    )
      return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && e.shiftKey && k === "f") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (active) perform("forward");
    } else if (e.ctrlKey && k === "r") {
      e.preventDefault();
      if (active) perform("reply");
    } else if (k === "delete" && (selectedSet.size || active)) {
      e.preventDefault();
      selectedSet.size ? bulk(5) : perform("trash");
    }
  },
  true,
);
let availableUpdate = "", checkingRelease, updatingNow = false;
function updateBadge(version) {
  availableUpdate = version;
  const menu = $("#appMenuButton");
  menu.classList.toggle("hasUpdate", !!version);
  menu.title = version ? "发现新版 " + version + "，打开菜单查看" : "主菜单";
}
function releaseNotes(notes) {
  const lines = (notes || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const clean = line => h(line.replace(/^#{1,6}\s+|^[-*+]\s+|^\d+[.)]\s+/, "")
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, "$1").replaceAll("**", "").replaceAll("`", ""));
  const title = lines[0]?.match(/^#+\s*云笺邮箱\s*v?[\d.]+\s*[·—-]?\s*(.*)/);
  if (title) lines.shift();
  const highlights = [], other = [];
  let extra = false;
  for (const line of lines) {
    if (/^#+\s*(如何升级|升级|安装|注意)/.test(line)) extra = true;
    if (!extra && highlights.length < 3 && /^([-*+]|\d+[.)])\s+/.test(line))
      highlights.push('<li>' + clean(line) + '</li>');
    else other.push(/^#+\s/.test(line) ? '<strong>' + clean(line) + '</strong>' : '<p>' + clean(line) + '</p>');
  }
  if (!highlights.length && !other.length && !title?.[1]) return "";
  return '<div class="releaseNotes"><h4>' + clean(title?.[1] || "本次更新") + '</h4>' +
    (highlights.length ? '<ul>' + highlights.join("") + '</ul>' : "") +
    (other.length ? '<details' + (highlights.length ? "" : " open") + '><summary>详细说明</summary>' + other.join("") + '</details>' : "") + '</div>';
}
function releaseProgress({stage, received = 0, total = 0}) {
  const bar = $("#releaseProgress"), status = $("#releaseStatus");
  if (!bar || !status) return;
  bar.hidden = false;
  bar.removeAttribute("value");
  if (stage === "prepare") status.textContent = "正在确认版本并连接下载服务…";
  else if (stage === "verify") status.textContent = "下载完成，正在校验文件…";
  else if (stage === "install") status.textContent = "校验通过，正在启动更新程序…";
  else {
    const mb = bytes => (bytes / 1048576).toFixed(1);
    status.textContent = "正在下载 · " + mb(received) + " MB";
    if (total > 0) {
      bar.max = total;
      bar.value = received;
      status.textContent += " / " + mb(total) + " MB（" + Math.floor(bar.position * 100) + "%）";
    }
  }
}
window.onDesktopEvent((action, data) => {
  if (action === "updateProgress" && updatingNow) releaseProgress(data);
});
async function checkUpdates(silent) {
  if (updatingNow) return;
  const dialog = silent ? null : panel("版本更新", '<p id="checkingRelease">正在检查新版本…</p>');
  const loading = dialog?.querySelector("#checkingRelease");
  try {
    checkingRelease ??= call("checkVersion").finally(() => checkingRelease = null);
    const r = await checkingRelease;
    const skipped = localStorage.getItem("skip-release") === r.version;
    if (silent && !prefs.updates) return;
    updateBadge(prefs.updates && r.newer && !skipped ? r.version : "");
    if (silent || !dialog.open || !loading.isConnected) return;
    const type = r.installed ? "安装版" : "免安装版";
    panel("版本更新",
      '<div class="releaseInfo"><div class="releaseHeading">' +
      (r.newer ? "发现新版本 " + h(r.version) : "当前已是最新版本") +
      '</div><div class="releaseMeta">当前版本 ' + h(r.current) + ' · ' + type + '</div>' +
      releaseNotes(r.notes) +
      '<div class="releaseState" role="status"><span id="releaseStatus">' +
      (r.newer ? "更新将保留邮件和设置，并自动重启云笺。请先保存草稿。" : "") +
      '</span><progress hidden id="releaseProgress" aria-label="更新进度"></progress></div>' +
      '<label class="releaseOption"><input id="disableUpdates" type="checkbox"' + (prefs.updates ? "" : " checked") +
      '>永久关闭更新提醒</label><div id="releaseHint"></div></div><div class="dialogFoot">' +
      (r.newer ? '<button id="skipRelease"></button><button class="close">稍后再说</button><button id="downloadUpdate" class="primary">立即更新</button>' :
       '<button class="primary close">完成</button>') + '</div>');
    const opt = $("#disableUpdates"), skip = $("#skipRelease");
    function reminderState() {
      const ignored = localStorage.getItem("skip-release") === r.version;
      if (skip) {
        skip.textContent = ignored ? "恢复此版本提醒" : "忽略此版本";
        skip.hidden = !prefs.updates;
      }
      $("#releaseHint").textContent = !prefs.updates ? "已停止自动检查。仍可手动更新，或在设置中重新开启。" :
        ignored && r.newer ? "已忽略此版本，后续新版本仍会提醒。" : "";
      updateBadge(prefs.updates && r.newer && !ignored ? r.version : "");
    }
    opt.onchange = () => {
      prefs.updates = !opt.checked;
      applyPrefs();
      reminderState();
    };
    reminderState();
    if (!r.newer) return;
    skip.onclick = () => {
      if (localStorage.getItem("skip-release") === r.version) {
        localStorage.removeItem("skip-release");
        reminderState();
      } else {
        localStorage.setItem("skip-release", r.version);
        updateBadge("");
        dialog.close();
      }
    };
    const button = $("#downloadUpdate"), status = $("#releaseStatus"), later = dialog.querySelector(".dialogFoot .close");
    button.onclick = async () => {
      if (updatingNow) return;
      if ($(".inlineReply input")?.value.trim() || $("#compose").open) {
        status.textContent = "还有未完成的回复或草稿，请先处理后再更新。";
        return;
      }
      updatingNow = true;
      button.disabled = skip.disabled = opt.disabled = true;
      button.textContent = "更新中…";
      later.textContent = "取消下载";
      releaseProgress({stage:"prepare"});
      const cancel = () => call("discardUpdate").catch(() => {});
      dialog.addEventListener("close", cancel);
      try {
        await call("checkVersion", { download: true, version: r.version });
        if (!dialog.open || !button.isConnected) { await cancel(); return; }
        dialog.removeEventListener("close", cancel);
        later.disabled = true;
        releaseProgress({stage:"install"});
        await call("installUpdate", { version: r.version });
      } catch (err) {
        await cancel();
        status.textContent = "更新未完成。" + err.message;
        status.nextElementSibling.hidden = true;
      } finally {
        dialog.removeEventListener("close", cancel);
        updatingNow = false;
        button.disabled = skip.disabled = opt.disabled = later.disabled = false;
        later.textContent = "稍后再说";
        button.textContent = "立即更新";
      }
    };
  } catch (err) {
    if (loading?.isConnected) loading.textContent = "检查失败，请稍后重试。" + err.message;
  }
}
window.addEventListener("DOMContentLoaded", () => {
  $("article").addEventListener("wheel", zoomMail, { passive: false });
  if (typeof menuItems === "function" && typeof openBox === "function")
    call("updateReady").catch(() => {});
  const poll = () => { if (prefs.updates) checkUpdates(true); };
  setTimeout(poll, 3000);
  setInterval(poll, 6 * 60 * 60 * 1000);
});

const aiNames = {
  summary: "摘要",
  work: "回复判断",
  category: "分类",
  daily: "日报",
  profile: "联系人画像",
  reply: "起草回复",
  translate: "双语翻译",
  polish: "润色",
  todo: "提取待办",
  risk: "风险提示",
  attachment: "附件总结",
  query: "自然语言搜索",
  test: "连接测试",
};
function aiSettings() {
  if ($("#panel").open) $("#panel").close();
  preferences("ai");
}

async function aiHome() {
  const ctx = active && active.m === selected && $("#mailBody") ? active : null;
  const d = panel("AI 助手", '<div id="aiDesk">正在读取本地结果…</div>');
  const root = $("#aiDesk");
  const [{config, logs}, reports] = await Promise.all([call("aiConfig"),call("aiResults")]);
  if (!root.isConnected || !d.open) return;
  const tasks = [
    ["summary","notebook-pen","邮件摘要","提炼重点与结论"],
    ["reply","reply","起草回复","生成可编辑的草稿"],
    ["translate","languages","双语翻译","中英文逐段对照"],
    ["todo","list-checks","提取待办","找出责任人和期限"],
    ["category","bookmark","邮件分类","建议合适的类别"],
    ["risk","search","风险提示","检查可疑链接和请求"]
  ];
  const files = ctx?.content.files || [];
  root.innerHTML = `
    <div class="aiTop"><span>${config.enabled ? "已启用 · 手动分析前可预览发送内容" : "AI 尚未启用，配置接口后即可使用"}</span>
      <button id="aiSetup">${icon("settings")}AI 设置</button></div>
    <form id="aiFind"><input aria-label="AI 搜索" placeholder="例如，查找最近一周带附件的报价邮件" value="${h($("#search").value)}">
      <button class="primary">${icon("search")}AI 搜索</button></form>
    <div class="aiSubject"><strong>${ctx?"当前邮件":"文本工具"}</strong><span>${h(ctx ? ctx.m.subject || "无主题" : "选择功能后粘贴文字，打开邮件可直接分析和回复")}</span></div>
    <div class="aiGrid">${tasks.map(([kind,glyph,title,desc])=>
      `<button data-kind="${kind}" ${kind==="reply"&&!ctx?"disabled":""}>${icon(glyph)}<span><strong>${title}</strong><small>${kind==="reply"&&!ctx?"请先打开一封邮件":desc}</small></span></button>`
    ).join("")}</div>
    ${files.length?'<div id="aiFiles"></div>':""}
    <div class="aiSection"><h4>后台处理结果</h4><button id="aiHistory">${icon("clock")}调用记录</button></div>
    <div class="aiTabs">${["all","summary","category","daily"].map(k=>
      '<button data-report="'+k+'">'+(aiNames[k]||"全部")+'</button>').join("")}</div>
    <div id="aiResults"></div>`;
  $("#aiSetup").onclick = aiSettings;
  $("#aiFind").onsubmit = e => {
    e.preventDefault();
    if (!synced().length) return notice("请先添加邮箱，再搜索已同步邮件");
    aiReview("query", e.target.querySelector("input").value, email, null, aiHome);
  };
  for (const button of root.querySelectorAll("[data-kind]")) {
    button.onclick = () => {
      if (ctx && active !== ctx) return notice("当前邮件已切换，请重新打开 AI 助手");
      const body = $("#mailBody iframe")?.contentDocument?.body || $("#mailBody");
      const text = ctx ? (ctx.m.subject || "") + "\n" + (body?.innerText || quotedText(ctx.content)) : "";
      aiReview(button.dataset.kind, text, ctx?.owner || email, ctx?.m, aiHome);
    };
  }
  files.forEach(file=>{
    const b=document.createElement("button");
    b.textContent="附件总结 · "+file.name;
    b.onclick=async()=>{
      if (!config.enabled) return aiSettings();
      b.disabled=true;
      try {
        const text=await extractAttachment(file,ctx.m);
        if (b.isConnected && d.open) aiReview("attachment",text,ctx.owner,ctx.m,aiHome);
      } catch(error) {notice(error.message);}
      finally {b.disabled=false;}
    };
    $("#aiFiles").append(b);
  });
  const tabs=root.querySelectorAll("[data-report]");
  function display(kind) {
    for (const b of tabs) b.setAttribute("aria-pressed",String(b.dataset.report===kind));
    $("#aiResults").innerHTML=reports.filter(r=>kind==="all"||r.kind===kind).map(r=>
      `<details><summary><b>${h(aiNames[r.kind])}</b>${h(r.subject||"无主题")}</summary>
       <small>${h(r.owner)} · ${h(new Date(r.time).toLocaleString())}</small><pre>${h(r.value)}</pre></details>`
    ).join("") || '<p class="emptyState">'+(config.enabled?"暂无"+(aiNames[kind]||"后台处理")+"结果。可在 AI 设置中按账号授权处理新邮件。":"启用 AI 并授权邮箱后，新的处理结果会显示在这里。")+'</p>';
  }
  tabs.forEach(b=>b.onclick=()=>display(b.dataset.report));
  display("all");
  $("#aiHistory").onclick=()=>{
    panel("调用记录", '<div id="aiLogs">'+(logs.map(l=>
      `<div><strong>${h(aiNames[l.kind]||l.kind)}</strong><span class="${l.status==="失败"?"needsAttention":""}">${l.automatic?"后台":"手动"} · ${h(l.status)}</span><small>${h(new Date(l.time).toLocaleString())}</small><span>${h(l.tokens)} Token</span></div>`
    ).join("")||'<p class="emptyState">暂无调用记录</p>')+'</div><div class="panelActions"><button id="clearAI">清除缓存和记录</button></div>');
    panelBack(aiHome);
    $("#clearAI").onclick=async()=>{
      if (!await mailDialog("清除 AI 记录", "清除全部 AI 缓存、后台结果和调用记录？此操作无法撤销。", "清除", {danger:true})) return;
      await call("aiClear");
      if ($("#clearAI")) aiHome();
    };
  };
}
async function loadAISettings(host,d) {
  const { config:c, usage, hasKey } = await call("aiConfig");
  if (!host.isConnected || !d.open) return;
  const accounts=synced();
  host.innerHTML=`
    <form id="aiForm">
      <div class="aiScroll">
        <div class="aiSection"><h4>模型服务</h4><label><input type="checkbox" name="enabled" ${c.enabled?"checked":""}>启用 AI</label></div>
        <div class="aiFields">
          <label>接口地址<input type="url" name="endpoint" placeholder="https://…/v1" value="${h(c.endpoint)}"></label>
          <label>模型名称<input name="model" placeholder="输入服务商提供的模型名称" value="${h(c.model)}"></label>
          <label>API Key<input name="secret" type="password" autocomplete="off" placeholder="${hasKey?"已保存，留空不变":"本地服务可留空"}"></label>
        </div>
        <label ${hasKey?"":"hidden"}><input name="clear" type="checkbox">删除已保存的密钥</label>
        <h4>每日额度</h4>
        <div class="aiLimits">
          <label>请求上限<input type="number" required min="1" name="limit" value="${c.limit||30}"></label>
          <label>Token 预算<input type="number" required min="3000" name="tokens" value="${c.tokens||100000}"></label>
        </div>
        <small>今日已用 ${usage?.calls||0} 次 · ${usage?.tokens||0} Token，缺少用量时按估算计。</small>
        <h4>后台处理授权</h4>
        <p>仅处理勾选的账号，不上传附件。打开「今日工作」时，回复判断会发送近 60 天会话最新邮件的收发方向、主题及最多 600 字正文，每轮最多 3 批，每批最多 8 封。取消勾选并保存后停止后续处理。</p>
        ${accounts.length ? '<table><thead><tr><th>邮箱账号</th><th>摘要</th><th>分类</th><th>日报</th><th>回复判断</th></tr></thead><tbody>'+
          accounts.map((a,i)=>'<tr><td>'+providerIcon(a)+h(a.email)+'</td>'+["summary","category","daily","work"].map(k=>
            '<td><input type="checkbox" aria-label="'+h(a.email+" "+aiNames[k])+'" name="'+k+i+'" '+(c.grants?.[a.email]?.[k]?"checked":"")+'></td>'
          ).join("")+'</tr>').join("")+'</tbody></table>' : '<p>添加邮箱后即可按账号授权。</p>'}
        <small>摘要和分类使用正文前 6000 字。日报在 18 点后汇总当天最近 40 封新信。</small>
      </div>
      <div class="dialogFoot"><button class="standard" type="button" id="testAI">测试已保存的接口</button><button class="standard close" type="button">取消</button><button class="primary">保存 AI 设置</button></div>
    </form>`;
  $("#testAI").onclick = async (e) => {
    const b = e.target;
    b.disabled = true;
    try {
      const r = await call("aiCall", { kind: "test", input: "连接测试" });
      notice(r);
    } catch (ex) {
      mailNotice(ex.message);
    } finally {
      b.disabled = false;
    }
  };
  $("#aiForm").onsubmit = async (e) => {
    e.preventDefault();
    const v = e.target.elements;
    if (v.enabled.checked && (!v.endpoint.value.trim() || !v.model.value.trim())) {
      (!v.endpoint.value.trim() ? v.endpoint : v.model).focus();
      return notice("启用 AI 前请填写接口地址和模型名称");
    }
    const config = {
      enabled: v.enabled.checked,
      endpoint: v.endpoint.value.trim(),
      model: v.model.value.trim(),
      limit: +v.limit.value,
      tokens: +v.tokens.value,
      grants: {},
    };
    let auto = false;
    accounts.forEach((a, i) => {
      const g = (config.grants[a.email] = {});
      for (const k of ["summary", "category", "daily", "work"]) {
        g[k] = v[k + i].checked;
        auto ||= g[k];
      }
    });
    if (
      auto &&
      config.enabled &&
      !await mailDialog("授权后台 AI 处理",
        "确认允许所选账号按勾选项自动发送邮件主题和正文节选（回复判断含近 60 天历史邮件及收发方向）至 " +
          config.endpoint +
          "？取消勾选并保存可停止后续任务。", "允许并保存",
      )
    )
      return;
    try {
      e.submitter?.setAttribute("disabled", "");
      await call("aiSave", {
        config,
        secret: v.secret.value.trim(),
        clear: v.clear.checked,
      });
      if (host.isConnected) d.close();
      notice("AI 设置已保存");
    } catch (ex) {
      mailNotice(ex.message);
    } finally {
      e.submitter?.removeAttribute("disabled");
    }
  };
}
async function polish() {
  const tone = await mailPrompt("润色语气", "商务简洁");
  if (tone)
    aiReview(
      "polish",
      "语气 " + tone + "\n" + $("#editor").innerText,
      senderKey(),
    );
}
async function extractAttachment(f, m) {
  const ext = f.name.split(".").pop().toLowerCase();
  if (f.size > 33554432) throw Error("附件超过 32 MB");
  const bytes = await call("previewFile", {
    ...routeOf(m),
    file: f.id,
    name: f.name,
  });
  if (["docx", "xlsx", "pptx"].includes(ext))
    return (await readOffice(bytes, ext)).flat(3).join("\n");
  if (ext === "pdf") {
    const pdf = await import("./node_modules/pdfjs-dist/build/pdf.mjs");
    pdf.GlobalWorkerOptions.workerSrc = new URL(
      "./node_modules/pdfjs-dist/build/pdf.worker.mjs",
      location.href,
    ).href;
    const doc = await pdf.getDocument({
      data: bytes,
      isEvalSupported: false,
      useWasm: false,
    }).promise;
    let text = "";
    try {
      for (let i = 1; i <= doc.numPages && text.length < 24000; i++)
        text +=
          (await (await doc.getPage(i)).getTextContent()).items
            .map((x) => x.str)
            .join(" ") + "\n";
    } finally {
      await doc.destroy();
    }
    return text;
  }
  if (!/^(txt|csv|md|tsv|json|log)$/.test(ext))
    throw Error("当前附件格式不支持文字提取");
  return new TextDecoder().decode(bytes.subarray(0, 100000));
}
async function aiReview(kind, text, owner, m, back) {
  const { config } = await call("aiConfig");
  if (!config.enabled) return aiSettings();
  const d = panel(
    aiNames[kind],
    "<p>下方内容将发送至 " +
      h(config.endpoint) +
      " · " +
      h(config.model) +
      '</p><textarea id="aiInput" maxlength="24000" rows="11" placeholder="例如，最近七天有附件的报价邮件"></textarea><small>' +
      (text.length > 24000 ? "已截取前 24000 字。" : "") +
      '请先移除敏感信息。</small><button class="primary" id="askAI">确认发送</button><pre id="aiAnswer"></pre><div id="aiApply"></div>',
  );
  panelBack(back);
  $("#aiInput").placeholder = kind === "query" ? "例如，最近七天有附件的报价邮件" : "粘贴需要处理的文字";
  $("#aiInput").value = text.slice(0, 24000);
  if (!text) $("#aiInput").focus();
  $("#askAI").onclick = async (e) => {
    const out = $("#aiAnswer"),
      b = e.target;
    if (!$("#aiInput").value.trim()) { $("#aiInput").focus(); return notice("请先填写需要处理的内容"); }
    b.disabled = true;
    out.classList.remove("needsAttention");
    out.textContent = "处理中…";
    $("#aiApply").replaceChildren();
    try {
      const value = await call("aiCall", {
        kind,
        input: $("#aiInput").value,
        email: owner,
      });
      if (!out.isConnected) return;
      if (kind === "query") {
        const data = JSON.parse(
          value.replace(/^\x60\x60\x60(?:json)?|\x60\x60\x60$/g, "").trim(),
        );
        criteria = {
          sender: String(data.sender || ""),
          after:
            data.days > 0
              ? Date.now() / 1000 - Math.min(3650, data.days) * 86400
              : 0,
          attached: data.attached === true,
          unread: data.unread === true,
        };
        d.close();
        $("#search").value = String(data.q || "");
        return archivePage();
      }
      out.textContent = value;
      const use = document.createElement("button");
      use.textContent =
        kind === "reply"
          ? "填入回复草稿"
          : kind === "polish"
            ? "替换正文"
            : "复制结果";
      $("#aiApply").append(use);
      use.onclick = async () => {
        if (kind === "reply" || kind === "polish") {
          if (kind === "reply" && active?.m !== m)
            return mailNotice("当前邮件已变化");
          d.close();
          if (kind === "reply") await perform("reply");
          $("#editor").textContent = value;
          markDraft();
        } else {
          await navigator.clipboard.writeText(value);
          use.textContent = "已复制";
        }
      };
    } catch (ex) {
      out.classList.add("needsAttention");
      out.textContent = ex.message;
    } finally {
      b.disabled = false;
    }
  };
}
