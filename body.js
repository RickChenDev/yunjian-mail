function prepareLinks(root) {
  root.querySelectorAll("a[href]").forEach((a) => {
    a.title = a.getAttribute("href");
    if (!a.textContent.trim() && !a.querySelector("img"))
      a.textContent = a.title;
  });
}
function displayBody(root, content) {
  if (!content.rich) {
    root.innerHTML =
      content.html || "<pre>" + h(content.text || "无纯文本内容") + "</pre>";
    prepareLinks(root);
    return;
  }
  root.classList.add("originalBody");
  const frame = document.createElement("iframe");
  frame.title = "原邮件正文";
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.referrerPolicy = "no-referrer";
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!doc?.body || !frame.isConnected) return;
    prepareLinks(doc);
    for(const img of [...doc.images]){
      const unavailable=()=>{
        if(!img.isConnected)return;
        const alt=img.alt?.trim();
        if(!alt){img.remove();return;}
        const text=doc.createElement("span");
        text.textContent=alt;
        text.title="图片未加载";
        img.replaceWith(text);
      };
      if(img.complete && !img.naturalWidth)unavailable();
      else img.addEventListener("error",unavailable,{once:true});
    }
    if(typeof zoomMail==="function")doc.addEventListener("wheel",zoomMail,{passive:false});
    doc.addEventListener("click", openMessageLink, true);
    doc.addEventListener("auxclick", (e) => e.preventDefault(), true);
    const fit = () => {
      if (!frame.isConnected) return;
      const reader=frame.closest("article");
      const top=reader?.scrollTop;
      frame.style.height = "1px";
      doc.documentElement.style.zoom = "1";
      const width = frame.clientWidth;
      const natural = doc.documentElement.scrollWidth;
      if (width > 0 && natural > width + 2)
        doc.documentElement.style.zoom = String(
          Math.max(0.65, width / natural),
        );
      const zoom = Number(document.body.dataset.font || 100) / 100;
      doc.documentElement.style.zoom = String(
        Number(doc.documentElement.style.zoom) * zoom,
      );
      frame.style.height =
        Math.min(100000, Math.max(80, doc.documentElement.scrollHeight + 2)) +
        "px";
      if(reader && top)reader.scrollTop=top;
    };
    frame.refit = fit;
    fit();
    frame.contentWindow.addEventListener("resize", () => {
      if (frame.clientWidth !== frame.lastWidth) {
        frame.lastWidth = frame.clientWidth;
        fit();
      }
    });
  };
  frame.srcdoc =
    `<!doctype html><html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; connect-src 'none'">
    <meta name="referrer" content="no-referrer"><style>
    html{background:white;overflow-wrap:break-word;-webkit-print-color-adjust:exact}
    body{margin:0;font:14px/1.5 Arial,"Microsoft YaHei",sans-serif;display:flow-root}
    img{max-width:100%}a{cursor:pointer}pre{white-space:pre-wrap}
    </style></head>` +
    content.html +
    "</html>";
  root.replaceChildren(frame);
}
