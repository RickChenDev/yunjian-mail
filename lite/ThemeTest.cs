using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    async Task TestTheme(){
        var folder=Path.Combine(Base,"../ui-checks");
        Directory.CreateDirectory(folder);
        var log=Path.Combine(folder,"screens.log");
        File.WriteAllText(log,"");
        async Task View(string name,string action,string target,CoreWebView2 web=null){
            web=web??Web;
            string js="(()=>{try{"+action+";return true}catch(e){return e.message}})()";
            string result=await web.ExecuteScriptAsync(js);
            if(result!="true")throw new Exception(name+" "+result);
            await Task.Delay(320);
            string check=@"(()=>{
                const el=document.querySelector('"+target+@"');
                if(!el?.offsetWidth)return 'missing';
                const root=getComputedStyle(document.body);
                if(!root.getPropertyValue('--top'))return 'theme missing';
                const overflow=[...document.querySelectorAll('#toolbar,dialog[open],.panelContent,.preferences,#letter .bar,.mailExtra,#deskTabs,#providers, #panel form')].filter(x=>x.offsetWidth && x.scrollWidth>x.clientWidth+2).map(x=>x.id||x.className);
                const manage=document.querySelector('#manage'), status=document.querySelector('#mailStatus');
                if(manage?.offsetHeight && status && manage.getBoundingClientRect().bottom>status.getBoundingClientRect().top+1)
                    return 'account management clipped';
                for(const label of document.querySelectorAll('#compose[open] .composeField > label')){
                    const a=label.getBoundingClientRect(), b=label.parentNode.getBoundingClientRect();
                    if(Math.abs(a.top+a.height/2-b.top-b.height/2)>2)return 'recipient label misaligned';
                }
                // Check UI lettering against opaque surfaces, excluding authored content and decorative marks.
                const low=new Set();
                function luminance(rgb) {
                    const c=rgb.match(/[0-9.]+/g).map(n=>+n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
                    return .2126*c[0]+.7152*c[1]+.0722*c[2];
                }
                for(const node of (document.querySelector('dialog[open]')||document.body).querySelectorAll('*')){
                    if(!node.offsetWidth||node.closest(':disabled,.bodytext,#editor,#signature,.attachmentStage,.mailAvatar,.pin,.pinTitle,.fileBadge,.personHead b,.close'))continue;
                    if(!Array.from(node.childNodes).some(n=>n.nodeType===3&&/[a-z0-9\u4e00-\u9fff]/i.test(n.textContent)))continue;
                    const style=getComputedStyle(node);
                    if(style.visibility!=='visible'||!style.color.startsWith('rgb('))continue;
                    let parent=node;
                    while(parent&&getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
                    if(!parent)continue;
                    const bg=getComputedStyle(parent).backgroundColor;
                    if(!bg.startsWith('rgb('))continue;
                    const a=luminance(style.color),b=luminance(bg);
                    if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5)low.add((node.id||node.className||node.tagName)+' '+style.color+' on '+bg);
                }
                return {width:innerWidth,height:innerHeight,overflow,low:[...low],bg:root.backgroundColor};
            })()";
            var notes=await web.ExecuteScriptAsync(check);
            File.AppendAllText(log,name+" "+notes+"\n");
            if(notes.StartsWith("\""))throw new Exception(name+" "+notes);
            using var file=File.Create(Path.Combine(folder,name+".png"));
            await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
        }
        await Task.Delay(820);
        const string close="document.querySelectorAll('dialog[open]').forEach(d=>d.close());";
        await View("home","prefs.theme='light';setTheme()","#providers");
        await View("login","add('work')","#add");
        await View("outlook",close+"add('ms')","#desktop");
        await View("accounts",close+"$('#manage').click()","#settings");
        await View("inbox",close+"$('#demo').click()",".row");
        await View("reader","$('.row').click()",".mailExtra");
        const string cards=@"window.sampleFiles=[{name:'出货确认单.pdf',size:96256},{name:'Shipping_Invoice_2026_12_14_Order_202612140338.pdf',size:188416},{name:'产品示意图.png',size:1450200},{name:'供应商信息表.xlsx',size:20480}];attachFiles(sampleFiles,{})";
        await View("attachment-cards",cards,".attachmentGrid");
        await Web.ExecuteScriptAsync("$('#attachments').replaceChildren()");
        await View("message-menu","$('#more').click()","#menu");
        await View("folder-menu","$('#menu').hidePopover();const b=$('#folders button');folderMenu({currentTarget:b,preventDefault(){},stopPropagation(){},clientX:72,clientY:303},demo,folders[0])","#treeMenu > div");
        await Web.ExecuteScriptAsync("$('#treeMenu').hidePopover()");
        await View("menu","$('#appMenuButton').click()","#menuMain");
        await View("settings","$('#appMenu').hidePopover();preferences()",".preferences");
        await View("compose",close+"$('#write').click()","#editor");
        await View("addresses",close+@"info.accounts=[{email:'team@qq.com',provider:'qq'},{email:'work@outlook.com',provider:'ms'}];email=combined;
          compose({source:'team@qq.com'});const f=$('#letter').elements;f.to.value='alex@example.com, taylor@example.com';f.cc.value='design@example.com';f.bcc.value='hidden@example.com';email=demo;info.accounts=[];",".addressChip");
        await View("commands",close+"quickCommands()","#cmdResults");
        await View("search",close+"filters()","#criteria");
        await View("calendar",close+"planner()","#planList");
        await View("todo",close+"planner('todo')","#planList");
        await View("contact",close+"$('.mailAvatar').click()","#personProfile");
        await View("library",close+"library()","#panel[open]");
        const string fixture="window.syncSample={stage:'同步 team@example.com / 收件箱',syncedCount:42,errors:0,bytes:74100000,cached:4,root:'C:/Users/Example/Documents/Yunjian-Lite/Mail Archive/2026/YunjianMail',stats:[{owner:'team@example.com',count:1680,bytes:37400000},{owner:'Outlook · an-unusually-long-address-for-testing@example.com',count:70,bytes:1300000}]};drawLibrary(syncSample)";
        await View("library-data",fixture,"#syncPane");
        await View("ai",close+"$('#aiHub').click()",".aiGrid");
        await View("ai-settings","info.accounts=[{email:'team@qq.com',provider:'qq'},{email:'Outlook · team@outlook.com',provider:'ms'}];$('#aiSetup').click()","#aiForm");
        await Web.ExecuteScriptAsync("info.accounts=[]");
        await View("outbox",close+"showOutbox()","#panel[open]");
        await View("delivery",close+@"window.nativeMail=window.mail;
          window.mail=async(op,p)=>op==='outbox'?{value:['draft','pending','missed','unknown'].map((state,i)=>({state,email:'team@example.com',time:Date.now(),subject:['冬季拍摄方案','项目评审提醒','会议时间确认','样品寄送清单'][i]}))}:nativeMail(op,p);showOutbox()",".dispatchState.needsAttention");
        await Web.ExecuteScriptAsync("window.mail=nativeMail");
        await View("reminders",close+"showMailReminders()","#panel[open]");
        await View("file-hub",close+"fileHub()","#fileQ");
        await View("rules",close+"info.accounts=[{email:demo,address:demo,provider:'other'}];rulesUI()","#ruleF");
        await View("account-prefs",close+"accountPrefs()","#orgOwner");
        await Web.ExecuteScriptAsync("info.accounts=[]");
        await View("toolbar",close+"customizeTools()","#toolDefaults");
        await View("account-colors",close+"workspaceSettings(email)","#wsAccount");
        await View("sender-icons",close+"iconSettings()","#showFaces");
        await View("contact-list",close+"contactsUI()","#newPerson");
        await View("contact-edit","$('#newPerson').click()","#person");
        await View("signature",close+"writerSettings()","#panel[open]");
        await View("event",close+"editPlan({kind:'event'})","#planEdit");
        await View("task",close+"editPlan({kind:'todo'})","#planEdit");
        await View("dark",close+"prefs.theme='dark';applyPrefs()","#mailBody");
        await View("attachment-dark",cards,".attachmentGrid");
        await Web.ExecuteScriptAsync("$('#attachments').replaceChildren()");
        await View("dark-compose","$('#write').click()","#editor");
        await View("dark-settings",close+"preferences()",".preferences");
        await View("dark-calendar",close+"planner()","#planList");
        await View("dark-contact",close+"$('.mailAvatar').click()","#personProfile");
        await View("attachment",close+"const f={name:'会议纪要.txt',size:32};prefetchedFiles.set(f,new TextEncoder().encode('项目评审 · 下周安排'));attachFiles([f],{});$('.showAttachment').click()",".attachmentStage");
        await View("dark-ai",close+"aiHome()",".aiGrid");
        await View("dark-login",close+"add('qq')","#add");
        await View("dark-home",close+"home()","#providers");
        Width=1420;
        await View("wide","$('#demo').click()",".row");
        Width=980;Height=640;
        await View("narrow","prefs.layout='bottom';applyPrefs();$('#demo').click()",".row");
        await View("bottom","$('.row').click()","#mailBody");
        await View("list","prefs.layout='list';applyPrefs()",".row");
        await View("library-paused","drawLibrary({...syncSample,paused:true})","#syncPane");
        await View("narrow-settings",close+"preferences()",".preferences");
        await View("narrow-ai-settings",close+"aiSettings()","#aiForm");
        await View("narrow-compose",close+"$('#write').click()","#editor");
        await View("narrow-today",close+"todayView()","#todayPane");
        await View("narrow-deals",close+"dealDesk()","#dealDesk");
        Width=1366;Height=768;
        foreach(double scale in new[]{1.25,1.5,1.75}){
            browser.ZoomFactor=scale;
            await Task.Delay(220);
            string prefix="zoom-"+(int)(scale*100);
            await View(prefix+"-mail",close+"prefs.layout='right';applyPrefs();$('.row').click()","#mailBody");
            await View(prefix+"-compose",close+"$('#write').click()","#editor");
            await View(prefix+"-today",close+"todayView()","#todayPane");
            await View(prefix+"-sync",close+"drawLibrary(syncSample)","#syncPane");
        }
        browser.ZoomFactor=1;
        await Web.ExecuteScriptAsync(close);
        using var reader=new MailWindow(JObject.Parse("{'sender':'林夏 <team@example.com>','subject':'项目设计评审','text':'你好，请查收项目安排。','files':[]}"));
        reader.Show(this);
        for(int i=0;i<40;i++){
            await Task.Delay(125);
            if(reader.Web!=null&&await reader.Web.ExecuteScriptAsync("!!document.querySelector('#senderInfo')?.textContent")=="true")break;
        }
        await View("separate-dark","","body.dark #mailBody",reader.Web);
        await Web.ExecuteScriptAsync("prefs.theme='light';applyPrefs()");
        await Task.Delay(300);
        await View("separate-light","","body:not(.dark) #mailBody",reader.Web);
        reader.Close();
        if(File.ReadAllText(log).Contains("\"overflow\":[\""))throw new Exception("Horizontal overflow, see screens.log");
        File.AppendAllText(log,"PASS");
    }
}
