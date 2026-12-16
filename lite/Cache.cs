using System;
using System.Text;
using System.Linq;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
partial class MailWindow{
    static void Forget(string owner){
        var ai=AIConfig();(ai["grants"] as JObject)?.Remove(owner);revision++;db.Set("assistant",Pack(ai));
        db.Atomic(()=>{
            db.Rows("DELETE FROM kv WHERE k LIKE 'aiResult:%' AND CASE WHEN json_valid(v) THEN json_extract(v,'$.owner')=? ELSE 0 END",owner);
            db.Rows("DELETE FROM kv WHERE k LIKE 'response:%'");
            db.Rows("DELETE FROM mail WHERE owner=?",owner);
            db.Rows("UPDATE kv SET v=json_remove(v,'$.row') WHERE k GLOB 'plan:*' AND CASE WHEN json_valid(v) THEN json_extract(v,'$.row.source')=? ELSE 0 END",owner);
            db.Rows("DELETE FROM kv WHERE (k LIKE 'draft:%' OR k LIKE 'queue:%') AND CASE WHEN json_valid(v) THEN json_extract(v,'$.email')=? ELSE 0 END",owner);
            db.Set("health:"+owner,null);db.Set("folders:"+owner,null);db.Set("ready:"+owner,null);
            foreach(string k in db.Rows("SELECT k FROM kv WHERE instr(k,?)>0",Pack(owner)))db.Set(k,null);
        });
    }
    async Task<object> Cached(JObject a,string op,JObject p){
        string k=Identity(p),owner=Key(a);
        bool ms=(string)a["provider"]=="ms";
        if(op=="read"){
            var body=Obj(db.One("SELECT body FROM mail WHERE k=?",k));
            if(body!=null)return body;
        }
        if(op=="previewFile"||op=="download"){
            string fk="file:"+k+":"+p["file"];
            string cached=db.Get(fk);
            byte[] b;
            if(cached!=null)b=Convert.FromBase64String(cached);
            else{
                if(ms&&p["file"].Type==JTokenType.String)b=await Request(a,"/messages/"+Esc(p["id"])+"/attachments/"+Esc(p["file"])+"/$value");
                else{
                    var raw=(byte[])(ms?await Graph(a,op,p):await Imap(a,op,p));
                    using var msg=MimeKit.MimeMessage.Load(new MemoryStream(raw));
                    b=Bytes(msg.Attachments.ElementAt((int)p["file"]));
                }
                if(accounts.Contains(a)&&b.Length<=33554432)db.Set(fk,Convert.ToBase64String(b));
            }
            if(op=="download")return SaveAs(b,(string)p["name"]);
            if(b.Length>33554432)throw new Exception("附件超过预览上限");return b;
        }
        object result;
        try{result=ms?await Graph(a,op,p):await Imap(a,op,p);}
        catch when(op=="folders"&&db.Get("folders:"+owner)!=null){
            Signal("离线 · 显示缓存");return LocalizeFolders(JArray.Parse(db.Get("folders:"+owner)));
        }
        catch when(op=="list"&&db.One("SELECT 1 FROM mail WHERE owner=? AND box=?",owner,p["folder"])!=null){
            Signal("离线 · 显示缓存");return FindMail(new JObject{{"owner",owner},{"box",p["folder"]},{"offset",p["offset"]}});
        }
        if(op=="flag")UpdateFlag(k,(bool)p["read"]);
        if(op=="move"){db.Rows("DELETE FROM mail WHERE k=?",k);due=DateTime.MinValue;}
        if(op=="readAll")db.Rows("UPDATE mail SET summary=json_set(summary,'$.read',json('true')) WHERE owner=? AND box=?",owner,p["folder"]);
        if(result is byte[] rawBytes)return FileAction(op,p,rawBytes);
        return result;
    }
    static void Probe(){
        string report=Path.Combine(Base,"../probe.log");
        try{
            if(Audit){
                accounts=JsonConvert.DeserializeObject<List<JObject>>(Encoding.UTF8.GetString(LoadFile(Vault)),new JsonSerializerSettings{DateParseHandling=DateParseHandling.None});
                string path=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString());
                Directory.CreateDirectory(path);root=path;
                // Never share the database or settings of the running app.
                auditKeyPath=Path.Combine(path,"test.key");
                using(db=new Database(root)){
                    var client=new MailWindow(new JObject());
                    using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(100));
                    Task.Run(()=>client.SyncAll(timeout.Token)).GetAwaiter().GetResult();
                    File.WriteAllText(report,"accounts="+accounts.Count+" sample="+client.syncedCount+" errors="+client.errors+" timeout="+timeout.IsCancellationRequested+" "+client.diagnostic);
                    client.Dispose();
                }
                foreach(var f in new[]{"test.key","Database/mail.db","Database/mail.db-wal","Database/mail.db-shm"})File.Delete(Path.Combine(path,f));
                return;
            }
            InitStore();
            using(db){
                var row=JObject.Parse("{'id':1,'valid':'1','subject':'云笺测试','address':'example@example.com','read':false}");
                var body=JObject.Parse("{'text':'季度项目会议安排','files':[{'name':'report.pdf'}]}");
                db.Atomic(()=>{
                    for(int i=0;i<100000;i++){
                        row["id"]=i;PutMail("demo","INBOX",row,body);
                    }
                });
                db.Atomic(()=>PutMail("demo","INBOX",row,body));
                var sw=Stopwatch.StartNew();
                foreach(var q in new[]{"项目会议","report.pdf","季度"}){
                    var data=JObject.FromObject(FindMail(new JObject{{"q",q}}));
                    if(data["rows"].Count()!=50)throw new Exception("search");
                }
                File.WriteAllText(report,"rows="+db.One("SELECT count(*) FROM mail")+" three searches ms="+sw.ElapsedMilliseconds);
            }
        }catch(Exception ex){File.WriteAllText(report,Audit?ex.GetType().Name:ex.ToString());Environment.ExitCode=1;}
        finally{
            if(Bench&&!Audit&&root==Path.Combine(Data,"YunjianMail")&&Guid.TryParse(Path.GetFileName(Data),out _))
                File.Delete(Path.Combine(root,"Database","mail.db"));
        }
    }
    static string auditKeyPath;
}
