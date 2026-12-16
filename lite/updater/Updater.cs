using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Collections.Generic;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Updater {
    static readonly string work=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string backup=Path.Combine(work,"backup");
    static readonly string stage=Path.Combine(work,"stage");
    static readonly StringComparer cmp=StringComparer.OrdinalIgnoreCase;
    static string root,version;
    const string exe="YunjianLite.exe", manifest="program-files.txt";
    const string uninstall=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\YunjianLite_is1";
    static string Target(string file){
        string[] parts=file.Split('\\');
        if(parts.Any(p=>p.Length==0||p.EndsWith(".")||p.EndsWith(" ")||p.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
            ||(parts.Length>1?!cmp.Equals(parts[0],"ui")&&!cmp.Equals(parts[0],"licenses"):
                !cmp.Equals(file,exe)&&!cmp.Equals(file,"YunjianUpdate.exe")&&!cmp.Equals(file,manifest)&&
                !cmp.Equals(file,"README.md")&&!cmp.Equals(file,"LICENSE")&&!file.EndsWith(".dll",StringComparison.OrdinalIgnoreCase)))
            throw new IOException("更新清单包含非程序文件");
        string path=root;
        foreach(var part in parts){
            path=Path.Combine(path,part);
            if((File.Exists(path)||Directory.Exists(path))&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
                throw new IOException("程序目录中存在链接，已停止更新");
        }
        return path;
    }
    static HashSet<string> Files(string dir){
        var names=new HashSet<string>(File.ReadAllLines(Path.Combine(dir,manifest)),cmp);
        foreach(var f in names)Target(f);
        if(!names.IsSupersetOf(new[]{exe,manifest,"YunjianUpdate.exe",@"ui\version.txt",@"ui\index.html"}))
            throw new IOException("更新文件不完整");
        return names;
    }
    static void Copy(string from,string to,string file){
        string dest=Path.Combine(to,file);
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        File.Copy(Path.Combine(from,file),dest,true);
    }
    static void Unpack(Stream stream){
        using var zip=new ZipArchive(stream,ZipArchiveMode.Read,true);
        long total=0;
        const string prefix="Yunjian-Lite/";
        var names=new HashSet<string>(cmp);
        foreach(var entry in zip.Entries){
            string path=entry.FullName.Replace('\\','/');
            if(path.EndsWith("/"))continue;
            if(!path.StartsWith(prefix,StringComparison.Ordinal)||entry.Length>50000000||(total+=entry.Length)>50000000)
                throw new IOException("更新包格式错误");
            var name=path.Substring(prefix.Length).Replace('/','\\');
            Target(name);
            if(!names.Add(name))throw new IOException("更新包中存在重复文件");
            string dest=Path.Combine(stage,name);
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            using var input=entry.Open();
            using var output=File.Create(dest);
            input.CopyTo(output);
        }
        if(!Files(stage).SetEquals(names)||ReadVersion(stage)!=version)throw new IOException("更新包与版本清单不一致");
    }
    static string ReadVersion(string dir)=>File.ReadAllText(Path.Combine(dir,@"ui\version.txt")).Trim();
    static Process Launch(string args)=>Process.Start(new ProcessStartInfo(Path.Combine(root,exe),args){WorkingDirectory=root,UseShellExecute=false});
    static void Report(string message){
#if TEST_UPDATE
        File.WriteAllText(Path.Combine(work,"result.txt"),message);
#else
        MessageBox.Show(message,"云笺邮箱 · 版本更新",MessageBoxButtons.OK,MessageBoxIcon.Warning);
#endif
    }
    static void Cleanup(string dir){
        try{if(Directory.Exists(dir))Directory.Delete(dir,true);}catch(IOException){}catch(UnauthorizedAccessException){}
    }
    [STAThread] static int Main(string[] args){
        if(args.Length!=5||!int.TryParse(args[0],out int pid)||!Version.TryParse(args[2],out var next))return 2;
        if(!Guid.TryParseExact(new DirectoryInfo(work).Name,"N",out _)||Directory.Exists(backup)||Directory.Exists(stage))return 2;
        root=Path.GetFullPath(args[1]);version=next.ToString();
        bool setup=args[4]=="setup",changed=false,waiting=true;
        string package=Path.Combine(work,setup?"setup.exe":"package.zip");
        var previous=new HashSet<string>(cmp);
        var added=new HashSet<string>(cmp);
        string old=null;
        try{
            using var mutex=new Mutex(true,@"Local\YunjianLiteUpdate",out var first);
            if(!first)return 2;
            try{using var parent=Process.GetProcessById(pid);if(!parent.WaitForExit(60000))throw new IOException("云笺未退出，请稍后重试");}
            catch(ArgumentException){}
            waiting=false;

            old=ReadVersion(root);
            if(next<=Version.Parse(old))throw new IOException("目标版本必须高于当前版本");
            using var stream=File.Open(package,FileMode.Open,FileAccess.Read,FileShare.Read);
            using var sha=SHA256.Create();
            if(!cmp.Equals(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-",""),args[3]))throw new IOException("更新包校验失败");
            stream.Position=0;
            previous=Files(root);
            if(setup){
                foreach(string f in Directory.GetFiles(root,"unins???.*"))previous.Add(Path.GetFileName(f));
                previous.Add("installed.flag");previous.Add("yunjian.ico");
            }else{
                Unpack(stream);
                foreach(string f in Files(stage).Except(previous,cmp)){
                    if(File.Exists(Target(f)))throw new IOException("新文件与本地文件重名："+f);
                    added.Add(f);
                }
            }
            foreach(string f in previous){
                string path=Path.Combine(root,f);
                if(!File.Exists(path))continue;
                if((File.GetAttributes(path)&(FileAttributes.ReadOnly|FileAttributes.ReparsePoint))!=0)
                    throw new IOException("程序文件只读或为链接："+f);
                using(File.Open(path,FileMode.Open,FileAccess.ReadWrite,FileShare.Read)){}
                Copy(root,backup,f);
            }
            changed=true;
            if(setup){
                using var installer=Process.Start(new ProcessStartInfo(package,
                    "/SILENT /SUPPRESSMSGBOXES /NORESTART /NOCLOSEAPPLICATIONS /DIR=\""+root+"\""){UseShellExecute=false,WorkingDirectory=work});
                installer.WaitForExit();
                if(installer.ExitCode!=0)throw new IOException("安装程序返回 "+installer.ExitCode);
            }else{
                var files=Files(stage);
                foreach(string f in files)Copy(stage,root,f);
                foreach(string f in previous.Except(files,cmp))File.Delete(Target(f));
            }
            if(ReadVersion(root)!=version||Files(root).Any(f=>!File.Exists(Target(f))))throw new IOException("升级后的程序不完整");
            string id=Guid.NewGuid().ToString("N");
            using var ready=new EventWaitHandle(false,EventResetMode.ManualReset,@"Local\YunjianReady"+id);
            using var child=Launch("--updated "+id);
            for(int i=0;i<180;i++){
                if(ready.WaitOne(500)){Cleanup(backup);return 0;}
                if(child.HasExited)throw new IOException("新版启动失败");
            }
            Report("新版仍在启动，未强制关闭。旧版备份保留在 "+backup);
            return 3;
        }catch(Exception failure){
            try{
                if(changed){
                    var failed=new List<string>();
                    foreach(string f in previous){
                        if(!File.Exists(Path.Combine(backup,f)))continue;
                        try{Copy(backup,root,f);}catch(IOException){failed.Add(f);}catch(UnauthorizedAccessException){failed.Add(f);}
                    }
                    if(failed.Count>0)throw new IOException("无法恢复 "+string.Join("、",failed));
                    foreach(string f in added)File.Delete(Target(f));
                    if(setup){
                        using var key=Registry.CurrentUser.OpenSubKey(uninstall,true);
                        if(cmp.Equals((key?.GetValue("InstallLocation") as string)?.TrimEnd('\\'),root))
                            key.SetValue("DisplayVersion",old);
                    }
                }
                if(!waiting)Launch("");
                Report("更新未完成，已保留原版本。\n"+failure.Message);
                if(changed)Cleanup(backup);
            }catch(Exception ex){Report("恢复未完成，请保留备份 "+backup+"\n"+ex.Message);}
            return 1;
        }finally{
            Cleanup(stage);
            try{File.Delete(package);}catch(IOException){}catch(UnauthorizedAccessException){}
        }
    }
}
