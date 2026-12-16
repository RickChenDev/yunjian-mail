using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    const string project="RickChenDev/yunjian-mail";
    static readonly HttpClient releases=new HttpClient{Timeout=TimeSpan.FromSeconds(120),MaxResponseContentBufferSize=50000000,
        DefaultRequestHeaders={{"User-Agent","YunjianMail/1"}}};
    static string CurrentVersion=>File.ReadAllText(Path.Combine(Base,"ui","version.txt")).Trim();
    static bool Installed=>File.Exists(Path.Combine(Base,"installed.flag")) ||
        (File.Exists(Path.Combine(Base,"unins000.exe")) && File.Exists(Path.Combine(Base,"unins000.dat")));
    static bool VerifyZip(byte[] data,string hash){
        using var sha=SHA256.Create();
        return string.Equals(BitConverter.ToString(sha.ComputeHash(data)).Replace("-",""),hash,StringComparison.OrdinalIgnoreCase);
    }
    string prepared,preparedVersion,expectedHash;
    bool preparing;
    static void RemovePackage(string dir){
        if(dir==null)return;
        try{
            if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0||Directory.Exists(Path.Combine(dir,"backup")))return;
            foreach(var file in new[]{"YunjianUpdate.exe","package.zip","setup.exe"})File.Delete(Path.Combine(dir,file));
            Directory.Delete(dir);
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    static void CleanOldPackages(){
        try{
            string path=Path.Combine(Data,"Updates");
            if(!Directory.Exists(path)||(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)return;
            foreach(string dir in Directory.GetDirectories(path))
                if(Guid.TryParseExact(Path.GetFileName(dir),"N",out _)&&Directory.GetLastWriteTimeUtc(dir)<DateTime.UtcNow.AddDays(-1))
                    RemovePackage(dir);
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    void DiscardUpdate(){
        RemovePackage(prepared);
        prepared=null;
    }
    async Task<object> CheckUpdate(bool download,string requested=null){
        var release=Test?JObject.Parse("{'tag_name':'v9.0.0','body':'模拟版本'}"):
            JObject.Parse(await releases.GetStringAsync("https://api.github.com/repos/"+project+"/releases/latest"));
        string tag=(string)release["tag_name"];
        if(!Version.TryParse(tag?.TrimStart('v'),out var v)||tag!="v"+v||v.Build<0||v.Revision>=0)
            throw new IOException("发布版本号不正确");
        string version=v.ToString();
        bool newer=v>Version.Parse(CurrentVersion);
        if(!download)return new{version,current=CurrentVersion,installed=Installed,newer,notes=(string)release["body"]};
        if(!newer||requested!=version)throw new IOException("发布版本已变化，请重新检查");
        if(Test)throw new InvalidOperationException("测试时不连接发布服务");
        if(preparing)throw new IOException("正在下载更新");
        DiscardUpdate();
        preparing=true;
        try{
            string name="Yunjian-Lite-"+version+"-Windows-x64"+(Installed?"-Setup.exe":".zip");
            string prefix="https://github.com/"+project+"/releases/download/"+tag+"/";
            var asset=release["assets"].SingleOrDefault(a=>(string)a["name"]==name);
            if(asset==null)throw new IOException("此版本的更新包尚未发布");
            string digest=(string)asset["digest"];
            if(digest==null||!digest.StartsWith("sha256:")||digest.Length!=71)throw new IOException("发布包缺少 GitHub 校验值");
            byte[] data=await releases.GetByteArrayAsync(prefix+name);
            if(!VerifyZip(data,digest.Substring(7)))throw new IOException("下载文件校验失败，已停止更新");
            var dir=Directory.CreateDirectory(Path.Combine(Data,"Updates",Guid.NewGuid().ToString("N"))).FullName;
            prepared=dir;
            File.WriteAllBytes(Path.Combine(dir,Installed?"setup.exe":"package.zip"),data);
            File.Copy(Path.Combine(Base,"YunjianUpdate.exe"),Path.Combine(dir,"YunjianUpdate.exe"));
            preparedVersion=version;expectedHash=digest.Substring(7);
            return true;
        }catch{DiscardUpdate();throw;}
        finally{preparing=false;}
    }
    bool InstallUpdate(string version){
        if(Test||prepared==null||preparedVersion!=version)throw new IOException("请重新检查更新");
        if(archiving)throw new IOException("请等待备份操作完成");
        if(sending)throw new IOException("正在发送邮件，请稍后再试");
        if(OwnedForms.Length!=0)throw new IOException("请先关闭独立阅读窗口");
        string root=Base.TrimEnd('\\');
        if(root.Length<3)throw new IOException("请将免安装版放在独立目录");
        string args=Process.GetCurrentProcess().Id+" \""+root+"\" "+version+" "+expectedHash+" "+(Installed?"setup":"zip");
        Process.Start(new ProcessStartInfo(Path.Combine(prepared,"YunjianUpdate.exe"),args){
            WorkingDirectory=prepared,UseShellExecute=false
        });
        prepared=null;
        clock.Stop();
        BeginInvoke((Action)Exit);
        return true;
    }
    static void UpdateReady(){
        var args=Environment.GetCommandLineArgs();
        if((args.Length==3||Test&&args.Length==4) && args[1]=="--updated" && Guid.TryParseExact(args[2],"N",out var id)
            && EventWaitHandle.TryOpenExisting(@"Local\YunjianReady"+id.ToString("N"),out var signal)){
            using(signal)signal.Set();
        }
    }
}
