// Dates are shown in the user's local time. Persisted instants use epoch milliseconds.
const two = (n) => String(n).padStart(2, "0");
function localDay(value) {
  const d = new Date(value);
  return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-");
}
function localMinute(value) {
  const d = new Date(value);
  return localDay(d) + "T" + two(d.getHours()) + ":" + two(d.getMinutes());
}
const planStamp = (value) => localMinute(value).replace("T", " ");
const planClock = (value) => localMinute(value).slice(-5);
function dayIncludes(item, day) {
  return (
    localDay(item.start) <= day &&
    localDay(Math.max(item.start, item.end - 1)) >= day
  );
}
function linkedRow(m, owner, box) {
  return {
    source: owner,
    box,
    id: m.id,
    valid: m.valid,
    subject: m.subject,
    address: m.address,
    name: m.name,
    read: m.read,
    date: m.date,
    recipients: m.recipients,
  };
}
const linkedOrigins = new WeakMap();
function folderLabel(owner, box) {
  return stores.get(owner)?.folders.find(f => f.id === box)?.name || "关联邮件";
}
function rememberMailList(query=$("#search").value) {
  const state = { email, folder, folders, rows, page, tokens:tokens.slice(), selected, filter,
    archiveOpen, criteria:archiveOpen ? criteria : {}, title:$("#title").textContent, query,
    offset:$("#rows").scrollTop, pages:$("#pages").hidden, next:$("#next").disabled };
  return () => {
    ++epoch;
    if (!state.email) return home();
    clearList("");
    ({email,folder,folders,rows,page,tokens,filter,archiveOpen,criteria} = state);
    $("#search").value = state.query;
    $("#title").textContent = state.title;
    $("#pages").hidden = state.pages;
    $("#prev").disabled = !page;
    $("#next").disabled = state.next;
    $("#pages span").textContent = "第 " + (page + 1) + " 页";
    $("#rows").scrollTop = 0;
    sidebar();
    render();
    $("#rows").scrollTop = state.offset;
    if (state.selected) return read(state.selected, true, true);
  };
}
async function openLinked(row, back) {
  if (!stores.has(row.source) && row.source !== demo)
    return notice("此账号已移除或尚未同步");
  const panelTitle=$("#panel h3")?.textContent.replace(/返回|×/g,"").split(" · ")[0].trim();
  linkedReturn=back?{name:panelTitle||"来源页面",back,restore:rememberMailList()}:null;
  $("#panel").close();
  backState();
  clearTimeout(searchTimer);
  const key = uid(row);
  const match = listGroups.get(rows)?.visible.find(m => uid(m) === key);
  if (match) return read(match, true);
  if (row.source === demo) {
    const origin=linkedReturn;
    await openBox(demo, row.box);
    linkedReturn=origin;backState();
    const example = rows.find(m => m.id === row.id);
    if (email === demo && example) return read(example, true);
    return;
  }
  const revision = ++epoch;
  const found = await call("locateMail",routeOf(row)).catch(() => null);
  if (revision !== epoch) return;
  const origin = (criteria.located && linkedOrigins.get(criteria)) || rememberMailList();
  if (!email || email === demo) {
    email = combined;
    folder = combined;
    folders = [];
    $("#desk").hidden = $("#actions").hidden = false;
    $("#home").hidden = true;
  }
  criteria = { owner:row.source, box:row.box, located:true };
  linkedOrigins.set(criteria, origin);
  archiveOpen = true;
  filter = "";
  $("#search").value = "";
  clearList("");
  $("#title").textContent = found ? folderLabel(row.source,row.box) : "关联邮件";
  page = found?.index ?? 0;
  $("#rows").scrollTop = 0;
  paintPage(found?.result ?? {rows:[row],next:false}, page);
  const target = rows.find(m => uid(m) === key);
  if (!target) return notice("未能定位邮件，请重新同步后再试");
  await read(target, true);
}
const addMinutes = (n) => Math.ceil((Date.now() + n * 60000) / 60000) * 60000;
async function planner(
  mode = "month",
  day = localDay(Date.now()),
  filterBy = "open",
  query = "",
  snapshot,
) {
  const host = panel(
    mode === "month" ? "日历" : "待办",
    '<span id="agendaLoad">正在读取本地日程…</span>',
  );
  const marker = $("#agendaLoad"),
    items = snapshot ?? await call("plans");
  if (!marker.isConnected || !host.open) return;
  const calendar = mode === "month",
    today = localDay(Date.now());
  const pick = new Date(day + "T12:00:00");
  let html =
    '<div class="plannerTop"><button id="switchPlan">' +
    (calendar ? "待办列表" : "月历") +
    '</button><button id="newTodo">＋ 待办</button><button id="newEvent" class="primary">＋ 日程</button></div>';
  if (calendar) {
    html +=
      '<div class="monthNav"><button id="prevMonth" aria-label="上月">' + icon("chevron-right") + '</button><b>' +
      pick.getFullYear() +
      " 年 " +
      (pick.getMonth() + 1) +
      ' 月</b><button id="nextMonth" aria-label="下月">' + icon("chevron-right") + '</button><button id="toToday">今天</button></div><div class="calGrid">' +
      Array.from("一二三四五六日")
        .map((n) => "<small>" + n + "</small>")
        .join("");
    const date = new Date(pick);
    date.setDate(1);
    date.setDate(1 - ((date.getDay() + 6) % 7));
    for (let i = 0; i < 42; i++, date.setDate(date.getDate() + 1)) {
      const k = localDay(date),
        lines = items.filter((t) => !t.done && dayIncludes(t, k));
      html +=
        '<button data-day="' +
        k +
        '" aria-pressed="' +
        (k === day) +
        '" class="' +
        (date.getMonth() === pick.getMonth() ? "" : "outside ") +
        (k === today ? "today" : "") +
        '" title="' +
        k +
        " · " +
        lines.length +
        ' 项">' +
        date.getDate() +
        "<span>" +
        (lines.some((t) => t.kind === "event") ? "<i></i>" : "") +
        (lines.some((t) => t.kind === "todo") ? "<i class=taskDot></i>" : "") +
        "</span></button>";
    }
    html +=
      '</div><div class="planLegend"><b>' +
      day +
      '</b><span class="calKey"><i></i>日程　<i></i>待办</span></div>';
  } else {
    html +=
      '<div class="planFilters"><select id="planFilter">' +
      Object.entries({
        open: "未完成",
        today: "今天",
        late: "已逾期",
        done: "已完成",
        all: "全部待办",
      })
        .map(
          ([k, n]) =>
            '<option value="' +
            k +
            '" ' +
            (filterBy === k ? "selected" : "") +
            ">" +
            n +
            "</option>",
        )
        .join("") +
      '</select><input id="planSearch" type="search" placeholder="查找待办、备注或联系人" value="' +
      h(query) +
      '"></div>';
  }
  const content = marker.parentNode;
  content.innerHTML = html + '<div id="planList"></div>';
  const refresh = async (offset = content.scrollTop) => {
    await planner(mode, day, filterBy, query);
    const next = $("#planList")?.parentNode;
    if (next) next.scrollTop = offset;
  };
  const create = (kind) => {
    const offset = content.scrollTop;
    editPlan({ kind }, day, () => refresh(offset));
  };
  $("#newTodo").onclick = () => create("todo");
  $("#newEvent").onclick = () => create("event");
  $("#switchPlan").onclick = () => planner(calendar ? "todo" : "month", day, "open", "", items);
  if (calendar) {
    const shift = (n) =>
      planner(
        mode,
        localDay(new Date(pick.getFullYear(), pick.getMonth() + n, 1)), "open", "", items,
      );
    $("#prevMonth").onclick = () => shift(-1);
    $("#nextMonth").onclick = () => shift(1);
    $("#toToday").onclick = () => planner(mode, today, "open", "", items);
    all("[data-day]").forEach(
      (b) => (b.onclick = () => planner(mode, b.dataset.day, "open", "", items)),
    );
  }
  function draw() {
    const q = $("#planSearch")?.value.trim().toLowerCase() || "";
    query = q;
    const matches = items.filter((t) => {
      if (calendar) return dayIncludes(t, day);
      if (
        t.kind !== "todo" ||
        ![t.title, t.notes, t.contact].join(" ").toLowerCase().includes(q)
      )
        return false;
      return {
        open: !t.done,
        today: localDay(t.start) === today,
        late: !t.done && t.start < Date.now(),
        done: t.done,
        all: true,
      }[filterBy];
    });
    const list = $("#planList");
    list.innerHTML = matches.length
      ? ""
      : '<p class="planEmpty">' +
        (calendar ? "当天没有安排" : "没有匹配的待办") +
        "</p>";
    for (const item of matches) {
      const line = document.createElement("div");
      line.className = "planItem" + (item.done ? " completed" : "");
      const todo = item.kind === "todo",
        late = todo && !item.done && item.start < Date.now();
      line.innerHTML =
        (todo
          ? '<input type="checkbox" aria-label="完成待办" ' +
            (item.done ? "checked" : "") +
            ">"
          : "<i></i>") +
        '<button class="planDetails"><strong>' +
        h(item.title) +
        '</strong><small class="' +
        (late ? "late" : "") +
        '">' +
        (late ? "已逾期 · " : "") +
        (calendar && day === localDay(item.start)
          ? planClock(item.start)
          : planStamp(item.start)) +
        (todo
          ? ""
          : " – " +
            (localDay(item.end) === localDay(item.start)
              ? planClock(item.end)
              : planStamp(item.end))) +
        h(item.place ? " · " + item.place : "") +
        h(item.contact ? " · " + item.contact : "") +
        "</small></button>" +
        (item.row ? '<button class="origin">原邮件</button>' : "");
      line.querySelector(".planDetails").onclick = () => {
        const offset = content.scrollTop;
        editPlan(item, day, () => refresh(offset));
      };
      if (item.row)
        line.querySelector(".origin").onclick = () => {
          const offset=content.scrollTop;
          return openLinked(item.row,()=>refresh(offset));
        };
      if (todo)
        line.querySelector("input").onchange = async (e) => {
          await call("savePlan", {
            id: item.id,
            plan: { ...item, done: e.target.checked },
          });
          refresh();
        };
      list.append(line);
    }
  }
  if (!calendar) {
    $("#planFilter").onchange = (e) => {
      filterBy = e.target.value;
      draw();
    };
    $("#planSearch").oninput = draw;
  }
  draw();
}
function editPlan(item, day = localDay(Date.now()), back, afterSave = back) {
  const todo = item.kind === "todo";
  const start =
    item.start ??
    (day === localDay(Date.now()) ? addMinutes(30) : +new Date(day + "T09:00"));
  const d = panel(
    (item.id ? "编辑" : "新建") + (todo ? "待办" : "日程"),
    '<form id="planEdit" class="deskForm"><label>标题<input name="title" required maxlength="180" value="' +
      h(item.title || "") +
      '"></label><label>' +
      (todo ? "截止时间" : "开始时间") +
      '<input name="start" type="datetime-local" required value="' +
      localMinute(start) +
      '"></label>' +
      (todo
        ? ""
        : '<label>结束时间<input name="end" type="datetime-local" required value="' +
          localMinute(item.end ?? start + 3600000) +
          '"></label><label>地点<input name="place" maxlength="160" value="' +
          h(item.place || "") +
          '"></label>') +
      '<label>桌面提醒<select name="lead"><option value="-1">不提醒</option><option value="0">准时</option><option value="15">提前 15 分钟</option><option value="60">提前 1 小时</option><option value="1440">提前 1 天</option></select></label>' +
      '<label>关联联系人<input name="contact" type="email" value="' +
      h(item.contact || "") +
      '"></label><label>备注<textarea name="notes" maxlength="2000">' +
      h(item.notes || "") +
      "</textarea></label>" +
      (item.row
        ? "<small>来自邮件 · " + h(item.row.subject) + "</small>"
        : "") +
      '<small>仅保存到本机。提醒需要云笺运行，不会发送邀请。</small><div class="chipbar">' +
      (item.id ? '<button type="button" id="removePlan">删除</button>' : "") +
      '<button class="primary">保存</button></div></form>',
  );
  const form = $("#planEdit");
  form.elements.lead.value = String(item.lead ?? -1);
  panelBack(back);
  if (!todo) {
    const { start, end } = form.elements;
    let duration = 3600000;
    function trackDuration() {
      const delta = Date.parse(end.value) - Date.parse(start.value);
      if (delta > 0) duration = delta;
    }
    trackDuration();
    end.onchange = trackDuration;
    start.onchange = () => {
      if (start.value) end.value = localMinute(Date.parse(start.value) + duration);
    };
  }
  form.elements.title.focus();
  if (item.id)
    $("#removePlan").onclick = async () => {
      if (!await mailDialog(todo ? "删除待办" : "删除日程", "删除本机的这条记录？关联邮件将保留。", "删除", {danger:true})) return;
      await call("removePlan", { id: item.id });
      if (back) back(); else d.close();
    };
  const id = item.id || crypto.randomUUID();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const start = +new Date(values.start),
      end = todo ? start : +new Date(values.end);
    if (!todo && end <= start) return mailNotice("结束时间须晚于开始时间");
    const alarm = values.lead < 0 ? 0 : start - Number(values.lead) * 60000;
    if (alarm && alarm <= Date.now() && alarm !== item.alarm)
      return mailNotice("提醒时间已过，请选择未来时间或不提醒");
    await call("savePlan", {
      id,
      plan: { ...item, ...values, start, end, alarm, done: !!item.done },
    });
    if (afterSave) afterSave();
    else planner("month", localDay(start));
  };
}
$("#monthView").onclick = () => planner();
$("#todoView").onclick = () => planner("todo");
$("#peopleView").onclick = () => contactsUI();

