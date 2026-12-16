using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Drawing;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Foundation;
using Windows.Security.Credentials.UI;
using Newtonsoft.Json.Linq;

partial class MailWindow {
    static string LockFile=>Path.Combine(Data,"view.lock");
    static bool HasLock=>File.Exists(LockFile);
    static JObject LockInfo()=>Obj(Encoding.UTF8.GetString(LoadFile(LockFile)));
    static bool HelloEnabled=>HasLock&&(bool?)LockInfo()["hello"]==true;
    [ComImport,Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"),InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IVerifier {
        [return:MarshalAs(UnmanagedType.IInspectable)]
        object RequestVerificationForWindowAsync(IntPtr window,[MarshalAs(UnmanagedType.HString)]string prompt,ref Guid resultType);
    }
    static async Task<bool> VerifyHello(IntPtr handle){
        try{
            if(await UserConsentVerifier.CheckAvailabilityAsync()!=UserConsentVerifierAvailability.Available)return false;
            var factory=(IVerifier)WindowsRuntimeMarshal.GetActivationFactory(typeof(UserConsentVerifier));
            var guid=typeof(IAsyncOperation<UserConsentVerificationResult>).GUID;
            var operation=(IAsyncOperation<UserConsentVerificationResult>)factory.RequestVerificationForWindowAsync(handle,"解锁云笺邮箱",ref guid);
            return await operation==UserConsentVerificationResult.Verified;
        }catch(Exception){return false;}
    }
    static bool VerifyPassword(string password){
        if(!HasLock)return true;
        var info=LockInfo();
        return password?.Length>=10&&EqualBytes(Derive(password,Convert.FromBase64String((string)info["salt"])),Convert.FromBase64String((string)info["hash"]));
    }
    async Task<object> SetLock(JObject p){
        if(!await Task.Run(()=>VerifyPassword((string)p["current"])))throw new IOException("当前密码不正确");
        if((bool?)p["disable"]==true){File.Delete(LockFile);return "已关闭应用锁";}
        bool hello=(bool?)p["hello"]==true;
        if(hello&&!await VerifyHello(Handle))throw new IOException("Windows Hello 不可用或验证未完成，请取消勾选后使用应用密码");
        var salt=RandomBytes(16);
        var hash=await Task.Run(()=>Derive((string)p["password"],salt));
        Store(LockFile,Encoding.UTF8.GetBytes(Pack(new{salt,hash,hello})));
        return "已启用应用锁，收起到托盘或锁屏后需重新验证";
    }
    bool locked,unlocking;
    void SecureHide(){
        if(HasLock){
            locked=true;
            foreach(var win in OwnedForms)if(win is MailWindow w)w.Close();
            browser.Visible=false;
        }
        Hide();
    }
    static string SecretPrompt(string title,bool hello){
        using var d=new Form{Text="云笺邮箱",FormBorderStyle=FormBorderStyle.FixedDialog,MinimizeBox=false,MaximizeBox=false,
            StartPosition=FormStartPosition.CenterScreen,ClientSize=new System.Drawing.Size(392,164),BackColor=Color.White,Font=new Font("Microsoft YaHei UI",10)};
        var input=new TextBox{UseSystemPasswordChar=true,Width=344,Left=24,Top=55};
        var ok=new Button{Text=hello?"解锁":"确定",Left=280,Top=106,Width=88,Height=34,DialogResult=DialogResult.OK,
            FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(34,101,199),ForeColor=Color.White};
        var hint=new Label{Text=title,Left=24,Top=21,AutoSize=true};
        d.Controls.AddRange(new Control[]{hint,input,ok});d.AcceptButton=ok;
        if(hello){
            var verify=new Button{Text="Windows Hello",Left=24,Top=106,Width=144,Height=34};
            d.Controls.Add(verify);
            verify.Click+=async(s,e)=>{
                verify.Enabled=false;
                bool valid=await VerifyHello(d.Handle);
                if(d.IsDisposed)return;
                if(valid)d.DialogResult=DialogResult.Yes;
                else{hint.Text="验证未完成，请使用应用密码";verify.Enabled=true;}
            };
        }
        var result=d.ShowDialog();
        return result==DialogResult.Yes?"":result==DialogResult.OK&&input.Text.Length>0?input.Text:null;
    }
    async void Restore(){
        if(unlocking)return;
        if(locked){
            unlocking=true;
            try{
                var prompt="请输入应用密码";
                while(locked){
                    bool hello=HelloEnabled;
                    var input=SecretPrompt(prompt,hello);
                    if(input==null)return;
                    if((hello&&input=="")||await Task.Run(()=>VerifyPassword(input)))locked=false;
                    else{prompt="密码错误，请重试";await Task.Delay(800);}
                }
            }catch(Exception){MessageBox.Show("无法验证应用锁，请检查 Windows 用户配置");return;}
            finally{unlocking=false;}
        }
        browser.Visible=true;Show();WindowState=FormWindowState.Normal;Activate();
    }
    void SessionChanged(object s,Microsoft.Win32.SessionSwitchEventArgs e){
        if(e.Reason==Microsoft.Win32.SessionSwitchReason.SessionLock && HasLock&&!IsDisposed)
            BeginInvoke((Action)SecureHide);
    }
}
