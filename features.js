let archiveOpen=false, criteria={}, searchTimer, statusLine="等待同步";
function panel(title,html){
 const d=$("#panel");
 d.innerHTML='<h3>'+h(title)+close+'</h3><section class="panelContent">'+html+'</section>';
 if(!d.open)d.showModal();
 return d;
}
function showStatus(s){
 statusLine=s.text+"　"+s.count+" 封"+(s.errors?"　异常 "+s.errors:"");
 $("#statusLine").textContent=statusLine;
}
function searchInput(){
 clearTimeout(searchTimer);
 if(email===demo)return render();
 searchTimer=setTimeout(()=>{
   if($("#search").value.trim())archivePage(0);
   else if(archiveOpen){criteria={};openBox(email,folder,true)}
 },260);
}
async function archivePage(index=0){
 const current=++epoch;
 archiveOpen=true;filter="";active=selected=null;
 const result=await call("search",{...criteria,q:$("#search").value.trim(),offset:index*50});
 if(current!==epoch)return;
 $("#title").textContent="搜索结果 · 全部已同步邮件";
 $("article").innerHTML='<div class="blank">选择一封邮件</div>';
 page=index;$("#rows").scrollTop=0;paintPage(result,index);
}
function ownerOptions(owner){
 return '<option value="">全部账号</option>'+synced().map(a=>'<option '+(owner===a.email?'selected':'')+'>'+h(a.email)+'</option>').join("");
}
function filters(){
 const d=panel("全局搜索",'<form id="criteria" class="fields"><label>关键词<input name="q" value="'+h($("#search").value)+'"></label><label>邮箱<select name="owner">'+ownerOptions(criteria.owner)+'</select></label><label>文件夹<select name="box"></select></label><label>发件人<input name="sender"></label><label>标签<input name="tag"></label><label>起始日期<input type="date" name="from"></label><label>结束日期<input type="date" name="to"></label><label><input type="checkbox" name="unread">仅未读</label><label><input type="checkbox" name="attached">有附件</label><button class="primary">查找</button><button type="button" id="resetSearch">清空条件</button></form>');
 const f=$("#criteria"),v=f.elements;
 v.owner.onchange=()=>v.box.innerHTML='<option value="">所有文件夹</option>'+(stores.get(v.owner.value)?.folders||[]).map(b=>'<option value="'+h(b.id)+'">'+h(b.name)+'</option>').join("");
 v.owner.onchange();
 $("#resetSearch").onclick=()=>{d.close();criteria={};openBox(email,folder,true)};
 f.onsubmit=e=>{
  e.preventDefault();d.close();
  const {q,owner,box,sender,tag,from,to}=Object.fromEntries(new FormData(f));
  criteria={owner,box,sender,tag,unread:v.unread.checked,attached:v.attached.checked,
   after:from?+new Date(from+"T00:00:00")/1000:0,before:to?+new Date(to+"T23:59:59")/1000+1:0};
  $("#search").value=q;archivePage();
 };
}
const mb=n=>(Number(n)/1e6).toFixed(1)+" MB";
async function library(op="library"){
 const s=await call(op);
 const d=panel("同步中心",'<p>'+h(s.stage)+' · 本轮 '+s.syncedCount+' 封</p><p>加密邮件库　'+mb(s.bytes)+' · 附件缓存 '+s.cached+' 个</p><p>'+h(s.root)+'</p>'+s.stats.map(x=>'<div class="stat">'+h(x.owner)+'<span>'+x.count+' 封 · 正文 '+mb(x.bytes)+'</span></div>').join("")+'<div class="chipbar">'+[[s.paused?"resume":"pause",s.paused?"继续同步":"暂停同步"],["resume","立即同步"],["purge","清理附件缓存"],["reindex","重建索引"],["relocate","迁移数据目录"],["library","刷新状态"]].map(([key,name])=>'<button data-op="'+key+'">'+name+'</button>').join("")+'</div><p>同步所有文件夹及历史正文。附件按需下载。剩余空间不足 5 GB 时自动暂停。</p>');
 d.querySelectorAll("[data-op]").forEach(b=>b.onclick=async()=>{if(b.dataset.op==="purge"&&!confirm("清除已下载的附件缓存？服务器文件不受影响。"))return;b.disabled=true;try{await library(b.dataset.op)}finally{b.disabled=false}});
}
window.addEventListener("DOMContentLoaded",()=>{
 $("#library").onclick=()=>library();$("#advanced").onclick=filters;
 $("#statusLine").onclick=()=>library();
 $("#combined").title="点击查看收件箱，使用筛选搜索全部历史";
 $("#search").addEventListener("keydown",e=>{if(e.key==="Escape"){criteria={};openBox(email,folder,true)}});
});

