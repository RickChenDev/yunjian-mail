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
function applyReaderTheme() {
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem("view-settings") || "{}") || {}; } catch {}
  const { theme = "system", font = 100, density = "normal" } = settings;
  document.body.classList.toggle("dark", theme === "dark" || (theme === "system" && readerDark.matches));
  document.body.dataset.font = font;
  document.body.dataset.density = density;
  document.body.style.setProperty("--bodySize", font * 0.15 + "px");
  $("#mailBody iframe")?.refit?.();
}
const readerDark = matchMedia("(prefers-color-scheme: dark)");
readerDark.addEventListener("change", applyReaderTheme);
window.addEventListener("storage", e => { if (e.key === "view-settings" || !e.key) applyReaderTheme(); });
applyReaderTheme();
$("#closeWindow").onclick = () => window.close();
document.addEventListener("click", openMessageLink);
window.mail("popupContent", {}).then(({ value: m }) => {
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
});
