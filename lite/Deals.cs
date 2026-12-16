using System;
using System.Linq;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static JArray Deals(string contact){
        var rows=string.IsNullOrEmpty(contact)?
            db.Rows("SELECT v FROM kv WHERE k GLOB 'deal:*' ORDER BY json_extract(v,'$.updated') DESC"):
            db.Rows("SELECT v FROM kv WHERE k GLOB 'deal:*' AND json_extract(v,'$.contact')=? ORDER BY json_extract(v,'$.updated') DESC",contact);
        return new JArray(rows.Select(Obj));
    }
    static object UpdateDealPlan(string op,JObject p){
        var old=Obj(db.Get("plan:"+(string)p["id"]));
        var deal=Obj(db.Get("deal:"+(string)p["id"]));
        if(old?["dealId"]==null||deal==null){
            if(p["plan"]?["dealId"]!=null)throw new ArgumentException("业务待办已变更，请刷新");
            return Planner(op,p);
        }
        var plan=p["plan"] as JObject;
        bool cleared=op=="removePlan"||(bool?)plan?["done"]==true;
        if(plan!=null){
            plan["contact"]=deal["contact"];plan["dealId"]=deal["id"];
            plan["kind"]="todo";
        }
        db.Atomic(()=>{
            Planner(op,p);
            deal["next"]=cleared?"":(string)plan["title"];
            deal["at"]=cleared?0L:(long)plan["start"];
            deal["updated"]=Now;
            deal["revision"]=Guid.NewGuid().ToString();
            ((JArray)deal["history"]).Add(JObject.FromObject(new{time=Now,phase=deal["phase"],title=deal["title"],
                next=deal["next"],at=deal["at"],note=op=="removePlan"?"已移除关联提醒":cleared?"已完成本次跟进":"已调整关联待办"}));
            db.Set("deal:"+(string)p["id"],Pack(deal));
        });
        return true;
    }
    static object DealCommand(string op,JObject p){
        if(op=="deals")return Deals((string)p["contact"]);
        var id=Guid.Parse((string)p["id"]).ToString("D");
        var key="deal:"+id;
        var old=Obj(db.Get(key));
        if(old!=null&&(string)p["revision"]!=(string)old["revision"])throw new ArgumentException("记录已修改，请刷新后再试");
        string task="plan:"+id;
        var existing=Obj(db.Get(task));
        if(existing!=null&&(string)existing["dealId"]!=id)throw new ArgumentException("待办编号冲突，请重试");
        if(op=="deleteDeal"){
            db.Atomic(()=>{db.Set(key,null);db.Set(task,null);});
            return true;
        }
        var row=(JObject)p["deal"];
        string Need(string field,int limit,bool required=false){
            var value=((string)row[field]??"").Trim();
            if(required&&value.Length==0||value.Length>limit)throw new ArgumentException("请检查业务标题、联系人或记录长度");
            return value;
        }
        var contact=Need("contact",320,true).ToLowerInvariant();
        var title=Need("title",130,true);
        string phase=Need("phase",32,true),category=Need("category",32,true);
        if(!contact.Contains("@")||contact.Any(char.IsWhiteSpace)||old!=null&&(string)old["contact"]!=contact)
            throw new ArgumentException("请检查联系人邮箱");
        var history=old?["history"] as JArray??new JArray();
        var note=Need("note",2000);
        var next=Need("next",160);
        long at=(long?)row["at"]??0;
        if(phase=="已完成"||phase=="已取消")at=0;
        if(at<0||at>253402300799000L)throw new ArgumentException("跟进时间无效");
        if(at>0&&next=="")throw new ArgumentException("请填写下一步跟进");
        var source=row["row"] as JObject;
        var item=JObject.FromObject(new{id,contact,title,phase,category,next,at,updated=Now,revision=Guid.NewGuid().ToString(),
            company=Need("company",160),reference=Need("reference",120),relationship=Need("relationship",64)});
        if(source!=null)item["row"]=source;
        history.Add(JObject.FromObject(new{time=Now,phase,note,next,at,title}));
        item["history"]=history;
        db.Atomic(()=>{
            db.Set(key,Pack(item));
            if(at>0){
                var plan=JObject.FromObject(new{title=next,kind="todo",contact,start=at,end=at,alarm=at,lead=0,done=false,dealId=id});
                if(source!=null)plan["row"]=source;
                Planner("savePlan",new JObject{{"id",id},{"plan",plan}});
            }else db.Set(task,null);
            var person=Obj(db.Get("person:"+contact))??new JObject();
            foreach(string field in new[]{"company","relationship"})
                if(!string.IsNullOrWhiteSpace((string)item[field])&&(old==null||(string)old[field]!=(string)item[field]))person[field]=item[field];
            db.Set("person:"+contact,Pack(person));
        });
        return item;
    }
}
