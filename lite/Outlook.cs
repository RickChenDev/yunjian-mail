using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Web;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static readonly HttpClient http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false});
    static string client=>File.ReadAllText(Path.Combine(Base,"ui","client.txt")).Trim();
    const string auth="https://login.microsoftonline.com/common/oauth2/v2.0/";
    const string scope="offline_access User.Read Mail.ReadWrite Mail.Send";
    const string graph="https://graph.microsoft.com/v1.0/me";
    CancellationTokenSource login;
    static string B64(byte[] b)=>Convert.ToBase64String(b).TrimEnd('=').Replace('+','-').Replace('/','_');
    static string RandomKey(){using var rng=RandomNumberGenerator.Create();var b=new byte[32];rng.GetBytes(b);return B64(b);}
    static async Task Token(JObject a,Dictionary<string,string> values,CancellationToken ct=default){
        values["client_id"]=client;values["scope"]=scope;
        using var res=await http.PostAsync(auth+"token",new FormUrlEncodedContent(values),ct);
        if((int)res.StatusCode==429||(int)res.StatusCode>=500)throw new HttpRequestException("微软授权服务暂不可用，请稍后重试");
        if(!res.IsSuccessStatusCode)throw new Exception("微软授权失败，请重新登录");
        var t=JObject.Parse(await res.Content.ReadAsStringAsync());
        a["access"]=t["access_token"];a["refresh"]=t["refresh_token"]??a["refresh"];
        a["until"]=DateTimeOffset.UtcNow.ToUnixTimeSeconds()+(int)t["expires_in"]-90;
    }
    async Task<JObject> Authorize(){
        login?.Cancel();using var pending=new CancellationTokenSource(180000);login=pending;
        var ct=pending.Token;
        var listener=new TcpListener(IPAddress.Loopback,0);listener.Start();
        using var cancel=ct.Register(listener.Stop);
        try{
            string state=RandomKey(),verifier=RandomKey(),redirect="http://localhost:"+((IPEndPoint)listener.LocalEndpoint).Port;
            using var hash=SHA256.Create();
            var challenge=B64(hash.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
            var args=new Dictionary<string,string>{{"client_id",client},{"response_type","code"},{"scope",scope},{"redirect_uri",redirect},{"state",state},{"prompt","select_account"},{"code_challenge_method","S256"},{"code_challenge",challenge}};
            Open(auth+"authorize?"+await new FormUrlEncodedContent(args).ReadAsStringAsync());
            while(true){
                using var socket=await listener.AcceptTcpClientAsync();
                using var stop=ct.Register(socket.Close);
                var stream=socket.GetStream();
                using var reader=new StreamReader(stream);
                var line=(await reader.ReadLineAsync())?.Split(' ');
                if(line==null||line.Length!=3||line[0]!="GET"||!line[1].StartsWith("/?"))continue;
                var query=HttpUtility.ParseQueryString(line[1].Substring(2));
                if(query["state"]!=state)continue;
                while(!string.IsNullOrEmpty(await reader.ReadLineAsync()))ct.ThrowIfCancellationRequested();
                var response=Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n请返回云笺查看登录结果。");
                await stream.WriteAsync(response,0,response.Length,ct);socket.Close();
                if(query["code"]==null)throw new Exception("登录未完成");
                var a=new JObject{{"provider","ms"}};
                await Token(a,new Dictionary<string,string>{{"grant_type","authorization_code"},{"code",query["code"]},{"code_verifier",verifier},{"redirect_uri",redirect}},ct);
                var profile=await Json(a,"?$select=mail,userPrincipalName");
                a["email"]=(string)profile["mail"]??(string)profile["userPrincipalName"]??throw new Exception("未获取到邮箱地址");
                await Json(a,"/mailFolders/inbox?$select=id");ct.ThrowIfCancellationRequested();return a;
            }
        }finally{listener.Stop();if(login==pending)login=null;}
    }
    static SemaphoreSlim refresh=new SemaphoreSlim(1);
    static async Task<byte[]> Request(JObject a,string path,string method="GET",HttpContent content=null){
        if(Test&&path.StartsWith("/mailFolders/fixture/messages")){
            string json=path.EndsWith("last")?
              "{'value':[{'id':'abc','@removed':{}}],'@odata.deltaLink':'https://graph.microsoft.com/v1.0/me/mailFolders/fixture/messages/last'}":
              "{'value':[{'id':'abc','isRead':false,'body':{'content':'offline','contentType':'text'},'subject':'mock'}],'@odata.deltaLink':'https://graph.microsoft.com/v1.0/me/mailFolders/fixture/messages/last'}";
            return Encoding.UTF8.GetBytes(JObject.Parse(json).ToString());
        }
        await refresh.WaitAsync();
        try{
            if((long)a["until"]<DateTimeOffset.UtcNow.ToUnixTimeSeconds()){
                await Token(a,new Dictionary<string,string>{{"grant_type","refresh_token"},{"refresh_token",(string)a["refresh"]}});
                Save();
            }
        }finally{refresh.Release();}
        using var req=new HttpRequestMessage(new HttpMethod(method),graph+path){Content=content};
        req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",(string)a["access"]);
        using var res=await http.SendAsync(req);
        if(!res.IsSuccessStatusCode)throw new Exception("Outlook 请求失败 "+(int)res.StatusCode+"，请检查账户授权和邮箱权限");
        return await res.Content.ReadAsByteArrayAsync();
    }
    static async Task<JObject> Json(JObject a,string path,string method="GET",object data=null){
        var b=await Request(a,path,method,data==null?null:new StringContent(Newtonsoft.Json.JsonConvert.SerializeObject(data),Encoding.UTF8,"application/json"));
        return b.Length==0?new JObject():JObject.Parse(Encoding.UTF8.GetString(b));
    }
    static string Esc(JToken id)=>Uri.EscapeDataString((string)id??"");
    static async Task<object> Graph(JObject a,string op,JObject p){
        string folder="/mailFolders/"+Esc(p["folder"]),message="/messages/"+Esc(p["id"]);
        if(op=="folders"){
            var inbox=(string)(await Json(a,"/mailFolders/inbox?$select=id"))["id"];
            var folders=new List<JObject>();
            async Task Visit(string path,string prefix){
                string next=path+"?$top=100";
                while(next!=null){
                    var page=await Json(a,next);
                    foreach(var f in page["value"]){
                        string name=prefix==""?FolderCaption((string)f["displayName"]):prefix+(string)f["displayName"];
                        folders.Add(new JObject{{"id",f["id"]},{"name",name},{"count",f["unreadItemCount"]}});
                        if((int)f["childFolderCount"]>0)await Visit("/mailFolders/"+Esc(f["id"])+"/childFolders",name+" / ");
                    }
                    var link=(string)page["@odata.nextLink"];
                    next=link!=null&&link.StartsWith(graph+"/",StringComparison.Ordinal)?link.Substring(graph.Length):null;
                }
            }
            await Visit("/mailFolders","");return folders.OrderBy(f=>(string)f["id"]==inbox?0:1).ToArray();
        }
        if(op=="list"){
            int offset=(int)p["offset"];
            var page=await Json(a,folder+"/messages?$top=50&$skip="+offset+"&$orderby=receivedDateTime%20desc&$select=id,subject,from,receivedDateTime,toRecipients,isRead");
            return page["value"].Select(m=>new{id=m["id"],subject=m["subject"],name=m["from"]?["emailAddress"]?["name"],address=m["from"]?["emailAddress"]?["address"],
                date=m["receivedDateTime"],read=m["isRead"],recipients=m["toRecipients"]?.Select(t=>t["emailAddress"]["address"]).ToArray()}).ToArray();
        }
        if(op=="send"){
            using var m=Compose(a,p);using var bytes=new MemoryStream();m.WriteTo(bytes);
            await Request(a,"/sendMail","POST",new StringContent(Convert.ToBase64String(bytes.ToArray()),Encoding.ASCII,"text/plain"));return null;
        }
        if(op=="createFolder")return await Json(a,p["parent"]?.Type==JTokenType.String?"/mailFolders/"+Esc(p["parent"])+"/childFolders":"/mailFolders","POST",new{displayName=p["name"]});
        if(op=="readAll"){
            var ids=new HashSet<string>();
            while(true){
                var list=(JArray)(await Json(a,folder+"/messages?$filter=isRead%20eq%20false&$select=id&$top=100"))["value"];
                if(list.Count==0)return ids.Count;
                foreach(var m in list){
                    if(!ids.Add((string)m["id"]))throw new Exception("服务器状态尚未更新，请稍后再试");
                    await Json(a,"/messages/"+Esc(m["id"]),"PATCH",new{isRead=true});
                }
            }
        }
        if(op=="move")return await Json(a,message+"/move","POST",new{destinationId=p["target"]});
        if(op=="flag")return await Json(a,message,"PATCH",new{isRead=p["read"]});
        return await Request(a,message+"/$value");
    }
}

