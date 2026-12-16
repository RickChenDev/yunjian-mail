const backupKeys = ["mail-tree","sidebar-account-order","view-settings","reading-position","paneSizes","hidden-tools","domain-icons","sender-icons"];
function backupSettings() {
  return Object.fromEntries(backupKeys.filter(k=>localStorage.getItem(k)!=null).map(k=>[k,localStorage.getItem(k)]));
}
window.addEventListener("storage", () => call("backupPrefs",{prefs:backupSettings()}));
window.addEventListener("DOMContentLoaded", () => {
  let timer;
  const update = () => {
    clearTimeout(timer);
    timer=setTimeout(()=>call("backupPrefs",{prefs:backupSettings()}).catch(()=>{}),1200);
  };
  document.addEventListener("change",update);
  document.addEventListener("click",update);
  update();
});
async function safetyPage(message="") {
  const state=await call("dataStatus");
  const d=panel("数据与安全",`<div class="dataSafety">
    <p role="status" ${message||state.alert?"":"hidden"}>${h(message||state.alert||"")}</p>
    <section><h4>备份与换机</h4>
      <p>包括邮件库、导入邮件、联系人备注、草稿、日程和界面偏好。换机后请重新添加邮箱并配置 AI。备份密码无法找回。</p>
      <div><button data-safe="backup" class="primary">加密备份</button><button data-safe="restore">从备份恢复</button>
      ${state.pending?'<button data-safe="discardRestore">取消下次切换</button>':""}</div>
      <p>${state.backup?"每日备份目录 · "+h(state.backup)+"<br>最近备份 "+h(state.day||"等待执行"):"每日自动备份未开启"}</p>
      <button data-safe="${state.backup?"autoOff":"autoOn"}">${state.backup?"关闭每日备份":"开启每日备份"}</button>
    </section>
    <section><h4>应用锁 · ${state.locked?"已开启":"未开启"}</h4>
      <p>启动、退出托盘隐藏状态或 Windows 锁屏后需要验证。锁定时隐藏新邮件通知详情。</p>
      ${state.locked?'<button data-safe="lockNow">立即锁定</button>':""}
      <button data-safe="setLock">${state.locked?"修改密码和 Windows Hello":"设置应用锁"}</button>
      ${state.locked?'<button data-safe="disable">关闭应用锁</button>':""}
    </section>
    <section><h4>邮件库 · ${mb(state.size)}</h4>
      <p>${h(state.root)}<br>其中附件缓存约 ${mb(state.cache||0)}（按编码大小估算）</p>
      <button data-safe="integrity">检查完整性</button><button data-safe="repairIndex">修复搜索索引</button>
      <button data-safe="library">清理或迁移…</button>
    </section></div>`);
  const status=d.querySelector("[role=status]");
  async function perform(op,data={}) {
    status.hidden=false;status.textContent="正在处理，请勿退出云笺…";
    const buttons=d.querySelectorAll("button");
    buttons.forEach(b=>b.disabled=true);
    d.oncancel=e=>e.preventDefault();
    try {
      const value=await call(op,data);
      d.oncancel=null;
      if(op==="lockNow") {d.close();return;}
      if(d.open) await safetyPage(typeof value==="string"?value:"");
    } catch(err) {status.textContent=err.message;}
    finally {d.oncancel=null;buttons.forEach(b=>b.disabled=false);}
  }
  for (const b of d.querySelectorAll("[data-safe]")) b.onclick=async()=>{
    const op=b.dataset.safe;
    if(op==="library")return library();
    if(["backup","restore","setLock","autoOn","disable"].includes(op))return passwordPage(op,state);
    if(op==="repairIndex"&&!await mailDialog("重建全文索引","修复期间搜索可能暂时不可用。","开始修复"))return;
    await perform(op);
  };
}
function passwordPage(op,state){
  const lock=["setLock","disable"].includes(op);
  const restore=op==="restore";
  const title={backup:"创建加密备份",restore:"恢复到新目录",autoOn:"开启每日备份",setLock:"设置应用锁",disable:"关闭应用锁"}[op];
  const secret=(name,text)=>'<label>'+text+'<input type="password" required minlength="10" maxlength="256" name="'+name+'" autocomplete="off"></label>';
  const d=panel(title,`<form id="dataSecret" class="dataSafety">
    <p>${restore?"校验完成后，下次启动切换到新目录，原库仍保留。旧发件队列暂停，自动规则和 AI 授权重置。请仅恢复自己信任的文件。":lock?"应用锁用于保护界面，请妥善保管密码。":"至少 10 个字符，请另行保存密码。忘记密码将无法恢复备份。"}
    ${op==="autoOn"?"云笺运行时每天备份一次，密码由当前 Windows 用户加密保存。旧文件需自行清理。":""}</p>
    ${lock&&state.locked?secret("current","当前应用密码"):""}
    ${op==="disable"?"":secret("password",lock?"新应用密码":"备份密码")}
    ${!restore&&op!=="disable"?secret("repeat","确认密码"):""}
    ${op==="setLock"?'<label><input type="checkbox" name="hello" '+(state.hello?"checked":"")+'>允许 Windows Hello 解锁（需要系统支持）</label>':""}
    <p role="status"></p><div class="dialogFoot"><button type="button" id="cancelSecret">返回</button><button class="primary">继续</button></div>
  </form>`);
  const form=$("#dataSecret"),status=form.querySelector("[role=status]");
  $("#cancelSecret").onclick=()=>safetyPage();
  form.onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    if(data.repeat!==undefined&&data.password!==data.repeat){status.textContent="两次输入的密码不一致";return;}
    status.textContent="正在处理，请勿退出云笺…";
    d.oncancel=e=>e.preventDefault();
    const controls=d.querySelectorAll("button,input");
    controls.forEach(b=>b.disabled=true);
    try {
      const result=await call(lock?"setLock":op,{password:data.password,current:data.current,disable:op==="disable",hello:!!data.hello,prefs:backupSettings()});
      form.reset();
      await safetyPage(result||"");
    } catch(err){status.textContent=err.message;}
    finally{d.oncancel=null;controls.forEach(b=>b.disabled=false);}
  };
}

