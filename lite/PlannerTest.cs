using System;
using System.IO;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using Microsoft.Web.WebView2.Core;

partial class MailWindow{
    async Task TestPlanner(){
        var log=Path.Combine(Base,"../desk-test.log");
        File.WriteAllText(log,"");
        async Task Check(string code){
            await Task.Delay(320);
            var result=await Web.ExecuteScriptAsync("(()=>{try{return ("+code+")}catch(e){return e.message}})()");
            File.AppendAllText(log,code+" -> "+result+"\n");
            if(result!="true")throw new Exception(code+" -> "+result);
        }
        async Task Picture(string name){
            await Task.Delay(380);
            using var file=File.Create(Path.Combine(Base,"../"+name+".png"));
            await Web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
        }
        await Task.Delay(820);
        await Check("($('#demo').click(),true)");
        await Check("($('.row').click(),!!$('.mailAvatar'))");
        await Check("!!$('#mailBody') && !!$('#deskTabs')");
        await Picture("workspace");
        await Check("($('#commands').click(),!!$('#cmdInput'))");
        await Check("(all('#cmdResults button').find(b=>b.textContent.includes('分组与颜色')).click(),!!$('#wsGroup'))");
        await Check("($('#wsGroup').value='工作',$('#panel form').requestSubmit(),$('.mailSection').textContent==='工作')");
        var incoming=JObject.Parse("{'id':8,'valid':'1','address':'Team0@Example.com','read':true,'name':'林夏','subject':'冬季新品拍摄方案确认','date':'2026-12-14T06:00:00Z'}");
        var outgoing=JObject.Parse("{'id':9,'address':'me@example.org','subject':'确认摄影棚时间','date':'2026-12-13T06:00:00Z'}");
        PutMail("work@example.org","INBOX",incoming,JObject.Parse("{'files':[{'name':'拍摄计划.pdf'}]}"));
        PutMail("Outlook · me@example.org","Sent",outgoing,JObject.Parse("{'recipients':['team0@example.com','team0@example.com','other@example.org']}"));
        if(db.One("SELECT count(*) FROM people WHERE address=?","team0@example.com")!="2")throw new Exception("new mail indexing");
        db.Set("people-index-v1",null);
        db.Rows("DELETE FROM people");
        await Check("($('.mailAvatar').click(),true)");
        await Check("$('#personProfile').querySelectorAll('.personMail').length===2 && $('.contactStats').textContent==='1收到1发出1带附件2关联账号'");
        await Check("($('#personEdit').click(),$('#profileForm').elements.company.value='示例设计工作室',$('#profileForm').requestSubmit(),true)");
        await Check("$('#personProfile').textContent.includes('示例设计工作室')");
        await Picture("profile");
        await Check("($('#panel').close(),contactsUI('示例设计'),true)");
        await Check("(all('[data-profile]').length===1&&($('[data-profile]').click(),true))");
        await Check("($('#personTask').click(),$('#planEdit').requestSubmit(),true)");
        await Check("all('[data-day]').length===42 && !!$('#planList .planItem')");
        await Check("($('#newEvent').click(),$('#planEdit').elements.title.value='项目评审',$('#planEdit').requestSubmit(),true)");
        await Check("$('#planList').querySelectorAll('.planItem').length===2");
        await Check("$('.planDetails').offsetWidth>250 && $('#planList input').offsetWidth<30");
        await Picture("calendar");
        await Check("($('#switchPlan').click(),true)");
        await Check("($('#planList input').click(),true)");
        await Check("(!$('#planList input') && ($('#planFilter').value='done',$('#planFilter').onchange({target:$('#planFilter')}),$('#planList input').checked))");
        await Picture("todo");
        await Check("($('#panel').close(),$('.mailExtra button:last-child').click(),!!$('#planEdit') && $('#planEdit').elements.title.value===selected.subject)");
        await Picture("event-form");
        await Check("($('#panel').close(),prefs.theme='dark',setTheme(),$('.mailAvatar').click(),true)");
        await Picture("dark-profile");
        await Check("($('#panel').close(),customizeTools(),!!$('#toolDefaults'))");
        await Check("($('#panel fieldset input').checked=false,$('#panel form').requestSubmit(),!!$('#toolbar .toolHidden'))");
        await Check("(iconSettings(),$('#showFaces').checked=false,$('#panel form').requestSubmit(),!$('.mailAvatar'))");
        await Check("($('#panel').close(),prefs.theme='light',setTheme(),info.accounts=[{email:'work@example.org'},{email:'Outlook · me@example.org'}],resetCache(),email='work@example.org',showProfile({address:'team0@example.com'}),true)");
        await Check("($('#personFiles').click(),true)");
        await Check("(rows.length===1 && criteria.attached && ($('#advanced').click(),true))");
        await Check("$('#criteria').elements.owner.value==='work@example.org' && $('#criteria').elements.sender.value==='team0@example.com' && $('#criteria').elements.attached.checked && $('#criteria').elements.from.offsetTop < $('#criteria').elements.to.offsetTop");
        await Picture("contact-filter");
        await Check("($('#criteria').elements.owner.value='', $('#criteria').elements.attached.checked=false,$('#criteria').requestSubmit(),true)");
        await Check("rows.length===2 && criteria.contact==='team0@example.com' && !criteria.owner");
        await Check("($('#advanced').click(),$('#criteria').elements.direction.value='sender',$('#criteria').requestSubmit(),true)");
        await Check("rows.length===1 && !criteria.contact && criteria.sender==='team0@example.com'");
        await Check("($('#advanced').click(),$('#criteria').elements.direction.value='contact',$('#criteria').elements.q.value='摄影棚',$('#criteria').requestSubmit(),true)");
        await Check("rows.length===1 && rows[0].id===9");
        db.Rows("DELETE FROM mail WHERE owner=?","work@example.org");
        if(db.One("SELECT count(*) FROM people WHERE address=?","team0@example.com")!="1")throw new Exception("delete trigger");
        var p=JObject.FromObject(new{id=Guid.NewGuid().ToString(),plan=new{title="alarm",start=Now,end=Now+1000,alarm=Now-10,done=false}});
        Planner("savePlan",p);
        if(DuePlans(Now)!=1||DuePlans(Now)!=0)throw new Exception("alarm once");
        Planner("removePlan",p);
        if(db.One("SELECT count(*) FROM kv WHERE k GLOB 'plan:*'")!="2")throw new Exception("remove plan");
        db.Dispose();InitStore();
        if(db.One("SELECT count(*) FROM kv WHERE k GLOB 'plan:*'")!="2"||Obj(db.Get("person:team0@example.com"))?["company"]?.ToString()!="示例设计工作室")throw new Exception("profile/plan persistence");
        File.AppendAllText(log,"PASS persistence, directory search, toolbar, calendar, todo, profile, alarm, command palette, group, dark theme");
    }
}
