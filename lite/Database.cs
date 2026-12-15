using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Security.Cryptography;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static string location=>Path.Combine(Data,"library.path");
    static string root;
    static Database db;
    static string LibraryPath()=>File.Exists(location)?File.ReadAllText(location):Path.Combine(Test?Data:Base,"YunjianMail");
    static void InitStore(){
        root=LibraryPath();
        try{db=new Database(root);}
        catch(UnauthorizedAccessException e){throw new IOException("无法写入邮件库 "+root+"。请将程序完整解压到当前用户可写的目录后再启动。",e);}
        File.WriteAllText(location,root);
    }
    sealed class Database:IDisposable{
        IntPtr handle;
        const string lib="e_sqlcipher.dll";
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_open16([MarshalAs(UnmanagedType.LPWStr)]string path,out IntPtr db);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_close_v2(IntPtr db);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_key(IntPtr db,byte[] key,int len);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_prepare16_v2(IntPtr db,[MarshalAs(UnmanagedType.LPWStr)]string sql,int len,out IntPtr stmt,IntPtr tail);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_step(IntPtr stmt);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_finalize(IntPtr stmt);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern int sqlite3_bind_text16(IntPtr stmt,int i,[MarshalAs(UnmanagedType.LPWStr)]string s,int len,IntPtr destructor);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern IntPtr sqlite3_column_text16(IntPtr stmt,int i);
        [DllImport(lib,CallingConvention=CallingConvention.Cdecl)]static extern IntPtr sqlite3_errmsg16(IntPtr db);
        public Database(string dir){
            var dest=Path.Combine(dir,"Database");
            Directory.CreateDirectory(dest);
            var secret=auditKeyPath??Path.Combine(Data,"library.key");
            if(!File.Exists(secret)){
                if(File.Exists(Path.Combine(dest,"mail.db")))throw new IOException("现有邮件库缺少当前用户的密钥，已停止打开。");
                var bytes=new byte[32];using var rng=RandomNumberGenerator.Create();rng.GetBytes(bytes);Store(secret,bytes);
            }
            var key=LoadFile(secret);
            if(sqlite3_open16(Path.Combine(dest,"mail.db"),out handle)!=0||sqlite3_key(handle,key,key.Length)!=0)throw new IOException("无法打开加密邮件库");
            Array.Clear(key,0,key.Length);
            Rows("PRAGMA temp_store=MEMORY");
            Rows("PRAGMA busy_timeout=5000");
            if(One("PRAGMA cipher_version")==null)throw new Exception("加密组件不可用");
            Rows("PRAGMA journal_mode=WAL");
            Rows("PRAGMA synchronous=NORMAL");
            Rows("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT)");
            Rows("CREATE TABLE IF NOT EXISTS mail(k TEXT UNIQUE,owner TEXT,box TEXT,remote TEXT,stamp INTEGER,summary TEXT,body TEXT,files TEXT,subj TEXT,sender TEXT,rcpt TEXT,plain TEXT,thread TEXT)");
            InitPeople(this);
            Rows("CREATE INDEX IF NOT EXISTS bybox ON mail(owner,box,stamp DESC)");
            Rows("CREATE INDEX IF NOT EXISTS recent ON mail(stamp)");
            Rows("CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(subj,sender,rcpt,plain,files,content='mail',content_rowid='rowid',tokenize='trigram')");
            Rows("CREATE TRIGGER IF NOT EXISTS add_search AFTER INSERT ON mail BEGIN INSERT INTO search(rowid,subj,sender,rcpt,plain,files) VALUES(new.rowid,new.subj,new.sender,new.rcpt,new.plain,new.files); END");
            Rows("CREATE TRIGGER IF NOT EXISTS del_search AFTER DELETE ON mail BEGIN INSERT INTO search(search,rowid,subj,sender,rcpt,plain,files) VALUES('delete',old.rowid,old.subj,old.sender,old.rcpt,old.plain,old.files); END");
        }
        public List<string> Rows(string sql,params object[] args){
            lock(this){
                var values=new List<string>();IntPtr stmt;
                void Check(int code){if(code!=0)throw new IOException("邮件库 "+Marshal.PtrToStringUni(sqlite3_errmsg16(handle)));}
                if(handle==IntPtr.Zero)throw new ObjectDisposedException("邮件库");
                Check(sqlite3_prepare16_v2(handle,sql,-1,out stmt,IntPtr.Zero));
                try{
                    for(int i=0;i<args.Length;i++)Check(sqlite3_bind_text16(stmt,i+1,args[i]?.ToString()??"",-1,new IntPtr(-1)));
                    int rc;
                    while((rc=sqlite3_step(stmt))==100)values.Add(Marshal.PtrToStringUni(sqlite3_column_text16(stmt,0)));
                    if(rc!=101)Check(rc);
                    return values;
                }finally{sqlite3_finalize(stmt);}
            }
        }
        public string One(string sql,params object[] args)=>Rows(sql,args).FirstOrDefault();
        public string Get(string key)=>One("SELECT v FROM kv WHERE k=?",key);
        public void Set(string key,string value){
            if(value==null)Rows("DELETE FROM kv WHERE k=?",key);
            else Rows("INSERT OR REPLACE INTO kv VALUES(?,?)",key,value);
        }
        public void Atomic(Action work){
            lock(this){
                Rows("BEGIN IMMEDIATE");
                try{work();Rows("COMMIT");}catch{Rows("ROLLBACK");throw;}
            }
        }
        public void Dispose(){lock(this){if(handle!=IntPtr.Zero)sqlite3_close_v2(handle);handle=IntPtr.Zero;}}
    }
    static string Pack(object value)=>JsonConvert.SerializeObject(value,Formatting.None);
    static JObject Obj(string s)=>s==null?null:JsonConvert.DeserializeObject<JObject>(s,new JsonSerializerSettings{DateParseHandling=DateParseHandling.None});
    static string Identity(string who,string box,JToken id,JToken valid)=>Pack(new object[]{who,box,id,valid});
    static string Identity(JObject p)=>Identity((string)p["email"],(string)p["folder"],p["id"],p["valid"]);
    static string Plain(string html)=>System.Net.WebUtility.HtmlDecode(System.Text.RegularExpressions.Regex.Replace(html??"","<[^>]{1,4096}>"," "));
    static void PutMail(string owner,string box,JObject row,JObject body){
        var k=Identity(owner,box,row["id"],row["valid"]);
        var local=accounts.FirstOrDefault(a=>Key(a)==owner)?["annotations"]?[Pack(new object[]{box,row["id"],row["valid"]})];
        if(local?["tag"]!=null)row["tag"]=local["tag"];
        row["source"]=owner;row["box"]=box;row["key"]=k;
        row["attached"]=body["files"]?.HasValues??false;
        var subject=(string)row["subject"]??"";
        string thread=(string)row["conversationId"]??(string)body["thread"]??System.Text.RegularExpressions.Regex.Replace(subject,@"^((re|fw|fwd|回复|转发)\s*[:：]\s*)+","",System.Text.RegularExpressions.RegexOptions.IgnoreCase).Trim().ToLowerInvariant();
        row["thread"]=thread==""?k:thread;
        var text=(string)body["text"];
        if(string.IsNullOrWhiteSpace(text))text=Plain((string)body["rawHtml"]);
        var files=string.Join("\n",(body["files"]??new JArray()).Select(f=>(string)f["name"]));
        var date=DateTimeOffset.TryParse((string)row["date"],out var d)?d.ToUnixTimeSeconds():0;
        db.Rows("DELETE FROM mail WHERE k=?",k);
        db.Rows("INSERT INTO mail VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",k,owner,box,row["id"],date,Pack(row),Pack(body),files,subject,row["name"]+" "+row["address"],body["to"]+" "+body["cc"],text,row["thread"]);
    }
    static object LocateMail(JObject p){
        // Use the same order and tie-breaker as FindMail, including equal timestamps.
        lock(db){
            var rank=db.One(@"SELECT (SELECT count(*) FROM mail m WHERE m.owner=t.owner AND m.box=t.box
                AND (m.stamp,m.rowid)>(t.stamp,t.rowid)) FROM mail t WHERE t.k=?",Identity(p));
            if(rank==null)return null;
            int index=int.Parse(rank)/50;
            return new{index,result=FindMail(new JObject{{"owner",p["email"]},{"box",p["folder"]},{"offset",index*50}})};
        }
    }
    static object FindMail(JObject p){
        var where=new List<string>{"1=1"};var args=new List<object>();
        void Add(string sql,object v){where.Add(sql);args.Add(v);}
        if(!string.IsNullOrEmpty((string)p["contact"])){
            EnsureContacts(db);
            Add("rowid IN (SELECT mid FROM people WHERE address=lower(?))",p["contact"]);
        }
        var query=((string)p["q"]??"").Trim();
        var phrase="\""+query.Replace("\"","\"\"")+"\"";
        if(query.Length>=3)Add("rowid IN (SELECT rowid FROM search WHERE search MATCH ?)",phrase);
        else if(query.Length>0)Add("instr(lower(subj||' '||sender||' '||rcpt||' '||files||' '||plain),lower(?))>0",query);
        foreach(var name in new[]{"owner","box","thread"})if(!string.IsNullOrEmpty((string)p[name]))Add(name+"=?",p[name]);
        if((bool?)p["attached"]==true)where.Add("files<>''");
        if((bool?)p["unread"]==true)where.Add("json_extract(summary,'$.read')=0");
        if((long?)p["after"]>0)Add("stamp>=?",p["after"]);
        if((long?)p["before"]>0)Add("stamp<?",p["before"]);
        if(!string.IsNullOrWhiteSpace((string)p["sender"]))Add("instr(lower(sender),lower(?))>0",p["sender"]);
        if(!string.IsNullOrWhiteSpace((string)p["tag"]))Add("instr(lower(json_extract(summary,'$.tag')),lower(?))>0",p["tag"]);
        if((bool?)p["inbox"]==true)where.Add("json_extract(summary,'$.inbox')=1");
        int skip=Math.Max(0,(int?)p["offset"]??0);
        var common=query.Length>=3&&db.One("SELECT 1 FROM search WHERE search MATCH ? LIMIT 1 OFFSET 2048",phrase)!=null;
        var data=db.Rows("SELECT summary FROM mail "+(common?"INDEXED BY recent ":"")+"WHERE "+string.Join(" AND ",where)+" ORDER BY stamp DESC,rowid DESC LIMIT 51 OFFSET "+skip,args.ToArray());
        return new{rows=data.Take(50).Select(Obj).ToArray(),next=data.Count>50};
    }
}
