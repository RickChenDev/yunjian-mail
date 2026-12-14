using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;
using MailKit;
using MailKit.Security;
using MailKit.Net.Imap;
using MailKit.Net.Smtp;
partial class MailWindow {
    // The local fixture has no credentials, real messages, or external network connections.
    static async Task ProtocolTest(bool imap){
        using var deadline=new CancellationTokenSource(8000);
        var ct=deadline.Token;
        var server=new TcpListener(IPAddress.Loopback,0);
        server.Start();
        try{
            int port=((IPEndPoint)server.LocalEndpoint).Port;
            async Task Respond(){
                using var conn=await server.AcceptTcpClientAsync();
                using var stream=conn.GetStream();
                using var input=new StreamReader(stream,Encoding.ASCII);
                using var output=new StreamWriter(stream,Encoding.ASCII){NewLine="\r\n",AutoFlush=true};
                await output.WriteLineAsync(imap?"* PREAUTH [CAPABILITY IMAP4rev1 IDLE] ready":"220 localhost ready");
                while(!ct.IsCancellationRequested){
                    var line=await input.ReadLineAsync();
                    if(line==null)return;
                    if(!imap){
                        await output.WriteLineAsync("250 localhost");
                        if(line.StartsWith("NOOP"))return;
                        continue;
                    }
                    var tag=line.Split(' ')[0];
                    if(line.Contains("CAPABILITY"))await output.WriteLineAsync("* CAPABILITY IMAP4rev1 IDLE");
                    if(line.Contains("LIST"))await output.WriteLineAsync("* LIST (\\HasNoChildren) \"/\" \"INBOX\"");
                    if(line.Contains("EXAMINE")){
                        await output.WriteLineAsync("* FLAGS (\\Seen)\r\n* 1 EXISTS\r\n* OK [UIDVALIDITY 42] stable");
                    }
                    await output.WriteLineAsync(tag+" OK done");
                    if(line.Contains("EXAMINE"))return;
                }
            }
            var response=Respond();
            if(imap){
                using var c=new ImapClient();
                await c.ConnectAsync("127.0.0.1",port,SecureSocketOptions.None,ct);
                await c.Inbox.OpenAsync(FolderAccess.ReadOnly,ct);
                if(c.Inbox.Count!=1||c.Inbox.UidValidity!=42)throw new Exception("IMAP inbox");
            }else{
                using var c=new SmtpClient();
                await c.ConnectAsync("127.0.0.1",port,SecureSocketOptions.None,ct);
                await c.NoOpAsync(ct);
            }
            await response;
        }finally{server.Stop();}
    }
}
