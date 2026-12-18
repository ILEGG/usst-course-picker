using System;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

// One optional sign-in per local Windows user and desktop variant.
// No password capture from browser fields. No browser or extension storage.
internal static class SavedLogin
{
    public const string Endpoint="https://ids6.usst.edu.cn/authserver/login";
    static readonly string DirectoryName=Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"USST-CoursePicker");
#if PERSONAL
    const string StoreName="personal";
#else
    const string StoreName="standard";
#endif
    static readonly string Target=Path.Combine(DirectoryName,StoreName+".dpapi");
    static readonly byte[] Purpose=Encoding.UTF8.GetBytes("USST.SSO.1|"+Endpoint+"|"+StoreName);
    public static bool Enabled { get { return File.Exists(Target); } }
    public static bool Allowed(string url)
    {
        Uri u;
        return Uri.TryCreate(url,UriKind.Absolute,out u) && u.UserInfo.Length==0 &&
            u.GetLeftPart(UriPartial.Path)==Endpoint && u.Fragment.Length==0;
    }
    static byte[] Protect(string account,string password)
    {
        byte[] plain=Encoding.UTF8.GetBytes(account+"\0"+password);
        try { return ProtectedData.Protect(plain,Purpose,DataProtectionScope.CurrentUser); }
        finally { Array.Clear(plain,0,plain.Length); }
    }
    static string[] Decode(byte[] blob)
    {
        byte[] plain=ProtectedData.Unprotect(blob,Purpose,DataProtectionScope.CurrentUser);
        try {
            int split=Array.IndexOf(plain,(byte)0);
            if(split<=0 || split==plain.Length-1) throw new InvalidDataException();
            return new[]{Encoding.UTF8.GetString(plain,0,split),
                Encoding.UTF8.GetString(plain,split+1,plain.Length-split-1)};
        } finally { Array.Clear(plain,0,plain.Length); }
    }
    static void Save(string account,string password)
    {
        if(account.Length==0 || password.Length==0 || account.Contains("\0") || password.Contains("\0"))
            throw new ArgumentException();
        Directory.CreateDirectory(DirectoryName);
        string tmp=Path.Combine(DirectoryName,Guid.NewGuid().ToString("N")+".tmp");
        try {
            File.WriteAllBytes(tmp,Protect(account,password));
            if(Enabled) File.Replace(tmp,Target,null); else File.Move(tmp,Target);
        } finally { if(File.Exists(tmp)) File.Delete(tmp); }
    }
    public static bool Configure(Form parent)
    {
        using(var dialog=new Form {Text="自动登录设置 · 当前 Windows 用户",StartPosition=FormStartPosition.CenterParent,
            FormBorderStyle=FormBorderStyle.FixedDialog,Font=parent.Font,MaximizeBox=false,MinimizeBox=false,
            ShowInTaskbar=false,ClientSize=new Size(480,312),AutoScaleMode=AutoScaleMode.Dpi})
        {
            var account=new TextBox {Left=112,Top=107,Width=338,MaxLength=128};
            var password=new TextBox {Left=112,Top=154,Width=338,MaxLength=512,UseSystemPasswordChar=true};
            var save=new Button {Left=301,Top=252,Width=150,Height=38,Text="保存并启用"};
            var remove=new Button {Left=20,Top=252,Width=126,Height=38,Text="清除并关闭",Enabled=Enabled};
            var cancel=new Button {Left=195,Top=252,Width=96,Height=38,Text="取消",DialogResult=DialogResult.Cancel};
            dialog.Controls.AddRange(new Control[]{
                new Label {Left=20,Top=14,Width=441,Height=90,Text=(Enabled?"已启用，重新保存会覆盖原账号。":"未启用。")+
                    "仅限本人电脑。凭据由 Windows 当前用户加密保存。使用同一 Windows 账号的人或程序可能访问。仅在学校统一认证页尝试登录。"},
                new Label {Left=20,Top=110,Text="统一认证账号"},account,
                new Label {Left=20,Top=157,Text="密码"},password,
                new Label {Left=20,Top=203,Width=445,Height=45,Text="保存后点“统一身份认证”。验证码与二次认证仍需本人完成。"},
                save,remove,cancel});
            dialog.CancelButton=cancel;
            save.Click+=delegate {
                if(String.IsNullOrWhiteSpace(account.Text) || password.TextLength==0) {
                    MessageBox.Show(dialog,"请填写本人的统一认证账号和密码。");return;
                }
                try { Save(account.Text.Trim(),password.Text); dialog.DialogResult=DialogResult.OK; }
                catch { MessageBox.Show(dialog,"保存失败，未启用新设置。请检查本机用户权限。"); }
            };
            remove.Click+=delegate {
                try { File.Delete(Target); dialog.DialogResult=DialogResult.OK; }
                catch { MessageBox.Show(dialog,"清除失败，请检查文件权限。"); }
            };
            try { return dialog.ShowDialog(parent)==DialogResult.OK; }
            finally { account.Clear(); password.Clear(); }
        }
    }
    // The script is embedded in the executable. Never load it from a web page.
    static string Script(string phase,string account,string password)
    {
        using(var sr=new StreamReader(typeof(SavedLogin).Assembly.GetManifestResourceStream("LoginForm.js"))) {
            var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
            return sr.ReadToEnd()+"("+serializer.Serialize(new[]{phase,account,password})+")";
        }
    }
    public static string Probe() { return Script("probe","",""); }
    public static string Fill(bool submit)
    {
        var fields=Decode(File.ReadAllBytes(Target));
        try { return Script(submit?"submit":"account",fields[0],submit?fields[1]:""); }
        finally { Array.Clear(fields,0,fields.Length); }
    }
#if CHECK
    public static void Check()
    {
        string sample="test'\\\"! \u6d4b\u8bd5";
        byte[] data=Protect("test-only",sample);
        var pair=Decode(data);
        if(pair[0]!="test-only" || pair[1]!=sample || !Probe().Contains("casLoginForm") ||
           Allowed(Endpoint+".other") || Allowed("http://ids6.usst.edu.cn/authserver/login") ||
           Allowed("https://ids6.usst.edu.cn@example.org/authserver/login") || !Allowed(Endpoint+"?service=test"))
            throw new Exception("Login protection check failed");
        data[data.Length-1]^=1;
        try { Decode(data); throw new Exception("Accepted damaged credential"); }
        catch(CryptographicException) {}
    }
#endif
}
