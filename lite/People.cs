using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    // The address in a message header is an observation, not a verified identity.
    const string ContactProjection = @"
        SELECT m.rowid, lower(trim(json_extract(m.summary,'$.address'))),0
        FROM mail m WHERE {0} AND NOT ({1}) AND json_extract(m.summary,'$.address') LIKE '%@%'
        UNION ALL
        SELECT m.rowid,lower(trim(r.value)),1
        FROM mail m JOIN json_each(coalesce(json_extract(m.body,'$.recipients'),json_extract(m.summary,'$.recipients'),'[]')) r
        WHERE {0} AND ({1}) AND r.type='text' AND r.value LIKE '%@%'";
    const string IsOwnSender = "lower(trim(json_extract(m.summary,'$.address')))=lower(CASE WHEN m.owner LIKE 'Outlook · %' THEN substr(m.owner,11) ELSE m.owner END)";
    static string ContactInsert(string range)=> "INSERT OR IGNORE INTO people(mid,address,outgoing) "+string.Format(ContactProjection,range,IsOwnSender);
    static void InitPeople(Database store){
        if(store.Get("people-index-v1")==null&&store.One("SELECT 1 FROM mail LIMIT 1")==null)store.Set("people-index-v1","done");
        store.Rows("CREATE TABLE IF NOT EXISTS people(mid INTEGER,address TEXT,outgoing INTEGER,PRIMARY KEY(mid,address)) WITHOUT ROWID");
        store.Rows("CREATE INDEX IF NOT EXISTS contact_address ON people(address,mid)");
        store.Rows("CREATE TRIGGER IF NOT EXISTS people_add AFTER INSERT ON mail BEGIN "+ContactInsert("m.rowid=new.rowid")+"; END");
        store.Rows("CREATE TRIGGER IF NOT EXISTS people_remove AFTER DELETE ON mail BEGIN DELETE FROM people WHERE mid=old.rowid; END");
    }
    static void EnsureContacts(Database store){
        // Upgrade older libraries lazily in bounded transactions, preserving the cursor on interruption.
        while(true){
            if(store!=db)throw new IOException("邮件库已切换，请重新打开联系人画像");
            var done=false;
            store.Atomic(()=>{
                var mark=store.Get("people-index-v1");
                if(mark=="done"){done=true;return;}
                long first=long.TryParse(mark,out var cursor)?cursor:0;
                var stop=store.One("SELECT max(rowid) FROM (SELECT rowid FROM mail WHERE rowid>? ORDER BY rowid LIMIT 250)",first);
                if(stop==null){store.Set("people-index-v1","done");done=true;return;}
                store.Rows(ContactInsert("m.rowid>"+first+" AND m.rowid<="+long.Parse(stop)));
                store.Set("people-index-v1",stop);
            });
            if(done)return;
        }
    }
    static object DirectoryPeople(){
        var store=db;
        EnsureContacts(store);
        var people=store.Rows(@"SELECT json_object('address',p.address,'name',max(CASE WHEN p.outgoing=0 THEN json_extract(m.summary,'$.name') END))
          FROM people p JOIN mail m ON p.mid=m.rowid GROUP BY p.address ORDER BY max(m.stamp) DESC LIMIT 1500").Select(Obj).ToArray();
        var saved=store.Rows("SELECT json_set(v,'$.address',substr(k,8)) FROM kv WHERE k GLOB 'person:*'").Select(Obj).ToArray();
        return new{people,saved};
    }
    static object ContactProfile(JObject p){
        string address=((string)p["address"]??"").Trim().ToLowerInvariant();
        if(!address.Contains("@")||address.Length>512)throw new ArgumentException("无效联系人地址");
        var store=db;
        var key="person:"+address;
        if(p["fields"] is JObject values){
            var data=new JObject();
            foreach(var field in new[]{"company","position","notes","alias","phone","relationship","business","next"}){
                var value=((string)values[field]??"").Trim();
                if(value.Length>2000)throw new ArgumentException("请缩短备注");
                if(value!="")data[field]=value;
            }
            store.Set(key,data.HasValues?Pack(data):null);
            return true;
        }
        EnsureContacts(store);
        const string join=" FROM people p JOIN mail m ON m.rowid=p.mid WHERE p.address=? ";
        var totals=store.Rows(@"SELECT json_object('owner',owner,'received',sum(1-outgoing),'sent',sum(outgoing),
          'attached',sum(files<>''),'first',min(nullif(stamp,0)),'last',max(stamp))"+join+"GROUP BY owner ORDER BY max(stamp) DESC",address).Select(Obj).ToArray();
        // Bound the working set and omit attachments and raw HTML from the renderer.
        var evidence=store.Rows(@"SELECT json_object('row',json(summary),'outgoing',outgoing,'files',substr(files,1,300),
            'recipients',json_extract(body,'$.recipients'),'stamp',stamp,'excerpt',substr(plain,1,1800),'tail',CASE WHEN length(plain)>1800 THEN substr(plain,-500) ELSE '' END)"
            +join+"ORDER BY stamp DESC,m.rowid DESC LIMIT 120",address).Select(Obj).ToArray();
        return new{totals,evidence,fields=Obj(store.Get(key))??new JObject()};
    }
}
