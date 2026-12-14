const { ImapFlow } = require("imapflow"),
  { simpleParser } = require("mailparser"),
  mailer = require("nodemailer");
const crypto = require("node:crypto"),
  http = require("node:http");
const endpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/";
const scope = "offline_access User.Read Mail.ReadWrite Mail.Send";
const esc = encodeURIComponent;
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
async function token(params, secret) {
  const url = secret
    ? "https://oauth2.googleapis.com/token"
    : endpoint + "token";
  const res = await fetch(url, {
    method: "POST",
    body: new URLSearchParams(
      secret ? { ...params, client_secret: secret } : { ...params, scope },
    ),
    signal: AbortSignal.timeout(30000),
  });
  const t = await res.json();
  check(
    res.ok,
    t.error_description?.split("\n")[0] || "账户授权失败，请重新添加账户",
  );
  return {
    access: t.access_token,
    pass: t.refresh_token || params.refresh_token,
    until: Date.now() + t.expires_in * 1000 - 90000,
  };
}
async function oauth(client_id, open, secret, signal) {
  const origin = secret ? "http://127.0.0.1:" : "http://localhost:";
  check(
    secret
      ? /^[\w.-]+\.apps\.googleusercontent\.com$/.test(client_id)
      : /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(client_id),
    "请输入有效的应用程序 ID",
  );
  const random = () => crypto.randomBytes(32).toString("base64url");
  const state = random(),
    code_verifier = random();
  const server = http.createServer();
  const code = await new Promise((resolve, reject) => {
    const abort = () => finish(Error("已取消登录"));
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => finish(Error("等待登录超时")), 180000);
    function finish(err, c) {
      signal?.removeEventListener("abort", abort);
      clearTimeout(timer);
      server.close();
      err ? reject(err) : resolve(c);
    }
    server.once("error", finish);
    server.on("request", (req, res) => {
      const u = new URL(req.url, "http://localhost");
      if (u.pathname !== "/" || u.searchParams.get("state") !== state) {
        res.writeHead(400);
        return res.end();
      }
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("请返回 云笺 查看登录结果。");
      const c = u.searchParams.get("code");
      finish(c ? null : Error("未完成账户授权"), {
        code: c,
        redirect_uri: origin + server.address().port,
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const redirect_uri = origin + server.address().port;
      open(
        (secret
          ? "https://accounts.google.com/o/oauth2/v2/auth?"
          : endpoint + "authorize?") +
          new URLSearchParams({
            client_id,
            state,
            redirect_uri,
            scope: secret
              ? "https://www.googleapis.com/auth/gmail.modify"
              : scope,
            response_type: "code",
            ...(secret
              ? { access_type: "offline", prompt: "consent" }
              : { prompt: "select_account" }),
            code_challenge_method: "S256",
            code_challenge: crypto
              .createHash("sha256")
              .update(code_verifier)
              .digest("base64url"),
          }),
      ).catch(finish);
    });
  });
  const a = {
    client_id,
    ...(await token(
      { ...code, client_id, code_verifier, grant_type: "authorization_code" },
      secret,
    )),
  };
  if (secret) {
    a.secret = secret;
    a.email = (await require("./gmail").api(a, "profile")).emailAddress;
    check(a.email && a.pass, "未取得 Google 离线授权");
    return a;
  }
  return identify(a);
}
async function identify(a) {
  const me = await graph(a, "?$select=mail,userPrincipalName");
  a.email = me.mail || me.userPrincipalName;
  check(a.email && a.pass, "无法获取邮箱或离线授权");
  await graph(a, "/mailFolders/inbox?$select=id");
  return a;
}
async function graph(a, path, method = "GET", body) {
  const r = await fetch("https://graph.microsoft.com/v1.0/me" + path, {
    method,
    headers: {
      Authorization: "Bearer " + a.access,
      "Content-Type": "application/json",
      Prefer: 'outlook.body-content-type="html"',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const s = await r.text();
  if (!r.ok)
    throw Error(JSON.parse(s).error?.message || "Microsoft Graph " + r.status);
  return s ? JSON.parse(s) : {};
}
async function ms(a, op, p, save) {
  if (Date.now() >= a.until) {
    Object.assign(
      a,
      await token(
        {
          grant_type: "refresh_token",
          client_id: a.client_id,
          refresh_token: a.pass,
        },
        a.secret,
      ),
    );
    save();
  }
  if (a.secret) return require("./gmail").gmail(a, op, p);
  const message = "/messages/" + esc(p.id);
  if (op === "createFolder") {
    const f = await graph(
      a,
      p.parent
        ? "/mailFolders/" + esc(p.parent) + "/childFolders"
        : "/mailFolders",
      "POST",
      { displayName: p.name },
    );
    return f.id;
  }
  if (op === "readAll") {
    const base =
      "/mailFolders/" +
      esc(p.folder) +
      "/messages?$filter=isRead%20eq%20false&$select=id&$top=100";
    let next = base;
    const ids = new Set();
    while (next) {
      const page = await graph(a, next);
      for (const m of page.value) ids.add(m.id);
      next = page["@odata.nextLink"]?.split("/v1.0/me")[1];
    }
    for (const id of ids)
      await graph(a, "/messages/" + esc(id), "PATCH", { isRead: true });
    return ids.size;
  }
  if (op === "folders") {
    const result = [];
    async function collect(path, prefix) {
      let next = path + "?$top=100";
      while (next) {
        const page = await graph(a, next);
        for (const f of page.value) {
          const name = prefix + f.displayName;
          result.push({ name, id: f.id, count: f.unreadItemCount });
          if (f.childFolderCount)
            await collect(
              "/mailFolders/" + esc(f.id) + "/childFolders",
              name + " / ",
            );
        }
        next = page["@odata.nextLink"]?.split("/v1.0/me")[1];
      }
    }
    const inbox = await graph(a, "/mailFolders/inbox?$select=id");
    await collect("/mailFolders", "");
    return result.sort(
      (x, y) => Number(y.id === inbox.id) - Number(x.id === inbox.id),
    );
  }
  if (op === "list") {
    const data = await graph(
      a,
      "/mailFolders/" +
        esc(p.folder) +
        "/messages?$select=id,subject,from,toRecipients,receivedDateTime,isRead,hasAttachments&$orderby=receivedDateTime%20desc&$top=50&$skip=" +
        p.offset,
    );
    return data.value.map((m) => ({
      id: m.id,
      subject: m.subject,
      name: m.from?.emailAddress.name,
      address: m.from?.emailAddress.address,
      recipients: (m.toRecipients || [])
        .map((x) => x.emailAddress?.address)
        .filter(Boolean),
      date: m.receivedDateTime,
      read: m.isRead,
    }));
  }
  if (op === "raw") {
    const res = await fetch(
      "https://graph.microsoft.com/v1.0/me" + message + "/$value",
      {
        headers: { Authorization: "Bearer " + a.access },
        signal: AbortSignal.timeout(45000),
      },
    );
    check(res.ok, "无法获取原始邮件");
    return Buffer.from(await res.arrayBuffer());
  }
  if (op === "move")
    return graph(a, message + "/move", "POST", { destinationId: p.target });
  if (op === "read") {
    const m = await graph(
      a,
      message +
        "?$select=body,toRecipients,ccRecipients,replyTo,hasAttachments",
    );
    const needsInline = /\bcid:/i.test(m.body.content || "");
    const attachments =
      m.hasAttachments || needsInline
        ? (
            await graph(
              a,
              message + "/attachments?$select=id,name,size,isInline&$top=100",
            )
          ).value
        : [];
    const files = attachments.filter((f) => !f.isInline);
    const embedded = [];
    let remaining = 8 * 1024 * 1024;
    if (needsInline) {
      for (const f of attachments.filter((x) => x.isInline).slice(0, 20)) {
        if (!(f.size > 0 && f.size <= remaining)) continue;
        remaining -= f.size;
        try {
          const data = await graph(a, message + "/attachments/" + esc(f.id));
          if (data.contentId && data.contentBytes)
            embedded.push({
              cid: data.contentId,
              contentType: data.contentType,
              content: Buffer.from(data.contentBytes, "base64"),
            });
        } catch {
          // Keep the message readable when an inline image is unavailable.
        }
      }
    }
    return {
      ...require("./reading").format(
        m.body.contentType?.toLowerCase() === "html" ? "" : m.body.content,
        m.body.contentType?.toLowerCase() === "html" ? m.body.content : "",
        embedded,
      ),
      reply: m.replyTo?.[0]?.emailAddress?.address,
      cc: m.ccRecipients?.map((x) => x.emailAddress.address).join(", "),
      recipients: [...m.toRecipients, ...(m.ccRecipients || [])].map(
        (x) => x.emailAddress.address,
      ),
      to: m.toRecipients.map((t) => t.emailAddress.address).join(", "),
      files,
    };
  }
  if (op === "download") {
    const file = await graph(a, message + "/attachments/" + esc(p.file));
    check(file.contentBytes != null, "暂不支持此附件类型");
    return Buffer.from(file.contentBytes, "base64");
  }
  if (op === "flag") return graph(a, message, "PATCH", { isRead: p.read });
  if (op === "send")
    return graph(a, "/sendMail", "POST", {
      message: {
        subject: p.subject,
        body: { contentType: "Text", content: p.text },
        toRecipients: p.to.map((address) => ({ emailAddress: { address } })),
        attachments: p.files.map((f) => ({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: f.filename,
          contentBytes: f.content.toString("base64"),
        })),
      },
    });
}
function smtp(a) {
  return mailer.createTransport({
    host: a.smtp,
    port: a.sp,
    secure: a.sp === 465,
    requireTLS: true,
    auth: { user: a.user, pass: a.pass },
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 15000,
    socketTimeout: 45000,
  });
}
function verificationError(a, stage, err) {
  const sending = stage === "smtp";
  const server = sending ? a.smtp : a.imap;
  const service = sending
    ? "SMTP 发信"
    : stage === "inbox"
      ? "IMAP 打开收件箱"
      : "IMAP 收信";
  const prefix = sending
    ? "收件箱已验证。"
    : stage === "inbox"
      ? "IMAP 登录成功。"
      : "";
  const code = [
    err.serverResponseCode,
    err.responseCode,
    err.code,
    err.responseStatus,
  ].find((value) =>
    /^(?:[45]\d\d|AUTHENTICATIONFAILED|AUTHORIZATIONFAILED|PRIVACYREQUIRED|NOPERM|UNAVAILABLE|NO|BAD|EAUTH|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ESOCKET|ETLS|CERT_HAS_EXPIRED|ERR_TLS_CERT_ALTNAME_INVALID)$/i.test(
      String(value),
    ),
  );
  const why = [err.responseText, err.response, err.message].join(" ");
  const work = /^(?:imap|smtp)\.exmail\.qq\.com$/i.test(server);
  const auth =
    err.authenticationFailed ||
    err.code === "EAUTH" ||
    err.responseCode === 535;
  let hint;
  if (/too many|rate limit|频繁|次数过多/i.test(why))
    hint = "服务端限制了登录频率，请稍后重试。";
  else if (
    /not enabled|disabled|not open|未开启|未开通|禁止使用|no permission/i.test(
      why,
    )
  )
    hint = "服务端提示访问受限，请检查协议开关及企业客户端权限。";
  else if (/certificate|TLS|SSL/i.test(why))
    hint = "加密连接失败，请核对服务器、端口和本机时间。";
  else if (auth)
    hint = "服务器拒绝了登录。请核对完整邮箱地址、客户端专用密码及协议权限。";
  else if (stage === "inbox") hint = "请检查收件箱访问权限。";
  else hint = "请检查网络和服务器设置，稍后重试。";
  if (work && (auth || stage === "inbox" || hint.includes("访问受限")))
    hint +=
      " 在企业邮箱网页端打开「设置 → 收发信设置 → 开启服务」，确认 IMAP/SMTP 已开启。若不可选，请管理员检查「客户端访问权限」。";
  return new Error(
    prefix +
      service +
      "验证失败（" +
      server +
      ":" +
      (sending ? a.sp : a.ip) +
      (code ? " · " + code : "") +
      "）。" +
      hint,
  );
}
function imapClient(a, options = {}) {
  return new ImapFlow({
    host: a.imap,
    port: a.ip,
    secure: a.ip !== 143,
    doSTARTTLS: a.ip === 143 ? true : undefined,
    auth: { user: a.user, pass: a.pass },
    logger: false,
    connectionTimeout: 15000,
    socketTimeout: 45000,
    clientInfo: { name: "Yunjian", version: "1.0" },
    ...options,
  });
}
async function imap(a, op, p) {
  if (op === "send") {
    const result = await smtp(a).sendMail({
      from: a.email,
      to: p.to,
      subject: p.subject,
      text: p.text,
      attachments: p.files,
    });
    return result.rejected.length
      ? "部分地址被拒绝 " + result.rejected.join(", ")
      : "";
  }
  const c = imapClient(a);
  c.on("error", () => {});
  let stage = "imap";
  try {
    await c.connect();
    if (op === "verify") {
      stage = "inbox";
      await c.mailboxOpen("INBOX", { readOnly: true });
      stage = "smtp";
      await smtp(a).verify();
      return;
    }
    if (op === "folders") {
      const names = {
        "\\Inbox": "收件箱",
        "\\Sent": "已发送",
        "\\Trash": "已删除",
        "\\Drafts": "草稿箱",
        "\\Junk": "垃圾邮件",
        "\\Archive": "归档",
      };
      return (await c.list({ statusQuery: { unseen: true } }))
        .filter((f) => !f.flags.has("\\Noselect"))
        .map((f) => ({
          id: f.path,
          role: f.specialUse,
          name: f.path === "INBOX" ? "收件箱" : names[f.specialUse] || f.path,
          count: f.status?.unseen,
        }))
        .sort((x, y) => Number(y.id === "INBOX") - Number(x.id === "INBOX"));
    }
    if (op === "createFolder") {
      const entries = await c.list();
      const parent = entries.find((f) => f.path === p.parent);
      check(!p.parent || parent?.delimiter, "该文件夹不支持子文件夹");
      const delimiter = parent?.delimiter || entries[0]?.delimiter;
      check(
        !delimiter || !p.name.includes(delimiter),
        "名称不能包含 " + delimiter,
      );
      const target = parent ? parent.path + delimiter + p.name : p.name;
      await c.mailboxCreate(target);
      return target;
    }
    const box = await c.mailboxOpen(p.folder, {
      readOnly: !["flag", "move", "readAll"].includes(op),
    });
    if (op === "readAll") {
      const ids = await c.search({ seen: false }, { uid: true });
      check(Array.isArray(ids), "无法查询未读邮件");
      for (let i = 0; i < ids.length; i += 500)
        check(
          await c.messageFlagsAdd(ids.slice(i, i + 500), ["\\Seen"], {
            uid: true,
          }),
          "部分邮件未标记成功",
        );
      return ids.length;
    }
    if (op === "list") {
      const end = box.exists - p.offset;
      if (end < 1) return [];
      const rows = await c.fetchAll(Math.max(1, end - 49) + ":" + end, {
        uid: true,
        envelope: true,
        flags: true,
        internalDate: true,
      });
      return rows.reverse().map((m) => ({
        id: m.uid,
        valid: String(box.uidValidity),
        subject: m.envelope?.subject,
        name: m.envelope?.from?.[0]?.name,
        address: m.envelope?.from?.[0]?.address,
        recipients: (m.envelope?.to || [])
          .map((x) => x.address)
          .filter(Boolean),
        date: m.internalDate,
        read: m.flags.has("\\Seen"),
      }));
    }
    check(String(box.uidValidity) === p.valid, "文件夹已变化，请刷新");
    if (op === "move") {
      check(p.target && p.target !== p.folder, "请选择其他文件夹");
      check(await c.messageMove(p.id, p.target, { uid: true }), "移动邮件失败");
      return true;
    }
    if (op === "flag")
      return await c[p.read ? "messageFlagsAdd" : "messageFlagsRemove"](
        p.id,
        ["\\Seen"],
        { uid: true },
      )
        .then(Boolean)
        .then((v) => {
          check(v, "操作失败");
        });
    const meta = await c.fetchOne(p.id, { size: true }, { uid: true });
    check(meta && meta.size <= 40000000, "邮件不存在或超过 40 MB");
    if (op === "raw")
      return (await c.fetchOne(p.id, { source: true }, { uid: true })).source;
    const m = await simpleParser(
      (await c.fetchOne(p.id, { source: true }, { uid: true })).source,
      { skipImageLinks: true, skipTextToHtml: true },
    );
    if (op === "download") return m.attachments[p.file].content;
    return {
      ...require("./reading").parsed(m),
      files: m.attachments.map((f, id) => ({
        name: f.filename || "附件",
        id,
        size: f.size,
      })),
    };
  } catch (err) {
    if (op === "verify" || err.authenticationFailed)
      throw verificationError(a, stage, err);
    throw err;
  } finally {
    c.close();
  }
}
module.exports = {
  imapClient,
  identify,
  endpoint,
  scope,
  oauth,
  imap,
  ms,
  check,
  verificationError,
};
