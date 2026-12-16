using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Windows.Forms;
using Newtonsoft.Json.Linq;
using MailKit;
using MailKit.Net.Imap;
using MailKit.Search;
using MimeKit;
partial class MailWindow{
    static readonly bool Audit=Environment.GetCommandLineArgs().Contains("--read-check");
    static readonly bool Bench=Environment.GetCommandLineArgs().Contains("--bench");
    CancellationTokenSource syncing;
    Task running=Task.CompletedTask;
    string stage="等待同步";
    DateTime due=DateTime.MinValue;
    int syncedCount,errors;
    string diagnostic="",step="";
    void Fail(Exception ex){
        diagnostic=step+" "+ex.GetType().Name+" "+ex.InnerException?.GetType().Name+" "+string.Join(",",new System.Diagnostics.StackTrace(ex).GetFrames().Where(f=>f.GetMethod().DeclaringType.FullName.Contains("MailWindow")).Select(f=>f.GetMethod().DeclaringType.Name));
        if(ex is ImapCommandException im)diagnostic+=" "+im.Response+" "+System.Text.RegularExpressions.Regex.Match(im.Message,"(?i)SELECT|EXAMINE|SEARCH|FETCH|LIST|STATUS").Value;
        if(ex is IOException && ex.Message.StartsWith("邮件库 "))diagnostic+=" "+ex.Message;
        if(ex.Message.StartsWith("Outlook 请求失败"))diagnostic+=" "+ex.Message;
    }
    readonly System.Windows.Forms.Timer clock=new System.Windows.Forms.Timer{Interval=1000};
    void Signal(string text){
        stage=text;
        if(!Audit&&!Test&&!IsDisposed)Event("sync",new{text,count=syncedCount,errors});
    }
    void CheckSpace(CancellationToken ct){
        ct.ThrowIfCancellationRequested();
        if(new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace<5L*1024*1024*1024){
            db.Set("paused","1");throw new IOException("磁盘可用空间不足 5 GB");
        }
    }
    static bool SyncEnabled(string owner)=>(bool?)Obj(db.Get("organize"))?["accounts"]?[owner]?["sync"]!=false;
    void Schedule(){
        if(Test||Audit||!running.IsCompleted||db.Get("paused")=="1"||accounts.Count==0||(DateTime.Now<due&&retries.Count==0))return;
        syncing=new CancellationTokenSource();
        var retry=retries.FirstOrDefault();
        if(retry!=null)retries.Remove(retry);
        running=SyncAll(syncing.Token,retry);
    }
    async Task SyncAll(CancellationToken ct,string retry=null){
        errors=syncedCount=0;
        foreach(var a in accounts.ToArray()){
            if(ct.IsCancellationRequested)break;
            var owner=Key(a);
            if((retry!=null&&retry!=owner)||(!Audit&&!SyncEnabled(owner)))continue;
            string issue=null,failedFolder=null;
            try{
                syncingOwner=owner;
                HealthChanged();
                CheckSpace(ct);
                Signal("连接 "+owner);
                var ms=(string)a["provider"]=="ms";
                using var c=ms?null:new ImapClient();
                if(!ms)await Login(c,a,ct);
                var folders=ms?JArray.FromObject(await Graph(a,"folders",new JObject())):
                    JArray.FromObject((await c.GetFoldersAsync(c.PersonalNamespaces[0],StatusItems.Unread,false,ct))
                    .Where(f=>!f.Attributes.HasFlag(FolderAttributes.NoSelect)).OrderBy(f=>f.FullName=="INBOX"?0:1)
                    .Select(f=>new{id=f.FullName,name=FolderCaption(f.FullName),count=f.Unread}));
                ct.ThrowIfCancellationRequested();
                if(folders.Count==0)throw new IOException("没有可同步的文件夹");
                db.Set("folders:"+owner,Pack(folders));
                foreach(JObject f in folders){
                    try{
                        CheckSpace(ct);
                        string box=(string)f["id"];
                        Signal("同步 "+owner+" / "+f["name"]);
                        if(ms)await GraphFolder(a,box,f==folders.First,ct);
                        else await ImapFolder(c,owner,box,f==folders.First,ct);
                        if(Audit)break;
                    }catch(OperationCanceledException) when(ct.IsCancellationRequested){throw;}
                    catch(Exception ex){Fail(ex);errors++;issue=SyncProblem(ex);failedFolder=(string)f["name"];Signal(owner+" · 文件夹同步失败");if(Audit||(!ms&&!c.IsConnected)||db.Get("paused")=="1")break;}
                }
                ct.ThrowIfCancellationRequested();
                if(!Audit&&issue==null){
                    db.Set("ready:"+owner,"1");
                    var known=folders.Select(f=>(string)f["id"]).ToHashSet();
                    foreach(var old in db.Rows("SELECT DISTINCT box FROM mail WHERE owner=?",owner))
                        if(!known.Contains(old))db.Rows("DELETE FROM mail WHERE owner=? AND box=?",owner,old);
                }
                if(!Audit)RecordSync(owner,issue,failedFolder);
            }catch(OperationCanceledException) when(ct.IsCancellationRequested){break;}
            catch(Exception e){
                Fail(e);errors++;
                if(!Audit)RecordSync(owner,SyncProblem(e),null);
                Signal(owner+" · 同步失败");
            }finally{syncingOwner=null;HealthChanged();}
        }
        if(!Audit)errors=accounts.Count(a=>SyncEnabled(Key(a))&&(string)Health(Key(a))["problem"]!=null);
        if(!ct.IsCancellationRequested&&(retry==null||errors>0&&due>DateTime.Now.AddMinutes(1)))
            due=DateTime.Now.AddMinutes(errors>0?1:5);
        Signal(db.Get("paused")=="1"?"已暂停同步":ct.IsCancellationRequested?"本轮同步已中止":errors>0?"账号同步异常，点击查看":"同步完成 "+DateTime.Now.ToString("HH:mm"));
    }
    static void UpdateFlag(string key,bool value){
        var raw=db.One("SELECT summary FROM mail WHERE k=?",key);
        if(raw==null)return;
        var row=Obj(raw);
        if((bool?)row["read"]==value)return;
        row["read"]=value;db.Rows("UPDATE mail SET summary=? WHERE k=?",Pack(row),key);
    }
    async Task ImapFolder(ImapClient c,string owner,string box,bool inbox,CancellationToken ct){
        var folder=await c.GetFolderAsync(box,ct);
        await folder.OpenAsync(FolderAccess.ReadOnly,ct);
        string valid=folder.UidValidity.ToString();
        string marker="checkpoint:"+Pack(new[]{owner,box,valid});
        var previous=Obj(db.Get(marker));
        if(!Audit&&previous!=null&&folder.UidNext.HasValue&&folder.Count==(int)previous["count"]&&
            folder.UidNext.Value.Id==(uint)previous["next"]&&folder.Supports(FolderFeature.ModSequences)&&
            folder.HighestModSeq==(ulong)previous["modseq"]&&Now-(long)previous["time"]<3600000)return;
        var initialModSeq=folder.Supports(FolderFeature.ModSequences)?folder.HighestModSeq:0;
        step="index";var snapshot=new List<IMessageSummary>();
        for(int end=folder.Count-1;end>=0;end-=1000){
            snapshot.AddRange(await folder.FetchAsync(Math.Max(0,end-(Audit?1:999)),end==folder.Count-1?-1:end,MessageSummaryItems.UniqueId|MessageSummaryItems.Flags,ct));
            if(Audit)break;
        }
        var ids=snapshot.Select(m=>m.UniqueId).OrderByDescending(i=>i.Id).ToArray();
        var existing=new HashSet<string>(db.Rows("SELECT k FROM mail WHERE owner=? AND box=?",owner,box));
        var fresh=ids.Where(id=>!existing.Contains(Identity(owner,box,id.Id,valid))).ToArray();
        if(Audit)fresh=ids.Take(2).ToArray();
        for(int i=0;i<fresh.Length;i+=30){
            CheckSpace(ct);
            step="envelope";
            var wanted=fresh.Skip(i).Take(30).OrderBy(x=>x.Id).ToList();
            var fields=MessageSummaryItems.UniqueId|MessageSummaryItems.Envelope|MessageSummaryItems.Flags|MessageSummaryItems.InternalDate|MessageSummaryItems.BodyStructure;
            IList<IMessageSummary> batch;
            try{batch=await folder.FetchAsync(wanted,fields,ct);}
            catch(ImapCommandException){
                step="sequence";
                var indices=snapshot.Where(x=>wanted.Contains(x.UniqueId)).Select(x=>x.Index).OrderBy(x=>x).ToList();
                batch=await folder.FetchAsync(indices,fields,ct);
            }
            batch=batch.Where(x=>wanted.Contains(x.UniqueId)).ToList();
            if(batch.Count!=wanted.Count)throw new IOException("服务器返回不完整，稍后重新同步");
            foreach(var item in batch){
                var part=item.HtmlBody??item.TextBody;
                string text="",html=null;
                if(part!=null){
                    step="part";using var payload=await folder.GetBodyPartAsync(item.UniqueId,part,ct);
                    if(payload is TextPart tp){if(tp.IsHtml)html=tp.Text;else text=tp.Text;}
                }
                var env=item.Envelope;var sender=env.From.Mailboxes.FirstOrDefault();
                var row=JObject.FromObject(new{id=item.UniqueId.Id,valid,inbox,address=sender?.Address,name=sender?.Name,subject=env.Subject,date=item.InternalDate,read=item.Flags?.HasFlag(MessageFlags.Seen)??false,recipients=env.To.Mailboxes.Select(x=>x.Address)});
                var body=JObject.FromObject(new{text,rawHtml=html,to=env.To.ToString(),cc=env.Cc.ToString(),reply=env.ReplyTo.Mailboxes.FirstOrDefault()?.Address,
                    recipients=env.To.Mailboxes.Concat(env.Cc.Mailboxes).Select(x=>x.Address),thread=item.References?.FirstOrDefault()??env.InReplyTo??env.MessageId,
                    files=item.Attachments.Select((x,n)=>new{id=n,name=x.FileName??"附件",size=x.Octets,part=x.PartSpecifier})});
                ct.ThrowIfCancellationRequested();
                db.Atomic(()=>PutMail(owner,box,row,body));syncedCount++;
            }
            Signal(owner+" · "+Math.Min(i+30,fresh.Length)+"/"+fresh.Length);
        }
        if(Audit||folder.Count!=ids.Length)return;
        var all=new HashSet<string>(ids.Select(x=>Identity(owner,box,x.Id,valid)));
        var seen=new HashSet<uint>(snapshot.Where(x=>x.Flags?.HasFlag(MessageFlags.Seen)==true).Select(x=>x.UniqueId.Id));
        var flags=db.Rows("SELECT summary FROM mail WHERE owner=? AND box=?",owner,box);
        await Task.Run(()=>db.Atomic(()=>{
            foreach(var raw in flags){
                ct.ThrowIfCancellationRequested();
                var row=Obj(raw);string key=(string)row["key"];
                if(!all.Contains(key))db.Rows("DELETE FROM mail WHERE k=?",key);
                else if((bool)row["read"]!=seen.Contains((uint)row["id"]))UpdateFlag(key,!(bool)row["read"]);
            }
        }));
        if(folder.UidNext.HasValue&&folder.Supports(FolderFeature.ModSequences))db.Set(marker,Pack(new{count=folder.Count,next=folder.UidNext.Value.Id,modseq=initialModSeq,time=Now}));
    }
    static string GraphPath(string url){
        if(string.IsNullOrEmpty(url))return null;
        if(!url.StartsWith(graph+"/",StringComparison.OrdinalIgnoreCase))throw new IOException("无效的同步地址");
        return url.Substring(graph.Length);
    }
    async Task GraphFolder(JObject a,string box,bool inbox,CancellationToken ct){
        string owner=Key(a),key="delta:"+Pack(new[]{owner,box});
        string fields="id,subject,from,receivedDateTime,toRecipients,ccRecipients,replyTo,isRead,hasAttachments,body,conversationId";
        string path="/mailFolders/"+Esc(box)+"/messages";
        string next=Audit?path+"?$top=2&$select="+fields:db.Get(key)??path+"/delta?$select="+fields;
        while(next!=null){
            CheckSpace(ct);
            JObject page;
            try{page=await Json(a,next);}
            catch(Exception e)when(e.Message.Contains("410")){
                db.Set(key,null);db.Rows("DELETE FROM mail WHERE owner=? AND box=?",owner,box);throw;
            }
            foreach(JObject m in page["value"]){
                ct.ThrowIfCancellationRequested();
                string id=Identity(owner,box,m["id"],null);
                if(m["@removed"]!=null){db.Rows("DELETE FROM mail WHERE k=?",id);continue;}
                if(m["body"]==null&&db.One("SELECT k FROM mail WHERE k=?",id)!=null){if(m["isRead"]!=null)UpdateFlag(id,(bool)m["isRead"]);continue;}
                var files=new JArray();
                if((bool?)m["hasAttachments"]==true){
                    string url="/messages/"+Esc(m["id"])+"/attachments?$select=id,name,size,isInline&$top=100";
                    while(url!=null){
                        var data=await Json(a,url);
                        foreach(var file in data["value"].Where(f=>(bool?)f["isInline"]!=true))files.Add(file);
                        url=GraphPath((string)data["@odata.nextLink"]);
                    }
                }
                var from=m["from"]?["emailAddress"];
                string[] Addresses(string type)=>(m[type]??new JArray()).Select(t=>(string)t["emailAddress"]?["address"]).ToArray();
                var recipients=Addresses("toRecipients");var cc=Addresses("ccRecipients");
                var row=JObject.FromObject(new{id=m["id"],inbox,address=from?["address"],name=from?["name"],subject=m["subject"],date=m["receivedDateTime"],read=(bool?)m["isRead"]??false,recipients,conversationId=m["conversationId"]});
                bool html=string.Equals((string)m["body"]?["contentType"],"html",StringComparison.OrdinalIgnoreCase);
                var content=(string)m["body"]?["content"];
                var body=JObject.FromObject(new{rawHtml=html?content:null,text=html?"":content,files,to=string.Join(", ",recipients),cc=string.Join(", ",cc),recipients=recipients.Concat(cc),reply=Addresses("replyTo").FirstOrDefault()});
                ct.ThrowIfCancellationRequested();db.Atomic(()=>PutMail(owner,box,row,body));syncedCount++;
            }
            if(Audit)return;
            next=GraphPath((string)page["@odata.nextLink"]);
            ct.ThrowIfCancellationRequested();
            db.Set(key,next??GraphPath((string)page["@odata.deltaLink"]));
            Signal(owner+" · "+syncedCount+" 封");
        }
    }
    void MoveLibrary(string dest){
        if(Directory.Exists(dest))throw new Exception("目标目录已存在，请选择其他目录");
        string next=Path.Combine(dest,"Database");
        Directory.CreateDirectory(next);
        var old=db;
        lock(old){
            if(old.One("PRAGMA wal_checkpoint(TRUNCATE)")!="0")throw new IOException("邮件库正在使用中");
            File.Copy(Path.Combine(root,"Database","mail.db"),Path.Combine(next,"mail.db"));
            foreach(var file in Directory.GetFiles(ImportDir,"*.mail"))
                File.Copy(file,Path.Combine(next,Path.GetFileName(file)));
            if(File.Exists(Path.Combine(ImportDir,"restored.key")))File.Copy(Path.Combine(ImportDir,"restored.key"),Path.Combine(next,"restored.key"));
            var copy=new Database(dest);
            try{
                if(copy.One("PRAGMA integrity_check")!="ok"||copy.One("SELECT count(*) FROM mail")!=old.One("SELECT count(*) FROM mail")||copy.One("SELECT count(*) FROM kv")!=old.One("SELECT count(*) FROM kv"))
                    throw new IOException("校验失败，保留原库");
                File.WriteAllText(location+".new",dest);
                File.Replace(location+".new",location,null);
            }catch{copy.Dispose();throw;}
            db=copy;root=dest;old.Dispose();
        }
    }
    async Task<object> Library(string op,JObject p){
        if(op=="search")return await Task.Run(()=>FindMail(p));
        if(op=="pause"){retries.Clear();syncing?.Cancel();db.Set("paused","1");Signal("已暂停");}
        if(op=="resume"){db.Set("paused",null);due=DateTime.MinValue;Schedule();}
        if(op=="purge")db.Rows("DELETE FROM kv WHERE k LIKE 'file:%'");
        if(op=="reindex")await Task.Run(()=>db.Rows("INSERT INTO search(search) VALUES('rebuild')"));
        if(op=="relocate"){
            if(archiving)throw new IOException("请等待备份操作完成");
            using var d=new FolderBrowserDialog{Description="请选择新目录，将保留旧库作为备份"};
            if(d.ShowDialog(this)==DialogResult.OK){
                string dest=Path.Combine(d.SelectedPath,"YunjianMail");
                syncing?.Cancel();await running;
                MoveLibrary(dest);
            }
        }
        return new{health=HealthRows(),stage,root,syncedCount,errors,paused=db.Get("paused")=="1",bytes=Directory.GetFiles(Path.Combine(root,"Database")).Sum(f=>new FileInfo(f).Length),
            cached=db.One("SELECT count(*) FROM kv WHERE k LIKE 'file:%'"),stats=db.Rows("SELECT json_object('owner',owner,'count',count(*),'bytes',sum(length(CAST(body AS blob)))) FROM mail GROUP BY owner").Select(Obj).ToArray()};
    }
}
