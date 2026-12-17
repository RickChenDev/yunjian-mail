function attachmentSize(bytes) {
  if (bytes == null || !Number.isFinite(+bytes) || bytes < 0) return "大小未知";
  const unit = bytes >= 2 ** 30 ? 3 : bytes >= 2 ** 20 ? 2 : bytes >= 1024 ? 1 : 0;
  const value = bytes / 1024 ** unit;
  return Number(value.toFixed(unit && value < 10 ? 1 : 0)) + " " + ["B","KB","MB","GB"][unit];
}

function attachFiles(files, params,root=document.querySelector("#attachments")) {
  if (!root || !files?.length) return;
  const make = (parent, tag, label, cls) => {
    const el = document.createElement(tag);
    if (label != null) el.textContent = label;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  };
  const bar = make(root, "div", null, "attachmentList");
  make(bar, "b", "附件 (" + files.length + ")");
  const grid = make(bar, "div", null, "attachmentGrid");
  if(files.length>2 && root.id==="attachments"){
    const toggle=make(bar,"button","收起附件","foldFiles");
    bar.insertBefore(toggle,grid);
    toggle.type="button";
    toggle.setAttribute("aria-expanded","true");
    toggle.onclick=()=>{
      grid.hidden=!grid.hidden;
      toggle.textContent=grid.hidden?"展开附件":"收起附件";
      toggle.setAttribute("aria-expanded",String(!grid.hidden));
    };
  }
  for (const f of files) {
    const ext = /\.([a-z0-9]{1,12})$/i.exec(f.name)?.[1].toLowerCase() || "";
    const image = /^(png|jpe?g|gif|webp|bmp|avif|ico)$/.test(ext);
    const office = /^(docx|xlsx|pptx)$/.test(ext);
    const allowed =
      image ||
      office ||
      /^(txt|csv|tsv|md|json|xml|log|ini|css|html?|pdf|yaml|yml|sql|js|py)$/.test(
        ext,
      );
    const row = make(grid, "div", null, "attachmentRow");
    const canPreview = allowed && !(f.size > 33554432);
    const card = make(row, canPreview ? "button" : "div", null,
      "attachmentMain" + (canPreview ? " showAttachment" : ""));
    const type = ext.toUpperCase() || "文件";
    const badge = make(card, "span", type.length <= 4 ? type : "FILE", "fileBadge");
    badge.setAttribute("aria-hidden", "true");
    badge.dataset.kind = image ? "image" : ext === "pdf" ? "pdf"
      : /^(xls[xm]?|csv|tsv|ods)$/.test(ext) ? "sheet"
      : /^(docx?|rtf|odt)$/.test(ext) ? "doc"
      : /^(pptx?|odp)$/.test(ext) ? "slide"
      : /^(zip|rar|7z|gz|tar)$/.test(ext) ? "archive" : "other";
    const info = make(card, "span", null, "attachmentInfo");
    // Keep the identifying suffix visible when several files share a long prefix.
    const filename = make(info, "span", null, "attachmentName");
    const chars = Array.from(f.name);
    const split = chars.length > 22 ? chars.length - 12 : chars.length;
    make(filename, "span", chars.slice(0, split).join(""));
    if (split < chars.length) make(filename, "span", chars.slice(split).join(""));
    const reason = !allowed ? "暂不支持预览" : !canPreview ? "超过 32 MB" : "";
    const meta = type + " · " + attachmentSize(f.size) + (reason ? " · " + reason : "");
    const detail = make(info, "small", meta);
    if (canPreview) make(detail, "span", " · 点击预览", "previewHint");
    card.title = f.name + "\n" + meta + (canPreview ? " · 点击预览" : " · 请另存为查看");
    if (canPreview) {
      card.type = "button";
      card.setAttribute("aria-label", "预览 " + f.name + "，" + meta);
      card.onclick = preview;
    }
    const request = async (op) => {
      if (
        op === "previewFile" &&
        typeof prefetchedFiles !== "undefined" &&
        prefetchedFiles.has(f)
      )
        return prefetchedFiles.get(f).slice();
      const { value, error } = await window.mail(op, {
        ...params,
        name: f.name,
        file: f.id,
      });
      if (error) throw Error(error);
      return value;
    };
    function save(parent) {
      const b = make(parent, "button", null, "saveAttachment");
      b.type = "button";
      function status(label) {
        b.title = label + " · " + f.name;
        b.setAttribute("aria-label", b.title);
        b.replaceChildren();
        if (parent !== row) b.textContent = label;
        else if (label === "另存为") {
          const img = make(b, "img");
          img.src = "node_modules/lucide-static/icons/download.svg";
          img.alt = "";
        } else b.textContent = label === "已保存" ? "✓" : label === "读取中…" ? "…" : "!";
      }
      status("另存为");
      b.onclick = async () => {
        b.disabled = true;
        status("读取中…");
        try {
          status((await request("download")) ? "已保存" : "另存为");
        } catch (e) {
          status("保存失败");
          mailNotice(e.message);
        } finally {
          b.disabled = false;
        }
      };
    }
    save(row);
    async function preview() {
      const dialog = make(document.body, "dialog", null, "attachmentViewer");
      const head = make(dialog, "h3");
      make(head, "span", f.name).title = f.name;
      const dismiss = make(head, "button", "×", "close");
      dismiss.setAttribute("aria-label", "关闭预览");
      dismiss.onclick = () => dialog.close();
      const controls = make(dialog, "div", null, "attachmentControls");
      const tools = make(controls, "div");
      save(controls);
      const stage = make(dialog, "div", null, "attachmentStage");
      const report = (msg) => {
        stage.replaceChildren();
        make(stage, "p", msg);
      };
      report("正在读取附件…");
      let task, render;
      dialog.onclose = () => {
        render?.cancel();
        task?.destroy();
        dialog.remove();
      };
      dialog.showModal();
      function pages(count, draw, unit, zoomable = false) {
        let current = 1,
          scale = 1;
        const prev = make(tools, "button", "上一" + unit, "standard");
        const label = make(tools, "span");
        const next = make(tools, "button", "下一" + unit, "standard");
        const update = async () => {
          label.textContent = current + " / " + count;
          prev.disabled = current <= 1;
          next.disabled = current >= count;
          for (const b of tools.querySelectorAll("button")) b.disabled = true;
          try {
            stage.replaceChildren();
            await draw(current, scale);
            stage.scrollTo(0, 0);
          } catch (e) {
            if (dialog.open) report("无法显示此页，请另存为后查看。");
          } finally {
            for (const b of tools.querySelectorAll("button"))
              b.disabled = false;
            prev.disabled = current <= 1;
            next.disabled = current >= count;
          }
        };
        prev.onclick = () => {
          current--;
          update();
        };
        next.onclick = () => {
          current++;
          update();
        };
        if (zoomable) {
          const minus = make(tools, "button", "−", "standard"),
            reset = make(tools, "button", "适应宽度", "standard"),
            plus = make(tools, "button", "＋", "standard");
          function zoom(v) {
            scale = Math.min(3, Math.max(0.4, v));
            reset.textContent =
              scale === 1 ? "适应宽度" : Math.round(scale * 100) + "%";
            update();
          }
          minus.onclick = () => zoom(scale - 0.2);
          plus.onclick = () => zoom(scale + 0.2);
          reset.onclick = () => zoom(1);
        }
        if (count === 1) prev.hidden = label.hidden = next.hidden = true;
        return update();
      }
      try {
        if (f.size > 33554432)
          throw Error("预览上限为 32 MB，请另存为后查看。");
        const data = await request("previewFile");
        if (!dialog.open) return;
        if (image) {
          const bitmap = await createImageBitmap(new Blob([data]));
          if (bitmap.width * bitmap.height > 42000000) {
            bitmap.close();
            throw Error("图片尺寸过大，请另存为后查看。");
          }
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          bitmap.close();
          await pages(
            1,
            (_, scale) => {
              stage.append(canvas);
              canvas.style.width =
                Math.min(
                  canvas.width,
                  stage.clientWidth - 36,
                  ((stage.clientHeight - 32) * canvas.width) / canvas.height,
                ) *
                  scale +
                "px";
            },
            "页",
            true,
          );
        } else if (ext === "pdf") {
          const pdf = await import("./node_modules/pdfjs-dist/build/pdf.mjs");
          if (!dialog.open) return;
          const base = new URL("./node_modules/pdfjs-dist/", location.href)
            .href;
          pdf.GlobalWorkerOptions.workerSrc = base + "build/pdf.worker.mjs";
          task = pdf.getDocument({
            data,
            isEvalSupported: false,
            useWasm: false,
            cMapUrl: base + "cmaps/",
            cMapPacked: true,
            standardFontDataUrl: base + "standard_fonts/",
            maxImageSize: 42000000,
          });
          const doc = await task.promise;
          await pages(
            doc.numPages,
            async (n, scale) => {
              const page = await doc.getPage(n);
              if (!dialog.open) return;
              const original = page.getViewport({ scale: 1 });
              const width = (stage.clientWidth - 46) * scale;
              const viewport = page.getViewport({
                scale: Math.min(
                  (width * 1.6) / original.width,
                  Math.sqrt(12000000 / (original.width * original.height)),
                  8192 / Math.max(original.width, original.height),
                ),
              });
              const canvas = make(stage, "canvas");
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              canvas.style.width = width + "px";
              render = page.render({ canvas, viewport });
              await render.promise;
              render = null;
              page.cleanup();
            },
            "页",
            true,
          );
        } else if (office) {
          const docs = await readOffice(data, ext);
          if (!dialog.open) return;
          make(
            tools,
            "small",
            ext === "xlsx" ? "表格预览 · 每表最多 300 行 × 50 列" : "文字预览",
          );
          await pages(
            docs.length,
            (n) => {
              const doc = make(stage, "div", null, "officePage");
              const item = docs[n - 1];
              if (ext === "xlsx") {
                const table = make(doc, "table");
                for (const row of item) {
                  const tr = make(table, "tr");
                  for (const value of row) make(tr, "td", value || "");
                }
              } else for (const line of item) make(doc, "p", line);
              if (!item.length) make(doc, "p", "没有可预览的文字");
            },
            ext === "xlsx" ? "表" : "页",
          );
        } else {
          const slice = data.subarray(0, 1000000);
          let value;
          try {
            value = new TextDecoder(
              slice[0] === 255 && slice[1] === 254 ? "utf-16le" : "utf-8",
              { fatal: true },
            ).decode(slice);
          } catch {
            value = new TextDecoder("gb18030").decode(slice);
          }
          stage.replaceChildren();
          make(
            tools,
            "small",
            data.length > slice.length ? "仅显示前 1 MB" : "纯文本预览",
          );
          make(stage, "pre", value);
        }
      } catch (e) {
        report(
          e.name === "PasswordException"
            ? "此 PDF 需要密码，请另存为后打开。"
            : e.message.includes("请另存为")
              ? e.message
              : "预览失败，请检查网络或另存为后打开。",
        );
      }
    }
  }
}

