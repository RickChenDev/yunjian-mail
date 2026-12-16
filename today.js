// Suggestions are local and never change read flags or send replies.
function workBuckets(data, plans, reminders, now = Date.now()) {
  const today=localDay(now), groups={urgent:[],reply:[],waiting:[],todo:[],events:[],done:[]};
  const done=new Set(data.ignored), seen=new Set();
  const automated=/^(no[._-]?reply|donotreply|mailer-daemon|postmaster|notifications?|newsletters?)@/i;
  for(const row of data.recent){
    const own=accountAddress(row.source).replace(/^Outlook · /,"").trim().toLowerCase();
    const from=String(row.address||"").trim().toLowerCase();
    if(!from.includes("@"))continue;
    const out=own===from;
    const recipients=out ? (row.recipients||[]).filter(x=>typeof x==="string" && x.includes("@")) : [from];
    const subject=String(row.subject||"").replace(/^(?:(?:re|fw|fwd|回复|转发)\s*[:：]\s*)+/i,"").trim().toLowerCase();
    for(const address of new Set(recipients.map(x=>x.trim().toLowerCase()))){
      if(address===own||automated.test(address))continue;
      const conversation=JSON.stringify([row.source,address,row.conversationId||row.thread||subject||row.key]);
      if(seen.has(conversation))continue;
      seen.add(conversation);
      const key=JSON.stringify([row.key,address]);
      const item={key,row,contact:address,title:row.subject||"无主题",time:+new Date(row.date),account:row.source,
        detail:(out?"发给 ":"来自 ")+address,kind:out?"waiting":"reply"};
      groups[done.has(key)?"done":item.kind].push(item);
    }
  }
  for(const plan of plans){
    if(plan.done)continue;
    const item={title:plan.title,time:plan.start,detail:plan.contact||plan.notes||"",account:plan.row?.source,row:plan.row,plan};
    if(plan.kind==="event"){
      if(dayIncludes(plan,today))groups.events.push(item);
    }else if(plan.start<now)groups.urgent.push(item);
    else if(localDay(plan.start)===today)groups.todo.push(item);
  }
  for(const alert of reminders){
    if(alert.when>now && localDay(alert.when)!==today)continue;
    groups[alert.when<=now?"urgent":"events"].push({title:alert.row.subject||"邮件提醒",time:alert.when,detail:"稍后提醒",alert,row:alert.row,account:alert.row.source});
  }
  for(const key of ["urgent","events","todo","waiting"])groups[key].sort((a,b)=>a.time-b.time);
  return groups;
}
async function todayView(tab, account="", query=""){
  const dialog=panel("今日工作",'<p id="workLoading">正在整理本地邮件与日程…</p>');
  const marker=$("#workLoading");
  try {
    const [data,plans,reminders]=await Promise.all([call("workInbox"),call("plans"),call("reminders")]);
    if(!dialog.open||!marker.isConnected)return;
    drawToday(data,plans,reminders,tab,account,query);
  }catch(e){marker.textContent="读取失败 · "+e.message;}
}
function drawToday(data,plans,reminders,tab,account="",query=""){
  const groups=workBuckets(data,plans,reminders);
  const tabs={urgent:"已到期",reply:"待我回复",waiting:"等待回复",todo:"今日待办",events:"今日日程",done:"已处理"};
  const accounts=[...new Set(Object.values(groups).flat().map(i=>i.account).filter(Boolean))];
  if(!accounts.includes(account))account="";
  const visible=i=>(!account||i.account===account)&&[i.title,i.detail,i.account].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  tab=tab||Object.keys(tabs).find(k=>groups[k].some(visible))||"todo";
  panel("今日工作 · "+localDay(Date.now()),'<div id="todayPane"><div class="workActions"><select id="workAccount" aria-label="筛选邮箱"><option value="">全部账号</option>'+
    accounts.map(a=>'<option>'+h(a)+'</option>').join("")+'</select><input type="search" id="workQuery" placeholder="搜索主题或联系人" aria-label="搜索主题或联系人">'+
    '<button id="workNew" class="primary">新建待办</button><button id="workReload">刷新</button></div><div id="workTabs"></div><div id="workLines"></div><p class="panelNote">回复建议依据最近 60 天内'+(data.limited?"最新 5,000 封":"已同步")+'邮件的最后收发方向推断，可能有遗漏。标记处理仅在本地生效。</p></div>');
  const back=()=>todayView(tab,account,query);
  const list=$("#workLines"),nav=$("#workTabs");
  $("#workAccount").value=account;
  $("#workAccount").onchange=e=>{account=e.target.value;draw();};
  $("#workQuery").value=query;
  $("#workQuery").oninput=e=>{query=e.target.value;draw();};
  $("#workNew").onclick=()=>editPlan({kind:"todo"},undefined,back);
  $("#workReload").onclick=back;
  function draw(){
    nav.innerHTML=Object.entries(tabs).map(([k,label])=>'<button data-count="'+groups[k].filter(visible).length+'" data-work="'+k+'" aria-pressed="'+(tab===k)+'">'+label+'<b>'+groups[k].filter(visible).length+'</b></button>').join("");
    for(const b of nav.children)b.onclick=()=>{tab=b.dataset.work;draw();};
    list.replaceChildren();list.scrollTop=0;
    const items=groups[tab].filter(visible);
    if(!items.length)list.innerHTML='<p class="emptyState">'+(query || account ? "当前条件下没有匹配项" : "暂无"+tabs[tab]+"事项")+'</p>';
    let n=0;
    function more(){
      list.querySelector(".moreWork")?.remove();
      for(const i of items.slice(n,n+40)){
        const line=document.createElement("div");
        line.className="workLine";
        const stamp=planStamp(i.time);
        const days=Math.floor((Date.now()-i.time)/86400000);
        const label=i.key&&days>0?(i.kind==="waiting"?"已等待 ":"已收到 ")+days+" 天":stamp;
        line.innerHTML='<button class="workDetail"><strong>'+h(i.title)+'</strong><small>'+h([i.detail,i.account].filter(Boolean).join(" · "))+'</small></button><time title="'+h(stamp)+'">'+h(label)+'</time>';
        const main=line.firstElementChild;
        main.title=i.title+" · "+(i.detail||"");
        main.onclick=()=>i.plan?editPlan(i.plan,localDay(i.time),back):openLinked(i.row);
        function action(label,fn){
          const b=document.createElement("button");b.textContent=label;
          b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){notice(e.message);}finally{b.disabled=false;}};
          line.append(b);
        }
        if(i.plan&&i.row)action("原邮件",()=>openLinked(i.row));
        if(i.plan?.kind==="todo")action("完成",async()=>{await call("savePlan",{id:i.plan.id,plan:{...i.plan,done:true}});await back();});
        if(i.alert)action("完成",async()=>{await call("remind",{key:i.alert.key});await back();});
        if(i.key){
          const existing=plans.find(t=>!t.done&&t.workKey===i.key);
          action(existing?"查看待办":"转待办",()=>editPlan(existing||{kind:"todo",title:("跟进 "+i.title).slice(0,180),contact:i.contact,row:i.row,workKey:i.key},undefined,back));
          action(tab==="done"?"恢复":"已处理",async()=>{
            await call("resolveWork",{key:i.key,done:tab!=="done"});
            groups[tab]=groups[tab].filter(x=>x!==i);
            groups[tab==="done"?i.kind:"done"].unshift(i);draw();
          });
        }
        list.append(line);
      }
      n+=40;
      if(n<items.length){
        const next=document.createElement("button");next.className="moreWork";next.textContent="显示更多";next.onclick=more;list.append(next);
      }
    }
    more();
  }
  draw();
}
$("#todayView").onclick=()=>todayView();
