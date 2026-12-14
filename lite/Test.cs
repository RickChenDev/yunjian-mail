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
        await Check("(document.querySelector('#write').click(),document.querySelector('#compose').open)");
        var p=new JObject{{"subject","Test"},{"to",new JArray("demo@example.org")},{"files",new JArray()},{"text","Hello"}};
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
        File.AppendAllText(log,"PASS loopback IMAP + SMTP, MIME, DPAPI, WebView2, Compose");
    }
}