async function readOffice(bytes, ext) {
  const { Unzip, UnzipInflate } = await import(
    "./node_modules/fflate/esm/browser.js"
  );
  const pattern = {
    docx: /^word\/document\.xml$/,
    pptx: /^ppt\/slides\/slide\d+\.xml$/,
    xlsx: /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/,
  }[ext];
  const docs = new Map();
  let total = 0;
  const zip = new Unzip((file) => {
    if (!pattern.test(file.name)) return;
    if (docs.size >= 200) throw Error("文档页数过多，请另存为后查看。");
    const decoder = new TextDecoder();
    let xml = "";
    file.ondata = (err, chunk, final) => {
      if (err) throw err;
      total += chunk.length;
      if (total > 16000000) throw Error("文档内容过大，请另存为后查看。");
      xml += decoder.decode(chunk, { stream: !final });
      if (final) {
        if (/<!DOCTYPE/i.test(xml)) throw Error("invalid XML");
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.querySelector("parsererror")) throw Error("invalid XML");
        docs.set(file.name, doc);
      }
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 4096)
    zip.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
  const nodes = (doc, tag) =>
    doc ? [...doc.getElementsByTagNameNS("*", tag)] : [];
  const text = (node) =>
    nodes(node, "t")
      .map((t) => t.textContent)
      .join("");
  const strings = nodes(docs.get("xl/sharedStrings.xml"), "si").map(text);
  docs.delete("xl/sharedStrings.xml");
  if (!docs.size) throw Error("empty document");
  return [...docs.keys()]
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((key) => {
      const doc = docs.get(key);
      if (ext !== "xlsx") return nodes(doc, "p").map(text).filter(Boolean);
      return nodes(doc, "row")
        .slice(0, 300)
        .map((r) => {
          const row = [];
          for (const c of nodes(r, "c")) {
            const ref = c.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
            const col = ref
              ? [...ref].reduce((n, k) => n * 26 + k.charCodeAt(0) - 64, 0) - 1
              : row.length;
            if (col >= 50) continue;
            const value = nodes(c, "v")[0]?.textContent ?? text(c);
            row[col] = c.getAttribute("t") === "s" ? strings[value] : value;
          }
          return row;
        });
    });
}
