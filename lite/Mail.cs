using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using MimeKit;
using MailKit;
using MailKit.Net.Imap;
using MailKit.Net.Smtp;
using MailKit.Search;
using MailKit.Security;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    // Only translate recognized system names. Keep server paths and IDs intact.
    static string FolderCaption(string name) => name?.ToLowerInvariant() switch {
        "inbox" => "收件箱",
        "sent" or "sent messages" or "sent mail" or "sent items" or "[gmail]/sent mail" => "已发送",
        "draft" or "drafts" or "[gmail]/drafts" => "草稿箱",
        "deleted messages" or "deleted items" or "trash" or "[gmail]/trash" => "已删除",
        "junk" or "junk email" or "junk e-mail" or "junk mail" or "spam" or "[gmail]/spam" => "垃圾邮件",
        "archive" or "archives" => "归档",
        "outbox" => "发件箱",
        "all mail" or "[gmail]/all mail" => "所有邮件",
        "[gmail]/starred" => "星标邮件",
        "[gmail]/important" => "重要邮件",
        _ => name
    };
    static JToken LocalizeFolders(JToken folders){
        if(folders is JArray list)
            foreach(var f in list.OfType<JObject>())
                if(f["name"]?.Type==JTokenType.String)f["name"]=FolderCaption((string)f["name"]);
        return folders;
    }
    static JToken PreviewForDisplay(JToken preview){
        if(preview is not JObject data)return preview;
        var copy=(JObject)data.DeepClone();
        LocalizeFolders(copy["folders"]);
        return copy;
    }
    static byte[] Bytes(MimeEntity part){
        using var stream=new MemoryStream();
        if(part is MimePart file)file.Content.DecodeTo(stream);
        else if(part is MessagePart mail)mail.Message.WriteTo(stream);
        else part.WriteTo(stream);
        return stream.ToArray();
    }
    object FileAction(string op,JObject p,byte[] raw){
        if(raw.Length>40000000)throw new Exception("邮件超过 40 MB");
        if(op=="export")return SaveAs(raw,"邮件.eml");
        if(op=="attachMail")return new{id=Pick(raw,"邮件.eml"),name="邮件.eml"};
        using var m=MimeMessage.Load(new MemoryStream(raw));
        var parts=m.Attachments.ToArray();
        if(op=="previewFile"||op=="download"){
            var bytes=Bytes(parts[(int)p["file"]]);
            if(op=="download")return SaveAs(bytes,(string)p["name"]);
            if(bytes.Length>33554432)throw new Exception("预览上限 32 MB");
            return bytes;
        }
        var html=m.HtmlBody;
        if(html!=null){
            foreach(var img in m.BodyParts.OfType<MimePart>().Where(i=>i.ContentId!=null&&i.ContentType.MediaType=="image")){
                var data=Bytes(img);
                if(data.Length<=2000000&&html.Length<4000000)html=html.Replace("cid:"+img.ContentId,"data:"+img.ContentType.MimeType+";base64,"+Convert.ToBase64String(data));
            }
        }
        return new {subject=m.Subject,sender=m.From.ToString(),text=m.TextBody??"",rawHtml=html,to=m.To.ToString(),cc=m.Cc.ToString(),
            recipients=m.To.Mailboxes.Concat(m.Cc.Mailboxes).Select(x=>x.Address).ToArray(),reply=m.ReplyTo.Mailboxes.FirstOrDefault()?.Address,
            files=parts.Select((part,id)=>new{id,name=Path.GetFileName((part as MimePart)?.FileName??"附件.eml"),size=Bytes(part).Length}).ToArray()};
    }
    static string ImportDir=>Path.Combine(root,"Database");
    static string LocalFile(string id){
        var name=Guid.Parse(id).ToString("N")+".mail";
        var current=Path.Combine(ImportDir,name);
        var legacy=Path.Combine(Data,name);
        return !File.Exists(current)&&File.Exists(legacy)?legacy:current;
    }
    object Imports(string op,JObject p){
        var id=(string)p["id"];
        if(op=="removeImport"){File.Delete(LocalFile(id));return true;}
        if(op=="viewImport"){
            var info=JObject.FromObject(FileAction("read",p,LoadFile(LocalFile(id))));
            info["params"]=new JObject{{"local",id}};new MailWindow(info).Show(this);return null;
        }
        var added=new List<string>();int failed=0;
        string[] paths={};
        if((string)p["kind"]=="pick"){
            using var d=new OpenFileDialog{Filter="邮件|*.eml",Multiselect=true};
            if(d.ShowDialog(this)!=DialogResult.OK)return null;paths=d.FileNames;
        }else if((string)p["kind"]=="folder"){
            using var d=new FolderBrowserDialog();
            if(d.ShowDialog(this)!=DialogResult.OK)return null;paths=Directory.GetFiles(d.SelectedPath,"*.eml");
        }
        foreach(var path in paths)try{
            if(new FileInfo(path).Length>40000000)throw new Exception();
            var bytes=File.ReadAllBytes(path);
            using var msg=MimeMessage.Load(new MemoryStream(bytes));
            var key=Guid.NewGuid().ToString("N");Store(LocalFile(key),bytes);added.Add(key);
        }catch{failed++;}
        var items=new List<object>();
        foreach(var f in Directory.GetFiles(ImportDir,"*.mail").Concat(Directory.GetFiles(Data,"*.mail").Where(x=>!File.Exists(Path.Combine(ImportDir,Path.GetFileName(x)))))){
            using var m=MimeMessage.Load(new MemoryStream(LoadFile(f)));
            items.Add(new{id=Path.GetFileNameWithoutExtension(f),sender=m.From.ToString(),subject=m.Subject});
        }
        return new{added,items,failed};
    }
    static MimeMessage Compose(JObject a,JObject p){
        var m=new MimeMessage{Subject=(string)p["subject"]};
        m.From.Add(MailboxAddress.Parse((string)a["email"]));
        foreach(var address in p["to"])m.To.Add(MailboxAddress.Parse((string)address));
        foreach(var address in p["cc"]??new JArray())m.Cc.Add(MailboxAddress.Parse((string)address));
        foreach(var address in p["bcc"]??new JArray())m.Bcc.Add(MailboxAddress.Parse((string)address));
        var body=new BodyBuilder{TextBody=(string)p["text"],HtmlBody=(string)p["html"]};
        int total=0;
        if(p["parts"] is JArray parts){
            foreach(var part in parts){
                byte[] b=Convert.FromBase64String((string)part["content"]);
                total+=b.Length;body.Attachments.Add((string)part["name"],b);
            }
            if(total+Encoding.UTF8.GetByteCount(body.HtmlBody??"")>((string)a["provider"]=="ms"?2500000:20000000))throw new Exception("邮件大小超过限制");
        }else foreach(string id in p["files"]){
            if((total+=picks[id].Length)>((string)a["provider"]=="ms"?2500000:20000000))throw new Exception("附件总量超限");
            body.Attachments.Add(names[id],picks[id]);
        }
        m.Body=body.ToMessageBody();return m;
    }
    static async Task Login(ImapClient c,JObject a,CancellationToken ct=default){
        int port=(int)a["ip"];c.Timeout=30000;
        await c.ConnectAsync((string)a["imap"],port,port==143?SecureSocketOptions.StartTls:SecureSocketOptions.SslOnConnect,ct);
        if(c.Capabilities.Names.Contains("ID"))await c.IdentifyAsync(new ImapImplementation{Name="Yunjian",Version="1.0.1"},ct);
        await c.AuthenticateAsync((string)a["email"],(string)a["pass"],ct);
    }
    bool live;
    CancellationTokenSource idle;
    Dictionary<string,string> states=new Dictionary<string,string>();
    void Status(JObject a,string status){
        if(a!=null)states[Key(a)]=status;
        Event("liveStatus",states.Values.GroupBy(s=>s).ToDictionary(g=>g.Key,g=>g.Count()));
    }
    void SyncIdle(bool enabled){
        live=enabled;idle?.Cancel();idle=new CancellationTokenSource();states.Clear();
        foreach(var a in accounts){
            if(enabled&&SyncEnabled(Key(a))&&(string)a["provider"]!="ms")_=Watch(a,idle.Token);
            else Status(a,"poll");
        }
        Status(null,null);
    }
    async Task Watch(JObject a,CancellationToken ct){
        while(!ct.IsCancellationRequested){
            try{
                Status(a,"connecting");
                using var c=new ImapClient();
                await Login(c,a,ct);
                if(!c.Capabilities.Names.Contains("IDLE")){Status(a,"poll");return;}
                await c.Inbox.OpenAsync(FolderAccess.ReadOnly,ct);
                Status(a,"live");
                int count=c.Inbox.Count;
                c.Inbox.CountChanged+=(s,e)=>{
                    if(!ct.IsCancellationRequested&&c.Inbox.Count>count)
                        BeginInvoke((Action)(()=>Event("delivery",new{owner=Key(a)})));
                    count=c.Inbox.Count;
                };
                while(!ct.IsCancellationRequested){
                    using var until=new CancellationTokenSource(TimeSpan.FromMinutes(9));
                    await c.IdleAsync(until.Token,ct);
                }
            }catch{
                if(ct.IsCancellationRequested)return;
                Status(a,"retry");try{await Task.Delay(60000,ct);}catch{return;}
            }
        }
    }
    static async Task<object> Imap(JObject a,string op,JObject p){
        if(op=="send"){
            using var m=Compose(a,p);using var smtp=new SmtpClient();int port=(int)a["sp"];
            await smtp.ConnectAsync((string)a["smtp"],port,port==465?SecureSocketOptions.SslOnConnect:SecureSocketOptions.StartTls);
            await smtp.AuthenticateAsync((string)a["email"],(string)a["pass"]);
            await smtp.SendAsync(m);return null;
        }
        using var c=new ImapClient();
        await Login(c,a);
        if(op=="verify")return true;
        if(op=="folders"){
            var list=await c.GetFoldersAsync(c.PersonalNamespaces[0],StatusItems.Unread);
            return list.Where(f=>!f.Attributes.HasFlag(FolderAttributes.NoSelect)).OrderBy(f=>f.FullName=="INBOX"?0:1).Select(f=>new{
                id=f.FullName,name=FolderCaption(f.FullName),count=f.Unread,
                role=f.Attributes.HasFlag(FolderAttributes.Trash)?"\\Trash":f.Attributes.HasFlag(FolderAttributes.Junk)?"\\Junk":f.Attributes.HasFlag(FolderAttributes.Sent)?"\\Sent":""
            }).ToArray();
        }
        if(op=="createFolder"){
            var parent=p["parent"]?.Type==JTokenType.String?await c.GetFolderAsync((string)p["parent"]):c.GetFolder(c.PersonalNamespaces[0]);
            await parent.CreateAsync((string)p["name"],true);return true;
        }
        var box=await c.GetFolderAsync((string)p["folder"]);
        await box.OpenAsync(new[]{"flag","readAll","move"}.Contains(op)?FolderAccess.ReadWrite:FolderAccess.ReadOnly);
        if(op=="readAll"){
            var unseen=await box.SearchAsync(SearchQuery.NotSeen);
            if(unseen.Count>0)await box.AddFlagsAsync(unseen,MessageFlags.Seen,true);
            return unseen.Count;
        }
        if(op=="list"){
            int last=box.Count-(int)p["offset"]-1;
            if(last<0)return Array.Empty<object>();
            var rows=await box.FetchAsync(Math.Max(0,last-49),last,MessageSummaryItems.UniqueId|MessageSummaryItems.Envelope|MessageSummaryItems.InternalDate|MessageSummaryItems.Flags);
            return rows.Reverse().Select(r=>{
                var from=r.Envelope.From.Mailboxes.FirstOrDefault();
                return new{id=r.UniqueId.Id,valid=box.UidValidity.ToString(),subject=r.Envelope.Subject,name=from?.Name,address=from?.Address,
                    recipients=r.Envelope.To.Mailboxes.Select(x=>x.Address).ToArray(),date=r.InternalDate,read=r.Flags?.HasFlag(MessageFlags.Seen)??false};
            }).ToArray();
        }
        if((string)p["valid"]!=box.UidValidity.ToString())throw new Exception("请刷新文件夹");
        var uid=new UniqueId((uint)p["id"]);
        if(op=="move"){await box.MoveToAsync(uid,await c.GetFolderAsync((string)p["target"]));return true;}
        if(op=="flag"){
            if((bool)p["read"])await box.AddFlagsAsync(uid,MessageFlags.Seen,true);
            else await box.RemoveFlagsAsync(uid,MessageFlags.Seen,true);return true;
        }
        var meta=await box.FetchAsync(new[]{uid},MessageSummaryItems.Size);
        if(meta.Count==0||meta[0].Size>40000000)throw new Exception("邮件不存在或超过 40 MB");
        using var data=await box.GetStreamAsync(uid);using var result=new MemoryStream();
        await data.CopyToAsync(result);return result.ToArray();
    }
}

