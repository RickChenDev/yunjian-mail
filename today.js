function workIntent(row, out, automatic, override) {
  const kind=out?"waiting":"reply";
  if(override)return {kind:override==="skip"?"skip":kind,via:"手动",reason:override==="skip"?"你已标记无需回复":"你已指定继续跟进"};
  if(row.judgment){
    const {need,reason,quote}=row.judgment;
    return {kind:need?kind:"skip",via:"AI",reason:reason+" ·「"+quote+"」"};
  }
  const subject=(row.subject||"").trim(), body=(row.excerpt||"").replace(/\s+/g," ").trim();
  const skip=reason=>({kind:"skip",via:"本地",reason});
  if(automatic)return skip("系统通知或不可回复的邮箱地址");
  const content=body||subject;
  if(/无需回复|不用回[复信]|请勿回复|不必回复|no (?:response|reply) (?:is )?(?:needed|required)|do not reply/i.test(content))return skip("邮件明确说明不需要回复");
  if(/验证码|动态密码|登录提醒|安全代码|verification code|one.time password|促销|限时优惠|unsubscribe|退订/i.test(subject+" "+body))return skip("包含安全通知、推广或订阅标记");
  if(/^(?:re[:：]\s*)?(?:你好[，, ]*)?(?:这是)?(?:一封)?测试(?:邮件)?[。.!！\s\d]*$|^(?:test|testing)(?: email)?[.! \d]*$/i.test(content))return skip("内容为测试邮件");
  if(/^(?:好的|知道了|收到|已收到|已解决|已确认|明白|谢谢|感谢|thanks?|thank you|noted|confirmed|ok)[，,。.!！\s]*(?:谢谢|感谢|thanks?|thank you|已收到)?[。.!！\s]*$/i.test(content))return skip("仅确认收到、致谢或告知已完成");
  const rules=[
    [/请(?:您|帮忙|尽快|协助|再次)?(?:核对|确认|审批|审核|签署|批准)|please (?:confirm|approve|review)/i,"请求确认或审批"],
    [/请(?:您|帮忙|尽快|协助)?(?:提供|补充|发送|报价|告知|安排|提交|处理|查收并)|please (?:send|provide|share|submit)/i,"请求提供资料或办理事项"],
    [/请.{0,12}(?:回复|答复|反馈|回信)|期待.{0,5}回复|催办|进展如何|please (?:reply|respond)|following up/i,"请求回复或跟进进展"],
    [/请问|能否|是否可以|可否|什么时候|何时|多久|多少钱|[吗呢么][?？]|[?？](?:\s|$)|\b(?:could|would|can) you\b/i,"提出问题"],
  ];
  for(const [pattern,label] of rules){
    const m=pattern.exec(content);
    if(!m)continue;
    const quote=content.slice(Math.max(0,m.index-12),m.index+m[0].length+18).trim();
    return {kind,via:"本地",reason:(out?"你":"对方")+label+" ·「"+quote+"」"};
  }
  return skip(body?"正文节选未发现明确的问题或请求":"无可用正文，主题未发现明确请求");
}
// Suggestions are local and never change read flags or send replies.
function workBuckets(data, plans, reminders, now = Date.now()) {
  const today=localDay(now), groups={urgent:[],reply:[],waiting:[],skip:[],todo:[],events:[],done:[]};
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
      if(address===own)continue;
      const conversation=JSON.stringify([row.source,address,row.conversationId||row.thread||subject||row.key]);
      if(seen.has(conversation))continue;
      seen.add(conversation);
      const key=JSON.stringify([row.key,address]);
      const item={key,row,contact:address,title:row.subject||"无主题",time:+new Date(row.date),account:row.source,
        detail:(out?"发给 ":"来自 ")+address,...workIntent(row,out,automated.test(address),data.manual?.[key])};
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
  let groups=workBuckets(data,plans,reminders);
  const tabs={urgent:"已到期",reply:"建议回复",waiting:"建议跟进",skip:"无需回复",todo:"今日待办",events:"今日日程",done:"已处理"};
  const accounts=[...new Set(Object.values(groups).flat().map(i=>i.account).filter(Boolean))];
  if(!accounts.includes(account))account="";
  const visible=i=>(!account||i.account===account)&&[i.title,i.detail,i.account].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  tab=tab||["urgent","reply","waiting","todo","events","skip","done"].find(k=>groups[k].some(visible))||"todo";
  panel("今日工作 · "+localDay(Date.now()),'<div id="todayPane"><div class="workActions"><select id="workAccount" aria-label="筛选邮箱"><option value="">全部账号</option>'+
    accounts.map(a=>'<option>'+h(a)+'</option>').join("")+'</select><input type="search" id="workQuery" placeholder="搜索主题或联系人" aria-label="搜索主题或联系人">'+
    '<button id="workNew" class="primary">新建待办</button><button id="workReload">刷新</button></div><div id="workTabs"></div><div class="workMode"><span id="workMode" role="status"></span><button id="moreJudgments" hidden>继续 AI 判断</button></div><div id="workLines"></div><p class="panelNote">仅分析近 60 天内'+(data.limited?"最新 5,000 封":"已同步")+'邮件的最新往来，结果可能有误。标记仅在本机生效。</p></div>');
  const back=()=>todayView(tab,account,query);
  function viewMail(row){
    const offset=list.scrollTop;
    return openLinked(row,async()=>{
      await back();
      const target=$("#workLines");
      if(!target)return;
      while(target.scrollHeight-target.clientHeight<offset && target.querySelector(".moreWork"))target.querySelector(".moreWork").click();
      target.scrollTop=offset;
    });
  }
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
        const label=i.key&&i.kind!=="skip"&&tab!=="done"&&days>0?i.kind==="waiting"?days+" 天前发出":days+" 天前收到":stamp;
        line.innerHTML='<button class="workDetail"><strong>'+h(i.title)+'</strong><small>'+h([i.detail,i.account].filter(Boolean).join(" · "))+'</small>'+(i.key?'<span class="workWhy"><b>'+h(i.via)+'</b>'+h((tab==="done"?"你已标记处理 · ":"")+i.reason)+'</span>':"")+'</button><time title="'+h(stamp)+'">'+h(label)+'</time>';
        const main=line.firstElementChild;
        main.title=i.title+" · "+(i.detail||"");
        main.onclick=()=>i.plan?editPlan(i.plan,localDay(i.time),back):viewMail(i.row);
        function action(label,fn){
          const b=document.createElement("button");b.textContent=label;
          b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){notice(e.message);}finally{b.disabled=false;}};
          line.append(b);
        }
        if(i.plan&&i.row)action("原邮件",()=>viewMail(i.row));
        if(i.plan?.kind==="todo")action("完成",async()=>{await call("savePlan",{id:i.plan.id,plan:{...i.plan,done:true}});await back();});
        if(i.alert)action("完成",async()=>{await call("remind",{key:i.alert.key});await back();});
        if(i.key){
          const existing=plans.find(t=>!t.done&&t.workKey===i.key);
          action(existing?"查看待办":"转待办",()=>editPlan(existing||{kind:"todo",title:("跟进 "+i.title).slice(0,180),contact:i.contact,row:i.row,workKey:i.key},undefined,back));
          if(tab!=="done"){
            const select=document.createElement("select");
            select.className="workAdjust";
            select.setAttribute("aria-label","调整建议或设置提醒");
            select.innerHTML='<option value="">调整</option><option value="'+(i.kind==="skip"?"follow":"skip")+'">'+(i.kind==="skip"?"继续跟进":"无需回复")+'</option>'+
              (i.via==="手动"?'<option value="auto">恢复自动判断</option>':'')+'<option value="later">稍后提醒</option>';
            select.onchange=async()=>{
              const kind=select.value;select.value="";
              if(!kind)return;
              if(kind==="later")return remindRow(i.row,i.account,i.row.box,back);
              try{
                await call("resolveWork",{key:i.key,kind});
                data.manual[i.key]=kind==="auto"?null:kind;
                groups=workBuckets(data,plans,reminders);draw();
              }catch(e){notice(e.message);}
            };
            line.append(select);
          }
          action(tab==="done"?"恢复":"已处理",async()=>{
            await call("resolveWork",{key:i.key,done:tab!=="done"});
            data.ignored=data.ignored.filter(k=>k!==i.key);
            if(tab!=="done")data.ignored.push(i.key);
            groups=workBuckets(data,plans,reminders);draw();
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
  const pending=new Map(), status=$("#workMode"), next=$("#moreJudgments");
  for(const item of [...groups.reply,...groups.waiting,...groups.skip].sort((a,b)=>b.time-a.time)){
    if(item.via!=="本地"||!data.authorized.includes(item.account))continue;
    if(!pending.has(item.account))pending.set(item.account,new Map());
    pending.get(item.account).set(item.row.key,item.row);
  }
  const active=()=>list.isConnected && $("#panel").open;
  async function analyze(){
    next.hidden=true;
    let failed=false;
    for(let round=0;round<3 && active();round++){
      const batch=[...pending].find(([,items])=>items.size);
      if(!batch)break;
      const [owner,queue]=batch, keys=[...queue.keys()].slice(0,8);
      status.textContent="AI 正在判断第 "+(round+1)+" 批，未完成的邮件暂用本地规则。";
      try {
        const answers=await call("judgeWork",{owner,keys});
        if(!active())return;
        for(const key of keys){
          if(answers[key])queue.get(key).judgment=answers[key];
          else failed=true;
          queue.delete(key);
        }
        const top=list.scrollTop;
        groups=workBuckets(data,plans,reminders);
        draw();list.scrollTop=top;
      } catch {
        if(active())status.textContent="AI 调用失败或额度不足，未完成的邮件使用本地规则。可刷新重试。";
        return;
      }
    }
    if(!active())return;
    const left=[...pending.values()].reduce((sum,q)=>sum+q.size,0);
    next.hidden=!left;
    status.textContent=(!data.ai?"AI 未开启，使用本地规则。":!data.authorized.length?"使用本地规则。可在 AI 设置中为账号勾选「回复判断」。":
      "已授权账号使用 AI，其余使用本地规则。")+(failed?"部分依据无法核实，已用本地规则。":"")+(left?"另有 "+left+" 封暂用本地规则。":"");
  }
  next.onclick=analyze;
  analyze();
}
$("#todayView").onclick=()=>todayView();
