const treeData = new Map(JSON.parse(localStorage.getItem("mail-tree") || "[]"));
function treeFor(owner) {
  if (!treeData.has(owner))
    treeData.set(owner, {
      pins: [],
      hidden: [],
      aliases: [],
      local: [],
      searches: [],
      mode: 2,
    });
  return treeData.get(owner);
}
function saveTree() {
  localStorage.setItem("mail-tree", JSON.stringify([...treeData]));
  sidebar();
}
const contextRoot = document.createElement("div");
contextRoot.id = "treeMenu";
contextRoot.popover = "auto";
document.body.append(contextRoot);
function contextMenu(e, items) {
  e.preventDefault();
  e.stopPropagation();
  if (contextRoot.matches(":popover-open")) contextRoot.hidePopover();
  contextRoot.replaceChildren();
  contextRoot.showPopover();
  const target = e.currentTarget;
  const anchor = target.getBoundingClientRect();
  if (target.matches(".row")) {
    target.classList.add("menuTarget");
    contextRoot.addEventListener("beforetoggle", () => target.classList.remove("menuTarget"), {once:true});
  }
  function level(items, x, y, depth = 0, parent) {
    while (contextRoot.children.length > depth) contextRoot.lastChild.remove();
    const panel = document.createElement("div");
    panel.setAttribute("role", "menu");
    contextRoot.append(panel);
    items.forEach((item) => {
      if (!item) {
        panel.append(document.createElement("hr"));
        return;
      }
      const b = document.createElement("button");
      b.innerHTML =
        "<i>" +
        (item.glyph ? icon(item.glyph) : item.checked ? "✓" : "") +
        "</i><span>" +
        h(item.name) +
        "</span><i>" +
        (item.children ? "›" : "") +
        "</i>";
      if (item.danger) b.classList.add("danger");
      b.setAttribute("role", "menuitem");
      panel.append(b);
      const reveal = () => {
        while (contextRoot.children.length > depth + 1)
          contextRoot.lastChild.remove();
        panel.querySelector(".chosen")?.classList.remove("chosen");
        if (!item.children) return;
        b.classList.add("chosen");
        const r = b.getBoundingClientRect();
        level(item.children, r.right + 2, r.top - 4, depth + 1, b);
      };
      b.onmouseenter = reveal;
      b.onclick = () => {
        if (item.children) {
          reveal();
          contextRoot.lastChild.querySelector("button").focus();
          return;
        }
        contextRoot.hidePopover();
        item.run();
      };
      b.onkeydown = (event) => {
        const buttons = [...panel.querySelectorAll("button")];
        const index = buttons.indexOf(b);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          buttons[
            (index + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) %
              buttons.length
          ].focus();
        } else if (event.key === "ArrowRight" && item.children) b.click();
        else if (event.key === "ArrowLeft" && parent) {
          while (contextRoot.children.length > depth)
            contextRoot.lastChild.remove();
          parent.focus();
        }
      };
    });
    if (parent && x + panel.offsetWidth > innerWidth)
      x = parent.getBoundingClientRect().left - panel.offsetWidth;
    panel.style.left =
      Math.max(2, Math.min(x, innerWidth - panel.offsetWidth - 4)) + "px";
    panel.style.top =
      Math.max(2, Math.min(y, innerHeight - panel.offsetHeight - 4)) + "px";
  }
  level(items, e.clientX || anchor.left + 32, e.clientY || anchor.bottom);
  contextRoot.firstChild.querySelector("button").focus({ preventScroll: true });
}
function treeForm(title, owner, fields, submit) {
  const d = tools(
    title,
    '<form id="treeForm"><p>' +
      accountIcon(owner)+h(owner) +
      "</p>" +
      fields +
      '<div class="dialogFoot"><button type="button" class="standard close">取消</button><button class="primary">确定</button></div></form>',
  );
  const form = d.querySelector("form");
  form.querySelector("input")?.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector(".primary");
    btn.disabled = true;
    try {
      const message = await submit(new FormData(form));
      if (form.isConnected) d.close();
      if (message) notice(message);
    } finally {
      btn.disabled = false;
    }
  };
}
const nameField =
  '<label>名称<input name="title" required maxlength="100"></label>';
