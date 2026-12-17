const dealStages=["待处理","跟进中","等待对方","已完成","已取消"];
const dealKinds=["询价","报价","订单","合同","发货","收款","售后","其他"];
const closedDeal=item=>["已完成","已取消"].includes(item.phase);
const dealChoices=(options,selected)=>options.map(s=>'<option '+(s===selected?"selected":"")+'>'+h(s)+'</option>').join("");
function dealHint(row) {
  const subject=row?.subject||"";
  const ref=subject.match(/\b(?:P[. ]?O|SO|INV|PI|RFQ|SHD|CT|ORD|AWB)(?:[ #.:_-]*\d[0-9A-Z-]{2,}|[-_][A-Z]+-?\d[0-9A-Z-]{2,})\b/i)?.[0]||"";
  const rules=[["询价",/询价|RFQ|inquiry/i],["报价",/报价|quotation|quote/i],["发货",/运单|发货|装箱|货运|shipping|shipment|tracking|packing list/i],
    ["合同",/合同|agreement|contract/i],["收款",/收款|付款|payment|invoice|发票/i],["订单",/订单|purchase order|\bPO[ #0-9]/i],["售后",/售后|维修|退货|refund|return/i]];
  return {category:rules.find(([,re])=>re.test(subject))?.[0]||"其他",reference:ref,title:subject.slice(0,130)};
}
function dealLine(item) {
  const when=item.at?planStamp(item.at):"";
  const due=item.at&&item.at<=Date.now();
  return '<span class="dealSummary"><strong>'+h(item.title)+'</strong><small>'+h([item.category,item.reference,item.company||item.contact].filter(Boolean).join(" · "))+'</small>'+
    (item.next&&!closedDeal(item)?'<small class="'+(due?"needsAttention":"")+'">'+h([when,item.next].filter(Boolean).join(" · "))+'</small>':"")+'</span><span class="dealPhase">'+h(item.phase)+'</span>';
}
function dealEditor(item={},back,context={}){
  const id=item.id||crypto.randomUUID();
  const source=item.row||context.row;
  const hints=dealHint(source);
  const fields=context.fields||{};
  const input=(label,name,value="",len=160,extra="")=>'<label>'+label+'<input name="'+name+'" maxlength="'+len+'" value="'+h(value)+'" '+extra+'></label>';
  const dialog=panel(item.id?"更新业务记录":"新建业务记录",'<form id="dealEditor"><div class="dealGrid">'+
    input("业务标题","title",item.title??hints.title,130,'required class="dealTitle"')+
    input("联系人邮箱","contact",item.contact||context.contact,320,'type="email" required '+(item.id||context.contact?"readonly":""))+
    input("公司","company",fields.company??item.company)+
    input("业务关系","relationship",fields.relationship??item.relationship,64,'placeholder="客户、供应商、合作伙伴…"')+
    input("业务编号","reference",item.reference??hints.reference,120)+
    '<label>类型<select name="category">'+dealChoices(dealKinds,item.category||hints.category)+'</select></label>'+
    '<label>进度<select name="phase">'+dealChoices(dealStages,item.phase)+'</select></label>'+
    input("下一步","next",item.next,160,'placeholder="如：确认交付时间"')+
    input("跟进时间","at",item.at?localMinute(item.at):"",32,'type="datetime-local"')+
    '</div><label>本次沟通记录<textarea rows="3" name="note" maxlength="2000" placeholder="记录已确认的结论和需要注意的事项"></textarea></label>'+
    (source?'<p class="dealSource">原邮件 · '+h(source.subject||"无主题")+'</p>':"")+
    '<p role="status" id="dealHelp"></p><div class="dialogFoot">'+(item.id?'<button type="button" class="danger" id="removeDeal">删除记录</button>':"")+
    '<button type="button" id="dealCancel">取消</button><button class="primary">保存记录</button></div></form>');
  panelBack(back);
  const form=$("#dealEditor"),f=form.elements;
  const update=()=>{
    const closed=closedDeal({phase:f.phase.value});
    f.at.disabled=f.next.disabled=closed;
    $("#dealHelp").textContent=closed?"保存后结束跟进并移除关联提醒，历史记录保留。":
      (source&&!item.id?"请核对从主题推测的编号和类型。":"")+"填写跟进时间后，将同步创建待办和本机提醒。";
  };
  f.phase.onchange=update;update();
  const finish=()=>back?back():dialog.close();
  $("#dealCancel").onclick=finish;
  if(item.id)$("#removeDeal").onclick=async()=>{
    if(!await mailDialog("删除业务记录","删除此记录、进展历史和对应待办？原邮件和联系人资料将保留。","删除",{danger:true}))return;
    await call("deleteDeal",{id,revision:item.revision});finish();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const deal=Object.fromEntries(new FormData(form));
    deal.at=deal.at?Date.parse(deal.at):0;
    if(deal.at&&deal.at<Date.now()&&deal.at!==item.at)return mailNotice("请选择未来的跟进时间。");
    if(source)deal.row=linkedRow(source,source.source,source.box);
    const save=form.querySelector(".primary");
    save.disabled=true;
    try{await call("saveDeal",{id,revision:item.revision,deal});finish();}
    catch(err){$("#dealHelp").textContent=err.message;save.disabled=false;}
  };
}
function dealDetails(item,back){
  panel("业务详情",'<div id="dealDetail"><div class="dealHeading">'+dealLine(item)+'</div>'+
    '<div class="chipbar"><button class="primary" id="dealEdit">记录进展</button><button id="dealContact">'+h(item.contact)+'</button>'+
    (item.row?'<button id="dealMail">查看原邮件</button>':"")+'</div>'+
    '<h4>进展历史</h4>'+item.history.slice().reverse().map(entry=>'<div class="dealEntry"><small>'+h(planStamp(entry.time)+" · "+entry.phase)+'</small><strong>'+h(entry.title)+'</strong>'+
    (entry.note?'<p>'+h(entry.note)+'</p>':"")+(entry.next?'<p>下一步 · '+h(entry.next)+(entry.at?" · "+h(planStamp(entry.at)):"")+'</p>':"")+'</div>').join("")+'</div>');
  panelBack(back);
  $("#dealEdit").onclick=()=>dealEditor(item,back);
  $("#dealContact").onclick=()=>showProfile({address:item.contact},null,back);
  if(item.row)$("#dealMail").onclick=()=>openLinked(item.row,()=>dealDetails(item,back));
}
async function dealDesk(q="",phase="进行中",back,contact=""){
  const dialog=panel("业务跟进",'<p id="loadingDeals">正在读取本地业务记录…</p>');
  const marker=$("#loadingDeals");
  const items=await call("deals",{contact});
  if(!marker.isConnected||!dialog.open)return;
  panel("业务跟进",'<div id="dealDesk"><div class="workActions"><input id="dealSearch" type="search" placeholder="搜索编号、联系人、公司或标题" aria-label="搜索业务" value="'+h(q)+'"><select id="dealFilter" aria-label="按进度筛选">'+
    dealChoices(["进行中","已到期",...dealStages,"全部"],phase)+'</select><button class="primary" id="newDeal">新建业务</button><button id="dealMode">按客户</button></div><div id="dealRows"></div></div>');
  panelBack(back);
  const refresh=()=>dealDesk(q,phase,back,contact);
  $("#newDeal").onclick=()=>dealEditor({},refresh,{contact});
  $("#dealSearch").oninput=e=>{q=e.target.value;draw();};
  $("#dealFilter").onchange=e=>{phase=e.target.value;draw();};
  let byCustomer=false;
  $("#dealMode").onclick=e=>{byCustomer=!byCustomer;e.target.textContent=byCustomer?"按业务":"按客户";draw();};
  function draw(){
    const list=$("#dealRows");
    const matches=items.filter(i=>(phase==="全部"||(phase==="进行中"?!closedDeal(i):phase==="已到期"?i.at&&i.at<=Date.now():phase===i.phase))&&
      [i.title,i.reference,i.relationship,i.contact,i.company,i.category,i.next].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
    matches.sort((a,b)=>(a.at||Infinity)-(b.at||Infinity)||b.updated-a.updated);
    list.innerHTML=matches.length?"":'<p class="emptyState">暂无匹配的业务。可在联系人画像中从邮件新建业务。</p>';
    if(byCustomer){
      const clients=new Map();
      for(const item of matches){
        const company=item.company||item.contact;
        if(!clients.has(company))clients.set(company,[]);
        clients.get(company).push(item);
      }
      for(const [name,records] of clients){
        const group=document.createElement("details");
        const emails=new Set(records.map(i=>i.contact));
        group.className="customerGroup";
        group.innerHTML="<summary>"+h(name)+" · "+emails.size+" 位联系人 · "+records.length+" 项业务</summary>";
        for(const address of emails){
          const person=document.createElement("button");
          person.textContent=address+" · "+(records.find(i=>i.contact===address).relationship||"查看联系人");
          person.onclick=()=>showProfile({address},null,refresh);group.append(person);
        }
        for(const item of records){
          const b=document.createElement("button");b.className="dealRow";b.innerHTML=dealLine(item);
          b.onclick=()=>dealDetails(item,refresh);group.append(b);
        }
        list.append(group);
      }
      return;
    }
    for(const item of matches){
      const b=document.createElement("button");b.className="dealRow";b.innerHTML=dealLine(item);
      b.onclick=()=>dealDetails(item,refresh);list.append(b);
    }
  }
  draw();
}
function followSignal(item,evidence,now=Date.now()){
  if(closedDeal(item))return;
  const match=evidence.find(m=>!m.outgoing && m.stamp*1000>item.updated &&
    ((item.reference?.length>=4 && [m.row.subject,m.excerpt].join(" ").toLowerCase().includes(item.reference.toLowerCase())) ||
    (item.row?.source===m.row.source && m.row.subject && item.row?.subject &&
    m.row.subject.replace(/^(?:(?:re|回复)[:：]\s*)+/i,"").trim().toLowerCase()===item.row.subject.replace(/^(?:(?:re|回复)[:：]\s*)+/i,"").trim().toLowerCase())));
  if(match)return {label:"可能收到新回复，查看原信",row:match.row};
  if(item.at && item.at<=now)return {label:"跟进已到期，记录进展"};
  if(item.phase==="等待对方" && now-item.updated>=3*86400000)return {label:"已等待 "+Math.floor((now-item.updated)/86400000)+" 天，安排跟进"};
  if(!item.at && item.next)return {label:"为下一步设置提醒"};
}
function dealProfile(address,fields,deals,evidence,backToProfile){
  const open=deals.filter(i=>!closedDeal(i)).sort((a,b)=>(a.at||Infinity)-(b.at||Infinity));
  const host=$("#dealProfile");
  if(open.length)$("#profileRequests .planEmpty")?.remove();
  const current=active&&readerContacts(active).some(c=>c.address.toLowerCase()===address)?linkedRow(active.m,active.owner,active.box):null;
  const source=current||evidence[0]?.row;
  host.innerHTML='<div class="profileLine"><h4>进行中的业务 · '+open.length+'</h4><button id="viewDeals">全部记录</button></div>'+
    open.slice(0,3).map((i,n)=>'<button class="dealRow" data-deal="'+n+'">'+dealLine(i)+'</button>').join("")+
    '<button id="fromMailDeal">'+(source?current?"从当前邮件建业务":"从最近邮件建业务":"新建业务")+'</button>';
  for(const b of host.querySelectorAll("[data-deal]")){
    const item=open[b.dataset.deal];
    const signal=followSignal(item,evidence);
    if(!signal)continue;
    const act=document.createElement("button");
    act.className="followSignal";act.textContent=signal.label;
    act.onclick=()=>signal.row?openLinked(signal.row):dealEditor(item,backToProfile,{fields});
    b.after(act);
  }
  const files=evidence.filter(x=>x.files).slice(0,6);
  if(files.length){
    const group=document.createElement("details");
    group.className="relatedFiles";
    group.innerHTML="<summary>近期往来附件</summary>";
    for(const x of files){
      const file=document.createElement("button");
      file.title=x.files+" · "+x.row.subject;file.textContent=x.files.split("\n").join(" · ");
      file.onclick=()=>openLinked(x.row);group.append(file);
    }
    host.append(group);
  }
  $("#viewDeals").onclick=()=>dealDesk("","全部",backToProfile,address);
  $("#fromMailDeal").onclick=()=>dealEditor({},backToProfile,{fields,contact:address,row:source});
  for(const b of host.querySelectorAll("[data-deal]"))b.onclick=()=>dealDetails(open[b.dataset.deal],backToProfile);
}
