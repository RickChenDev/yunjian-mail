const inboxHistory = new Map();
let alertsEnabled = false,
  liveStatus = {};
const runningChecks = new Set(),
  requestedAgain = new Set();
function displayLiveStatus() {
  const el = $("#liveStatus");
  if (!el) return;
  if (!$("#optnotifications").checked) {
    el.textContent = "关闭通知后停止实时监听和定时检查。";
    return;
  }
  if (!$("#optrealtime").checked) {
    el.textContent = "按设定间隔检查所有邮箱。";
    return;
  }
  if (!prefs.realtime || !alertsEnabled) {
    el.textContent = "保存后自动连接，连接中断时仍定时检查。";
    return;
  }
  const labels = {
    live: "实时在线",
    connecting: "连接中",
    poll: "仅定时检查",
    retry: "等待重连",
  };
  el.textContent =
    Object.entries(labels)
      .filter(([key]) => liveStatus[key])
      .map(([key, label]) => label + " " + liveStatus[key] + " 个")
      .join("　") || "添加邮箱后自动连接。";
}
function configureAlerts() {
  const enabled = !!prefs.notifications;
  const resume = enabled && !alertsEnabled;
  alertsEnabled = enabled;
  if (!enabled) inboxHistory.clear();
  call("notificationSettings", {
    enabled,
    realtime: prefs.realtime,
    details: prefs.showSender,
    minutes: prefs.minutes,
  });
  if (resume && stores.size) pollInboxes();
}
function observeInbox(owner, box, messages) {
  const validity = messages[0]?.valid;
  let history = inboxHistory.get(owner);
  const first =
    !history ||
    history.box !== box ||
    (validity != null &&
      history.validity != null &&
      validity !== history.validity);
  if (first) {
    history = { box, validity, seen: new Map(), lastDate: 0, lastUid: 0 };
    inboxHistory.set(owner, history);
  }
  if (validity != null) history.validity = validity;
  const fresh = [];
  const cutoff = history.lastDate,
    uid = history.lastUid;
  for (const m of messages) {
    const key = JSON.stringify([m.valid, m.id]);
    const date = +new Date(m.date) || 0;
    const newArrival = m.valid != null ? Number(m.id) > uid : date >= cutoff;
    if(!first&&!history.seen.has(key)&&newArrival)onArrival({...m,source:owner,box}).catch(e=>notice(e.message));
    if (alertsEnabled&&organizer.accounts[owner]?.notify!==false&&!first && !history.seen.has(key) && !m.read && newArrival)
      fresh.push({
        id: m.id,vip:isVip(m.address),
        valid: m.valid,
        ...(prefs.showSender
          ? { sender: m.name || m.address, subject: m.subject }
          : {}),
      });
    bounded(history.seen, key, true, 500);
    history.lastDate = Math.max(date, history.lastDate);
    if (m.valid != null)
      history.lastUid = Math.max(history.lastUid, Number(m.id) || 0);
  }
  if (fresh.length) call("notifyMail", { owner, items: fresh.reverse(),vip:fresh.some(x=>x.vip) });
}
async function pollInboxes(target, uidNext) {

  await Promise.allSettled(
    synced()
      .filter((a) => organizer.accounts[a.email]?.sync!==false&&(!target || a.email === target))
      .map(async ({ email: owner }) => {
        if (runningChecks.has(owner)) {
          if (target) requestedAgain.add(owner);
          return;
        }
        runningChecks.add(owner);
        try {
          const state = stores.get(owner);
          if (!state) return;
          if (uidNext && inboxHistory.get(owner)?.lastUid === uidNext - 1)
            return;
          const list = state.folders.length
            ? state.folders
            : await getFolders(owner, false);
          if (state !== stores.get(owner)) return;
          const box = list[0].id;
          const loading = state.requests.get(pageKey(box, 0));
          if (target && loading) {
            await loading.catch(() => {});
            if (archiveOpen || state !== stores.get(owner)) return;
          }
          const previous = state.pages.get(pageKey(box, 0));
          const result = await getPage(owner, box, 0, undefined, true);
          if (archiveOpen || state !== stores.get(owner)) return;
          const incoming = unpack(result);
          if (previous && list[0].count != null) {
            const unread = (arr) => arr.filter((m) => !m.read).length;
            list[0].count = Math.max(
              0,
              list[0].count +
                unread(incoming) -
                unread(unpack(previous.result)),
            );
          }
          if (
            email !== combined &&
            (email !== owner || folder !== box || page !== 0)
          )
            return;
          const scroll = $("#rows").scrollTop;
          const updated = incoming.map((m) => {
            const item = email === combined ? { ...m, source: owner, box } : m;
            if (
              selected &&
              ownerOf(selected) === owner &&
              (selected.box ?? folder) === box &&
              selected.id === m.id &&
              selected.valid === m.valid
            )
              return Object.assign(selected, item);
            return item;
          });
          if (email === combined) {
            rows = rows
              .filter((m) => m.source !== owner)
              .concat(updated)
              .sort((a, b) => new Date(b.date) - new Date(a.date));
            render();
          } else {
            tokens[1] = result.next;
            $("#next").disabled = result.rows
              ? !result.next
              : updated.length < 50;
            rows = updated;
            render();
          }
          $("#rows").scrollTop = scroll;
          sidebar();
        } finally {
          runningChecks.delete(owner);
          if (requestedAgain.delete(owner)) pollInboxes(owner);
        }
      }),
  );
}
window.onDesktopEvent((action, owner) => {
  if(action==="sync"){showStatus(owner);return}
  if (action === "liveStatus") {
    liveStatus = owner;
    displayLiveStatus();
    return;
  }
  if (action === "delivery" && prefs.realtime)
    return pollInboxes(owner.owner, owner.uidNext);
  if (action === "poll") return pollInboxes();
  if (action === "open" && !$("dialog[open]") && synced().length) {
    $("#search").value = "";
    openBox(stores.has(owner) ? owner : combined).then(() => {
      render();
      $("#rows").scrollTop = 0;
    });
  }
});
configureAlerts();
