using System;
using System.Linq;
using System.Windows.Forms;
using Newtonsoft.Json.Linq;

partial class MailWindow{
    long nextReminder;
    static object Planner(string op,JObject p){
        if(op=="plans")return db.Rows("SELECT v FROM kv WHERE k GLOB 'plan:*' ORDER BY json_extract(v,'$.start')").Select(Obj).ToArray();
        string id=Guid.Parse((string)p["id"]).ToString("D");
        var key="plan:"+id;
        if(op=="removePlan"){db.Set(key,null);return true;}
        var plan=(JObject)p["plan"];
        var title=((string)plan["title"]??"").Trim();
        long start=(long)plan["start"],end=(long)plan["end"];
        if(title.Length==0||title.Length>180||start<0||end<start||end>253402300799000L)throw new ArgumentException("请检查标题和时间");
        plan["id"]=id;plan["title"]=title;
        var old=Obj(db.Get(key));
        if(old==null||(long?)old["start"]!=start||(long?)old["alarm"]!=(long?)plan["alarm"])plan["fired"]=false;
        else plan["fired"]=(bool?)old["fired"]==true;
        db.Set(key,Pack(plan));return true;
    }
    static int DuePlans(long now){
        int count=0;
        db.Atomic(()=>{
            foreach(var json in db.Rows("SELECT v FROM kv WHERE k GLOB 'plan:*' AND json_extract(v,'$.alarm')>0 AND json_extract(v,'$.alarm')<=CAST(? AS INTEGER) AND NOT json_extract(v,'$.done') AND NOT json_extract(v,'$.fired')",now)){
                var item=Obj(json);
                item["fired"]=true;
                db.Set("plan:"+(string)item["id"],Pack(item));count++;
            }
        });
        return count;
    }
    void PlannerTick(){
        if(Test||Now<nextReminder)return;
        nextReminder=Now+15000;
        int count=DuePlans(Now);
        if(count>0)tray.ShowBalloonTip(6000,"云笺 · 日程与待办",count+" 项提醒已到时间，请查看日历和待办。",ToolTipIcon.Info);
    }
}
