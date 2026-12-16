using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    string syncingOwner;
    readonly HashSet<string> retries=new HashSet<string>();
    static string SyncProblem(Exception error){
        if(error is MailKit.Security.AuthenticationException || error.Message.StartsWith("微软授权失败") ||
            error.Message.StartsWith("Outlook 请求失败 401"))return "auth";
        if(error.Message.StartsWith("Outlook 请求失败 403"))return "permission";
        if(error.Message.StartsWith("Outlook 请求失败 429"))return "limit";
        if(error is MailKit.Security.SslHandshakeException)return "tls";
        if(error is OperationCanceledException || error is TimeoutException)return "timeout";
        if(error is System.Net.Sockets.SocketException || error is System.Net.Http.HttpRequestException)return "network";
        if(error is UnauthorizedAccessException || error.Message.StartsWith("邮件库 "))return "storage";
        if(error.Message.StartsWith("磁盘可用空间"))return "space";
        return "partial";
    }
    static JObject Health(string owner)=>Obj(db.Get("health:"+owner))??new JObject();
    static void RecordSync(string owner,string problem,string folder){
        var record=Health(owner);
        if(problem==null)record["success"]=Now;
        record["problem"]=problem;
        record["folder"]=folder;
        db.Set("health:"+owner,Pack(record));
    }
    object[] HealthRows(){
        bool paused=db.Get("paused")=="1";
        return accounts.Select(a=>{
            string owner=Key(a);
            var state=Health(owner);
            return (object)new{owner,paused,enabled=SyncEnabled(owner),active=owner==syncingOwner,
                queued=retries.Contains(owner),success=(long?)state["success"],problem=(string)state["problem"],folder=(string)state["folder"]};
        }).ToArray();
    }
    void HealthChanged(){
        if(!Audit&&!Test&&!IsDisposed)Event("health",HealthRows());
    }
    object RetrySync(string owner){
        if(!accounts.Any(a=>Key(a)==owner)||!SyncEnabled(owner))throw new IOException("请先开启该账号的同步");
        if(db.Get("paused")=="1")throw new IOException("请先继续同步");
        if(owner!=syncingOwner)retries.Add(owner);
        Schedule();
        return HealthRows();
    }
}
