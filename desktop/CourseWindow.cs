using System;
using System.Drawing;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class CourseWindow : Form
{
    // Same entry as 教务处 → 教务管理系统. The jwglxt root opens the local password form.
    const string SingleSignOn = "https://jwgl.usst.edu.cn/sso/jziotlogin";
    const string School = "https://jwgl.usst.edu.cn/jwglxt/";
    const string SelectUrl = School + "xsxk/zzxkyzb_cxZzxkYzbIndex.html?gnmkdm=N253512&layout=default";
    readonly string assets = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets");
    readonly string data;
    readonly WebView2 browser = new WebView2();
    readonly Label status = new Label();
    readonly FlowLayoutPanel bar = new FlowLayoutPanel();
    bool closing;
    public int BrowserPid;

    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main()
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string parent = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "USST-Picker"));
        string profile = Path.Combine(parent, Guid.NewGuid().ToString("N"));
        using (var window = new CourseWindow(profile))
        {
            Application.Run(window);
            try {
                if (window.BrowserPid > 0) Process.GetProcessById(window.BrowserPid).WaitForExit(3500);
            } catch (ArgumentException) { }
        }
        // Remove only the ephemeral directory created for this particular run.
        var folder = new DirectoryInfo(profile);
        if (folder.Exists && folder.Parent.FullName == parent &&
            (folder.Attributes & FileAttributes.ReparsePoint) == 0)
        {
            for (int n=0; n<5; n++) {
                try { folder.Delete(true); break; }
                catch (IOException) { Thread.Sleep(300); }
                catch (UnauthorizedAccessException) { break; }
            }
        }
        return Environment.ExitCode;
    }

    CourseWindow(string directory)
    {
        data = directory;
        Text = "准点选课   ·   上海理工大学   |   非官方工具";
        Font = new Font("Microsoft YaHei UI", 9.5f);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96,96);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1320,900);
        MinimumSize = new Size(820,560);
        BackColor = Color.White;
        bar.Dock = DockStyle.Top;
        bar.AutoSize = true;
        bar.Padding = new Padding(10,7,10,7);
        bar.BackColor = Color.FromArgb(19,43,74);
        bar.Enabled = false;
        Add("统一身份认证", delegate { Go(SingleSignOn); }, true);
        Add("打开自主选课", delegate { Go(SelectUrl); }, true);
        Add("教务处首页", delegate { Go("https://jwc.usst.edu.cn/"); }, false);
        Add("离线演练", delegate { Demo(); }, false);
        Add("返回", delegate { if (browser.CanGoBack) browser.GoBack(); }, false);
        Add("刷新", delegate { browser.Reload(); }, false);
        Add("操作说明", delegate {
            MessageBox.Show(this,
                "1. 点“统一身份认证”，核对 HTTPS 域名 ids6.usst.edu.cn 后手动登录。也可以从“教务处首页”点“教务管理系统”。\n\n"+
                "2. 打开自主选课，选好课程类别。右下角打开助手，先做只读检查。\n\n"+
                "3. 按优先顺序添加课程。班号、教师可留空，支持星期、时段和指定节次。\n\n"+
                "4. 核对北京时间和学校规定，再启动。保持窗口打开、网络在线且电脑不休眠。\n\n"+
                "每门最多点一次，最终以学校已选课程为准。关闭软件会结束本次登录环境和任务。",
                "准点选课 · 使用说明",MessageBoxButtons.OK,MessageBoxIcon.Information);
        },false);
        status.Text = "正在初始化独立浏览器…";
        status.Dock = DockStyle.Top;
        status.Height = 36;
        status.TextAlign = ContentAlignment.MiddleLeft;
        status.Padding = new Padding(14,0,0,0);
        status.ForeColor = Color.FromArgb(38,73,111);
        status.BackColor = Color.FromArgb(236,242,251);
        status.AutoEllipsis = true;
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        Controls.Add(status);
        Controls.Add(bar);
        Shown += async delegate { await Initialize(); };
        FormClosing += OnClosingWindow;
#if CHECK || LOGIN_CHECK
        ShowInTaskbar = false;
        Opacity = 0;
#endif
    }

    void Add(string text, Action action, bool primary)
    {
        var b = new Button { Text=text, AutoSize=true, AutoSizeMode=AutoSizeMode.GrowAndShrink,
            Padding=new Padding(10,5,10,5), FlatStyle=FlatStyle.Flat, ForeColor=Color.White,
            BackColor=primary?Color.FromArgb(28,100,204):Color.FromArgb(39,67,103),
            Cursor=Cursors.Hand };
        b.FlatAppearance.BorderSize=0;
        b.Click += delegate { action(); };
        bar.Controls.Add(b);
    }

    void Go(string url) { browser.CoreWebView2.Navigate(url); }
    void Demo() { Go(new Uri(Path.Combine(assets,"demo.html")).AbsoluteUri); }

    async Task Initialize()
    {
        try
        {
            var options = new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled = true };
            var env = await CoreWebView2Environment.CreateAsync(null, data, options);
            if (closing) return;
            await browser.EnsureCoreWebView2Async(env);
            if (closing) return;
            var core=browser.CoreWebView2;
            BrowserPid=(int)core.BrowserProcessId;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            // The SSO page can immediately start another navigation to the same
            // address. Completion of the superseded one must not hide the live origin.
            ulong latestNavigation = 0;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                latestNavigation=e.NavigationId;
            };
            Action showOrigin = delegate {
                Uri address;
                if (Uri.TryCreate(core.Source, UriKind.Absolute, out address))
                    status.Text = address.IsFile ? "本地离线演练    ·    不会提交到学校    |    真实选课请先点上方“统一身份认证”"
                        : "当前站点    "+address.GetLeftPart(UriPartial.Authority)+"    |    请核对域名后再登录    ·    关闭窗口即结束本次会话";
            };
            core.SourceChanged += delegate { showOrigin(); };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                if (e.NavigationId!=latestNavigation) return;
                if (e.IsSuccess) showOrigin();
                else if (e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                    status.Text="页面加载失败（"+e.WebErrorStatus+"）。请检查校园网络或 VPN 后刷新。";
            };
            core.NewWindowRequested += delegate(object sender,CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled=true;
                Uri next;
                if (Uri.TryCreate(e.Uri,UriKind.Absolute,out next) && next.Scheme==Uri.UriSchemeHttps)
                    BeginInvoke((Action)(()=>Go(next.AbsoluteUri)));
            };
            var ext=await core.Profile.AddBrowserExtensionAsync(assets);
            if (!ext.IsEnabled) throw new InvalidOperationException("无法启用选课助手。");
            bar.Enabled=true;
