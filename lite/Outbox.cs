using System;
using System.Linq;
using System.IO;
using System.Threading.Tasks;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using MimeKit;

partial class MailWindow{
    static long Now=>DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    bool sending;
    static void AttachData(JObject p){
        var parts=new JArray();
        foreach(var f in p["files"]??new JArray()){
            string id=(string)f["id"];
            if(!picks.ContainsKey(id))throw new InvalidOperationException("附件已失效，请重新选择");
            parts.Add(new JObject{{"name",names[id]},{"content",Convert.ToBase64String(picks[id])}});
        }
        p["parts"]=parts;
    }
    object Outbox(string op,JObject p){
        string id=(string)p["draft"];
        string draft="draft:"+id,queue="queue:"+id;
        switch(op){
            case "draftSave":
                if(db.Get(queue)!=null)return null;
                AttachData(p);p["modified"]=Now;db.Set(draft,Pack(p));return true;
            case "draftOpen":{
                var m=Obj(db.Get(draft))??throw new IOException("草稿不存在");
                var fs=new JArray();
                foreach(var f in m["parts"]){
                    string name=(string)f["name"];fs.Add(new JObject{{"name",name},{"id",Pick(Convert.FromBase64String((string)f["content"]),name)}});
                }
                m.Remove("parts");m["files"]=fs;return m;
            }
            case "draftDelete":db.Set(draft,null);return true;
            case "queueCancel":{
                var m=Obj(db.Get(queue));
                if(m==null||(string)m["state"]=="sending")throw new IOException("已经提交发送，无法撤销");
                db.Atomic(()=>{db.Set(draft,Pack(m));db.Set(queue,null);});return true;
            }
            case "outbox":{
                return db.Rows("SELECT json_object('draft',json_extract(v,'$.draft'),'email',json_extract(v,'$.email'),'subject',json_extract(v,'$.subject'),'state',CASE WHEN k LIKE 'queue:%' THEN json_extract(v,'$.state') ELSE 'draft' END,'time',json_extract(v,'$.time')) FROM kv WHERE k LIKE 'queue:%' OR k LIKE 'draft:%' ORDER BY rowid DESC").Select(Obj).ToArray();
            }
            case "enqueue":{
                var account=accounts.Single(x=>Key(x)==(string)p["email"]);
                if((long?)p["time"]==null||string.IsNullOrWhiteSpace(id))throw new IOException("发送时间或任务编号无效");
                if(db.Get(queue)!=null)throw new IOException("已加入发件箱");
                AttachData(p);
                using var check=Compose(account,p);
                if(check.To.Count==0)throw new IOException("请输入收件地址");
                p["state"]="pending";
                db.Atomic(()=>{db.Set(queue,Pack(p));db.Set(draft,null);});
                return true;
            }
            case "writerRead":return Obj(db.Get("writer"))??new JObject();
            case "writerSave":db.Set("writer",Pack(p["settings"]));return true;
            case "contacts":return db.Rows("SELECT DISTINCT json_extract(summary,'$.address') FROM mail WHERE json_extract(summary,'$.address') IS NOT NULL ORDER BY stamp DESC LIMIT 1500");
            case "addFiles":{
                var list=new List<object>();
                foreach(var f in p["files"]){
                    var name=Path.GetFileName((string)f["name"]);var bytes=Convert.FromBase64String((string)f["content"]);
                    if(bytes.Length+picks.Values.Sum(x=>x.Length)>20000000)throw new IOException("附件超过 20 MB");
                    list.Add(new{id=Pick(bytes,name),name});
                }
                return list;
            }
        }
        throw new IOException("未知写信操作");
    }
    void Recover(){
        foreach(var key in db.Rows("SELECT k FROM kv WHERE k LIKE 'queue:%'")){
            var m=Obj(db.Get(key));
            if((string)m["state"]=="sending")m["state"]="unknown";
            else if((long)m["time"]<=Now&&(string)m["state"]=="pending")m["state"]="missed";
            db.Set(key,Pack(m));
        }
    }
    async Task Dispatch(){
        if(Test||Audit||sending)return;
        sending=true;
        try{
            var key=db.One("SELECT k FROM kv WHERE k LIKE 'queue:%' AND json_extract(v,'$.state')='pending' AND json_extract(v,'$.time')<=CAST(? AS INTEGER) LIMIT 1",Now);
            if(key==null)return;
            var m=Obj(db.Get(key));
            if(Now-(long)m["time"]>60000){m["state"]="missed";db.Set(key,Pack(m));Event("outbox","已错过定时时间，请在发件箱确认");return;}
            m["state"]="sending";db.Set(key,Pack(m));
            try{
                var a=accounts.Single(x=>Key(x)==(string)m["email"]);
                if((string)a["provider"]=="ms")await Graph(a,"send",m);else await Imap(a,"send",m);
                db.Set(key,null);Event("outbox","邮件已提交发送");due=DateTime.MinValue;
            }catch{
                m["state"]="unknown";db.Set(key,Pack(m));Event("outbox","发送状态不确定，请核对已发送邮件。不会自动重试。");
            }
        }catch(Exception ex){Signal("发件箱异常 · "+ex.GetType().Name);}
        finally{sending=false;}
    }
}
