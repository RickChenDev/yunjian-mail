using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Security.Cryptography;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static string LibrarySecret(string dir){
        string local=Path.Combine(dir,"Database","restored.key");
        return auditKeyPath??(File.Exists(local)?local:Path.Combine(Data,"library.key"));
    }
    static byte[] RandomBytes(int size){
        using var rng=RandomNumberGenerator.Create();
        var buffer=new byte[size];rng.GetBytes(buffer);return buffer;
    }
    static byte[] Derive(string password,byte[] salt){
        if(string.IsNullOrWhiteSpace(password)||password.Length<10)throw new IOException("密码至少需要 10 个字符");
        using var kdf=new Rfc2898DeriveBytes(password,salt,600000,HashAlgorithmName.SHA256);
        return kdf.GetBytes(32);
    }
    static bool EqualBytes(byte[] a,byte[] b){
        if(a.Length!=b.Length)return false;
        int diff=0;
        for(int i=0;i<a.Length;i++)diff|=a[i]^b[i];
        return diff==0;
    }
    static byte[] SegmentKey(byte[] master,string label){
        using var mac=new HMACSHA256(master);
        return mac.ComputeHash(Encoding.ASCII.GetBytes(label));
    }
    static void Transfer(Stream from,Stream to,long remaining){
        byte[] buf=new byte[131072];
        while(remaining>0){
            int read=from.Read(buf,0,(int)Math.Min(buf.Length,remaining));
            if(read<=0)throw new EndOfStreamException("备份数据不完整");
            to.Write(buf,0,read);
            remaining-=read;
        }
    }
    static byte[] Authenticate(Stream file,long count,byte[] master){
        file.Position=0;
        using var mac=new HMACSHA256(SegmentKey(master,"Yunjian MAC v1"));
        using var sink=new CryptoStream(Stream.Null,mac,CryptoStreamMode.Write);
        Transfer(file,sink,count);sink.FlushFinalBlock();return mac.Hash;
    }
    static void VerifyDatabase(Database store){
        if(store.One("PRAGMA integrity_check")!="ok"||store.Rows("PRAGMA cipher_integrity_check").Count!=0)
            throw new IOException("邮件库完整性检查未通过，请保留原文件并使用备份恢复");
    }
    static readonly byte[] magic=Encoding.ASCII.GetBytes("YJBACK01");
    static void WriteArchive(string dest,string password,string prefs,string annotations){
        string temp=dest+"."+Guid.NewGuid().ToString("N")+".part";
        string snapshot=Path.Combine(Data,Guid.NewGuid().ToString("N")+".snapshot");
        try{
            var salt=RandomBytes(16);
            var master=Derive(password,salt);
            using var aes=Aes.Create();
            aes.Key=SegmentKey(master,"Yunjian AES v1");aes.GenerateIV();
            lock(db){
                if(db.One("PRAGMA wal_checkpoint(TRUNCATE)")!="0")throw new IOException("邮件库正在使用中，请稍后再试");
                File.Copy(Path.Combine(ImportDir,"mail.db"),snapshot);
            }
            using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                file.Write(magic,0,8);file.Write(salt,0,16);file.Write(aes.IV,0,16);
                using(var encrypted=new CryptoStream(file,aes.CreateEncryptor(),CryptoStreamMode.Write,true))
                using(var writer=new BinaryWriter(encrypted,Encoding.UTF8,true)){
                    writer.Write(CurrentVersion);writer.Write(prefs);writer.Write(annotations);
                    var key=LoadFile(LibrarySecret(root));
                    writer.Write(key);Array.Clear(key,0,key.Length);
                    using var source=File.OpenRead(snapshot);
                    writer.Write(source.Length);source.CopyTo(encrypted);
                    var imports=Directory.GetFiles(ImportDir,"*.mail").Concat(Directory.GetFiles(Data,"*.mail"))
                        .Where(path=>Guid.TryParseExact(Path.GetFileNameWithoutExtension(path),"N",out _))
                        .GroupBy(path=>Path.GetFileName(path)).Select(group=>group.First()).ToArray();
                    writer.Write(imports.Length);
                    foreach(var path in imports){
                        writer.Write(Path.GetFileNameWithoutExtension(path));
                        var data=LoadFile(path);writer.Write(data.Length);writer.Write(data);Array.Clear(data,0,data.Length);
                    }
                    writer.Write("END");
                }
                var tag=Authenticate(file,file.Length,master);
                file.Write(tag,0,tag.Length);file.Flush(true);Array.Clear(master,0,master.Length);
            }
            if(File.Exists(dest))File.Replace(temp,dest,null);else File.Move(temp,dest);
        }finally{File.Delete(temp);File.Delete(snapshot);}
    }
    sealed class ArchiveInput:FileStream{
        public bool Bounded;
        public ArchiveInput(string path):base(path,FileMode.Open,FileAccess.Read,FileShare.Read){}
        public override int Read(byte[] buffer,int offset,int count)=>base.Read(buffer,offset,
            Bounded?(int)Math.Min(count,Length-32-Position):count);
    }
    static void ReadArchive(string src,string password,string dest){
        using var input=new ArchiveInput(src);
        using var header=new BinaryReader(input,Encoding.UTF8,true);
        if(input.Length<104||!EqualBytes(header.ReadBytes(8),magic))throw new IOException("不支持的备份格式");
        var master=Derive(password,header.ReadBytes(16));
        using var aes=Aes.Create();
        aes.Key=SegmentKey(master,"Yunjian AES v1");aes.IV=header.ReadBytes(16);
        var tag=Authenticate(input,input.Length-32,master);
        if(!EqualBytes(tag,header.ReadBytes(32)))throw new IOException("密码错误或备份已损坏，未切换邮件库");
        Array.Clear(master,0,master.Length);
        input.Position=40;input.Bounded=true;
        using var decrypted=new CryptoStream(input,aes.CreateDecryptor(),CryptoStreamMode.Read);
        using var r=new BinaryReader(decrypted,Encoding.UTF8);
        if(Version.Parse(r.ReadString())>Version.Parse(CurrentVersion))throw new IOException("请先升级云笺再恢复较新备份");
        string settings=r.ReadString(),notes=r.ReadString();
        if(Directory.Exists(dest))throw new IOException("恢复目录已存在");
        string dir=Path.Combine(dest,"Database");
        Directory.CreateDirectory(dir);
        Store(Path.Combine(dir,"restored.key"),r.ReadBytes(32));
        long length=r.ReadInt64();
        if(length<=0||length>input.Length)throw new IOException("邮件库长度异常");
        using(var output=File.Create(Path.Combine(dir,"mail.db")))Transfer(decrypted,output,length);
        int count=r.ReadInt32();
        for(int i=0;i<count;i++){
            string name=Guid.ParseExact(r.ReadString(),"N").ToString("N");
            int size=r.ReadInt32();
            if(size<0||size>40000000)throw new IOException("导入的邮件大小异常");
            Store(Path.Combine(dir,name+".mail"),r.ReadBytes(size));
        }
        if(r.ReadString()!="END"||decrypted.ReadByte()!=-1)throw new IOException("备份尾部不完整");
        using var restored=new Database(dest);
        VerifyDatabase(restored);
        // Never replay old sends, outbound AI jobs, or automated mailbox rules after restoring.
        restored.Rows("UPDATE kv SET v=json_set(v,'$.state','missed') WHERE k GLOB 'queue:*'");
        restored.Set("assistant",null);
        var org=Obj(restored.Get("organize"));
        if(org!=null){org["rules"]=new JArray();restored.Set("organize",Pack(org));}
        restored.Set("restoredSettings",settings);
        restored.Set("restoredNotes",notes);
    }
    static string PendingLibrary=>Path.Combine(Data,"restore.pending");
    static void ActivateRestore(){
        if(!File.Exists(PendingLibrary))return;
        string dest=Encoding.UTF8.GetString(LoadFile(PendingLibrary));
        if(!File.Exists(Path.Combine(dest,"Database","mail.db")))throw new IOException("找不到恢复目录");
        using(var test=new Database(dest))VerifyDatabase(test);
        File.WriteAllText(location+".new",dest);
        if(File.Exists(location))File.Replace(location+".new",location,location+".before-restore");
        else File.Move(location+".new",location);
        File.Delete(PendingLibrary);
    }
    string BackupAnnotations(){
        var saved=Obj(db.Get("restoredNotes"))??new JObject();
        foreach(var a in accounts)saved[Key(a)]=a["annotations"]??new JObject();
        return Pack(saved);
    }
    static void ApplyRestoredNotes(JObject account){
        var notes=Obj(db.Get("restoredNotes"));
        if(notes?[Key(account)] is JObject entry){
            account["annotations"]=entry;
            notes.Remove(Key(account));db.Set("restoredNotes",notes.HasValues?Pack(notes):null);
        }
    }
    static string AutoFile=>Path.Combine(Data,"daily-backup.config");
    static JObject AutoConfig()=>File.Exists(AutoFile)?Obj(Encoding.UTF8.GetString(LoadFile(AutoFile))):null;
    static void SaveAuto(JObject value)=>Store(AutoFile,Encoding.UTF8.GetBytes(Pack(value)));
    bool archiving;
    DateTime nextBackup;
    async Task DailyBackup(){
        if(archiving||Test||DateTime.Now<nextBackup||!File.Exists(AutoFile))return;
        nextBackup=DateTime.Now.AddMinutes(30);
        try{
            var config=AutoConfig();
            if(config==null||(string)config["day"]==Day)return;
            archiving=true;
            string file=Path.Combine((string)config["dir"],"云笺-"+Day+"-"+Guid.NewGuid().ToString("N").Substring(0,8)+".yjb");
            var annotations=BackupAnnotations();
            await Task.Run(()=>WriteArchive(file,(string)config["password"],db.Get("backupPrefs")??"{}",annotations));
            config["day"]=Day;SaveAuto(config);
            db.Set("backupAlert",null);
        }catch(Exception){db.Set("backupAlert","自动备份失败，请检查存储位置和剩余空间");Signal("自动备份失败，请打开数据与安全查看");}
        finally{archiving=false;}
    }
    async Task<object> BackupCommand(string op,JObject p){
        if(op=="dataStatus"){
            var auto=AutoConfig();
            return new{root,backup=(string)auto?["dir"],day=(string)auto?["day"],alert=db.Get("backupAlert"),
                size=new FileInfo(Path.Combine(ImportDir,"mail.db")).Length,cache=db.One("SELECT sum(length(v)) FROM kv WHERE k GLOB 'file:*'"),
                locked=HasLock,hello=HelloEnabled,pending=File.Exists(PendingLibrary),busy=archiving};
        }
        if(archiving)throw new IOException("正在处理邮件库，请稍后重试");
        if(op=="autoOff"){File.Delete(AutoFile);db.Set("backupAlert",null);return true;}
        if(op=="discardRestore"){File.Delete(PendingLibrary);return true;}
        archiving=true;
        try{
            string password=(string)p["password"],prefs=Pack(p["prefs"]??new JObject());
            if(op=="integrity"){
                await Task.Run(()=>VerifyDatabase(db));return "邮件库完整性检查通过";
            }
            if(op=="repairIndex"){
                await Task.Run(()=>db.Atomic(()=>{
                    db.Rows("INSERT INTO search(search) VALUES('rebuild')");
                    db.Rows("INSERT INTO search(search,rank) VALUES('integrity-check',1)");
                }));
                return "全文索引已重建并通过校验";
            }
            if(op=="autoOn"){
                if(string.IsNullOrWhiteSpace(password)||password.Length<10)throw new IOException("密码至少需要 10 个字符");
                using var folder=new FolderBrowserDialog{Description="选择每日备份目录。每天生成新文件，旧备份不会自动删除。"};
                if(folder.ShowDialog(this)!=DialogResult.OK)return null;
                db.Set("backupPrefs",prefs);
                SaveAuto(new JObject{{"dir",folder.SelectedPath},{"password",password}});
                db.Set("backupAlert",null);nextBackup=DateTime.MinValue;return "已启用每日备份";
            }
            if(op=="backup"){
                using var d=new SaveFileDialog{FileName="云笺-"+DateTime.Now.ToString("yyyyMMdd-HHmm")+".yjb",Filter="云笺加密备份|*.yjb"};
                if(d.ShowDialog(this)!=DialogResult.OK)return null;
                string notes=BackupAnnotations();
                await Task.Run(()=>WriteArchive(d.FileName,password,prefs,notes));
                return "已备份至 "+d.FileName;
            }
            if(op=="restore"){
                using var d=new OpenFileDialog{Filter="云笺加密备份|*.yjb"};
                if(d.ShowDialog(this)!=DialogResult.OK)return null;
                using var folder=new FolderBrowserDialog{Description="选择恢复位置。将新建独立目录，原邮件库保留。"};
                if(folder.ShowDialog(this)!=DialogResult.OK)return null;
                string dest=Path.Combine(folder.SelectedPath,"YunjianMail-"+Guid.NewGuid().ToString("N").Substring(0,12));
                await Task.Run(()=>ReadArchive(d.FileName,password,dest));
                Store(PendingLibrary,Encoding.UTF8.GetBytes(dest));
                return "已验证备份，下次启动将使用 "+dest;
            }
            throw new IOException("未知操作");
        }finally{archiving=false;}
    }
}
