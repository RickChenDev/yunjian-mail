const test = require("node:test"),
  assert = require("node:assert/strict");
const { ms, oauth } = require("./mail");
const original = global.fetch;
const fake = (fn) => {
  global.fetch = async (url, opt) =>
    new Response(JSON.stringify(await fn(url, opt)));
};
test.afterEach(() => (global.fetch = original));
const a = { email: "demo@example.com", until: Infinity, access: "demo" };
const p = {
  to: ["recipient@example.com"],
  subject: "你好",
  text: "测试",
  files: [],
};
for (const secret of [undefined, "demo"])
  test("OAuth loopback " + (secret ? "Google" : "Microsoft"), async () => {
    let challenge;
    fake((u, o) => {
      if (u.endsWith("/token")) {
        const verifier = o.body.get("code_verifier");
        assert.equal(
          require("crypto")
            .createHash("sha256")
            .update(verifier)
            .digest("base64url"),
          challenge,
        );
        return {
          access_token: "demo",
          refresh_token: "refresh",
          expires_in: 3600,
        };
      }
      return { emailAddress: a.email, mail: a.email };
    });
    const result = await oauth(
      secret
        ? "demo.apps.googleusercontent.com"
        : "00000000-0000-0000-0000-000000000000",
      async (link) => {
        const q = new URL(link).searchParams;
        challenge = q.get("code_challenge");
        const url = q.get("redirect_uri").replace("localhost", "127.0.0.1");
        assert.equal((await original(url + "/?state=wrong")).status, 400);
        await original(url + "/?code=test&state=" + q.get("state"));
      },
      secret,
    );
    assert.equal(result.email, a.email);
  });
test("Graph inbox", async () => {
  fake(() => ({ value: [{ id: "1", subject: "test", isRead: true }] }));
  assert.equal(
    (await ms(a, "list", { folder: "inbox", offset: 0 }))[0].subject,
    "test",
  );
});
test("Graph outgoing", async () => {
  fake((u, o) => {
    assert.ok(u.endsWith("/sendMail"));
    assert.equal(
      JSON.parse(o.body).message.toRecipients[0].emailAddress.address,
      p.to[0],
    );
    return {};
  });
  await ms(a, "send", p);
});
test("Gmail raw MIME send", async () => {
  fake(async (u, o) => {
    assert.ok(u.endsWith("/messages/send"));
    const m = await require("mailparser").simpleParser(
      Buffer.from(JSON.parse(o.body).raw, "base64url"),
    );
    assert.equal(m.subject, p.subject);
    return {};
  });
  await ms({ ...a, secret: "test" }, "send", p);
});
test("Gmail read message", async () => {
  fake(() => ({
    raw: Buffer.from("Subject: Hello\r\n\r\nHello").toString("base64url"),
  }));
  assert.equal(
    (await ms({ ...a, secret: "demo" }, "read", { id: "1" })).text,
    "Hello",
  );
});
test("refresh token rotation", async () => {
  fake((u) =>
    u.endsWith("/token")
      ? { access_token: "next", refresh_token: "new", expires_in: 3600 }
      : {},
  );
  let saved = false;
  const b = { ...a, until: 0 };
  await ms(b, "flag", { id: "m", read: true }, () => (saved = true));
  assert.equal(b.pass, "new");
  assert.ok(saved);
});

