using System;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Drawing;
using System.Threading.Tasks;
using System.Net;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

partial class MailWindow : Form {
    static readonly string Base=AppDomain.CurrentDomain.BaseDirectory;
    static readonly bool PlannerTest=Environment.GetCommandLineArgs().Contains("--desk-test");
    static readonly bool ThemeTest=Environment.GetCommandLineArgs().Contains("--theme-test");
    static readonly bool InteractionTest=Environment.GetCommandLineArgs().Contains("--interaction-test");
    static readonly bool Test=InteractionTest||ThemeTest||PlannerTest||Environment.GetCommandLineArgs().Contains("--bench")||Environment.GetCommandLineArgs().Contains("--demo-test");
    static readonly string Data=Test?Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString()):Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"YunjianLite");
    static readonly string Vault=Path.Combine(Data,"accounts.dat");
    const string Origin="https://app.yunjian.invalid/";
    static CoreWebView2Environment environment;
    static MailWindow main;
    static List<JObject> accounts=new List<JObject>();
    static Dictionary<string,byte[]> picks=new Dictionary<string,byte[]>();
    static Dictionary<string,string> names=new Dictionary<string,string>();
    static void Store(string path,byte[] data){
        File.WriteAllBytes(path+".tmp",ProtectedData.Protect(data,null,DataProtectionScope.CurrentUser));
        if(File.Exists(path))File.Replace(path+".tmp",path,null);else File.Move(path+".tmp",path);
    }
    static byte[] LoadFile(string path)=>ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
    static void Save(){if(Audit)return;Store(Vault,Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(accounts)));}
    static string Key(JObject a)=> (a["provider"]?.ToString()=="ms"?"Outlook · ":"")+(string)a["email"];
    static object Info()=>new {client=true,accounts=accounts.Select(a=>new{email=Key(a),address=(string)a["email"],provider=(string)a["provider"],ms=a["provider"]?.ToString()=="ms",annotations=a["annotations"]??new JObject(),preview=PreviewForDisplay(a["preview"])}).ToArray()};
    WebView2 browser=new WebView2{Dock=DockStyle.Fill};
    CoreWebView2 Web=>browser.CoreWebView2;
    NotifyIcon tray;
    bool quit;
    Timer timer=new Timer();
    JObject popup;
    void Event(string action,object owner=null)=>Web?.PostWebMessageAsJson(JsonConvert.SerializeObject(new{action,owner}));
    [STAThread] static void Main(){
        Application.EnableVisualStyles();
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        if(!Test && !Environment.GetCommandLineArgs().Contains("--updated") && System.Threading.Mutex.TryOpenExisting(@"Local\YunjianLiteUpdate",out var updating)){updating.Dispose();return;}
        Directory.CreateDirectory(Data);
        if(Audit||Bench){Probe();return;}
        using var mutex=new System.Threading.Mutex(true,Test?Guid.NewGuid().ToString():"Local\\YunjianLiteMail",out var first);
        if(!first){System.Threading.EventWaitHandle.TryOpenExisting("Local\\YunjianLiteOpen",out var handle);handle?.Set();return;}
        try{
            if(File.Exists(Vault))accounts=JsonConvert.DeserializeObject<List<JObject>>(Encoding.UTF8.GetString(LoadFile(Vault)),new JsonSerializerSettings{DateParseHandling=DateParseHandling.None});
            CleanOldPackages();
            if(!Test){
                try{ActivateRestore();}
                catch(Exception ex){MessageBox.Show("恢复未完成，保留原库。"+ex.Message,"云笺邮箱");File.Delete(PendingLibrary);}
            }
            try{InitStore();}
            catch(Exception) when(!Test){
                if(HasLock&&!VerifyPassword(SecretPrompt("请先验证应用密码",false)))return;
                using var choose=new OpenFileDialog{Title="邮件库不可用，选择云笺备份恢复到新目录",Filter="云笺备份|*.yjb"};
                if(choose.ShowDialog()!=DialogResult.OK)throw;
                string password=SecretPrompt("请输入备份密码",false);
                if(password==null)return;
                string dest=Path.Combine(Data,"Recovery-"+Guid.NewGuid().ToString("N"));
                ReadArchive(choose.FileName,password,dest);
                Store(PendingLibrary,Encoding.UTF8.GetBytes(dest));ActivateRestore();InitStore();
            }
            if(!Test&&accounts.Count>0&&db.Get("restoredNotes")!=null){
                foreach(var account in accounts)ApplyRestoredNotes(account);
                Save();
            }
            main=new MailWindow(null);
            using var wake=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.AutoReset,Test?null:"Local\\YunjianLiteOpen");
            System.Threading.ThreadPool.RegisterWaitForSingleObject(wake,(s,b)=>main.BeginInvoke((Action)main.Restore),null,-1,false);
            Application.Run(main);
            db.Dispose();
        }catch(Exception e){if(Test)throw;MessageBox.Show(e.Message,"云笺轻量版");}
    }
    public MailWindow(JObject content){
        popup=content;
        Icon=MakeIcon(0);
        Text=content==null?"云笺邮箱 · 轻量版":(string)content["subject"];
        var area=Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize=new Size(Math.Min(area.Width,content==null?980:560),Math.Min(area.Height,640));
        Size=new Size(Math.Min(area.Width,content==null?1260:850),Math.Min(area.Height,820));
        StartPosition=FormStartPosition.CenterScreen;
        Controls.Add(browser);
        if(content==null){
            InitDesktop();
            if(!Test){
                locked=HasLock;
                if(locked)browser.Visible=false;
                Microsoft.Win32.SystemEvents.SessionSwitch+=SessionChanged;
                FormClosed+=(s,e)=>Microsoft.Win32.SystemEvents.SessionSwitch-=SessionChanged;
            }
            var menu=new ContextMenuStrip();
            menu.Items.Add("打开云笺",null,(s,e)=>Restore());
            menu.Items.Add("退出",null,(s,e)=>Exit());
            tray=new NotifyIcon{Text=Text,Visible=!Test,Icon=this.Icon,ContextMenuStrip=menu};
            tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)Restore();};
            tray.BalloonTipClicked+=(s,e)=>{Restore();if(!locked)Event("open");};
            timer.Tick+=(s,e)=>Event("poll");
            Recover();clock.Tick+=(s,e)=>{try{_=DailyBackup();Schedule();_=Dispatch();_=AssistantTick();}catch(Exception ex){clock.Stop();Signal("邮件库暂不可用 · "+ex.GetType().Name);}};clock.Tick+=(s,e)=>{try{PlannerTick();}catch(Exception){Signal("日程提醒暂不可用");}};clock.Start();
            FormClosing+=(s,e)=>{if(archiving&&quit&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;quit=false;MessageBox.Show("正在处理备份，请完成后再退出。","云笺邮箱");return;}if(!quit&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;SecureHide();}};
            FormClosed+=(s,e)=>{syncing?.Cancel();idle?.Cancel();clock.Dispose();timer.Dispose();tray.Dispose();};
        }
        Shown+=async(s,e)=>{
            try{
                if(popup==null && (locked||Environment.GetCommandLineArgs().Contains("--tray")))Hide();
                environment??=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Data,"WebView"));
                await browser.EnsureCoreWebView2Async(environment);
                Web.SetVirtualHostNameToFolderMapping("app.yunjian.invalid",Path.Combine(Base,"ui"),CoreWebView2HostResourceAccessKind.Deny);
                Web.Settings.AreHostObjectsAllowed=false;
                Web.Settings.AreDefaultContextMenusEnabled=false;
                Web.Settings.AreDevToolsEnabled=false;
                var url=Origin+(popup==null?"index.html":"separate.html");
                Web.NavigationStarting+=(o,a)=>a.Cancel=a.Uri!=url;
                Web.NewWindowRequested+=(o,a)=>a.Handled=true;
                Web.PermissionRequested+=(o,a)=>a.State=CoreWebView2PermissionState.Deny;
                Web.DownloadStarting+=(o,a)=>a.Cancel=true;
                Web.WindowCloseRequested+=(o,a)=>Close();
                Web.WebMessageReceived+=async(o,a)=>{
                    if(a.Source!=url)return;
                    var msg=JsonConvert.DeserializeObject<JObject>(a.WebMessageAsJson,new JsonSerializerSettings{DateParseHandling=DateParseHandling.None});
                    var id=(int)msg["id"];
                    try{
                        var value=await Run((string)msg["op"],(JObject)msg["p"]);
                        if(!IsDisposed)Web.PostWebMessageAsJson(JsonConvert.SerializeObject(new{id,value,bytes=value is byte[]}));
                    }catch(Exception err){if(!IsDisposed)Web.PostWebMessageAsJson(JsonConvert.SerializeObject(new{id,error=err.Message}));}
                };
                if(Test&&popup==null)Web.NavigationCompleted+=async(o,a)=>{try{if(InteractionTest)await TestInteractions();else if(ThemeTest)await TestTheme();else if(PlannerTest)await TestPlanner();else await TestUI();}catch(Exception ex){Failed(ex);}finally{Exit();}};
                if(popup==null && db.Get("restoredSettings") is string restored){
                    string json=Convert.ToBase64String(Encoding.UTF8.GetBytes(restored));
                    await Web.AddScriptToExecuteOnDocumentCreatedAsync("if(location.href==='"+url+"' && window===window.top){const saved=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('"+json+"'),c=>c.charCodeAt(0))));for(const [key,v] of Object.entries(saved))localStorage.setItem(key,v);}");
                }
                Web.Navigate(url);
                if(locked&&!Environment.GetCommandLineArgs().Contains("--tray"))BeginInvoke((Action)Restore);
            }catch(Exception ex){if(Test)Failed(ex);else MessageBox.Show("请检查 Microsoft Edge WebView2 运行时。\n"+ex.Message);Exit();}
        };
    }
    static void Failed(Exception e){File.WriteAllText(Path.Combine(Base,"../lite-test.log"),e.ToString());Environment.ExitCode=1;}
    void Exit(){quit=true;Close();}
    static void Open(string url){
        var uri=new Uri(url);
        if((uri.Scheme!="https"&&uri.Scheme!="http")||uri.UserInfo!="")throw new Exception("不支持的地址");
        Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
    }
    static string Pick(byte[] b,string name){
        var key=Guid.NewGuid().ToString();picks[key]=b;names[key]=name;return key;
    }
    bool SaveAs(byte[] b,string name){
        using var dlg=new SaveFileDialog{FileName=Path.GetFileName(name)};
        if(dlg.ShowDialog(this)!=DialogResult.OK)return false;
        File.WriteAllBytes(dlg.FileName,b);return true;
    }
}
