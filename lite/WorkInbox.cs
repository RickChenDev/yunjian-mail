using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static object WorkInbox(){
        var store=db;
        var ignored=new HashSet<string>(store.Rows("SELECT substr(k,10) FROM kv WHERE k GLOB 'workdone:*'"));
        var hidden=new HashSet<string>();
        foreach(string owner in store.Rows("SELECT DISTINCT owner FROM mail")){
            foreach(var f in JArray.Parse(store.Get("folders:"+owner)??"[]")){
                var name=(string)f["name"];
                if(new[]{"已删除","已删除邮件","草稿箱","草稿","垃圾邮件","发件箱","Deleted Items","Drafts","Junk","Trash","Spam"}.Contains(name))
                    hidden.Add(Pack(new[]{owner,(string)f["id"]}));
            }
        }
        var recent=store.Rows(@"SELECT summary FROM mail WHERE stamp>=CAST(? AS INTEGER)
            ORDER BY stamp DESC,rowid DESC LIMIT 5001",Now/1000-60L*86400);
        return new{recent=recent.Take(5000).Select(Obj).Where(r=>!hidden.Contains(Pack(new[]{(string)r["source"],(string)r["box"]}))).ToArray(),
            limited=recent.Count>5000,ignored=ignored.ToArray()};
    }
    static object ResolveWork(JObject p){
        string key=(string)p["key"];
        if(string.IsNullOrEmpty(key)||key.Length>4096)throw new ArgumentException("无效邮件");
        db.Set("workdone:"+key,(bool?)p["done"]==true?Now.ToString():null);
        return true;
    }
}
