using System;
using System.IO;
using System.Threading.Tasks;

partial class MailWindow {
    bool simulateDownload;
    async Task TestInteractions() {
        var log=Path.Combine(Base,"../interactions.log");
        File.WriteAllText(log,"");
        async Task Check(string name,string action,string assertion) {
            var run=await Web.ExecuteScriptAsync("(()=>{try{"+action+";return true}catch(e){return e.message}})()");
            if(run!="true")throw new Exception(name+" "+run);
            await Task.Delay(280);
            var result=await Web.ExecuteScriptAsync("(()=>{try{return ("+assertion+") && !faults.length || [faults,document.querySelector('#notice')?.textContent]}catch(e){return e.message}})()");
            File.AppendAllText(log,name+" "+result+"\n");
            if(result!="true")throw new Exception(name+" "+result);
        }
        var cached=Newtonsoft.Json.Linq.JObject.Parse(@"{'folders':[{'id':'Sent Messages','name':'Sent Messages'},{'id':'test','name':'Projects/Drafts'}]}");
        var shown=PreviewForDisplay(cached)["folders"];
        if((string)shown[0]["name"]!="已发送"||(string)shown[0]["id"]!="Sent Messages"||
           (string)shown[1]["name"]!="Projects/Drafts"||(string)cached["folders"][0]["name"]!="Sent Messages"||
           FolderCaption("Drafts")!="草稿箱"||FolderCaption("Deleted Messages")!="已删除"||
           FolderCaption("Junk")!="垃圾邮件"||FolderCaption("Sent Reports")!="Sent Reports")
            throw new Exception("folder captions");
        File.AppendAllText(log,"folder captions true\n");
        Width=980;Height=640;
        await Task.Delay(820);
        await Check("home reset",@"window.faults=[];
          addEventListener('error',e=>faults.push(e.message));
          addEventListener('unhandledrejection',e=>faults.push(String(e.reason)));
          window.tap=q=>{const el=$(q); if(!el || el.disabled || !el.offsetWidth) throw Error(q+' unavailable'); el.click()};
          filters();tap('#resetSearch')","!email && !$('#home').hidden");
        await Check("security page","safetyPage()","!!$('[data-safe=backup]') && !!$('[data-safe=restore]')");
        await Check("security form","tap('[data-safe=autoOn]')","$('#dataSecret').elements.repeat.minLength===10");
        await Check("password mismatch","$('#dataSecret').elements.password.value='1234567890';$('#dataSecret').elements.repeat.value='1234567899';$('#dataSecret').requestSubmit()","$('#dataSecret [role=status]').textContent.includes('不一致')");
        await Check("security back","tap('#cancelSecret')","!!$('[data-safe=integrity]')");
        await Check("security close","$('#panel').close()","!$('#panel').open");
        await Check("release badge","prefs.updates=true;checkUpdates(true)","availableUpdate==='9.0.0' && !$('#panel').open");
        await Check("manual update","versions()","$('#downloadUpdate').textContent==='立即更新'");
        await Check("update highlights","", "$('.releaseNotes h4').textContent==='同步状态与一键更新' && document.querySelectorAll('.releaseNotes li').length===3 && !$('.releaseNotes details').open && !releaseNotes('- <img src=x>').includes('<img')");
        await Check("mute updates","tap('#disableUpdates');checkUpdates(true)","!availableUpdate && !JSON.parse(localStorage.getItem('view-settings')).updates && $('#skipRelease').hidden");
        await Check("manual while muted","versions()","$('#disableUpdates').checked && !availableUpdate && !$('#downloadUpdate').disabled");
        await Check("restore updates","tap('#disableUpdates')","availableUpdate==='9.0.0' && prefs.updates");
        await Check("progress unknown","releaseProgress({received:100})","!$('#releaseProgress').hasAttribute('value')");
        simulateDownload=true;
        await Check("progress measured","tap('#downloadUpdate')","updatingNow && $('#releaseProgress').position===0.4 && $('#releaseStatus').textContent.includes('40%')");
        using(var image=File.Create(Path.Combine(Base,"../update-preview.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("cancel download","tap('#panel .dialogFoot .close')","!updatingNow && !$('#panel').open");
        if(updateRequest!=null||prepared!=null)throw new Exception("update still active");
        simulateDownload=false;
        await Check("manual after cancellation","versions()","!!$('#downloadUpdate')");
        await Check("progress verify","releaseProgress({stage:'verify'})","$('#releaseStatus').textContent.includes('校验')");
        using(var input=new MemoryStream(new byte[130000])){
            if((await ReadRelease(input,input.Length,System.Threading.CancellationToken.None)).Length!=130000)throw new Exception("download size");
            input.Position=0;
            try{await ReadRelease(input,input.Length+1,System.Threading.CancellationToken.None);throw new Exception("short download");}catch(IOException){}
            using var cancelled=new System.Threading.CancellationTokenSource();
            cancelled.Cancel();
            try{await ReadRelease(input,input.Length,cancelled.Token);throw new Exception("cancel download");}catch(OperationCanceledException){}
        }
        await Check("skip release","tap('#skipRelease');checkUpdates(true)","!availableUpdate && !$('#panel').open");
        await Check("manual after skip","versions()","!!$('#downloadUpdate')");
        await Check("blocked test download","tap('#downloadUpdate')","!$('#downloadUpdate').disabled && $('#releaseStatus').textContent.includes('未完成')");
        await Check("later","tap('#panel .dialogFoot .close')","!$('#panel').open");
        await Check("demo","tap('#demo')","$('.row') && !$('#moreTools').hidden");
        await Check("overflow","tap('#moreTools')","$('#extraTools button') && $('#toolbar').scrollWidth<=$('#toolbar').clientWidth");
        await Check("overflow link","all('#extraTools button').find(b=>b.textContent==='添加邮箱').click()","!$('#home').hidden && !orderedRows.length");
        await Check("toolbar placement","","!$('#workchat') && !$('#toolbar #advanced') && !!$('#sortbar #advanced') && $('#clearView').hidden");
        await Check("read","tap('#demo');tap('.row')","!!active");
        await Check("html quote","","quotedText({html:'<style>bad</style><p>Hello<br>world</p>'})==='Hello\\nworld'");
        await Check("file cards",@"const f={name:'example.txt',size:12};prefetchedFiles.set(f,new TextEncoder().encode('preview test'));
          attachFiles([f,{name:'archive.zip',size:2048},{name:'huge.pdf',size:35000000},{name:'report.xlsx',size:20480}],{})",
          "all('.attachmentRow').length===4 && all('.showAttachment').length===2 && all('.saveAttachment').length===4 && $('.attachmentInfo small').textContent.includes('12 B') && $('.attachmentGrid').scrollWidth<=$('.attachmentGrid').clientWidth");
        await Check("click file","tap('.showAttachment')","$('.attachmentStage').textContent.includes('preview test')");
        await Check("save separate",@"$('.attachmentViewer').close();const originalMail=window.mail;
          window.mail=async(op,p)=>{window.lastAction=op;return {value:true}};tap('.attachmentRow .saveAttachment');window.mail=originalMail",
          "lastAction==='download' && !$('.attachmentViewer[open]')");
        await Web.ExecuteScriptAsync("$('#attachments').replaceChildren()");
        await Check("AI home","$('#aiHub').click()","!!$('#aiDesk') && !$('#aiForm') && all('.aiGrid button').length===6");
        await Check("AI reports","tap('[data-report=daily]')","$('[data-report=daily]').getAttribute('aria-pressed')==='true'");
        await Check("AI logs","tap('#aiHistory')","!!$('#aiLogs')");
        await Check("AI return","tap('.panelBack')","!!$('#aiSetup')");
        await Check("AI config","tap('#aiSetup')","!!$('#tools[open] #aiForm') && $('#generalPane').hidden && !$('#panel').open");
        await Check("settings size",@"const box=()=>['offsetTop','offsetLeft','offsetWidth','offsetHeight'].map(k=>$('#tools')[k]).join(',');
          window.initialBox=box();window.settingsBox=box;tap('#generalTab')","initialBox===settingsBox() && $('#savePrefs').getBoundingClientRect().bottom<=innerHeight");
        await Check("AI settings tabs","tap('#generalTab');tap('#aiTab')","initialBox===settingsBox() && !$('#aiPane').hidden && !$('#aiForm').elements.enabled.checked");
        await Check("AI save local fixture",@"const v=$('#aiForm').elements;v.enabled.checked=true;v.endpoint.value='https://example.invalid/v1';v.model.value='fake';$('#aiForm').requestSubmit()","!$('#tools').open");
        await Check("AI preview","$('#aiHub').click()","!!$('#aiDesk')");
        await Check("AI summary","tap('[data-kind=summary]')","$('#aiInput').value.includes(selected.subject) && !$('#aiAnswer').textContent");
        await Check("AI mock","tap('#askAI')","$('#aiAnswer').textContent==='模拟结果'");
        await Web.ExecuteScriptAsync("$('#panel').close()");
        await Check("reply focus","tap('#toolbar [data-do=reply]')","document.activeElement===$('#editor') && $('#editor').textContent.includes('原始邮件')");
        await Check("select","$('#compose').close();$('.rowCheck').click()","selectedSet.size===1 && !$('#batch').hidden && $('#toolbar [data-do=reply]').disabled");
        await Check("delete scope","tap('#toolbar [data-do=trash]')","noticeNode.textContent.includes('示例邮件不能移动')");
        await Check("cancel","tap('#batch [data-act=\"6\"]')","!selectedSet.size && !$('#toolbar [data-do=reply]').disabled");
        await Check("filter","tap('[data-filter=unread]')","!active && filter==='unread' && !$('#clearView').hidden");
        await Check("toggle","tap('[data-filter=unread]')","!filter && orderedRows.length===sample.length");
        await Check("removed manager","tap('#commands')","!$('#organize') && !all('#cmdResults button').some(b=>['管理','邮件管理'].includes(b.textContent)) && !!$('#manage')");
        await Check("reminder command","all('#cmdResults button').find(b=>b.textContent==='稍后提醒').click()","$('#panel[open] h3').textContent.includes('稍后提醒')");
        await Check("attachment command","$('#panel').close();tap('#commands');all('#cmdResults button').find(b=>b.textContent==='附件中心').click()","!!$('#fileQ') && !$('.panelBack')");
        await Check("duration",@"editPlan({kind:'event'});const f=$('#planEdit').elements;
          f.start.value='2026-12-14T08:00';f.end.value='2026-12-14T09:30';f.end.onchange();
          f.start.value='2026-12-14T11:00';f.start.onchange()","$('#planEdit').elements.end.value==='2026-12-14T12:30'");
        await Check("sync center","$('#panel').close();tap('#commands');all('#cmdResults button').find(b=>b.textContent==='同步中心').click()","!!$('#syncPane') && !!$('[data-op=library]')");
        RecordSync("first",null,null);
        var stamp=(long)Health("first")["success"];
        RecordSync("first",SyncProblem(new TimeoutException()),"收件箱");
        RecordSync("second",null,null);
        if((long)Health("first")["success"]!=stamp||(string)Health("first")["problem"]!="timeout" ||
            (string)Health("second")["problem"]!=null||Health("second")["success"]==null)
            throw new Exception("independent sync state");
        await Check("account health",@"drawLibrary({health:[{owner:'hello@example.com',enabled:true,success:Date.now()},
          {owner:'Outlook · case@example.com',enabled:true,problem:'auth'},
          {owner:'team@example.com',enabled:true,problem:'timeout',folder:'收件箱',success:Date.now()-3600000}],
          stats:[{owner:'hello@example.com',count:128,bytes:2048000}],stage:'账号同步异常，点击查看',errors:2,syncedCount:12,root:'D:/YunjianMail',cached:3,bytes:4096000})",
          "all('[data-health]').length===3 && all('[data-health] button').map(b=>b.textContent).join(',')==='重新登录,重试'");
        using(var image=File.Create(Path.Combine(Base,"../sync-health.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("pause local sync","tap('[data-op=pause]')","!$('[data-op=pause]') && $('[data-op=resume]').textContent==='继续同步'");
        await Check("resume local sync","tap('[data-op=resume]')","!!$('[data-op=pause]')");
        await Check("sync refresh","tap('[data-op=library]')","!!$('#syncStage') && !!$('#syncPane input[readonly]')");
        await Check("fixture",@"$('#panel').close();window.queries=0;
          window.mail=async(op,p)=>({value:op==='folders'?[{id:1,name:'收件箱',count:1}]:op==='list'?sample:op==='search'?(queries++,sample.slice(0,1)):[]});
          info.accounts=[{email:'demo@example.invalid',address:'demo@example.invalid'}];resetCache();openBox(combined)","rows.length===sample.length");
        await Check("compose layout","tap('#write')","!$('#library,#outbox,#delay,#writerOptions') && !!$('#when') && $('#sender').offsetHeight<34");
        await Check("initial focus","", "document.activeElement===$('#address-to')");
        await Check("bad recipient","$('#address-to').value='missing-domain@';$('#letter').requestSubmit()","!$('.mailDialog') && document.activeElement===$('#address-to') && $('#address-to').value==='missing-domain@'");
        await Web.ExecuteScriptAsync("$('#address-to').value=''");
        await Check("paste recipients",@"const f=$('#letter').elements;const data=new DataTransfer();
          data.setData('text/plain','Ada <ada@example.invalid>;bob@example.invalid，cee@example.invalid');
          f.to.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true}));
          f.cc.value='copy@example.invalid';f.cc.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
          f.bcc.value='hidden@example.invalid';f.bcc.dispatchEvent(new Event('blur'))",
          "all('.addressChip').length===5 && letterData().to.length===3 && letterData().cc.length===1 && letterData().bcc.length===1");
        await Check("remove recipient","tap('.addressChip button')","letterData().to.join(',')==='bob@example.invalid,cee@example.invalid'");
        await Check("draft list",@"const saved=letterData(), bridge=window.mail;
          window.mail=async(op,p)=>op==='outbox'?{value:[{...saved,state:'draft'}]}:op==='draftOpen'?{value:saved}:bridge(op,p);
          $('#compose').close();showOutbox()","!!$('[data-task]')");
        await Check("reopen addresses","tap('[data-task]')","all('.addressChip').length===4 && letterData().to.length===2 && letterData().bcc[0]==='hidden@example.invalid'");
        await Check("new letter","$('#compose').close();tap('#write')","!$('.addressChip') && $('#letter').elements.to.required");
        await Web.ExecuteScriptAsync("$('#compose').close()");
        await Check("enter",@"const input=$('#search');input.value='demo';input.oninput();
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))","archiveOpen && rows.length===1 && queries===1");
        await Check("compact filters","$('#column').style.width='250px'","$('#sortbar').scrollWidth<=$('#sortbar').clientWidth && $('#title').offsetWidth>45 && $('#clearView').offsetWidth>0");
        await Check("same inbox","tap('#combined')","!archiveOpen && !$('#search').value && rows.length===sample.length");
        await Check("dates","tap('#advanced');const f=$('#criteria').elements;f.from.value='2026-10-20';f.to.value='2026-10-01';$('#criteria').requestSubmit()","$('#panel').open && noticeNode.textContent.includes('结束日期')");
        await Check("valid search","$('#criteria').elements.to.value='2026-11-01';$('#criteria').requestSubmit()","archiveOpen && queries===2");
        await Check("restore conditions","tap('#advanced')","$('#criteria').elements.to.value==='2026-11-01'");
        await Check("exit","$('#panel').close();tap('#clearView')","!archiveOpen && !filter && !criteria.before && $('#clearView').hidden && rows.length===sample.length");
        await Check("cancel debounce","$('#search').value='example';searchInput();home()","!email && !archiveOpen && queries===2");
        await Check("badge source","openBox(combined)","$('#unreadTotal').offsetWidth && $('#unreadTotal').dataset.count==='1' && $('[data-filter=unread]').dataset.count==='1'");
        await Check("alarm separate","updateMailAlarms([{when:1},{when:Date.now()+900000}])","$('#mailAlarms').textContent==='提醒到期 1 项' && $('#unreadTotal').dataset.count==='1'");
        using(var image=File.Create(Path.Combine(Base,"../badge.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("badge search","tap('#unreadTotal')","archiveOpen && criteria.unread && criteria.inbox && $('#title').textContent==='收件箱未读'");
        await Check("badge criteria","tap('#advanced')","$('#criteria').elements.box.value==='@inboxes' && $('#criteria').elements.unread.checked");
        await Check("alarm click","$('#panel').close();tap('#mailAlarms')","$('#panel[open] h3').textContent.includes('稍后提醒') && $('#mailAlarms').hidden");
        await Check("combined owner",@"$('#panel').close();openBox(combined)","rows.length===sample.length");
        await Check("read source",@"const prev=window.mail;window.mail=async(op,p)=>op==='read'?{value:sample[0]}:op==='locateMail'?{value:{index:1,result:{rows:[window.oldMail],next:false}}}:prev(op,p);
          window.oldMail={...rows[0],id:9876,subject:'历史邮件'};expanded.clear();sidebar();read(rows[0],true)",
          "$('#accounts > button.active').dataset.owner===rows[0].source && !!$('.subtree button.active') && all('.row.active').length===1");
        using(var image=File.Create(Path.Combine(Base,"../locate.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("confirm quick reply",@"window.queued=0;const sendBridge=window.mail;window.mail=async(op,p)=>op==='enqueue'?(queued++,{value:true}):sendBridge(op,p);
          $('.inlineReply input').value='收到，周五前确认。';tap('.inlineReply button')","$('.mailDialog[open] h3').textContent.includes('确认回复') && all('.mailDialog dd').length===3 && queued===0");
        using(var image=File.Create(Path.Combine(Base,"../reply-confirm.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("cancel keeps reply","tap('.mailDialog .cancel')","!$('.mailDialog') && $('.inlineReply input').value==='收到，周五前确认。' && queued===0");
        await Check("mock reply","tap('.inlineReply button');tap('.mailDialog .primary')","queued===1 && !$('.inlineReply input').value");
        await Check("prompt value","mailPrompt('模板名称','样例').then(v=>window.promptValue=v);tap('.mailDialog .primary')","promptValue==='样例'");
        await Check("prompt close","mailPrompt('模板名称').then(v=>window.promptValue=v);tap('.mailDialog .dismiss')","promptValue===null");
        await Check("row menu",@"window.menuRow=()=>all('.row')[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:345,clientY:215}));window.targetRow=orderedRows[1];window.originalRead=targetRow.read;menuRow()",
          "!$('.hoverRow') && all('#treeMenu button').length===4 && !!$('.row.menuTarget') && selected!==targetRow && targetRow.read===originalRead");
        using(var image=File.Create(Path.Combine(Base,"../row-menu.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("row flag","tap('#treeMenu button')","targetRow.read!==originalRead && selected!==targetRow && !$('.row.menuTarget')");
        await Check("row reminder","menuRow();all('#treeMenu button')[1].click()","!!$('#rtime')");
        await Check("row move","$('#panel').close();stores.get(targetRow.source).folders.push({id:2,name:'归档'});menuRow();all('#treeMenu button')[2].click()","$('[data-box]').textContent==='归档'");
        await Check("row trash","$('#panel').close();menuRow();all('#treeMenu button')[3].click()","$('.mailDialog').textContent.includes('1 封') && !!$('.mailDialog .destructive')");
        await Check("row trash cancel","tap('.mailDialog .cancel')","!$('.mailDialog') && rows.includes(targetRow)");
        await Check("attachment guard","window.guard={to:['a@x'],cc:['A@x'],bcc:[],files:[],subject:'合同',text:'请见附件'}","sendingWarnings(guard).includes('附件') && sendingWarnings(guard).includes('重复')");
        await Check("pending move","bulk(4,[targetRow],{id:2,name:'归档'});tap('.mailDialog .primary')","waitingMoves.size===1 && !orderedRows.includes(targetRow)");
        await Check("undo before move","tap('#undoStack .undoLine:last-child button')","!waitingMoves.size && orderedRows.includes(targetRow)");
        await Check("matching copy","openLinked({...rows[1]})","!archiveOpen && all('.row.active').length===1 && selected===rows[1]");
        await Check("linked origin","window.originBack=false;openLinked({...rows[0]},()=>{window.originBack=true})","!$('#mailBack').hidden && selected===rows[0]");
        await Check("linked return","tap('#mailBack')","originBack && selected===rows[1] && !linkedReturn");
        await Check("older page","openLinked(oldMail)","page===1 && $('.row.active').textContent.includes('历史邮件') && $('#clearView').textContent==='返回列表'");
        await Check("return selection","tap('#clearView')","!archiveOpen && page===0 && selected===rows[1] && !!$('.row.active')");
        await Check("scroll into view",@"rows=Array.from({length:65},(_,i)=>({...rows[0],id:1000+i,date:new Date(Date.now()-i*1000)}));ascending=false;render();read(rows.at(-1),true)",
          "selected===rows.at(-1) && $('#rows').scrollTop>0 && $('.row.active').getBoundingClientRect().bottom<=$('#rows').getBoundingClientRect().bottom+1");
        await Check("prepend anchor","window.yBefore=$('.row.active').getBoundingClientRect().top;const restore=listAnchor();rows=[{...rows[0],id:999,date:new Date(Date.now()+10000)},...rows];restore()","Math.abs($('.row.active').getBoundingClientRect().top-yBefore)<2");
        await Check("remove fixture","rows=rows.slice(1);render()","rows.length===65");
        await Check("remember position","window.beforeScroll=$('#rows').scrollTop;openLinked(oldMail)","page===1");
        await Check("restore position","tap('#clearView')","rows.length===65 && Math.abs($('#rows').scrollTop-beforeScroll)<2 && selected===rows.at(-1)");
        await Check("group fixture",@"window.originalRows=rows;rows=rows.slice(0,6).map((m,i)=>({...m,date:new Date(Date.now()-Math.floor(i/2)*86400000)}));read(rows[0],true)",
          "all('.groupday').length===3 && all('.row').length===6");
        await Check("fold day","all('.groupday')[1].click()","all('.groupday')[1].getAttribute('aria-expanded')==='false' && all('.row').length===4 && orderedRows.length===4 && selected===rows[0]");
        using(var image=File.Create(Path.Combine(Base,"../groups.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,image);
        await Check("expand day","all('.groupday')[1].click()","all('.row').length===6");
        await Check("fold current","$('.groupday').click()","!!$('#mailBody') && !$('.row.active') && orderedRows.length===4");
        await Check("locate folded","openLinked({...rows[1]})","selected===rows[1] && !!$('.row.active') && all('.row').length===6");
        await Check("fold pinned","annotate(rows[0],{star:true})","$('.groupday').textContent.includes('置顶')");
        await Check("pinned count","$('.groupday').click()","$('.groupday').getAttribute('aria-expanded')==='false' && orderedRows.length===5");
        await Check("keyboard next","window.keyMail=(key,altKey=false)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,altKey,bubbles:true}));window.iMail=orderedRows.indexOf(selected);keyMail('ArrowDown')","selected===orderedRows[iMail+1]");
        await Check("back trail","window.historyRows=rows;openBox(demo,1)","email===demo && !$('#mailBack').hidden");
        await Check("keyboard back","keyMail('ArrowLeft',true)","rows===historyRows");
        File.AppendAllText(log,"PASS\n");
    }
}
