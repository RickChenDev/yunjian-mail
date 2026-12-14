const sanitize = require("sanitize-html");
const { convert } = require("html-to-text");
const { LinkifyIt } = require("linkify-it");
const linkify = new LinkifyIt();
const escape = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
function safeURL(url) {
  try {
    if (
      typeof url !== "string" ||
      url.length > 12000 ||
      /[\u0000-\u001f\u007f\\]/.test(url)
    )
      return "";
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
      return "";
    return u.href;
  } catch {
    return "";
  }
}
function linkText(text) {
  let pos = 0,
    out = "";
  for (const match of linkify.match(text) || []) {
    const url = match.schema === "mailto:" ? match.url : safeURL(match.url);
    if (!url) continue;
    out +=
      escape(text.slice(pos, match.index)) +
      '<a href="' +
      escape(url) +
      '">' +
      escape(match.raw) +
      "</a>";
    pos = match.lastIndex;
  }
  return out + escape(text.slice(pos));
}
function format(text, html, attachments = []) {
  text = text || "";
  if (!html || typeof html !== "string" || html.length > 2500000)
    return { text, html: "<pre>" + linkText(text) + "</pre>" };
  let anchor = 0,
    imageBudget = 8 * 1024 * 1024;
  const embedded = new Map();
  for (const file of attachments) {
    const id = String(file.cid || file.contentId || "").replace(/^<|>$/g, "");
    if (
      id &&
      /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.contentType) &&
      Buffer.isBuffer(file.content) &&
      file.content.length <= imageBudget
    ) {
      embedded.set(
        id,
        "data:" +
          file.contentType +
          ";base64," +
          file.content.toString("base64"),
      );
      imageBudget -= file.content.length;
    }
  }
  let renderedBytes = 0;
  const clean = sanitize(html, {
    allowVulnerableTags: true,
    parseStyleAttributes: false,
    allowedTags:
      "body style a div span p b strong i em u del h1 h2 h3 h4 h5 h6 table thead tbody tfoot tr th td col colgroup caption hr br ol ul li pre blockquote code small sub sup center img font section header footer main article aside address figure figcaption dl dt dd s strike ins tt big wbr nobr bdi bdo".split(
        " ",
      ),
    allowedAttributes: {
      "*": [
        "class",
        "id",
        "style",
        "lang",
        "dir",
        "align",
        "valign",
        "width",
        "height",
        "bgcolor",
        "border",
        "title",
        "color",
        "nowrap",
      ],
      style: ["media", "type"],
      img: ["src", "alt", "hspace", "vspace"],
      font: ["face", "size"],
      table: ["cellpadding", "cellspacing", "bordercolor", "rules", "frame"],
      col: ["span"],
      a: ["href"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { img: ["data"] },
    allowProtocolRelative: false,
    nonTextTags: [
      "style",
      "script",
      "textarea",
      "option",
      "noscript",
      "iframe",
      "svg",
      "math",
      "title",
      "template",
    ],
    onOpenTag(tag) {
      if (tag === "a") anchor++;
    },
    onCloseTag(tag) {
      if (tag === "a") anchor = Math.max(0, anchor - 1);
    },
    transformTags: {
      img: (tag, attrs) => {
        let src = attrs.src || "";
        if (/^cid:/i.test(src)) src = embedded.get(src.slice(4)) || "";
        if (
          !/^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,[a-z\d+/=\s]+$/i.test(
            src,
          ) ||
          (renderedBytes += src.length) > 12 * 1024 * 1024
        ) {
          return { tagName: "span", attribs: {}, text: attrs.alt || "" };
        }
        return { tagName: "img", attribs: { ...attrs, src } };
      },
      a: (tag, a) => ({
        tagName: "a",
        attribs: { href: /^mailto:/i.test(a.href) ? a.href : safeURL(a.href) },
      }),
    },
    textFilter(value) {
      return anchor
        ? value
        : linkText(
            value
              .replaceAll("&lt;", "<")
              .replaceAll("&gt;", ">")
              .replaceAll("&amp;", "&"),
          );
    },
  });
  const readable = convert(clean, {
    wordwrap: false,
    selectors: [{ selector: "a", options: { ignoreHref: true } }],
  });
  if (!readable.trim() && !clean.includes("<img")) return format(text);
  return { text: text || readable, html: clean, rich: true };
}
function parsed(m) {
  const list = (x) =>
    (Array.isArray(x) ? x : [x])
      .flatMap((v) => v?.value || [])
      .map((t) => t.address)
      .filter(Boolean);
  return {
    ...format(m.text, m.html, m.attachments),
    to: m.to?.text,
    recipients: [...list(m.to), ...list(m.cc)],
    reply: list(m.replyTo)[0],
    cc: m.cc?.text,
  };
}
module.exports = { safeURL, linkText, format, parsed, escape };
