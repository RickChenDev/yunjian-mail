using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using Microsoft.Win32;
partial class MailWindow{
    async Task<object> Run(string op,JObject p){
        if(popup!=null){
            if(op=="popupContent")return popup;
            if(op=="previewFile"||op=="download"){
                var source=(JObject)popup["params"];
                foreach(var field in new[]{"email","folder","id","valid"})p[field]=source[field];
                if(source["local"]!=null)return FileAction(op,p,LoadFile(LocalFile((string)source["local"])));
            }else if(op!="external")throw new Exception("无效操作");
        }
        if(new[]{"dataStatus","autoOff","autoOn","integrity","repairIndex","discardRestore","backup","restore"}.Contains(op))return await BackupCommand(op,p);
        if(op=="setLock")return await SetLock(p);
        if(op=="lockNow"){if(!HasLock)throw new IOException("请先启用应用锁");SecureHide();return true;}
        if(op=="backupPrefs"){if(File.Exists(AutoFile))db.Set("backupPrefs",Pack(p["prefs"]));return true;}
        if(new[]{"aiConfig","aiSave","aiCall","aiClear","aiResults"}.Contains(op))return await Assistant(op,p);
        const string reg=@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run";
        if(new[]{"draftSave","draftOpen","draftDelete","queueCancel","outbox","enqueue","writerRead","writerSave","contacts","addFiles"}.Contains(op))return Outbox(op,p);
        if(new[]{"search","library","pause","resume","purge","relocate","reindex"}.Contains(op))return await Library(op,p);
        switch(op){
          case "judgeWork":return await JudgeWork(p);
          case "workInbox":return await Task.Run(WorkInbox);
          case "resolveWork":return ResolveWork(p);
          case "plans":return Planner(op,p);
          case "savePlan":case "removePlan":return UpdateDealPlan(op,p);
          case "deals":case "saveDeal":case "deleteDeal":return DealCommand(op,p);
          case "directory":return await Task.Run(()=>DirectoryPeople());
          case "profile":return await Task.Run(()=>ContactProfile(p));
          case "info":return Info();
          case "retrySync":return RetrySync((string)p["email"]);
          case "locateMail":return await Task.Run(()=>LocateMail(p));
          case "cachedPage":{
            if(!accounts.Any(x=>Key(x)==(string)p["email"]))return null;
            return await Task.Run(()=>FindMail(new JObject{{"owner",p["email"]},{"box",p["folder"]},{"offset",p["offset"]}}));
          }
          case "organize":return Obj(db.Get("organize"))??new JObject();
          case "organizeSave":db.Set("organize",Pack(p["options"]));syncing?.Cancel();due=DateTime.MinValue;SyncIdle(live);return true;
          case "reminders":return db.Rows("SELECT v FROM kv WHERE k LIKE 'remind:%'").Select(Obj).ToArray();
          case "remind":db.Set("remind:"+(string)p["key"],p["message"]==null?null:Pack(p["message"]));return true;
          case "alertReminder":tray.ShowBalloonTip(6000,"云笺 · 稍后提醒","有待处理邮件，点击窗口底部的「提醒到期」查看。",ToolTipIcon.Info);return true;
          case "rulesReady":return db.Get("ready:"+(string)p["email"])=="1";
          case "threadKey":return db.One("SELECT thread FROM mail WHERE k=?",Identity(p));
          case "startupState":return Registry.GetValue(reg,"YunjianLite",null)!=null;
          case "setStartup":
            if((bool)p["enabled"])Registry.SetValue(reg,"YunjianLite","\""+Application.ExecutablePath+"\" --tray");
            else using(var k=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run",true))k?.DeleteValue("YunjianLite",false);
            return (bool)p["enabled"];
          case "notificationSettings":
            timer.Interval=Math.Max(1,(int)p["minutes"])*60000;timer.Enabled=true;
            SyncIdle(timer.Enabled&&(bool)p["realtime"]);return true;
          case "testNotification":case "notifyMail":
            var items=locked?null:p["items"] as JArray;
            tray.ShowBalloonTip(6000,(bool?)p["vip"]==true?"云笺 · 重要联系人":"云笺邮箱",items==null?"这是一条测试通知":items.Count==1&&items[0]["sender"]!=null?items[0]["sender"]+" · "+items[0]["subject"]:"收到 "+items.Count+" 封邮件",ToolTipIcon.Info);return null;
          case "version":return new{current=CurrentVersion+" Lite",online=false};
          case "checkVersion":return await CheckUpdate((bool?)p["download"]==true,(string)p["version"]);
          case "discardUpdate":updateRequest?.Cancel();DiscardUpdate();return null;
          case "installUpdate":return InstallUpdate((string)p["version"]);
          case "updateReady":db.Set("restoredSettings",null);UpdateReady();return null;
          case "badge":Badge((int)p["count"]);return null;
          case "external":if(MessageBox.Show(this,(string)p["url"],"确认在浏览器打开链接？",MessageBoxButtons.YesNo)==DialogResult.Yes)Open((string)p["url"]);return null;
          case "exmailSite":Open("https://exmail.qq.com/");return null;
          case "workchat":Process.Start("wxwork://");return null;
          case "credentialPage":Open(new Dictionary<string,string>{{"qq","https://mail.qq.com/"},{"netease","https://mail.163.com/"},{"mail126","https://mail.126.com/"},{"work","https://exmail.qq.com/login"},{"gmail","https://myaccount.google.com/apppasswords"}}[(string)p["kind"]]);return null;
          case "quit":BeginInvoke((Action)Exit);return null;
          case "popup":new MailWindow(p).Show(this);return null;
          case "imports":case "removeImport":case "viewImport":return Imports(op,p);
          case "clear":picks.Clear();names.Clear();return null;
          case "pick":
            using(var d=new OpenFileDialog{Multiselect=true}){
                if(d.ShowDialog(this)!=DialogResult.OK)return new object[0];
                if(d.FileNames.Sum(f=>new FileInfo(f).Length)+picks.Values.Sum(b=>(long)b.Length)>20000000)throw new Exception("附件总量限 20 MB");
                return d.FileNames.Select(f=>new{id=Pick(File.ReadAllBytes(f),Path.GetFileName(f)),name=Path.GetFileName(f)}).ToArray();
            }
          case "cancel":login?.Cancel();return null;
          case "add":{
            var added=(bool?)p["microsoft"]==true?await Authorize():new JObject();
            if(added.Count==0){
                foreach(var field in new[]{"imap","smtp","ip","sp","email","pass","provider"})added[field]=p[field];
                if((string)added["provider"]=="ms")throw new Exception("请选择微软授权");
                await Imap(added,"verify",p);
            }
            ApplyRestoredNotes(added);
            var old=accounts.FindIndex(x=>Key(x)==Key(added));
            if(old<0)accounts.Add(added);
            else{
                added["annotations"]=accounts[old]["annotations"]??new JObject();
                accounts[old]=added;
            }
            Save();syncing?.Cancel();due=DateTime.MinValue;SyncIdle(live);Restore();return Info();
          }
        }
        var a=accounts.FirstOrDefault(x=>Key(x)==(string)p["email"])??throw new Exception("请先添加邮箱");
        switch(op){
          case "remove":syncing?.Cancel();await running;retries.Remove(Key(a));Forget(Key(a));accounts.Remove(a);Save();SyncIdle(live);return Info();
          case "preview":a["preview"]=new JObject{{"folders",p["folders"]},{"result",p["result"]}};Save();return null;
          case "annotate":a["annotations"]??=new JObject();a["annotations"][(string)p["key"]]=p["value"];var parts=JArray.Parse((string)p["key"]);db.Rows("UPDATE mail SET summary=json_set(summary,'$.tag',?) WHERE k=?",p["value"]?["tag"],Identity(Key(a),(string)parts[0],parts[1],parts[2]));Save();return null;
          case "updateCredential":var b=(JObject)a.DeepClone();b["pass"]=p["password"];await Imap(b,"verify",p);a["pass"]=b["pass"];Save();syncing?.Cancel();due=DateTime.MinValue;SyncIdle(live);return true;
        }
        return await Cached(a,op,p);
    }
}
