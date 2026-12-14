// Recompute on opening a profile. Never treat a quoted reply as a new request.
function contactSignals(evidence, address, now = Date.now()) {
  const seen = new Set(), threads = new Map(), replies = [], peers = new Map();
  const topics = new Map(), identity = new Map();
  const own = new Set(synced().map(a => accountAddress(a.email).toLowerCase()));
  const messages = [], progress = [], roles = new Map();
  let chinese = 0, english = 0, current = 0, previous = 0;
  for (const item of evidence) {
    const {row, outgoing, stamp} = item;
    const subject = (row.subject || "").replace(/^((re|fw|fwd|回复|转发)\s*[:：]\s*)+/i, "").trim();
    const parts = (item.excerpt || "").split(/^(?:>+|[- ]{2,}(?:original message|原始邮件)|On .{1,200} wrote:|发件人[:：]|From:\s)/im);
    const text = parts[0].trim();
    const key = JSON.stringify([row.source, outgoing, stamp || row.id, subject, text]);
    if (seen.has(key)) continue;
    seen.add(key);
    const msg = {row, outgoing, stamp, subject, text, i:messages.length};
    messages.push(msg);
    const age = now - stamp * 1000;
    if (stamp && age >= 0 && age < 30 * 86400000) current++;
    else if (stamp && age >= 30 * 86400000 && age < 60 * 86400000) previous++;
    const thread = JSON.stringify([row.source, row.thread || subject || row.id]);
    if (!threads.has(thread)) threads.set(thread, []);
    threads.get(thread).push(msg);
    for (const [topic, pattern] of [
      ["报价", /报价|询价|quotation|\brfq\b|pricing/i],
      ["订单", /订单|采购单|purchase order|\bPO[- #]?\d+/i],
      ["交付", /发货|交期|物流|运单|shipment|delivery/i],
      ["合同", /合同|协议|contract|agreement/i],
      ["付款", /发票|付款|对账|invoice|payment/i],
      ["项目", /项目|方案|评审|project|proposal/i],
      ["售后", /售后|维修|退货|warranty|refund/i],
    ]) {
      if (pattern.test(subject + " " + text.slice(0,450)) && !topics.has(topic)) topics.set(topic,msg);
    }
    const fact = text.split(/[\n。！？!?]+/).map(x=>x.trim()).find(x=>
      /已(?:经)?(?:确认|签署|完成|付款|发货|安排|收到|寄出|通过|取消|延期|提交)|预计.{0,30}(?:交付|发货|完成)|订单号|tracking number|has been (?:shipped|approved|confirmed)|payment received/i.test(x));
    if (fact && progress.length<3) progress.push({msg,text:fact.slice(0,140)});
    if (!outgoing) {
      if (/贵司.{0,12}(?:报价|产品)|请.{0,6}(?:报价|提供报价)|我(?:司|们)(?:想|需|计划)?采购|please (?:quote|send (?:us )?(?:a |your )?quotation)/i.test(text)) {
        if (!roles.has("潜在客户")) roles.set("潜在客户",msg);
      }
      if (/我(?:司|们)的?报价|请查收.{0,8}报价|贵司.{0,10}采购订单|our (?:quotation|price list)/i.test(text)) {
        if (!roles.has("供应商")) roles.set("供应商",msg);
      }
    }
    if (outgoing) {
      for (const a of new Set(item.recipients || row.recipients || [])) {
        if (typeof a !== "string" || !a.includes("@")) continue;
        const peer = a.toLowerCase();
        if (peer !== address && !own.has(peer) && !peers.has(peer)) peers.set(peer,msg);
      }
      continue;
    }
    const sample = subject + " " + text.slice(0,350);
    if ((sample.match(/[\u4e00-\u9fff]/g)||[]).length >= 4) chinese++;
    else if ((sample.match(/[a-z]{2,}/gi)||[]).length >= 4) english++;
    const signature = (parts.length === 1 && item.tail && !/From:|发件人|Original Message/i.test(item.tail) ? item.tail : text.slice(-500));
    for (const [field, regex] of [
      ["company", /(?:公司(?:名称)?|company)\s*[:：]\s*([^\r\n|,，;；]{2,55})/i],
      ["company", /(?:^|\n)\s*([^\n|，。]{2,38}(?:有限公司|集团公司|Co\.,? Ltd\.?|Inc\.|GmbH))\s*$/im],
      ["position", /(?:职位|职务|title|position)\s*[:：]\s*([^\n|,，;；]{2,35})/i],
      ["position", /(?:^|\n|\|)\s*((?:采购|销售|项目|产品|运营|技术)(?:经理|主管|总监|工程师)|(?:sales|project|purchasing|procurement) manager)\s*(?:\n|\||$)/i],
      ["phone", /(?:手机|电话|mobile|tel|phone)\s*[:：]?\s*(\+?\d[\d() -]{5,23}\d)/i],
    ]) {
      const value = signature.match(regex)?.[1]?.trim();
      if (value && !identity.has(field)) identity.set(field,{value,msg});
    }
  }
  const actions = [];
  for (const chain of threads.values()) {
    for (let i=1;i<chain.length;i++) {
      const newer=chain[i-1], older=chain[i];
      if (older.outgoing && !newer.outgoing && older.stamp && newer.stamp > older.stamp)
        replies.push(newer.stamp-older.stamp);
    }
    const last=chain[0];
    if (/^(?:no[-_.]?reply|donotreply|notification[s]?|mailer-daemon)@/i.test(address)) continue;
    const sentences=last.text.split(/[\r\n]+|(?<=[。！？!?])/).map(x=>x.trim()).filter(Boolean);
    const request=sentences.find(x=>/请(?:您|你|尽快|于|在|帮忙|协助)?(?:确认|回复|提供|发送|安排|提交|审核|更新)|能否|是否可以|please (?:send|confirm|provide|review|reply)|could you|can you|[?？]$/i.test(x));
    const promise=sentences.find(x=>/我(?:们)?(?:会|将|承诺)|\b(?:we|i)(?: will|'ll)\b/i.test(x));
    if (!request && !promise) continue;
    const mine=request ? !last.outgoing : !!last.outgoing;
    actions.push({msg:last, label:mine ? "我方待核对" : "待对方反馈", text:(request || promise).slice(0,150)});
  }
  replies.sort((a,b)=>a-b);
  const median = replies.length ? (replies[Math.floor((replies.length-1)/2)]+replies[Math.floor(replies.length/2)])/2 : 0;
  return {messages,topics,identity,actions,progress,roles,peers,current,previous,median,
    language:chinese+english===0 ? "" : chinese===english ? "中英文" : chinese>english ? "中文" : "英文"};
}

function renderInsights({address,name,fields,evidence,person}) {
  const root = $("#profileInsights");
  const {messages,topics,identity,actions,progress,roles,peers,current,previous,median,language} = contactSignals(evidence,address);
  const last = messages[0];
  const day = msg => msg.stamp ? localDay(msg.stamp*1000) : "日期未知";
  const source = (msg,label="原邮件") => '<button class="sourceLink" data-proof="'+msg.i+'" title="'+h(day(msg)+" · "+msg.row.subject)+'">'+h(label)+'</button>';
  const task = msg => '<button data-follow="'+msg.i+'">转待办</button>';
  const automated = /^(no[-_.]?reply|donotreply|notifications?|mailer-daemon)@/i.test(address);
  const idle = last?.stamp ? Math.floor((Date.now()/1000-last.stamp)/86400) : 0;
  const hints = [];
  if (fields.relationship) hints.push(h(fields.relationship));
  else if (automated) hints.push("疑似自动通知");
  else if (roles.size===1) {
    const [[role,msg]]=roles;
    hints.push("可能是"+role+" "+source(msg));
  }
  else if (messages.some(m=>m.outgoing) && messages.some(m=>!m.outgoing)) hints.push("双向往来");
  if (language) hints.push("来信以"+language+"为主");
  if (median) hints.push("对方回复中位时长约 "+(median<3600 ? Math.ceil(median/60)+" 分钟" : (median/3600).toFixed(1)+" 小时"));
  if (idle>=30) hints.push("已 "+idle+" 天未联系");
  const details = [];
  for (const [k,label] of [["company","公司"],["position","职位"],["phone","电话"]]) {
    const hint=identity.get(k);
    if (fields[k] && k==="phone") details.push(label+" · "+h(fields[k]));
    else if (!fields[k] && hint) details.push(label+"线索 · "+h(hint.value)+" "+source(hint.msg));
  }
  $("#profileLatest").innerHTML =
    '<div class="profileOverview"><div class="profileLine"><strong>最近沟通</strong><button id="profileAI">AI 深度分析</button></div>' +
    (last ? '<p>'+source(last,last.subject||"无主题")+'</p><small>'+day(last)+' · '+(last.outgoing?"我方发出":"对方来信")+'</small>'
      : '<p>还没有同步到往来邮件。</p>') +
    '</div><div id="profileAnalysis"></div>';
  const items = actions.map(({msg,label,text}) =>
    '<div class="profileLine followLine"><div><small>'+label+' · '+day(msg)+'</small><div>'+h(text)+'</div></div>'+source(msg)+task(msg)+'</div>');
  $("#profileRequests").innerHTML = items.length
    ? '<h4>可能需要跟进</h4><small>从邮件中提取，确认后可转为待办。</small>' + items.slice(0,3).join("") +
      (items.length > 3 ? '<details><summary>另有 '+(items.length-3)+' 条线索</summary>'+items.slice(3).join("")+'</details>' : "")
    : !fields.next && !$("#personProfile [data-linked]") ? '<p class="planEmpty">暂无跟进事项。需要回访时，点击「新建待办」。</p>' : "";
  $("#profileFacts").innerHTML = [
    '<h4>联系信息</h4><p>邮箱　'+h(address)+'</p>',
    ...details.map(line => '<p>'+line+'</p>'),
    fields.business ? '<p>业务重点　'+h(fields.business)+'</p>' : "",
    hints.length ? '<h4>往来特点</h4><p>'+hints.join("　·　")+'</p>' : "",
    peers.size ? '<div class="profileTopics">共同收件人　'+[...peers].slice(0,5).map(([a,msg])=>source(msg,a)).join("")+'</div>' : "",
    last ? '<small>近 30 天 '+current+' 封，上个 30 天 '+previous+' 封。基于最近 '+evidence.length+' 封本地邮件节选估算。</small>' : ""
  ].join("");
  $("#profileHistory").innerHTML =
    (topics.size ? '<div class="profileTopics">常谈主题　'+[...topics].map(([label,msg])=>source(msg,label)).join("")+'</div>' : "") +
    (progress.length ? '<details><summary>业务进展摘录 · '+progress.length+'</summary>'+progress.map(({msg,text})=>
      '<div class="profileLine followLine"><div><small>'+day(msg)+(msg.outgoing?" · 我方":" · 对方")+'</small><div>'+h(text)+'</div></div>'+source(msg)+'</div>').join("")+'</details>' : "");
  root.onclick = e => {
    const b=e.target.closest("button");
    if (!b) return;
    if (b.dataset.proof) return openLinked(messages[b.dataset.proof].row);
    if (b.dataset.follow) {
      const msg=messages[b.dataset.follow];
      editPlan({kind:"todo",title:("跟进 "+name+" · "+(msg.subject||"邮件")).slice(0,180),
        contact:address,row:linkedRow(msg.row,msg.row.source,msg.row.box)},undefined,()=>showProfile(person));
    }
  };
  const ai=$("#profileAI");
  ai.disabled=!last;
  ai.onclick=()=>profileAnalysis($("#profileAnalysis"),messages,source,task);
}

async function profileAnalysis(host,messages,source,task) {
  if (host.childElementCount) { host.replaceChildren(); return; }
  const {config} = await call("aiConfig");
  if (!host.isConnected) return;
  if (!config.enabled) {
    host.innerHTML='<p>本地画像可直接使用。深度分析需要先配置 AI 接口。</p><button>打开 AI 设置</button>';
    host.querySelector("button").onclick=aiSettings;
    return;
  }
  const owners=[...new Set(messages.map(m=>m.row.source))];
  host.innerHTML='<label>仅分析这个账号 <select id="analysisOwner">'+owners.map(o=>'<option>'+h(o)+'</option>').join("")+
    '</select></label><p>仅本次授权。将下方邮件节选发送至 '+h(config.endpoint)+' · '+h(config.model)+
    '。不含附件文件，请先移除敏感信息。</p><textarea rows="6" aria-label="待发送的邮件节选"></textarea><button class="primary" id="runProfile">确认发送并分析</button><div aria-live="polite" id="analysisResult"></div>';
  const owner=host.querySelector("select"), input=host.querySelector("textarea"), run=host.querySelector("#runProfile"), out=host.querySelector("#analysisResult");
  if (owners.includes(email)) owner.value=email;
  let version=0, batch=[];
  async function analyze(cachedOnly) {
    const ticket=++version;
    run.disabled=!cachedOnly;
    out.textContent=cachedOnly?"":"正在分析…";
    try {
      const result=await call("aiCall",{kind:"profile",email:owner.value,endpoint:config.endpoint,model:config.model,
        input:input.value,confirmed:!cachedOnly,cachedOnly});
      if (!host.contains(out) || ticket!==version || !result) return;
      const items=JSON.parse(result.replace(/^\s*```(?:json)?|\s*```\s*$/gi,""));
      if (!Array.isArray(items)) throw Error("需要带来源编号的分析结果");
      const lines=items.slice(0,8).map(item=>{
        const m=batch[Number(item?.来源)-1];
        if (!m || !item.内容 || !item.类别) return "";
        return '<div class="profileLine followLine"><div><strong>'+h(item.类别)+'</strong><div>'+h(item.内容)+'</div></div>'+source(m)+task(m)+'</div>';
      }).join("");
      out.innerHTML='<p>'+(cachedOnly?"已保存的分析":"AI 分析")+' · 请核对原邮件，编辑资料可记录纠正内容。</p>'+(lines||"没有足够的证据。");
    } catch(error) {
      if (ticket===version) out.textContent=error instanceof SyntaxError?"AI 返回格式不正确，无法核对来源。":error.message;
    } finally {
      if (ticket===version) run.disabled=false;
    }
  }
  owner.onchange=()=>{
    batch=messages.filter(m=>m.row.source===owner.value).slice(0,12);
    input.value=batch.map((m,i)=>JSON.stringify({编号:i+1,日期:m.row.date,方向:m.outgoing?"我方发出":"对方来信",
      主题:m.subject.slice(0,150),正文:m.text.slice(0,850)})).join("\n");
    analyze(true);
  };
  input.oninput=()=>{version++;run.disabled=false;out.replaceChildren();};
  run.onclick=()=>analyze(false);
  owner.onchange();
}
