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
        PutMail("work@example.org","INBOX",incoming,JObject.Parse("{'text':'样品已收到。请确认周五的拍摄方案和报价。请提供报价。\\n公司：示例设计工作室\\n职位：项目经理\\n电话：13800000000','files':[{'name':'拍摄计划.pdf'}]}"));
        PutMail("Outlook · me@example.org","Sent",outgoing,JObject.Parse("{'recipients':['team0@example.com','team0@example.com','other@example.org']}"));
        if(db.One("SELECT count(*) FROM people WHERE address=?","team0@example.com")!="2")throw new Exception("new mail indexing");
        db.Set("people-index-v1",null);
        db.Rows("DELETE FROM people");
        await Check("($('#toggleProfile').click(),true)");
        await Check("!!$('#history #personProfile') && !$('#panel').open && $('#history').textContent.includes('林夏') && $('#history').scrollWidth<=$('#history').clientWidth");
        await Picture("profile-side");
        var originalWidth=Width;
        Width=960;
        await Check("($('#history [data-view=mail]').click(),prefs.theme='dark',setTheme(),$('#history').classList.contains('sideOverlay'))");
        await Check("$('#history').scrollWidth<=$('#history').clientWidth && !!$('#history .personMail').offsetWidth");
        await Picture("profile-narrow");
        Width=originalWidth;
        await Check("(prefs.theme='light',setTheme(),$('#personEdit').click(),$('#profileForm').requestSubmit(),true)");
        await Check("!$('#panel').open && !!$('#history #personProfile')");

        await Check("(read(sample[2]),read(sample[1]),true)");
        await Check("$('#history .personHead').textContent.includes('陈一凡') && !$('#history').textContent.includes('林夏')");
        await Check("(read({...sample[0],box:'SENT',recipients:['amy@example.org','bob@example.org']}),true)");
        await Check("($('#history > select').selectedIndex=1,$('#history > select').onchange(),true)");
        await Check("$('#history .personHead').textContent.includes('bob@example.org')");
        await Check("($('#closeProfile').click(),read(sample[0]),$('#history').hidden && !$('#history #personProfile'))");
        await Check("($('.mailAvatar').click(),true)");
        await Check("$('#personProfile').querySelectorAll('.personMail').length===2 && $('.contactStats').textContent==='1收到1发出1带附件2关联账号'");
        await Check("($('#personEdit').click(),$('#profileForm').elements.company.value='示例设计工作室',$('#profileForm').requestSubmit(),true)");
        await Check("$('#personProfile').textContent.includes('示例设计工作室')");
        await Check("$('#profileInsights').textContent.includes('潜在客户') && $('#profileInsights').textContent.includes('样品已收到') && $('#profileInsights').textContent.includes('电话线索') && $('#profileInsights').textContent.includes('我方待核对') && $('#profileInsights').textContent.includes('other@example.org') && !!$('[data-follow]')");
        await Check("!!$('[data-follow]').offsetWidth && !$('.personMail').offsetWidth && !$('#profileFacts').offsetWidth");
        await Picture("profile");
        await Check("($('[data-view=mail]').click(),!!$('.personMail').offsetWidth && !$('#profileLatest').offsetWidth)");
        await Picture("profile-mail");
        await Check("($('[data-view=info]').click(),!!$('#profileFacts').offsetWidth && !$('.personMail').offsetWidth)");
        await Picture("profile-info");
        await Check("($('[data-view=follow]').click(),!!$('#profileAI').offsetWidth)");

        db.Set("assistant",Pack(JObject.Parse("{'enabled':true,'endpoint':'https://example.invalid/v1','model':'fixture','limit':5,'tokens':50000,'grants':{}}")));
        await Check("($('#profileAI').click(),true)");
        await Check("$('#profileAnalysis textarea').value.includes('拍摄方案') && !$('#profileAnalysis textarea').value.includes('摄影棚')");
        if(db.One("SELECT count(*) FROM kv WHERE k LIKE 'aiLog:%'")!="0")throw new Exception("preview sent data");
        await Check("($('#analysisOwner').selectedIndex=1,$('#analysisOwner').onchange(),!$('#profileAnalysis textarea').value.includes('拍摄方案') && $('#profileAnalysis textarea').value.includes('摄影棚'))");
        await Check("($('#runProfile').click(),true)");
        await Check("$('#analysisResult').textContent.includes('测试进展') && $('#analysisResult [data-proof]').dataset.proof==='1'");
        await Check("($('#profileAI').click(),$('#profileAI').click(),true)");
        await Check("($('#analysisOwner').selectedIndex=1,$('#analysisOwner').onchange(),true)");
        await Check("$('#analysisResult').textContent.includes('已保存的分析')");
        if(db.One("SELECT count(*) FROM kv WHERE k LIKE 'aiLog:%'")!="1")throw new Exception("cache missed");
        await Check("($('#profileAI').click(),$('[data-follow]').click(),$('#planEdit').elements.contact.value==='team0@example.com' && $('#planEdit').elements.title.value.includes('拍摄方案'))");
        await Check("($('#panel').close(),contactsUI('示例设计'),true)");
        await Check("(window.bounds=()=>['offsetTop','offsetLeft','offsetWidth','offsetHeight'].map(k=>$('#panel')[k]).join(','),window.peopleBounds=bounds(),$('#newPerson').click(),bounds()===peopleBounds)");
        await Check("($('#panel').dispatchEvent(new Event('cancel',{cancelable:true})),true)");
        await Check("($('#cq').value==='示例设计' && bounds()===peopleBounds && ($('[data-person]').click(),true))");
        await Check("(bounds()===peopleBounds && ($('.panelBack').click(),true))");
        await Check("(all('[data-profile]').length===1&&($('[data-profile]').click(),true))");
        await Check("($('#personTask').click(),$('#planEdit').requestSubmit(),true)");
        await Check("all('[data-day]').length===42 && !!$('#planList .planItem')");
        await Check("($('#newEvent').click(),$('#planEdit').elements.title.value='项目评审',$('#planEdit').requestSubmit(),true)");
        await Check("$('#planList').querySelectorAll('.planItem').length===2");
        await Check("$('.planDetails').offsetWidth>250 && $('#planList input').offsetWidth<30");
        await Picture("calendar");
        await Check("(window.plannerBounds=bounds(),$('#nextMonth').click(),bounds()===plannerBounds)");
        await Check("(bounds()===plannerBounds && ($('#newTodo').click(),bounds()===plannerBounds))");
        await Check("($('.panelBack').click(),true)");
        await Check("(bounds()===plannerBounds && ($('#prevMonth').click(),true))");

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
        await Check("!$('#criteria [name=direction]') && $('#criteria').elements.sender.offsetLeft===$('#criteria').elements.tag.offsetLeft && $('#criteria').elements.bothWays.checked");
        await Picture("contact-filter");
        await Check("($('#criteria').elements.owner.value='', $('#criteria').elements.attached.checked=false,$('#criteria').requestSubmit(),true)");
        await Check("rows.length===2 && criteria.contact==='team0@example.com' && !criteria.owner");
        await Check("($('#advanced').click(),$('#criteria').elements.bothWays.checked=false,$('#criteria').requestSubmit(),true)");
        await Check("rows.length===1 && !criteria.contact && criteria.sender==='team0@example.com'");
        await Check("($('#advanced').click(),!$('#criteria').elements.bothWays.checked)");
        await Picture("sender-filter");
        await Check("($('#criteria').elements.bothWays.checked=true,$('#criteria').elements.q.value='摄影棚',$('#criteria').requestSubmit(),true)");
        await Check("rows.length===1 && rows[0].id===9");
        for(int i=0;i<55;i++) PutMail("work@example.org","INBOX",JObject.FromObject(new{id=100+i,valid="1",date=incoming["date"],subject="test"}),new JObject());
        var located=JObject.FromObject(LocateMail(JObject.Parse("{'email':'work@example.org','folder':'INBOX','id':8,'valid':'1'}")));
        if((int)located["index"]!=1 || (int)located["result"]["rows"].Last["id"]!=8)throw new Exception("locate page and date ties");
        db.Rows("DELETE FROM mail WHERE owner=?","work@example.org");
        if(db.One("SELECT count(*) FROM people WHERE address=?","team0@example.com")!="1")throw new Exception("delete trigger");
        var p=JObject.FromObject(new{id=Guid.NewGuid().ToString(),plan=new{title="alarm",start=Now,end=Now+1000,alarm=Now-10,done=false}});
        Planner("savePlan",p);
        if(DuePlans(Now)!=1||DuePlans(Now)!=0)throw new Exception("alarm once");
        Planner("removePlan",p);
        if(db.One("SELECT count(*) FROM kv WHERE k GLOB 'plan:*'")!="2")throw new Exception("remove plan");
        db.Dispose();InitStore();
        if(db.One("SELECT count(*) FROM kv WHERE k GLOB 'plan:*'")!="2"||Obj(db.Get("person:team0@example.com"))?["company"]?.ToString()!="示例设计工作室")throw new Exception("profile/plan persistence");
        long recent=Now-3600000;
        void Sample(int id,string subject,bool sent,int minutes){
            PutMail("desk@example.com",sent?"Sent":"INBOX",JObject.FromObject(new{id,subject,address=sent?"desk@example.com":"buyer@example.org",
                recipients=new[]{sent?"buyer@example.org":"desk@example.com"},date=DateTimeOffset.FromUnixTimeMilliseconds(recent+minutes*60000).ToString("o")}),
                JObject.FromObject(new{thread=subject}));
        }
        Sample(201,"合同签署时间确认",false,1);Sample(202,"订单交期",false,2);Sample(203,"订单交期",true,3);
        await Check("($('#todayView').click(),true)");
        await Check("!!$('#todayPane') && $('[data-work=reply] b').textContent==='1' && $('[data-work=waiting] b').textContent==='1'");
        await Check("($('[data-work=waiting]').click(),$('.workLine').textContent.includes('订单交期'))");
        await Picture("today");
        await Check("($('.workLine button:last-child').click(),true)");
        await Check("($('[data-work=done]').click(),$('.workLine').textContent.includes('恢复'))");
        await Check("($('#workReload').click(),true)");
        await Check("$('.workLine').textContent.includes('订单交期')");
        await Check("($('.workLine button:last-child').click(),true)");
        await Check("($('[data-work=waiting]').click(),$('.workLine button:nth-of-type(2)').click(),!!$('#panel form'))");
        File.AppendAllText(log,"PASS persistence, directory search, toolbar, calendar, todo, profile, alarm, command palette, group, dark theme");
    }
}
