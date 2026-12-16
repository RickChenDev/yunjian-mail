// Shared by the main reader and the separate mail window.
// Only static markup is parsed. Mail addresses, subjects and errors are plain text.
function mailDialog(title, message, accept, options = {}) {
  const { danger = false, initial, details = [], info = false } = options;
  const dialog = document.createElement("dialog");
  dialog.className = "mailDialog";
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = '<form method="dialog"><h3><span></span><button type="button" class="dismiss" aria-label="关闭">×</button></h3>' +
    '<div class="dialogContent"><p></p><dl></dl><input type="text" autocomplete="off"></div>' +
    '<div class="dialogFoot"><button type="button" class="standard cancel">取消</button><button class="primary" value="ok"></button></div></form>';
  const find = selector => dialog.querySelector(selector);
  find("h3 span").textContent = title;
  find("p").textContent = message;
  find("p").hidden = !message;
  const list = find("dl");
  list.hidden = !details.length;
  for (const [name, value] of details) {
    const term = document.createElement("dt"), text = document.createElement("dd");
    term.textContent = name;
    text.textContent = value;
    list.append(term, text);
  }
  const input = find("input"), ok = find(".primary"), cancel = find(".cancel");
  input.hidden = initial === undefined;
  input.value = initial ?? "";
  input.setAttribute("aria-label", title);
  ok.textContent = accept;
  ok.classList.toggle("destructive", danger);
  cancel.hidden = info;
  cancel.onclick = find(".dismiss").onclick = () => dialog.close();
  const focus = !input.hidden ? input : info ? ok : cancel;
  focus.autofocus = true;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.onclose = () => {
      const accepted = dialog.returnValue === "ok";
      dialog.remove();
      resolve(input.hidden ? accepted : accepted ? input.value : null);
    };
    dialog.showModal();
    if (!input.hidden) input.select();
  });
}
const mailPrompt = (title, initial = "") => mailDialog(title, "", "确定", {initial});
const mailNotice = message => mailDialog("云笺邮箱", message, "知道了", {info:true});