#if LOGIN_CHECK
            Demo();
            await Task.Delay(1400);
            var diagnostic=new System.Text.StringBuilder();
            core.NavigationStarting += delegate(object s,CoreWebView2NavigationStartingEventArgs e) {
                diagnostic.AppendLine("start "+e.NavigationId+" "+new Uri(e.Uri).GetLeftPart(UriPartial.Path));
            };
            core.NavigationCompleted += delegate(object s,CoreWebView2NavigationCompletedEventArgs e) {
                diagnostic.AppendLine("finish "+e.NavigationId+" "+e.HttpStatusCode+" "+e.WebErrorStatus);
            };
            ((Button)bar.Controls[0]).PerformClick();
            string outcome="No response";
            for (int i=0; i<100; ++i) {
                await Task.Delay(200);
                Uri current;
                if (!Uri.TryCreate(core.Source,UriKind.Absolute,out current)) continue;
                outcome=current.GetLeftPart(UriPartial.Path);
                if (outcome=="https://ids6.usst.edu.cn/authserver/login" &&
                    core.DocumentTitle.Contains("统一身份认证")) break;
                if (i>12 && outcome.EndsWith("/xtgl/login_slogin.html")) break;
            }
            await Task.Delay(2700);
            if (outcome!="https://ids6.usst.edu.cn/authserver/login" || !core.DocumentTitle.Contains("统一身份认证") ||
                !status.Text.Contains("https://ids6.usst.edu.cn"))
                throw new Exception("最终路径 "+outcome+" / "+status.Text+" / "+diagnostic);
            File.WriteAllText(Path.Combine(assets,"..","check.log"),"PASS · WebView2 · "+outcome+" · 统一身份认证\n"+diagnostic);
            Close();
#elif CHECK
            core.SetVirtualHostNameToFolderMapping("course-sandbox.test",assets,CoreWebView2HostResourceAccessKind.DenyCors);
            Demo();
            await WaitForText("document.querySelector('#keyword') && document.querySelector('#count') ? 'demo' : ''","demo",10);
            Go("https://course-sandbox.test/test.html");
            await WaitForText("document.querySelector('#records')?.textContent || ''","12101010-01",32);
            var counter=await core.ExecuteScriptAsync("document.querySelector('#count').textContent");
            var reload=await core.ExecuteScriptAsync("performance.getEntriesByType('navigation')[0].type");
            var loaded=await core.ExecuteScriptAsync("document.querySelector('[data-code=\"32000120\"] [data-loaded=after-expand]')?.parentElement.cells[0].innerText");
            if (!counter.Contains("查询 6 次 · 选课 4 次") || !reload.Contains("reload") || !loaded.Contains("32000120-01"))
                throw new Exception(counter+" / "+reload+" / "+loaded);
            File.WriteAllText(Path.Combine(assets,"..","check.log"),"PASS · WebView2 · "+counter+" · "+reload+" · 展开后加载教师 "+loaded);
            Close();
#else
            Demo();
#endif
        }
        catch (Exception ex)
        {
            if (closing) return;
            status.Text="启动失败，请确认已完整解压，并安装 Microsoft Edge WebView2 运行时。";
#if CHECK || LOGIN_CHECK
            File.WriteAllText(Path.Combine(assets,"..","check.log"),"FAILED "+ex);
            Environment.ExitCode=1;
#else
            MessageBox.Show(this,status.Text+"\n\n"+ex.Message,"准点选课",MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
            closing=true;
            Close();
        }
    }

#if CHECK
    async Task WaitForText(string js, string target, int seconds) {
        string current="";
        for (int i=0;i<seconds*5;i++) {
            await Task.Delay(200);
            current=await browser.CoreWebView2.ExecuteScriptAsync(js);
            if (current.Contains(target)) return;
        }
        throw new Exception("Timeout "+target+" / "+current+" / "+await browser.CoreWebView2.ExecuteScriptAsync("document.body.innerText.slice(-650)"));
    }
#endif

    void OnClosingWindow(object sender, FormClosingEventArgs e)
    {
#if !CHECK && !LOGIN_CHECK
        if (!closing && e.CloseReason==CloseReason.UserClosing && browser.CoreWebView2!=null &&
            !browser.CoreWebView2.Source.StartsWith("file:",StringComparison.OrdinalIgnoreCase) &&
            MessageBox.Show(this,"关闭后将停止本窗口中的选课任务并结束本次登录。确定退出？","准点选课",
            MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) {
            e.Cancel=true;
            return;
        }
#endif
        closing=true;
        browser.Dispose();
    }
}
