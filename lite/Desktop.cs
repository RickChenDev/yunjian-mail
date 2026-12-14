using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Windows.Forms;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
partial class MailWindow{
    [DllImport("user32.dll")]static extern bool RegisterHotKey(IntPtr hwnd,int id,uint modifiers,uint key);
    [DllImport("user32.dll")]static extern bool UnregisterHotKey(IntPtr hwnd,int id);
    [DllImport("user32.dll")]static extern bool DestroyIcon(IntPtr icon);
    protected override void WndProc(ref Message m){
        if(m.Msg==0x312&&m.WParam.ToInt32()==901)Restore();
        base.WndProc(ref m);
    }
    static Icon MakeIcon(int number){
        using var bitmap=new Bitmap(32,32);
        using var g=Graphics.FromImage(bitmap);
        using var logo=new Bitmap(Path.Combine(Base,"ui","yunjian.png"));
        g.DrawImage(logo,0,0,32,32);
        if(number>0){
            g.FillEllipse(Brushes.Firebrick,6,5,26,26);
            using var font=new Font("Arial",number>99?8:11,FontStyle.Bold);
            using var fmt=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center};
            g.DrawString(number>99?"99+":number.ToString(),font,Brushes.White,new RectangleF(6,5,26,26),fmt);
        }
        var handle=bitmap.GetHicon();
        try{return (Icon)Icon.FromHandle(handle).Clone();}finally{DestroyIcon(handle);}
    }
    int lastBadge=-1;
    void Badge(int count){
        if(count==lastBadge||tray==null)return;
        lastBadge=count;var old=Icon;
        Icon=MakeIcon(count);tray.Icon=Icon;tray.Text="云笺邮箱 · 收件箱未读 "+count+" 封";old?.Dispose();
    }
    void InitDesktop(){
        if(Test||Audit)return;
        var state=Obj(db.Get("window"));
        if(state!=null){
            var bounds=new Rectangle((int)state["x"],(int)state["y"],(int)state["width"],(int)state["height"]);
            if(Screen.AllScreens.Any(s=>s.WorkingArea.Contains(new Point(bounds.Left+100,bounds.Top+15)))){
                StartPosition=FormStartPosition.Manual;Bounds=bounds;
                if((bool?)state["max"]==true)WindowState=FormWindowState.Maximized;
            }
        }
        Shown+=(s,e)=>RegisterHotKey(Handle,901,3,(uint)Keys.M);
        FormClosing+=(s,e)=>{
            var b=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            db.Set("window",Pack(new{x=b.X,y=b.Y,width=b.Width,height=b.Height,max=WindowState==FormWindowState.Maximized}));
            if(quit)UnregisterHotKey(Handle,901);
        };
    }
    const string project="RickChenDev/yunjian-mail";
    static readonly HttpClient releases=new HttpClient{Timeout=TimeSpan.FromSeconds(90)};
    static bool VerifyZip(byte[] data,string hash){
        using var sha=SHA256.Create();
        return string.Equals(BitConverter.ToString(sha.ComputeHash(data)).Replace("-",""),hash,StringComparison.OrdinalIgnoreCase);
    }
    static async Task<object> CheckUpdate(bool download){
        if(!releases.DefaultRequestHeaders.UserAgent.Any())releases.DefaultRequestHeaders.UserAgent.ParseAdd("YunjianMail/1");
        var release=Test?JObject.Parse("{'tag_name':'v9.0.0','body':'模拟版本'}"):JObject.Parse(await releases.GetStringAsync("https://api.github.com/repos/"+project+"/releases/latest"));
        var version=Version.Parse(((string)release["tag_name"]).TrimStart('v'));
        bool newer=version>Version.Parse(File.ReadAllText(Path.Combine(Base,"ui","version.txt")).Trim());
        if(!download||!newer)return new{version=version.ToString(),newer,notes=(string)release["body"]};
        if(Test)throw new InvalidOperationException("测试时不连接发布服务");
        string name="Yunjian-Lite-"+version+"-Windows-x64.zip";
        string prefix="https://github.com/"+project+"/releases/download/v"+version+"/";
        string digest=(await releases.GetStringAsync(prefix+"SHA256SUMS.txt")).Split('\n').Single(l=>l.Trim().EndsWith(" "+name)).Split(' ')[0];
        byte[] data=await releases.GetByteArrayAsync(prefix+name);
        if(!VerifyZip(data,digest))throw new IOException("文件校验失败，已放弃更新");
        using var d=new SaveFileDialog{FileName=name,Filter="压缩包|*.zip"};
        if(d.ShowDialog()!=DialogResult.OK)return false;
        File.WriteAllBytes(d.FileName,data);return true;
    }
}
