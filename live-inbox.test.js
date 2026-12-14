const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { liveInbox } = require("./live-inbox");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
test("IDLE read-only subscriptions coalesce delivery bursts, reconnect and stop", async () => {
  const connections = [],
    events = [],
    statuses = [];
  const live = liveInbox(
    (...v) => events.push(v),
    (s) => statuses.push(s),
    (a, options) => {
      assert.equal(options.disableAutoIdle, true);
      const c = Object.assign(new EventEmitter(), {
        capabilities: new Set(["IDLE"]),
        connect: async () => {},
        mailboxOpen: async (name, options) => {
          assert.equal(name, "INBOX");
          assert.equal(options.readOnly, true);
          return { uidNext: 9 };
        },
        idle() {
          return new Promise((resolve) => {
            this.done = resolve;
          });
        },
        close() {
          this.closed = true;
          this.done?.();
          this.emit("close");
        },
      });
      connections.push(c);
      return c;
    },
  );
  const a = { imap: "example.test", email: "a@example.test" };
  live.sync([a, { client_id: "oauth", email: "other@example.test" }]);
  await wait(1);
  assert.equal(live.status().live, 1);
  assert.equal(live.status().poll, 1);
  assert.deepEqual(events, [[a.email, 9]]);
  const c = connections[0];
  c.emit("exists", { prevCount: 3, count: 2 });
  c.emit("exists", { prevCount: 2, count: 3 });
  c.emit("exists", { prevCount: 3, count: 4 });
  await wait(190);
  assert.deepEqual(events, [[a.email, 9], [a.email]]);
  c.emit("error", new Error("offline"));
  assert.equal(live.status().retry, 1);
  live.resume();
  await wait(5);
  assert.equal(live.status().live, 1);
  assert.equal(connections.length, 2);
  live.sync([a]);
  assert.equal(connections.length, 2);
  live.sync([]);
  assert.ok(connections[1].closed);
  assert.equal(live.status().live, 0);
});
test("server without IDLE releases socket and falls back to polling", async () => {
  let closed = false;
  const watch = liveInbox(
    () => assert.fail(),
    () => {},
    () =>
      Object.assign(new EventEmitter(), {
        capabilities: new Set(),
        connect: async () => {},
        close() {
          closed = true;
        },
      }),
  );
  watch.sync([{ email: "test", imap: "example.test" }]);
  await wait(5);
  assert.ok(closed);
  assert.equal(watch.status().poll, 1);
  watch.sync([]);
});
