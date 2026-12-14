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

