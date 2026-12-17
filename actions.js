// User-initiated moves wait locally. Cancelling never requires a reverse IMAP move.
const waitingMoves = new Set(), navigationTrail = [];
let linkedReturn = null;
const folderOffsets = new Map();
const folderKey = (owner, box, index) => JSON.stringify([owner,box,index]);
function rememberOffset(){
  if(email && !archiveOpen && !filter && rows.length && !$("#search").value)
    bounded(folderOffsets,folderKey(email,folder,page),$("#rows").scrollTop,50);
}
function backState() {
  const title=linkedReturn ? "返回"+linkedReturn.name : "返回上一列表";
  $("#mailBack").title=title+" (Alt + ←)";
  $("#mailBack").setAttribute("aria-label",title);
  $("#mailBack").hidden = !(linkedReturn || navigationTrail.length || archiveOpen || filter);
}
function recordMailbox(id, keep) {
  if (!email || !rows.length || (email === id && folder === keep)) return;
  navigationTrail.push(rememberMailList());
  if (navigationTrail.length > 8) navigationTrail.shift();
  backState();
}
async function previousList() {
  if(linkedReturn){
    const {restore,back}=linkedReturn;
    linkedReturn=null;
    const pending=restore();
    const n=epoch;
    await pending;
    if(n===epoch)await back();
    backState();
    return;
  }
  if (archiveOpen || filter || $("#search").value) return exitView();
  const restore = navigationTrail.pop();
  if (restore) {rememberOffset();restore();}
  backState();
}
$("#mailBack").onclick = previousList;
function undoWindow(message, seconds, cancel, submit) {
  if (!seconds) return notice(message);
  const bar = document.createElement("div");
  bar.className = "undoLine";
  bar.innerHTML = "<span></span><time></time><button>撤销</button>";
  bar.firstElementChild.textContent = message;
  $("#undoStack").append(bar);
  const until = Date.now() + seconds * 1000;
  const stop = () => { clearInterval(timer); bar.remove(); };
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    bar.querySelector("time").textContent = left + " 秒";
    if (left <= 0) {stop(); submit?.();}
  };
  const timer = setInterval(tick, 200);
  tick();
  bar.querySelector("button").onclick = async () => {
    stop();
    try {await cancel();} catch(e) {notice(e.message);}
  };
}
function waitForMove(ops, label) {
  const keys = ops.map(x => uid(x.m));
  if (keys.some(k => waitingMoves.has(k))) return notice("邮件已在等待移动");
  for (const k of keys) { waitingMoves.add(k); selectedSet.delete(k); }
  const removing=selected && waitingMoves.has(uid(selected));
  const position=orderedRows.indexOf(selected);
  const redraw=listAnchor();
  if (removing) clearReader();
  redraw();
  if(removing && position>=0 && orderedRows.length && document.body.dataset.layout!=="list")
    read(orderedRows[Math.min(position,orderedRows.length-1)],true);
  undoWindow(ops.length + " 封邮件将移到" + label, 8, () => {
    keys.forEach(k => waitingMoves.delete(k));
    render(true);
    notice("已撤销移动");
  }, async () => {
    let failed = 0;
    for (const {p,target} of ops) {
      const key = JSON.stringify(p);
      try {
        if (!stores.has(p.email)) throw Error("账号已移除");
        await call("move", {...p, target});
        const state = stores.get(p.email);
        if (state) {state.pages.clear();state.bodies.clear();state.time = 0;}
        rows = rows.filter(m => uid(m) !== key);
        navigationTrail.length = 0;
        linkedOrigins.delete(criteria);
      } catch {failed++;}
      finally {waitingMoves.delete(key);}
    }
    render(true);
    notice(failed ? failed + " 封未确认移动，请刷新核对" : "已移动 " + ops.length + " 封邮件");
  });
}
function sendingWarnings(p) {
  const messages = [];
  const addresses = [...p.to,...p.cc,...p.bcc].map(x => x.trim().toLowerCase());
  if (new Set(addresses).size < addresses.length) messages.push("收件地址有重复，请核对收件人、抄送和密送。");
  const body = p.text.split(/-{3,}\s*原始邮件|^> /m)[0];
  if (!p.files.length && /附件|见附|随信附|\battach(?:ed|ment|ments|ing)?\b/i.test(p.subject+" "+body))
    messages.push("提到了附件，但尚未添加文件。");
  if (!p.subject.trim()) messages.push("邮件没有主题。");
  if (active && p.email !== active.owner && /^(re|fw|fwd|回复|转发)[:：]/i.test(p.subject))
    messages.push("发件账号与当前邮件所属账号不同。");
  return messages.join("\n");
}
document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.isComposing || $("dialog[open],:popover-open") || e.target.closest("input,textarea,select,[contenteditable]")) return;
  if (e.ctrlKey && e.key.toLowerCase() === "z" && $("#undoStack button")) {
    e.preventDefault(); $("#undoStack .undoLine:last-child button").click(); return;
  }
  if (e.altKey && e.key === "ArrowLeft" && !$("#mailBack").hidden) {
    e.preventDefault(); previousList(); return;
  }
  if (e.key === "Escape" && selectedSet.size) return bulk(6);
  if (e.key === "Escape" && (archiveOpen || filter)) return exitView();
  if (e.altKey || e.ctrlKey || e.shiftKey || !orderedRows.length || !["ArrowUp","ArrowDown"].includes(e.key)) return;
  if (e.target.closest("#accounts,#folders,#toolbar,article")) return;
  e.preventDefault();
  const i = orderedRows.indexOf(selected);
  const next = orderedRows[i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)];
  if (next) read(next);
});