function readerContacts({m, owner, box, content}) {
  const own = accountAddress(owner).toLowerCase();
  const folder = stores.get(owner)?.folders.find(f => f.id === box);
  const sent = folder?.role === "\\Sent" || /^(已发送邮件|已发邮件|已发送|sent items|sent mail|sent messages|sent)$/i.test(folder?.name || box);
  if (!sent && m.address && m.address.toLowerCase() !== own) return [{address:m.address,name:m.name}];
  const list = Array.isArray(m.recipients) && m.recipients.length ? m.recipients : addresses(content?.to || "");
  const unique = new Set(list.filter(a => typeof a === "string" && a.includes("@")).map(a => a.trim().toLowerCase()));
  unique.delete(own);
  return [...unique].map(address => ({address}));
}
function renderProfileDock(root, current) {
  root.innerHTML = '<div class="historyHead">联系人画像<button id="switchHistory" title="切换到原来的往来邮件边栏">简版往来</button><button id="closeProfile" aria-label="收起联系人画像" title="收起联系人画像">×</button></div><div class="profileHost"></div>';
  $("#switchHistory").onclick = () => setReaderSide("mail");
  $("#closeProfile").onclick = () => setReaderSide(null);
  const host = root.querySelector(".profileHost");
  const people = current ? readerContacts(current) : [];
  if (!people.length) {
    host.textContent = current ? "未找到联系人地址" : "选择邮件后查看联系人画像";
    return;
  }
  const open = index => {
    root.scrollTop = 0;
    showProfile(people[index], host).catch(error => {
      if (host.isConnected && host.dataset.address === people[index].address) host.textContent = error.message;
    });
  };
  if (people.length > 1) {
    const select = document.createElement("select");
    select.setAttribute("aria-label","选择收件人");
    people.forEach((p,i) => select.add(new Option(p.address,i)));
    select.onchange = () => open(select.selectedIndex);
    host.before(select);
  }
  open(0);
}
function contactList(m, owner) {
  const own = String(accountAddress(owner)).toLowerCase();
  if ((m.address || "").toLowerCase() !== own)
    return m.address ? [{ address: m.address, name: m.name }] : [];
  return [...new Set(m.recipients || [])]
    .filter((a) => typeof a === "string" && a.includes("@"))
    .map((address) => ({ address }));
}
function profileForRow(m, owner) {
  const people = contactList(m, owner);
  if (!people.length) return notice("该邮件缺少联系人地址");
  if (people.length === 1) return showProfile(people[0]);
  const d = panel(
    "选择联系人",
    people
      .map(
        (p, i) =>
          '<button data-address="' + i + '">' + h(p.address) + "</button>",
      )
      .join(""),
  );
  d.querySelectorAll("[data-address]").forEach(
    (b) => (b.onclick = () => showProfile(people[b.dataset.address])),
  );
}
function addProfileButton(el, m, owner) {
  function add(label, run) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = run;
    el.append(b);
  }
  const people = readerContacts(active);
  add("联系人画像", () => setReaderSide(profileVisible() ? null : "profile"));
  const toggle = el.lastElementChild;
  toggle.id = "toggleProfile";
  toggle.setAttribute("aria-controls","history");
  toggle.setAttribute("aria-expanded",String(profileVisible()));
  for (const [kind, label] of [
    ["todo", "转待办"],
    ["event", "建日程"],
  ]) {
    add(label, () =>
      editPlan({
        kind,
        title: (m.subject || "无主题").slice(0, 180),
        contact: people.length === 1 ? people[0].address : "",
        row: linkedRow(m, owner, m.box ?? folder),
      }),
    );
  }
}
async function showProfile(person, host = null, back) {
  const address = person.address.trim().toLowerCase();
  const dialog = $("#panel");
  if (!host && $("#history .profileHost")) {
    $("#history .profileHost").remove();
    dialog.addEventListener("close", () => updateHistory(), {once:true});
  }
  const backToProfile = () => {
    if (host) {
      dialog.close();
      if (!host.isConnected) return;
    }
    return showProfile(person, host, back);
  };
  if (host) {
    host.dataset.address = person.address;
    host.innerHTML = '<p id="contactLoading">正在整理本地邮件…</p>';
  }
  const d = host || panel(
    "联系人画像",
    '<p id="contactLoading">正在整理本地邮件，首次建立联系人索引可能需要一些时间…</p>',
  );
  if (!host) panelBack(back);
  const loading = d.querySelector("#contactLoading");
  const [profile, plans, deals] = await Promise.all([
    call("profile", { address }),
    call("plans"),call("deals",{contact:address}),
  ]);
  if (!loading.isConnected || (!host && !d.open)) return;
  const { totals, evidence, fields } = profile;
  const recent = evidence.slice(0, 20);
  const saved = writer.contacts.find(
    (x) => x.address.toLowerCase() === address,
  );
  const name =
    fields.alias ||
    saved?.name ||
    person.name ||
    recent.find((x) => !x.outgoing)?.row?.name ||
    address.split("@")[0];
  const sum = (k) => totals.reduce((n, t) => n + t[k], 0);
  const dates = totals.map((t) => t.first).filter(Boolean);
  const related = plans.filter(
    (t) => !t.done && !t.dealId && t.contact?.toLowerCase() === address,
  );
  const recentDate = totals[0]?.last;
  const domain = address.split("@")[1] || "";
  const date = (n) => (n ? localDay(n * 1000) : "暂无");
  const heading =
    '<div class="personHead"><b></b><div><strong>' +
    h(name) +
    "</strong><div>" +
    h(address) +
    "</div><small>" +
    h(
      [fields.company, fields.position, saved?.group]
        .filter(Boolean)
        .join(" · ") || domain,
    ) +
    "</small></div></div>";
  const stats =
    '<div class="contactStats">' +
    [
      ["收到", sum("received")],
      ["发出", sum("sent")],
      ["带附件", sum("attached")],
      ["关联账号", totals.length],
    ]
      .map(([label, n]) => "<div><strong>" + n + "</strong>" + label + "</div>")
      .join("") +
    "</div>";
  loading.parentNode.innerHTML =
    '<section id="personProfile">' +
    heading +
    '<div class="chipbar"><button id="personWrite" class="primary">写邮件</button><button id="personTask">新建待办</button><button id="personEvent">新建日程</button><button id="personEdit">编辑资料</button></div>' +
    '<div id="profileInsights"><nav aria-label="联系人画像"><button data-view="follow" aria-pressed="true">跟进</button><button data-view="mail" aria-pressed="false">往来邮件</button><button data-view="info" aria-pressed="false">联系人资料</button></nav>' +
    '<section data-page="follow"><div id="profileLatest"></div><div id="dealProfile"></div>' +
    (fields.next ? '<h4>下一步</h4><div class="profileNotes">'+h(fields.next)+'</div>' : "") +
    (related.length
      ? "<h4>已安排的日程与待办</h4>" +
        related
          .map(
            (t, i) =>
              '<button data-linked="' +
              i +
              '">' +
              h(planStamp(t.start) + "　" + t.title) +
              "</button>",
          )
          .join("")
      : "") +
    '<div id="profileRequests"></div></section>' +
    '<section data-page="info" hidden><div id="profileFacts"></div>' +
    (fields.notes ? '<h4>备注</h4><p class="profileNotes">'+h(fields.notes)+'</p>' : "") +
    '<details class="profileNumbers"><summary>往来统计</summary>' +
    stats +
    "<p>首次往来　" +
    date(dates.length ? Math.min(...dates) : 0) +
    "　　最近往来　" +
    date(recentDate) +
    "</p>" +
    "<small>按本机已同步的邮件副本统计，含抄送。同一封邮件跨文件夹可能重复。</small>" +
    totals
      .map(
        (t) =>
          '<div class="planLegend"><span>' +
          h(t.owner) +
          "</span><small>收 " +
          t.received +
          " · 发 " +
          t.sent +
          "</small></div>",
      )
      .join("") +
    "</details>" +
    '</section><section data-page="mail" hidden><div id="profileHistory"></div>' +
    '<div class="planLegend"><h4>最近往来</h4><div class="chipbar"><button id="personAll">查看全部</button><button id="personFiles">带附件的邮件</button></div></div>' +
    (recent
      .map(
        (x, i) =>
          '<button class="personMail" data-recent="' +
          i +
          '"><span>' +
          h(
            (x.outgoing ? "发出 · " : "收到 · ") + (x.row.subject || "无主题"),
          ) +
          "</span><small>" +
          h(x.row.source + "　" + (x.row.date ? planStamp(x.row.date) : "")) +
          "</small>" +
          (x.excerpt ? "<small class=mailExcerpt>" + h(x.excerpt.slice(0,100)) + "</small>" : "") +
          (x.files
            ? "<small>" + h(x.files.replaceAll("\n", " · ")) + "</small>"
            : "") +
          "</button>",
      )
      .join("") || "<p>还没有同步到该联系人的往来邮件。</p>") +
    "</section></div></section>";
  const views = all("#profileInsights [data-view]");
  for (const tab of views) tab.onclick = () => {
    for (const button of views) button.setAttribute("aria-pressed", String(button === tab));
    for (const page of all("#profileInsights [data-page]")) page.hidden = page.dataset.page !== tab.dataset.view;
  };
  renderInsights({address, name, fields, evidence, backToProfile});
  dealProfile(address,fields,deals||[],evidence,backToProfile);
  const badge = $("#personProfile .personHead b");
  badge.textContent = Array.from(name)[0]?.toUpperCase() || "?";
  applyTone(badge, mailTone(domain, false));
  $("#personWrite").onclick = () => {
    if (!host) d.close();
    compose();
    $("#letter").elements.to.value = address;
  };
  $("#personWrite").disabled = !synced().length || email === demo;
  $("#personTask").onclick = () =>
    editPlan({ kind: "todo", title: "跟进 " + name, contact: address }, undefined, backToProfile, host ? backToProfile : null);
  $("#personEvent").onclick = () =>
    editPlan({
      kind: "event",
      title: "与 " + name + " 会面",
      contact: address,
    }, undefined, backToProfile, host ? backToProfile : null);
  $("#personEdit").onclick = () => {
    panel(
      "编辑本地联系人资料",
      '<form id="profileForm" class="deskForm"><small>' +
        h(address) +
        " · 清空各项后保存即可移除本地画像备注。</small>" +
        [
          ["alias", "显示名称"],
          ["company", "公司"],
          ["position", "职位"],
          ["phone", "联系电话"],
          ["relationship", "业务关系"],
          ["business", "业务重点"],
          ["next", "下一步跟进"],
        ]
          .map(
            ([k, n]) =>
              "<label>" +
              n +
              '<input maxlength="100" name="' +
              k +
              '" value="' +
              h(fields[k] || "") +
              '"></label>',
          )
          .join("") +
        '<label>备注<textarea name="notes" maxlength="2000">' +
        h(fields.notes) +
        '</textarea></label><button class="primary">保存</button></form>',
    );
    panelBack(backToProfile);
    $("#profileForm").onsubmit = async (e) => {
      e.preventDefault();
      await call("profile", {
        address,
        fields: Object.fromEntries(new FormData(e.target)),
      });
      backToProfile();
    };
  };
  all("#personProfile [data-recent]").forEach(
    (b) => (b.onclick = () => openLinked(recent[b.dataset.recent].row, host ? null : backToProfile)),
  );
  all("#personProfile [data-linked]").forEach(
    (b) =>
      (b.onclick = () => {
        const item = related[b.dataset.linked];
        editPlan(item, localDay(item.start), backToProfile);
      }),
  );
  for (const [id, attached] of [
    ["#personAll", false],
    ["#personFiles", true],
  ]) {
    $(id).disabled = !totals.length || (attached && !sum("attached"));
    $(id).onclick = () => {
      if (!host) d.close();
      const current = archiveOpen ? criteria.owner : email;
      const owner = totals.some(t => t.owner === current) ? current
        : totals.length === 1 ? totals[0].owner : "";
      criteria = { contact: address, attached, owner };
      $("#search").value = "";
      archivePage();
    };
  }
}