function requiredField(data, key = "title") {
  const value = data.get(key).trim();
  if (!value) throw Error("请填写有效内容");
  return value;
}
function createBox(owner, parent) {
  treeForm(
    parent ? "新建子文件夹" : "新建文件夹",
    owner + (parent ? " / " + parent.name : ""),
    nameField,
    async (data) => {
      const name = requiredField(data);
      await call("createFolder", { email: owner, name, parent: parent?.id });
      expanded.add(owner);
      const list = await getFolders(owner, true);
      if (email === owner) {
        folders = list;
        $("#folders").hidden = false;
      }
      saveInbox(owner, stores.get(owner));
      sidebar();
      return "已创建 " + name;
    },
  );
}
async function markFolder(owner, f) {
  if (
    !await mailDialog("全部标为已读",
      owner +
        "\n将「" +
        f.name +
        "」中的全部未读邮件标为已读？此操作会同步到服务器。", "标为已读",
    )
  )
    return;
  const state = stores.get(owner);
  const count = await call("readAll", { email: owner, folder: f.id });
  if (stores.get(owner) !== state) return;
  for (const entry of state.pages.values())
    if (entry.box === f.id) for (const m of unpack(entry.result)) m.read = true;
  for (const m of rows)
    if (ownerOf(m) === owner && (m.box ?? folder) === f.id) m.read = true;
  const match = state.folders.find((x) => x.id === f.id);
  if (match) match.count = 0;
  if (active?.owner === owner && active.box === f.id) {
    active.m.read = true;
    if ($("#flag")) $("#flag").textContent = "标为未读";
  }
  saveInbox(owner, state);
  sidebar();
  if (email) render();
  notice("已标为已读 " + count + " 封");
}
function folderMenu(e, owner, f) {
  const t = treeFor(owner),
    pinned = t.pins.includes(f.id);
  contextMenu(e, [
    action("全部标为已读", () => markFolder(owner, f)),
    null,
    action(pinned ? "从常用文件夹移除" : "添加到常用文件夹", () => {
      t.pins = pinned ? t.pins.filter((x) => x !== f.id) : [...t.pins, f.id];
      if (!pinned) {
        prefs.common = true;
        applyPrefs();
      }
      saveTree();
    }),
    null,
    action("新建文件夹…", () => createBox(owner, f)),
    action("导入邮件到本地…", () => importLocal("pick")),
  ]);
}
function organizeFolders(owner, alias) {
  const t = treeFor(owner),
    list = stores.get(owner).folders;
  if (!list.length) return notice("请先收取邮件");
  treeForm(
    alias ? "文件夹映射" : "整理文件夹",
    owner,
    "<small>" +
      (alias
        ? "设置本机显示名称，留空恢复服务器名称。"
        : "勾选需要在左栏显示的文件夹。") +
      '</small><div class="folderOptions">' +
      list
        .map(
          (f, i) =>
            "<label>" +
            (alias
              ? h(f.name) + '<input maxlength="80" name="f' + i + '">'
              : '<input type="checkbox" name="f' +
                i +
                '" ' +
                (!t.hidden.includes(f.id) ? "checked" : "") +
                (!i ? " disabled" : "") +
                ">" +
                h(f.name)) +
            "</label>",
        )
        .join("") +
      "</div>",
    (data) => {
      if (alias)
        t.aliases = list
          .map((f, i) => [f.id, data.get("f" + i).trim()])
          .filter((pair) => pair[1]);
      else
        t.hidden = list
          .filter((f, i) => i && !data.has("f" + i))
          .map((f) => f.id);
      saveTree();
    },
  );
  if (alias)
    all(".folderOptions input").forEach(
      (el, i) => (el.value = new Map(t.aliases).get(list[i].id) || ""),
    );
}
function newVirtual(owner, search) {
  const t = treeFor(owner);
  treeForm(
    search ? "新建搜索文件夹" : "新建本地文件夹",
    owner,
    nameField +
      (search
        ? '<label>收件箱最近 50 封的搜索词<input name="query" required></label>'
        : "<small>打开后可导入本地 EML 文件。</small>"),
    (data) => {
      const name = requiredField(data);
      if (search)
        t.searches.push({ name, query: requiredField(data, "query") });
      else t.local.push({ name, ids: [] });
      expanded.add(owner);
      if (email === owner) $("#folders").hidden = false;
      saveTree();
    },
  );
}
const modeNames = ["完整收取", "仅收取正文", "仅收取邮件头"];
function accountMenu(e, a) {
  const owner = a.email,
    t = treeFor(owner);
  const settings = () =>
    treeForm(
      "账号设置",
      owner,
      '<label>左栏显示名称<input name="alias" maxlength="80" placeholder="默认显示邮箱地址"></label><label>收取设置<select name="mode">' +
        dialogOptions(modeNames, t.mode) +
        "</select></label><small>完整收取会预读最近 3 封正文和小附件。仅收取正文不预取附件。仅收取邮件头在打开时读取正文。</small>",
      (data) => {
        t.name = data.get("alias").trim();
        t.mode = +data.get("mode");
        saveTree();
      },
    );
  contextMenu(e, [
    action("收取", () => openBox(owner, undefined, true)),
    null,
    action("新建文件夹…", () => createBox(owner)),
    null,
    action(a.ms ? "重新授权…" : "账号访问密码…", () =>
      a.ms
        ? add(
            info.accounts.find((x) => x.email === owner)?.google
              ? "gmail"
              : "ms",
          )
        : treeForm(
            "更新账号访问密码",
            owner,
            '<label>新的客户端专用密码或授权码<input type="password" autocomplete="new-password" name="secret" required></label><small>验证成功后替换本机凭据。</small>',
            async (data) => {
              await call("updateCredential", {
                email: owner,
                password: requiredField(data, "secret"),
              });
              return "凭据已更新";
            },
          ),
    ),
    null,
    group("更多操作", [
      group(
        "收取设置",
        modeNames.map((name, i) =>
          action(
            name,
            () => {
              t.mode = i;
              saveTree();
              notice("已设置为" + name);
            },
            t.mode === i,
          ),
        ),
      ),
      action("整理文件夹…", () => organizeFolders(owner, false)),
      action("文件夹映射…", () => organizeFolders(owner, true)),
      null,
      action("新建本地文件夹…", () => newVirtual(owner, false)),
      action("新建搜索文件夹…", () => newVirtual(owner, true)),
      null,
      action(
        "文件夹自动排序",
        () => {
          t.sort = !t.sort;
          saveTree();
        },
        t.sort,
      ),
      null,
      group("导入", [
        action("本地 EML 文件…", () => importLocal("pick")),
        action("本地文件夹…", () => importLocal("folder")),
      ]),
    ]),
    null,
    action("邮件统计…", async () => {
      const list = await getFolders(owner, true);
      const msgs = unpack(
        await getPage(owner, list[0].id, 0, undefined, false),
      );
      tools(
        "邮件统计",
        "<p>" +
          accountIcon(owner)+h(owner) +
          "</p><p>收件箱最近 " +
          msgs.length +
          " 封，未读 " +
          msgs.filter((m) => !m.read).length +
          " 封</p><div class='folderOptions'>" +
          list
            .map(
              (f) =>
                '<div class="bar"><span>' +
                h(f.name) +
                "</span>" +
                (f.count == null ? "未提供未读数" : f.count + " 封未读") +
                "</div>",
            )
            .join("") +
          "</div>",
      );
    }),
    null,
    action("分组与颜色…", () => workspaceSettings(owner)),
    action("设置…", () => {
      settings();
      $("#treeForm input").value = t.name || "";
    }),
  ]);
}
function decorateFolders(owner, container, list) {
  if (!owner || owner === demo || !stores.has(owner)) return;
  const t = treeFor(owner);
  const aliases = new Map(t.aliases);
  const buttons = [...container.querySelectorAll("button")];
  buttons.forEach((b, i) => {
    const f = list[i];
    b.oncontextmenu = (e) => folderMenu(e, owner, f);
    b.title = f.name;
    b.hidden = t.hidden.includes(f.id);
    if (aliases.has(f.id))
      b.querySelector("span").textContent = aliases.get(f.id);
  });
  if (t.sort)
    buttons
      .slice(1)
      .sort((a, b) =>
        a.textContent.localeCompare(b.textContent, "zh-CN", { numeric: true }),
      )
      .forEach((b) => container.append(b));
  for (const items of [t.local, t.searches])
    for (const item of items) {
      const b = document.createElement("button");
      b.innerHTML =
        icon("folder") +
        "<span>" +
        (item.query ? "搜索 · " : "本地 · ") +
        h(item.name) +
        "</span>";
      b.onclick = async () => {
        if (!item.query) return importLocal("list", item);
        await openBox(owner);
        if (email === owner) {
          $("#search").value = item.query;
          render();
        }
      };
      b.oncontextmenu = (e) =>
        contextMenu(e, [
          action("移除快捷入口", () => {
            items.splice(items.indexOf(item), 1);
            saveTree();
          }),
        ]);
      container.append(b);
    }
}
function drawPins() {
  $("#favoriteFolders")?.remove();
  const group = document.createElement("div");
  group.id = "favoriteFolders";
  for (const [owner, state] of stores)
    for (const id of treeFor(owner).pins) {
      const f = state.folders.find((f) => f.id === id);
      if (!f) continue;
      const b = document.createElement("button");
      b.title = owner + " / " + f.name;
      b.innerHTML =
        accountIcon(owner) +
        "<span>" +
        h(f.name + " · " + owner.split("@")[0]) +
        "</span>";
      b.onclick = () => openBox(owner, id);
      b.oncontextmenu = (e) => folderMenu(e, owner, f);
      group.append(b);
    }
  $("#common").append(group);
}
const prefetchedFiles = new WeakMap();
async function warmInbox(owner, state, box, messages) {
  const mode = treeFor(owner).mode;
  if (mode === 2) return;
  for (const m of messages.slice(0, 3)) {
    if (stores.get(owner) !== state || treeFor(owner).mode !== mode) return;
    const key = JSON.stringify([box, m.id, m.valid]),
      params = { email: owner, folder: box, id: m.id, valid: m.valid };
    const body =
      state.bodies.get(key) ||
      (await request(state, "body" + key, () => call("read", params)));
    if ((body.text?.length || 0) + (body.html?.length || 0) > 1000000) continue;
    bounded(state.bodies, key, body, 24);
    if (mode === 0)
      for (const f of (body.files || []).slice(0, 3)) {
        if (f.size > 512000 || prefetchedFiles.has(f)) continue;
        prefetchedFiles.set(
          f,
          await call("previewFile", { ...params, file: f.id, name: f.name }),
        );
      }
  }
}