let writer={contacts:[],signatures:{},templates:[],delay:10},draftId,saveTimer,dirty=false,closing=false;
const senderKey=()=>$("#sender")?.value||email;
function cleanRich(html){
 const t=document.createElement("template");t.innerHTML=html;
 for(const el of t.content.querySelectorAll("*")){
   if(!/^(DIV|SPAN|P|BR|B|I|U|S|STRONG|EM|OL|UL|LI|BLOCKQUOTE|FONT|TABLE|THEAD|TBODY|TR|TH|TD|A|IMG|HR)$/.test(el.tagName)){el.replaceWith(...el.childNodes);continue}
   for(const a of [...el.attributes]){
     if((a.name==="src"&&el.tagName==="IMG"&&/^data:image\/(jpeg|png|gif|webp);base64,/i.test(a.value))||
       (a.name==="href"&&/^https?:\/\//i.test(a.value))||/^(color|face|size|border|width|height)$/.test(a.name))continue;
     if(a.name==="style"&&!/url|@|\\/i.test(a.value)){
       const css=el.style;
       for(const key of [...css])if(!/^(font[-\w]*|color|text-align|text-decoration|background-color|border[-\w]*)$/.test(key))css.removeProperty(key);
     }else el.removeAttribute(a.name)
   }
 }
 return t.innerHTML;
}
const recipients=s=>s.split(/[,，;；\s]+/).filter(Boolean);
function letterData(){
 const f=$("#letter").elements;
 return {draft:draftId,email:senderKey(),to:recipients(f.to.value),cc:recipients(f.cc.value),bcc:recipients(f.bcc.value),subject:f.subject.value,html:cleanRich($("#editor").innerHTML),text:$("#editor").innerText,files:[...files]};
}
function markDraft(){
 if(!draftId||closing||email===demo)return;
 dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(saveLetter,900);
}
async function saveLetter(){
 if(!dirty||!draftId||closing)return;
 const p=letterData();dirty=false;
 try{await call("draftSave",p);$("#draftHint").textContent="已保存本地草稿 "+new Date().toLocaleTimeString()}
 catch(e){dirty=true;$("#draftHint").textContent=e.message}
}
function signature(){ $("#signature").innerHTML=cleanRich(writer.signatures[senderKey()]||"") }
async function beginLetter(){
 draftId=crypto.randomUUID();dirty=closing=false;
 $("#editor").innerHTML="";$("#draftHint").textContent="编辑后自动保存到本地";
 $("#when").value="";$("#delay").value=writer.delay;signature();
 if($("#sender"))$("#sender").onchange=()=>{signature();markDraft()};
 queueMicrotask(()=>{if($("#letter").elements.body.value)$("#editor").textContent=$("#letter").elements.body.value;signature()});
 const list=await call("contacts");
 $("#contacts").innerHTML=[...new Set([...writer.contacts.map(x=>x.address),...list])].map(a=>'<option value="'+h(a)+'">').join("");
}
async function submitLetter(e){
 e.preventDefault();if(email===demo||closing)return;
 const p=letterData(),delay=Number($("#delay").value),when=$("#when").value;
 p.time=when?+new Date(when):Date.now()+delay*1000;
 if(when&&p.time<=Date.now())return alert("请选择未来时间");
 if(!confirm([p.email,"收件人 "+p.to.join(", "),"抄送 "+p.cc.join(", "),"密送 "+p.bcc.join(", "),when?"定时 "+when:delay+" 秒后发送"].join("\n")))return;
 p.originalHtml=p.html;p.html+=cleanRich($("#signature").innerHTML);p.text+="\n"+$("#signature").innerText;
 closing=true;clearTimeout(saveTimer);$("#send").disabled=true;
 try{
   await call("enqueue",p);
   $("#compose").close();toastUndo(p.draft,when?"已加入定时发件箱":"已加入发件箱",delay);
 }catch(ex){closing=false;alert(ex.message);markDraft()}finally{$("#send").disabled=false}
}
function toastUndo(id,msg,seconds){
 $("#undo")?.remove();const el=document.createElement("div");el.id="undo";
 el.innerHTML=h(msg)+' <button>撤销</button>';document.body.append(el);
 el.querySelector("button").onclick=async()=>{await call("queueCancel",{draft:id});el.remove();showOutbox()};
 setTimeout(()=>el.remove(),(seconds||6)*1000);
}
async function showOutbox(){
 const items=await call("outbox"),labels={draft:"本地草稿",pending:"等待发送",sending:"提交中",unknown:"结果不确定，请先核对",missed:"错过定时，请确认"};
 const d=panel("草稿与发件箱",'<p>关闭云笺后定时任务暂停。错过时间的邮件需要重新确认。</p><div class="chipbar"><button id="contactsBtn">通讯录</button><button id="signBtn">签名和发送设置</button></div>'+items.map((m,i)=>'<div class="stat"><span>'+h(labels[m.state])+' · '+h(m.subject||"无主题")+'<br>'+h(m.email)+(m.state!=="draft"?" · "+new Date(m.time).toLocaleString():"")+'</span>'+(m.state==="sending"?"":'<button data-task="'+i+'">'+(m.state==="draft"?"继续编辑":"转回草稿")+'</button>')+(m.state==="draft"?'<button data-del="'+i+'">删除</button>':"")+'</div>').join(""));
 $("#contactsBtn").onclick=contactsUI;$("#signBtn").onclick=writerSettings;
 d.querySelectorAll("[data-task]").forEach(b=>b.onclick=async()=>{
   const m=items[b.dataset.task];
   if(m.state!=="draft"){await call("queueCancel",m);return showOutbox()}
   if(!synced().some(a=>a.email===m.email))return alert("请先添加原发件账号");
   const saved=await call("draftOpen",m);d.close();
   const old=email;email=combined;compose({source:saved.email});email=old===demo?combined:old;
   draftId=m.draft;const f=$("#letter").elements;
   for(const n of ["to","cc","bcc"])f[n].value=saved[n].join(", ");
   f.subject.value=saved.subject;$("#editor").innerHTML=cleanRich(saved.originalHtml??saved.html);files=saved.files;drawFiles();signature();
 });
 d.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("删除本地草稿？")){await call("draftDelete",items[b.dataset.del]);showOutbox()}});
}
const saveWriter=()=>call("writerSave",{settings:writer});
async function contactsUI(q=""){
 const list=await call("contacts");
 const people=writer.contacts.concat(list.filter(a=>!writer.contacts.some(x=>x.address===a)).map(address=>({address,name:"",group:"近期联系人"}))).filter(x=>Object.values(x).join(" ").toLowerCase().includes(q.toLowerCase()));
 const d=panel("通讯录",'<div class="chipbar"><input id="cq" placeholder="名字、地址或分组" value="'+h(q)+'"><button id="findPeople">查询</button><button id="newPerson">新建</button></div>'+people.map((x,i)=>'<div class="stat"><button data-person="'+i+'">'+h(x.name+" "+x.address)+'</button>'+h(x.group)+'<button data-edit="'+i+'">编辑</button></div>').join(""));
 $("#findPeople").onclick=()=>contactsUI($("#cq").value);
 function person(x={}){
   panel("编辑联系人",'<form id="person" class="fields">'+["name","address","group"].map((n,i)=>'<label>'+["姓名","邮箱","分组"][i]+'<input name="'+n+'" '+(i===1?'type="email" required':'')+' value="'+h(x[n]||"")+'"></label>').join("")+'<button class="primary">保存</button></form>');
   $("#person").onsubmit=async e=>{e.preventDefault();const a=Object.fromEntries(new FormData(e.target));writer.contacts=writer.contacts.filter(v=>v.address!==x.address&&v.address!==a.address);writer.contacts.unshift(a);await saveWriter();contactsUI()};
 }
 $("#newPerson").onclick=()=>person();
 d.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>person(people[b.dataset.edit]));
 d.querySelectorAll("[data-person]").forEach(b=>b.onclick=()=>{d.close();compose();$("#letter").elements.to.value=people[b.dataset.person].address});
}
function writerSettings(){
 const d=panel("签名和发送设置",'<div class="fields"><select id="sigOwner">'+ownerOptions(senderKey())+'</select><p>签名支持 HTML 和内嵌图片，可从正文复制格式。</p><textarea id="sig" rows="6"></textarea><label>默认延迟<select id="delaySetting">'+$("#delay").innerHTML+'</select></label><button class="primary" id="saveSig">保存</button></div>');
 const sel=$("#sigOwner");sel.options[0].remove();sel.onchange=()=>$("#sig").value=writer.signatures[sel.value]||"";sel.onchange();
 $("#delaySetting").value=writer.delay;
 $("#saveSig").onclick=async()=>{writer.signatures[sel.value]=cleanRich($("#sig").value);writer.delay=+$("#delaySetting").value;await saveWriter();signature();d.close()};
}
function inlineReply(m,c,owner){
 if(owner===demo)return;
 const el=document.createElement("div");el.className="chipbar inlineReply";el.innerHTML='<input placeholder="快速回复…"><button>回复</button>';
 $("#mailBody").after(el);el.querySelector("button").onclick=async()=>{
  const value=el.querySelector("input").value;if(!value.trim())return;
  const to=c.reply||m.address;if(!to||!confirm("使用 "+owner+" 回复 "+to+"？"))return;
  const draft=crypto.randomUUID(),sig=cleanRich(writer.signatures[owner]||"");
  await call("enqueue",{email:owner,draft,to:[to],cc:[],bcc:[],files:[],subject:"Re: "+(m.subject||""),text:value,html:h(value)+sig,time:Date.now()+writer.delay*1000});
  el.querySelector("input").value="";toastUndo(draft,"回复已排队",writer.delay);
 };
}
async function addDropped(list,paste){
 const data=[];
 for(const f of list){
   if(f.size>20000000)throw Error("文件超过 20 MB");
   const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f)});
   if(paste&&/^image\/(png|jpeg|gif|webp)$/.test(f.type))document.execCommand("insertImage",false,url);
   else data.push({name:f.name,content:url.split(",")[1]});
 }
 if(data.length){files.push(...await call("addFiles",{files:data}));drawFiles()}markDraft();
}
function setupWriter(){
 $("#outbox").onclick=showOutbox;
 const f=$("#letter"),ed=$("#editor");
 f.addEventListener("input",markDraft);
 $("#compose").addEventListener("close",async()=>{clearTimeout(saveTimer);await saveLetter();await call("clear")});
 $("#format").innerHTML='<select id="font"><option>微软雅黑</option><option>宋体</option><option>Arial</option></select><select id="size">'+[2,3,4,5,6].map(n=>'<option value="'+n+'">'+[0,0,10,12,14,18,24][n]+' pt</option>').join("")+'</select><input type="color" id="ink">'+["粗体","斜体","下划线","列表","有序","引用","表格","链接","图片","模板"].map((v,i)=>'<button type="button" data-fmt="'+i+'">'+v+'</button>').join("")+'<input id="imagePick" type="file" accept="image/*" hidden>';
 $("#pick").insertAdjacentHTML("afterend",'<select id="delay">'+[0,5,10,15,30].map(v=>'<option value="'+v+'">'+(v?v+" 秒后发送":"立即发送")+'</option>').join("")+'</select><input id="when" type="datetime-local" title="定时发送，留空按延迟发送"><button type="button" id="writerOptions">签名</button>');
 $("#writerOptions").onclick=writerSettings;
 const cmd=(name,value)=>{ed.focus();document.execCommand(name,false,value);markDraft()};
 $("#font").onchange=e=>cmd("fontName",e.target.value);$("#size").onchange=e=>cmd("fontSize",e.target.value);$("#ink").onchange=e=>cmd("foreColor",e.target.value);
 $("#imagePick").onchange=e=>{ed.focus();addDropped(e.target.files,true)};
 all("[data-fmt]").forEach(b=>{
   b.onmousedown=e=>e.preventDefault();
   b.onclick=()=>{
     const i=+b.dataset.fmt;
     if(i<5)return cmd(["bold","italic","underline","insertUnorderedList","insertOrderedList"][i]);
     if(i===5)return cmd("formatBlock","blockquote");
     if(i===6)return cmd("insertHTML",'<table border="1"><tr><td>列一</td><td>列二</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><br>');
     if(i===7){const url=prompt("完整链接","https://");if(/^https?:\/\//.test(url))cmd("insertHTML",'<a href="'+h(url)+'">'+h(String(getSelection())||url)+'</a>');return}
     if(i===8)return $("#imagePick").click();
     const d=panel("邮件模板",'<button id="saveTemplate">保存当前正文为模板</button>'+writer.templates.map((x,j)=>'<div class="stat"><button data-t="'+j+'">'+h(x.name)+'</button></div>').join(""));
     $("#saveTemplate").onclick=async()=>{const name=prompt("模板名称");if(name){writer.templates.push({name,html:cleanRich(ed.innerHTML)});await saveWriter();d.close()}};
     d.querySelectorAll("[data-t]").forEach(t=>t.onclick=()=>{d.close();cmd("insertHTML",cleanRich(writer.templates[t.dataset.t].html))});
   }
 });
 f.ondragover=e=>e.preventDefault();f.ondrop=e=>{e.preventDefault();addDropped(e.dataTransfer.files,false)};
 ed.onpaste=e=>{e.preventDefault();const c=e.clipboardData;if(c.files.length)return addDropped(c.files,true);const html=c.getData("text/html");if(html)cmd("insertHTML",cleanRich(html));else cmd("insertText",c.getData("text/plain"))};
}
window.addEventListener("DOMContentLoaded",async()=>{setupWriter();Object.assign(writer,await call("writerRead"))});
window.onDesktopEvent((action,msg)=>{if(action==="outbox")notice(msg)});

