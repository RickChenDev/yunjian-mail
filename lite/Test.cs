using System;
using System.IO;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
partial class MailWindow{
    async Task TestUI(){
        await Task.Delay(850);
        var log=Path.Combine(Base,"../lite-test.log");
        async Task Check(string expr){
            var result=await Web.ExecuteScriptAsync(expr);
            File.AppendAllText(log,result+" "+expr+"\n");
            if(result!="true")throw new Exception(expr+" -> "+result);
            await Task.Delay(400);
        }
        File.WriteAllText(log,"");
        await Check("!!document.querySelector('#providers button') && info.client===true");
        await Web.ExecuteScriptAsync("Promise.all([import('./node_modules/pdfjs-dist/build/pdf.mjs'),import('./node_modules/fflate/esm/browser.js')]).then(()=>window.modulesReady=true).catch(e=>window.modulesReady=e.message)");
        await Task.Delay(850);
        await Check("window.modulesReady");
        await Check("(document.querySelector('#demo').click(),true)");
        await Check("!!document.querySelector('.row') && (document.querySelector('.row').click(),true)");
        await Check("!!document.querySelector('#mailBody') && !document.querySelector('#translate')");
        using(var picture=File.Create(Path.Combine(Base,"../reader-lite.png")))await Web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,picture);
        await Check("(document.querySelector('.rowCheck').click(),!document.querySelector('#batch').hidden)");
        await Check("(bulk(6),matchesRule({field:'subject',word:'Test'},{subject:'a test'},{}))");
        await Check("(document.querySelector('#write').click(),document.querySelector('#compose').open)");
        await Check("!!document.querySelector('#editor') && !!document.querySelector('#delay')");
        if(!(bool)JObject.FromObject(await CheckUpdate(false))["newer"]||VerifyZip(new byte[]{1},"bad"))throw new Exception("update");
        await Check("(prefs.theme='dark',setTheme(),document.body.classList.contains('dark')&&verification('验证码 012345')==='012345')");
        var p=new JObject{{"subject","Test"},{"to",new JArray("demo@example.org")},{"files",new JArray()},{"text","Hello"}};
        p["html"]="<b>Hello</b>";p["cc"]=new JArray("copy@example.org");p["bcc"]=new JArray("private@example.org");
        p["draft"]="fixture";p["email"]="demo@example.com";p["time"]=Now+30000;
        accounts.Add(new JObject{{"email","demo@example.com"}});
        Outbox("draftSave",p);Outbox("enqueue",p);
        if(db.Get("draft:fixture")!=null||db.Get("queue:fixture")==null)throw new Exception("enqueue");
        Outbox("queueCancel",p);
        if(db.Get("draft:fixture")==null||db.Get("queue:fixture")!=null)throw new Exception("cancel");
        accounts.Clear();
        using var msg=Compose(new JObject{{"email","sample@example.com"}},p);
        using var s=new MemoryStream();msg.WriteTo(s);Store(Vault,s.ToArray());
        var obj=JObject.FromObject(FileAction("read",p,LoadFile(Vault)));
        if((string)obj["subject"]!="Test")throw new Exception("MIME");
        await ProtocolTest(true);
        await ProtocolTest(false);
        await Check("(document.querySelector('#compose').close(),add('gmail'),!!document.querySelector('#add input[name=pass]'))");
        await Check("(document.querySelector('#add').close(),add('ms'),!!document.querySelector('#desktop'))");
        await Check("(document.querySelector('#add').close(),add('work'),document.querySelector('[name=imap]').value==='imap.exmail.qq.com')");
        await Check("(document.querySelector('#add').close(),true)");
        var row=JObject.Parse("{'id':2,'valid':'42','subject':'测试搜索','date':'2026-12-14T08:00:00Z','read':false}");
        db.Atomic(()=>PutMail("test","inbox",row,obj));
        await Check("(window.hit=false,window.mail('search',{q:'测试搜索'}).then(r=>window.hit=r.value.rows.length===1),true)");
        await Check("window.hit");
        await Check("(library(),true)");
        await Check("document.querySelector('#panel').open && (document.querySelector('#panel').close(),true)");
        File.AppendAllText(log,"PASS update fixture, theme, OTP, multi-select, rule match, drafts, scheduled send cancellation, encrypted search, sync panel,  loopback IMAP + SMTP, MIME, DPAPI, WebView2, Compose");
    }
}
