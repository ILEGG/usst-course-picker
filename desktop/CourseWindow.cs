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
    bool requestSavedLogin, canRenew, attempted;
    int credentialEpoch;
    ulong latestNavigation;
    DateTime lastAutomatic=DateTime.MinValue;
    Button settings;
    public int BrowserPid;

    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    // Only the official SSO flow may return to course selection. Consume the
    // redirect before navigating so a rejected session cannot create a loop.
    sealed class LoginFlow
    {
        bool fromCourses, authenticating;
        public bool FromCourses { get { return fromCourses; } }
        static bool At(string url,string endpoint)
        {
            Uri u;
            return Uri.TryCreate(url,UriKind.Absolute,out u) &&
                u.UserInfo.Length==0 && u.GetLeftPart(UriPartial.Path)==endpoint;
        }
        public void Starting(string url,bool user)
        {
            if (At(url,SingleSignOn)) { authenticating=true; fromCourses=false; }
            else if (url.StartsWith("file:",StringComparison.OrdinalIgnoreCase) ||
                     url.IndexOf("logout",StringComparison.OrdinalIgnoreCase)>=0 ||
                     url.IndexOf("sloginout",StringComparison.OrdinalIgnoreCase)>=0) {
                authenticating=fromCourses=false;
            }
            else if (user) fromCourses=false;
        }
        public string Completed(string url,int statusCode)
        {
            bool courses=At(url,SelectUrl.Split('?')[0]);
            bool login=At(url,School+"xtgl/login_slogin.html");
            if (fromCourses && (login || (courses && statusCode==401))) {
                fromCourses=false;
                authenticating=true;
                return SingleSignOn;
            }
            bool ok=statusCode>=200 && statusCode<300;
            if (fromCourses && At(url,"https://ids6.usst.edu.cn/authserver/login"))
                authenticating=true;
            fromCourses=courses && ok;
            if (courses || login) authenticating=false;
            if (authenticating && ok && (At(url,School+"xtgl/index_initMenu.html") ||
                                         At(url,School+"xtgl/index_initIndex.html"))) {
                authenticating=false;
                return SelectUrl;
            }
            return null;
        }
    }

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
        Add("统一身份认证", delegate {
            canRenew=attempted=false;
            requestSavedLogin=SavedLogin.Enabled;
            Go(SingleSignOn);
        }, true);
        Add("打开自主选课", delegate { Go(SelectUrl); }, true);
        settings=Add("自动登录设置", delegate {
            credentialEpoch++;
            canRenew=requestSavedLogin=attempted=false;
            if (SavedLogin.Configure(this))
                status.Text=SavedLogin.Enabled ? "已保存。请点“统一身份认证”使用此账号。":"已清除凭据，当前网页不会自动退出。";
            settings.Text=SavedLogin.Enabled ? "自动登录 · 已保存" : "自动登录设置";
        }, false);
        if (SavedLogin.Enabled) settings.Text="自动登录 · 已保存";
        Add("教务处首页", delegate { Go("https://jwc.usst.edu.cn/"); }, false);
        Add("离线演练", delegate { Demo(); }, false);
        Add("返回", delegate { if (browser.CanGoBack) browser.GoBack(); }, false);
        Add("刷新", delegate { browser.Reload(); }, false);
        Add("操作说明", delegate {
            MessageBox.Show(this,
                "1. 点“统一身份认证”，核对 HTTPS 域名 ids6.usst.edu.cn。个人电脑可先在“自动登录设置”保存账号。验证码仍需本人处理。\n\n"+
                "2. 识别到认证后的教务首页时会自动打开自主选课。若未跳转，可点“打开自主选课”。\n\n"+
                "3. 按优先顺序添加课程。班号、教师可留空，支持星期、时段和指定节次。\n\n"+
                "4. 核对北京时间和学校规定，再启动。保持窗口打开、网络在线且电脑不休眠。\n\n"+
                "检测到登录过期会停止任务。重新认证后核对账号和已选课程，再手动启动。关闭窗口会结束会话。",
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

    Button Add(string text, Action action, bool primary)
    {
        var b = new Button { Text=text, AutoSize=true, AutoSizeMode=AutoSizeMode.GrowAndShrink,
            Padding=new Padding(10,5,10,5), FlatStyle=FlatStyle.Flat, ForeColor=Color.White,
            BackColor=primary?Color.FromArgb(28,100,204):Color.FromArgb(39,67,103),
            Cursor=Cursors.Hand };
        b.FlatAppearance.BorderSize=0;
        b.Click += delegate {
            if (text!="自动登录设置") { credentialEpoch++; requestSavedLogin=false; }
            if (text=="离线演练" || text=="教务处首页" || text=="返回")
                canRenew=attempted=false;
            action();
        };
        bar.Controls.Add(b);
        return b;
    }

    bool SameLogin(ulong nav,int epoch) {
        return !closing && latestNavigation==nav && credentialEpoch==epoch &&
            SavedLogin.Allowed(browser.CoreWebView2.Source);
    }
    async Task TryLogin(ulong nav,int epoch)
    {
#if CHECK || LOGIN_CHECK
        await Task.Delay(1); // Tests never decrypt a user's saved login.
#else
        try {
            await Task.Delay(850);
            if (!requestSavedLogin || !SameLogin(nav,epoch)) return;
            requestSavedLogin=false;
            canRenew=attempted=false;
            var core=browser.CoreWebView2;
            status.Text="当前站点    https://ids6.usst.edu.cn    |    如需验证码或页面有提示，请本人完成认证。";
            if (!SavedLogin.Enabled || await core.ExecuteScriptAsync(SavedLogin.Probe())!="\"ready\"" ||
                !SameLogin(nav,epoch)) return;
            if (await core.ExecuteScriptAsync(SavedLogin.Fill(false))!="\"account\"") return;
            await Task.Delay(1400); // Allow school-provided challenges to appear.
            if (!SameLogin(nav,epoch) || !SavedLogin.Enabled) return;
            attempted=true;
            lastAutomatic=DateTime.UtcNow;
            string result=await core.ExecuteScriptAsync(SavedLogin.Fill(true));
            if (SameLogin(nav,epoch)) {
                if (result!="\"attempted\"") attempted=false;
                else status.Text="当前站点    https://ids6.usst.edu.cn    |    已尝试登录一次。若未成功，请手动处理，不会自动重试。";
            }
        } catch {
            attempted=canRenew=requestSavedLogin=false;
            if (!closing) status.Text="自动登录未完成。请手动认证，或在自动登录设置中重新保存。";
        }
#endif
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
            // Observe existing course queries only. Do not request a heartbeat,
            // read response bodies, cookies, credentials or authentication URLs.
            core.WebResourceResponseReceived += async delegate(object sender, CoreWebView2WebResourceResponseReceivedEventArgs e) {
                if (closing || e.Response.StatusCode!=401 ||
                    !core.Source.StartsWith(SelectUrl.Split('?')[0],StringComparison.Ordinal) ||
                    !e.Request.Uri.StartsWith(School+"xsxk/",StringComparison.Ordinal)) return;
                try {
                    await core.ExecuteScriptAsync("if (location.pathname==='/jwglxt/xsxk/zzxkyzb_cxZzxkYzbIndex.html') document.documentElement.dataset.usstLoginExpired='1'");
                } catch (InvalidOperationException) { /* The document already navigated. */ }
                  catch (ExternalException) { /* The browser is closing. */ }
            };
            // The SSO page can immediately start another navigation to the same
            // address. Completion of the superseded one must not hide the live origin.
            var loginFlow=new LoginFlow();
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                latestNavigation=e.NavigationId;
                if (e.Uri.IndexOf("logout",StringComparison.OrdinalIgnoreCase)>=0 ||
                    e.Uri.IndexOf("sloginout",StringComparison.OrdinalIgnoreCase)>=0)
                    requestSavedLogin=attempted=canRenew=false;
                if (canRenew && loginFlow.FromCourses &&
                    (e.Uri==SingleSignOn || (!e.IsUserInitiated && SavedLogin.Allowed(e.Uri)))) {
                    requestSavedLogin=(DateTime.UtcNow-lastAutomatic).TotalSeconds>=60;
                    canRenew=false;
                }
                loginFlow.Starting(e.Uri,e.IsUserInitiated && !e.IsRedirected);
            };
            Action showOrigin = delegate {
                Uri address;
                if (Uri.TryCreate(core.Source, UriKind.Absolute, out address))
                    status.Text = address.IsFile ? "本地离线演练    ·    不会提交到学校    |    真实选课请先点上方“统一身份认证”"
                        : "当前站点    "+address.GetLeftPart(UriPartial.Authority)+"    |    请核对域名后再登录    ·    关闭窗口即结束本次会话";
            };
            core.SourceChanged += delegate { showOrigin(); };
            core.NavigationCompleted += async delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                if (e.NavigationId!=latestNavigation) return;
                if (e.IsSuccess || e.HttpStatusCode==401) {
                    showOrigin();
                    string next=loginFlow.Completed(core.Source,e.HttpStatusCode);
                    if (next!=null) {
                        if(next==SingleSignOn) {
                            requestSavedLogin=canRenew && (DateTime.UtcNow-lastAutomatic).TotalSeconds>=60;
                            canRenew=false;
                        } else {
                            canRenew=(attempted || requestSavedLogin) && SavedLogin.Enabled;
                            attempted=requestSavedLogin=false;
                        }
                        status.Text=next==SingleSignOn ? "登录已失效，正在进入学校统一身份认证…" : "已返回教务首页，正在打开自主选课…";
                        Go(next);
                    }
                    else if (SavedLogin.Allowed(core.Source)) {
                        status.Text="当前站点    https://ids6.usst.edu.cn    |    请按学校要求完成认证，返回后请核对账号及任务。";
                        if (e.HttpStatusCode==200 && requestSavedLogin) await TryLogin(e.NavigationId,credentialEpoch);
                        else if (attempted) attempted=false;
                    }
                }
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
            var formStatus=await core.ExecuteScriptAsync(SavedLogin.Probe());
            File.WriteAllText(Path.Combine(assets,"..","check.log"),"PASS · WebView2 · "+outcome+" · 统一身份认证 · "+formStatus+"\n"+diagnostic);
            Close();
#elif CHECK
            SavedLogin.Check();
            var flow=new LoginFlow();
            string home=School+"xtgl/index_initMenu.html?layout=default";
            string localLogin=School+"xtgl/login_slogin.html";
            if (flow.Completed(SelectUrl,200)!=null || flow.Completed(localLogin,200)!=SingleSignOn ||
                flow.Completed(localLogin,200)!=null) throw new Exception("Unexpected login loop");
            flow.Starting(SingleSignOn,false);
            if (flow.Completed("https://ids6.usst.edu.cn/authserver/login",200)!=null ||
                flow.Completed(home.Replace("jwgl.usst.edu.cn","other.invalid"),200)!=null ||
                flow.Completed(home,403)!=null || flow.Completed(home,200)!=SelectUrl ||
                flow.Completed(home,200)!=null || flow.Completed(SelectUrl,401)!=null)
                throw new Exception("Incorrect SSO return");
            flow.Completed(SelectUrl,200);
            flow.Starting(School+"logout",true);
            if (flow.Completed(localLogin,200)!=null) throw new Exception("Logout interrupted");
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
            MessageBox.Show(this,"关闭会停止任务并结束窗口会话。已保存的自动登录凭据会保留。确定退出？","准点选课",
            MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) {
            e.Cancel=true;
            return;
        }
#endif
        closing=true;
        browser.Dispose();
    }
}
