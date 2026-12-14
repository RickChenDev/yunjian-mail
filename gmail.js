const { simpleParser } = require("mailparser");
const mailer = require("nodemailer");
const enc = encodeURIComponent;
async function api(a, path, body) {
  const r = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/" + path,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + a.access,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    },
  );
  if (r.status === 204) return;
  const v = await r.json();
  if (!r.ok) throw Error(v.error.message);
  return v;
}
const labels = {
  INBOX: "收件箱",
  SENT: "已发送",
  DRAFT: "草稿箱",
  STARRED: "星标邮件",
  SPAM: "垃圾邮件",
  TRASH: "已删除",
};
async function gmail(a, op, p) {
  const path = "messages/" + enc(p.id);
  if (op === "createFolder") {
    const parent = p.parent ? await api(a, "labels/" + enc(p.parent)) : null;
    if (parent?.type === "system")
      throw Error("Gmail 系统标签下无法新建，请右键账号创建");
    return (
      await api(a, "labels", {
        name: parent ? parent.name + "/" + p.name : p.name,
      })
    ).id;
  }
  if (op === "readAll") {
    const ids = [];
    let token;
    do {
      const args = new URLSearchParams({
        labelIds: p.folder,
        maxResults: 500,
        includeSpamTrash: true,
        q: "is:unread",
      });
      if (token) args.set("pageToken", token);
      const page = await api(a, "messages?" + args);
      ids.push(...(page.messages || []).map((m) => m.id));
      token = page.nextPageToken;
    } while (token);
    for (let i = 0; i < ids.length; i += 1000)
      await api(a, "messages/batchModify", {
        ids: ids.slice(i, i + 1000),
        removeLabelIds: ["UNREAD"],
      });
    return ids.length;
  }
  if (op === "folders") {
    const list = (await api(a, "labels")).labels.filter(
      (x) => labels[x.id] || x.type === "user",
    );
    return list
      .map((x) => ({ id: x.id, name: labels[x.id] || x.name }))
      .sort((x, y) => Number(y.id === "INBOX") - Number(x.id === "INBOX"));
  }
  if (op === "list") {
    const args = new URLSearchParams({
      labelIds: p.folder,
      maxResults: 50,
      includeSpamTrash: true,
    });
    if (p.token) args.set("pageToken", p.token);
    const page = await api(a, "messages?" + args);
    const rows = [];
    for (let i = 0; i < (page.messages || []).length; i += 5) {
      rows.push(
        ...(await Promise.all(
          page.messages.slice(i, i + 5).map(async (item) => {
            const m = await api(
              a,
              "messages/" +
                enc(item.id) +
                "?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To",
            );
            const header = (k) =>
              m.payload.headers.find((h) => h.name.toLowerCase() === k)
                ?.value || "";
            const from = header("from").match(/^(.*?)\s*<([^>]+)>$/);
            return {
              id: m.id,
              name: from?.[1],
              address: from?.[2] || header("from"),
              recipients: header("to").match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || [],
              subject: header("subject"),
              date: new Date(+m.internalDate),
              read: !m.labelIds.includes("UNREAD"),
            };
          }),
        )),
      );
    }
    return { rows, next: page.nextPageToken };
  }
  if (op === "move") {
    if (p.target === "TRASH") return api(a, path + "/trash", {});
    if (p.folder === "TRASH") await api(a, path + "/untrash", {});
    const removeLabelIds = ["SENT", "DRAFT", "TRASH"].includes(p.folder)
      ? []
      : [p.folder];
    return api(a, path + "/modify", {
      addLabelIds: [p.target],
      removeLabelIds,
    });
  }
  if (op === "flag") {
    await api(a, path + "/modify", {
      [p.read ? "removeLabelIds" : "addLabelIds"]: ["UNREAD"],
    });
    return;
  }
  if (op === "send") {
    const raw = (
      await mailer
        .createTransport({
          streamTransport: true,
          buffer: true,
          newline: "windows",
        })
        .sendMail({
          from: a.email,
          to: p.to,
          subject: p.subject,
          text: p.text,
          attachments: p.files,
        })
    ).message.toString("base64url");
    await api(a, "messages/send", { raw });
    return;
  }
  const msg = await api(a, path + "?format=raw");
  if (op === "raw") return Buffer.from(msg.raw, "base64url");
  const m = await simpleParser(Buffer.from(msg.raw, "base64url"), {
    skipImageLinks: true,
    skipTextToHtml: true,
  });
  if (op === "download") return m.attachments[p.file].content;
  return {
    ...require("./reading").parsed(m),
    files: m.attachments.map((f, id) => ({
      name: f.filename || "附件",
      id,
      size: f.size,
    })),
  };
}
module.exports = { api, gmail };
