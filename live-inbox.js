const { imapClient } = require("./mail");

function liveInbox(onChange, onStatus, create = imapClient) {
  const watches = new Map();
  function status() {
    const result = { live: 0, connecting: 0, poll: 0, retry: 0 };
    for (const w of watches.values()) result[w.mode]++;
    return result;
  }
  function set(w, mode) {
    w.mode = mode;
    onStatus(status());
  }
  function stop(w) {
    clearTimeout(w.retry);
    clearTimeout(w.burst);
    const client = w.client;
    w.client = null;
    client?.close();
  }
  async function connect(w) {
    const client = (w.client = create(w.account, {
      disableAutoIdle: true,
      maxIdleTime: 240000,
      socketTimeout: 330000,
    }));
    const active = () => w.client === client;
    const fail = (error) => {
      if (!active()) return;
      stop(w);
      set(w, "retry");
      const delay = error?.authenticationFailed
        ? 900000
        : Math.min(300000, 5000 * 2 ** Math.min(w.failures++, 6));
      w.retry = setTimeout(() => connect(w), delay);
    };
    client.on("error", fail);
    client.once("close", fail);
    try {
      set(w, "connecting");
      await client.connect();
      if (!active()) return client.close();
      if (!client.capabilities.has("IDLE")) {
        stop(w);
        set(w, "poll");
        return;
      }
      const inbox = await client.mailboxOpen("INBOX", { readOnly: true });
      if (!active()) return;
      client.on("exists", ({ count, prevCount }) => {
        if (!active() || count <= prevCount) return;
        clearTimeout(w.burst);
        w.burst = setTimeout(() => {
          if (active()) onChange(w.account.email);
        }, 150);
      });
      w.failures = 0;
      const idle = client.idle();
      set(w, "live");
      // Reconcile any delivery between the initial list request and SELECT, including reconnects.
      onChange(w.account.email, Number(inbox.uidNext));
      await idle;
      fail();
    } catch (error) {
      fail(error);
    }
  }
  function sync(accounts) {
    const keep = new Set(accounts);
    for (const [email, w] of watches)
      if (!keep.has(w.account)) {
        watches.delete(email);
        stop(w);
      }
    for (const account of accounts) {
      if (account.kind || watches.has(account.email)) continue;
      const w = { account, mode: "poll", failures: 0 };
      watches.set(account.email, w);
      if (account.imap && !account.client_id) connect(w);
    }
    onStatus(status());
  }
  function resume() {
    for (const w of watches.values())
      if (w.mode !== "poll") {
        stop(w);
        connect(w);
      }
  }
  return { sync, resume, status };
}
module.exports = { liveInbox };