test("Microsoft device login, polling and mailbox discovery", async () => {
  let polls = 0;
  fake((u) => {
    if (u.endsWith("/devicecode"))
      return {
        verification_uri: "https://microsoft.com/devicelogin",
        user_code: "demo",
        device_code: "local",
        expires_in: 90,
        interval: 0.01,
      };
    if (u.endsWith("/token"))
      return ++polls === 1
        ? { error: "authorization_pending" }
        : { access_token: "a", refresh_token: "b", expires_in: 3600 };
    return { mail: "sample@example.com" };
  });
  const ticket = await require("./device").start(
    "00000000-0000-0000-0000-000000000000",
    new AbortController().signal,
  );
  assert.ok(ticket.image.startsWith("data:image/gif"));
  assert.equal((await ticket.poll()).email, "sample@example.com");
  assert.equal(polls, 2);
});
test("reject untrusted device login URL", async () => {
  fake(() => ({
    verification_uri: "https://example.org/",
    user_code: "demo",
    device_code: "demo",
  }));
  await assert.rejects(
    require("./device").start(
      "00000000-0000-0000-0000-000000000000",
      new AbortController().signal,
    ),
  );
});
test("text URLs, Chinese punctuation and email links", () => {
  const { linkText } = require("./reading");
  const html = linkText(
    "访问 https://example.org/a?x=1&y=2。请联系 team@example.org",
  );
  assert.match(html, /href="https:\/\/example.org\/a\?x=1&amp;y=2"/);
  assert.match(html, /href="mailto:team@example.org"/);
});
test("rich email keeps button targets without active content", () => {
  const { format, safeURL } = require("./reading");
  const { html } = format(
    "",
    '<script>bad()</script><img src="https://example.org/tracker"><a href="https://example.org/confirm" onclick="bad()">查看</a><a href="javascript:void(0)">unsafe</a>',
  );
  assert.ok(html.includes('href="https://example.org/confirm"'));
  assert.doesNotMatch(html, /javascript:|script|tracker|onclick/);
  for (const target of [
    "file:///C:/",
    "javascript:alert(1)",
    "https://user@example.com/",
    "data:text/html,abc",
  ])
    assert.equal(safeURL(target), "");
});
test("move to trash via Graph", async () => {
  fake((u, o) => {
    assert.ok(u.endsWith("/messages/123/move"));
    assert.equal(JSON.parse(o.body).destinationId, "bin");
    return {};
  });
  await ms(a, "move", { id: "123", target: "bin" });
});
test("Gmail moves messages to trash without permanent deletion", async () => {
  fake((u, o) => {
    assert.ok(u.endsWith("/messages/123/trash"));
    assert.equal(o.method, "POST");
    return {};
  });
  await ms({ ...a, secret: "demo" }, "move", { id: "123", target: "TRASH" });
});
test("Exmail distinguishes IMAP, mailbox and SMTP and omits credentials", () => {
  const { verificationError } = require("./mail");
  const a = {
    imap: "imap.exmail.qq.com",
    smtp: "smtp.exmail.qq.com",
    ip: 993,
    sp: 465,
  };
  const e = {
    authenticationFailed: true,
    responseText: "secret-test-value",
    serverResponseCode: "AUTHENTICATIONFAILED",
  };
  const first = verificationError(a, "imap", e).message;
  assert.match(first, /IMAP 收信验证失败.*AUTHENTICATIONFAILED.*收发信设置/);
  assert.doesNotMatch(first, /secret-test-value/);
  assert.match(
    verificationError(a, "inbox", e).message,
    /登录成功.*打开收件箱/,
  );
  assert.match(
    verificationError(a, "smtp", { code: "EAUTH", responseCode: 535 }).message,
    /收件箱已验证.*SMTP.*465.*535/,
  );
  assert.match(
    verificationError(a, "imap", { code: "ETIMEDOUT" }).message,
    /网络/,
  );
  assert.match(
    verificationError(a, "imap", {
      authenticationFailed: true,
      responseText: "IMAP disabled",
    }).message,
    /访问受限/,
  );
});
test("HTML styling, layout attributes and inline images survive sanitization", () => {
  const { parsed } = require("./reading");
  const m = parsed({
    html: '<head><style>.card {color:navy}</style></head><body><table width="700" class="card" cellspacing="0"><tr><td align="left" bgcolor="#eee" style="padding:24px;">Example<img src="cid:logo"></td></tr></table><img src="https://example.org/tracker"><script>bad()</script></body>',
    attachments: [
      {
        contentId: "<logo>",
        contentType: "image/png",
        content: Buffer.from("xyz"),
      },
    ],
  });
  assert.ok(m.rich);
  for (const part of [
    ".card {color:navy}",
    'width="700"',
    'class="card"',
    'bgcolor="#eee"',
    "padding:24px",
    "data:image/png;base64,eHl6",
  ])
    assert.ok(m.html.includes(part), part);
  assert.doesNotMatch(m.html, /tracker|script|bad\(\)/);
});
test("Outlook inline images with hasAttachments false", async () => {
  fake((url) =>
    url.endsWith("/attachments/1")
      ? { contentType: "image/png", contentId: "logo", contentBytes: "eHl6" }
      : url.includes("/attachments?")
        ? { value: [{ isInline: true, id: "1", size: 3 }] }
        : {
            body: {
              contentType: "html",
              content: '<p>Hello</p><img src="cid:logo">',
            },
            toRecipients: [],
            hasAttachments: false,
          },
  );
  const m = await ms(a, "read", { id: "test" });
  assert.match(m.html, /data:image\/png;base64,eHl6/);
  assert.deepEqual(m.files, []);
});
