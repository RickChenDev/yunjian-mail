using System;
using System.Threading.Tasks;
using System.IO;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    async Task TestBackup(){
        const string password="test-only-random-236899";
        var archive=Path.Combine(Data,"test.yjb");
        var dir=Path.Combine(Data,"round-trip");
        db.Set("queue:hold","{\"state\":\"pending\"}");
        db.Set("test-round","preserve");
        await Task.Run(()=>WriteArchive(archive,password,"{}","{}"));
        bool refused=false;
        try{await Task.Run(()=>ReadArchive(archive,password+"x",dir));}catch(IOException){refused=true;}
        if(!refused||Directory.Exists(dir))throw new Exception("wrong password");
        await Task.Run(()=>ReadArchive(archive,password,dir));
        using(var copy=new Database(dir)){
            if(copy.Get("test-round")!="preserve"||
                (string)Obj(copy.Get("queue:hold"))["state"]!="missed"||copy.Get("assistant")!=null||
                copy.One("SELECT count(*) FROM mail")!=db.One("SELECT count(*) FROM mail")||
                LoadFile(Directory.GetFiles(Path.Combine(dir,"Database"),"*.mail")[0])[0]!=42)
                throw new Exception("backup content");
        }
        var bytes=File.ReadAllBytes(archive);bytes[100]^=1;File.WriteAllBytes(archive,bytes);
        refused=false;
        try{await Task.Run(()=>ReadArchive(archive,password,dir+"b"));}catch(IOException){refused=true;}
        if(!refused||Directory.Exists(dir+"b"))throw new Exception("modified backup");
        await SetLock(new JObject{{"password",password}});
        if(!HasLock||await Task.Run(()=>VerifyPassword("incorrect password")))throw new Exception("lock");
        await SetLock(new JObject{{"disable",true},{"current",password}});
        if(HasLock)throw new Exception("unlock");
        await BackupCommand("repairIndex",new JObject());
        Store(PendingLibrary,System.Text.Encoding.UTF8.GetBytes(dir));
        ActivateRestore();
        if(LibraryPath()!=dir||!File.Exists(Path.Combine(root,"Database","mail.db")))throw new Exception("restore switch");
        File.AppendAllText(Path.Combine(Base,"../lite-test.log"),"PASS backup wrong password, tampering, restore, imported mail, queue safety, integrity, password lock, index repair\n");
    }
}
