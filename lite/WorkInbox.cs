using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    const string workPrompt="判断每封邮件的最新内容是否明确期待对方答复或反馈。sent=true 表示我发出，false 表示我收到。不要因收发方向或旧引用判断。测试、纯通知、致谢、验证码、广告、已解决、无需回复通常不需要。只输出 JSON 数组，每封一个对象，id 为输入整数，need 为布尔值，reason 为不超过40字的中文具体原因，quote 为来自该封正文或主题的连续原文（2到50字），不要编造，不确定时 need=false。";
    static JObject WorkRow(string json){
        var row=Obj(json);
        var text=(string)row["excerpt"]??"";
        var cut=System.Text.RegularExpressions.Regex.Match(text,@"(?im)^\s*(?:>|-{2,}\s*(?:原始邮件|Original Message|Forwarded message)|(?:发件人|From)\s*[:：]|On .{1,180} wrote:|在.{1,160}写道[:：])");
        row["excerpt"]=(cut.Success?text.Substring(0,cut.Index):text).Trim();
        return row;
    }
    static string WorkCache(JObject cfg,JObject row)=>"response:work:"+Hash(Pack(new{endpoint=cfg["endpoint"],model=cfg["model"],key=row["key"],subject=row["subject"],text=row["excerpt"],workPrompt}));
    static JObject WorkVerdict(JObject row,JObject result){
        if(result?["need"]?.Type!=JTokenType.Boolean||result["quote"]?.Type!=JTokenType.String||result["reason"]?.Type!=JTokenType.String)return null;
        var q=((string)result["quote"]).Trim();
        var reason=((string)result["reason"]).Trim();
        if(q.Length<2||q.Length>50||reason.Length<2||reason.Length>80||
            !(((string)row["excerpt"]??"").Contains(q)||((string)row["subject"]??"").Contains(q)))return null;
        return JObject.FromObject(new{need=(bool)result["need"],reason,quote=q});
    }
    static async System.Threading.Tasks.Task<object> JudgeWork(JObject p){
        var cfg=AIConfig();
        string owner=(string)p["owner"];
        if(!Allowed(cfg,owner,"work"))throw new Exception("账号未授权");
        var rows=new List<JObject>();
        var input=new JArray();
        foreach(string key in ((JArray)p["keys"]).Values<string>().Distinct().Take(8)){
            var json=db.One(@"SELECT json_set(summary,'$.excerpt',substr(plain,1,600)) FROM mail
                WHERE owner=? AND k=? AND stamp>=CAST(? AS INTEGER)",owner,key,Now/1000-60L*86400);
            if(json==null)continue;
            var row=WorkRow(json);
            var subject=(string)row["subject"]??"";
            var sent=string.Equals((string)row["address"],owner.StartsWith("Outlook · ")?owner.Substring("Outlook · ".Length):owner,StringComparison.OrdinalIgnoreCase);
            input.Add(JObject.FromObject(new{id=rows.Count,sent,subject=subject.Substring(0,Math.Min(180,subject.Length)),text=row["excerpt"]}));
            rows.Add(row);
        }
        var results=new JObject();
        if(rows.Count==0)return results;
        string answer=await Ask("work",Pack(input),owner,true);
        var items=JArray.Parse(answer).OfType<JObject>().Where(x=>x["id"]?.Type==JTokenType.Integer).ToLookup(x=>(int)x["id"]);
        for(int i=0;i<rows.Count;i++){
            if(items[i].Count()!=1)continue;
            var verdict=WorkVerdict(rows[i],items[i].First());
            if(verdict==null)continue;
            db.Set(WorkCache(cfg,rows[i]),Pack(verdict));
            results[(string)rows[i]["key"]]=verdict;
        }
        return results;
    }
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
        var cfg=AIConfig();
        var authorized=accounts.ToArray().Select(Key).Where(a=>Allowed(cfg,a,"work")).ToArray();
        var manual=store.Rows("SELECT json_object('k',substr(k,10),'v',v) FROM kv WHERE k GLOB 'workkind:*'").Select(Obj).ToDictionary(x=>(string)x["k"],x=>(string)x["v"]);
        var recent=store.Rows(@"SELECT json_set(summary,'$.excerpt',substr(plain,1,600)) FROM mail WHERE stamp>=CAST(? AS INTEGER)
            ORDER BY stamp DESC,rowid DESC LIMIT 5001",Now/1000-60L*86400);
        var rows=recent.Take(5000).Select(WorkRow).Where(r=>!hidden.Contains(Pack(new[]{(string)r["source"],(string)r["box"]}))).ToArray();
        foreach(var row in rows.Where(x=>authorized.Contains((string)x["source"]))){
            var cached=store.Get(WorkCache(cfg,row));
            if(cached!=null)row["judgment"]=Obj(cached);
        }
        return new{recent=rows,manual,authorized,ai=(bool?)cfg["enabled"]==true,
            limited=recent.Count>5000,ignored=ignored.ToArray()};
    }
    static object ResolveWork(JObject p){
        string key=(string)p["key"];
        if(string.IsNullOrEmpty(key)||key.Length>4096)throw new ArgumentException("无效邮件");
        if(p["kind"]!=null){
            string kind=(string)p["kind"];
            if(!new[]{"skip","follow","auto"}.Contains(kind))throw new ArgumentException("无效分类");
            db.Set("workkind:"+key,kind=="auto"?null:kind);
            return true;
        }
        db.Set("workdone:"+key,(bool?)p["done"]==true?Now.ToString():null);
        return true;
    }
}
