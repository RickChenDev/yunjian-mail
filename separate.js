const $ = (s) => document.querySelector(s);
function h(s) {
  const el = document.createElement("span");
  el.textContent = s;
  return el.innerHTML;
}
async function openMessageLink(e) {
  const link = e.target.closest("a");
  if (!link) return;
  e.preventDefault();
  const url = link.getAttribute("href");
  if (!url) return;
  if (/^mailto:/i.test(url)) {
    await navigator.clipboard.writeText(
      decodeURIComponent(url.slice(7).split("?")[0]),
    );
    $("#senderInfo").title = "邮箱地址已复制";
    return;
  }
  await window.mail("external", { url });
}
$("#closeWindow").onclick = () => window.close();
document.addEventListener("click", openMessageLink);
window.mail("popupContent", {}).then(({ value: m }) => {
  const font =
    JSON.parse(localStorage.getItem("view-settings") || "{}").font || 100;
  document.body.dataset.font = font;
  document.body.style.setProperty("--bodySize", font * 0.15 + "px");
  $(".mailTitle").textContent = m.subject;
  document.title = m.subject + " · 云笺邮箱";
  $("#senderInfo").textContent = m.sender;
  if(["ms","work","qq","netease","gmail"].includes(m.provider)){
    const badge=document.createElement("img")
    badge.src="service-"+m.provider+".svg"
    badge.className="serviceIcon"
    $("#senderInfo").prepend(badge)
  }
  displayBody($("#mailBody"), m);
  attachFiles(m.files);
  $("#translate").onclick = async () => {
    const panel = $("#translated");
    if (!panel.hidden) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.textContent = "正在本机翻译英文…";
    const body = $("#mailBody iframe")?.contentDocument?.body || $("#mailBody");
    const r = await window.mail("translate", {
      text: body.innerText || m.text,
    });
    panel.textContent = r.error || r.value;
  };
});
