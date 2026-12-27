// 피싱 시뮬레이터 윈도우 앱: 게임 주소를 여는 창 (Microsoft Edge WebView2 사용)
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("피싱 시뮬레이터")]
[assembly: AssemblyProduct("피싱 시뮬레이터")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Program
{
    public const string Url = "https://korean568.github.io/fish/";
    public static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FishingSimulator");

    [STAThread]
    static void Main()
    {
        // 필요한 DLL을 exe 안에 넣어 두고 꺼내 써서 파일 하나로 돌아가게 한다
        AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs e)
        {
            byte[] b = Read(new AssemblyName(e.Name).Name + ".dll");
            return b == null ? null : Assembly.Load(b);
        };
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Run();
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run() { Application.Run(new GameForm()); }

    public static byte[] Read(string name)
    {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (s == null) return null;
            using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
        }
    }

    public static void Open(string url)
    {
        Uri u;
        if (Uri.TryCreate(url, UriKind.Absolute, out u) && u.Scheme == "https")
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { }
    }
}

class GameForm : Form
{
    const string Offline = "<!doctype html><meta charset=utf-8><body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#2585ee;color:#fff;font:22px 'Malgun Gothic',sans-serif;text-align:center\"><div><p style=\"font-size:60px;margin:0\">🎣</p><p>인터넷에 연결할 수 없어요.<br>연결을 확인하고 다시 눌러 주세요.</p><button onclick=\"chrome.webview.postMessage('retry')\" style=\"font:inherit;padding:10px 30px;border:4px solid #1b2440;border-radius:14px;background:#5fce5f;color:#fff;cursor:pointer\">다시 시도</button></div>";
    readonly WebView2 web = new WebView2();
    bool full;
    FormWindowState before;

    public GameForm()
    {
        Text = "피싱 시뮬레이터";
        BackColor = Color.FromArgb(0x25, 0x85, 0xEE);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(1280, 720);
        MinimumSize = new Size(480, 360);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        web.KeyDown += delegate(object s, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11) { e.Handled = true; Full(!full); }
        };
        Load += delegate { Start(); };
    }

    async void Start()
    {
        try
        {
            Directory.CreateDirectory(Program.Folder);
            byte[] dll = Program.Read("WebView2Loader.dll");
            string path = Path.Combine(Program.Folder, "WebView2Loader.dll");
            try { File.WriteAllBytes(path, dll); }
            catch (IOException) { if (!File.Exists(path)) throw; } // 이미 켜진 게임이 쓰는 중이면 그대로 쓴다
            CoreWebView2Environment.SetLoaderDllFolderPath(Program.Folder);
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Folder, "Data")));
        }
        catch (Exception x)
        {
            bool none = x is WebView2RuntimeNotFoundException;
            MessageBox.Show(this, (none ? "이 컴퓨터에 WebView2가 없어서 앱 창을 열 수 없어요." : "앱 창을 열지 못했어요.\n" + x.Message) + "\n\n대신 인터넷 브라우저로 게임을 열게요.", Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
            Program.Open(Program.Url);
            Close();
            return;
        }
        CoreWebView2 c = web.CoreWebView2;
        c.Settings.UserAgent += " FishApp/win-1.0";
        c.Settings.AreDevToolsEnabled = false;
        c.Settings.AreDefaultContextMenusEnabled = false;
        c.Settings.AreBrowserAcceleratorKeysEnabled = false;
        c.Settings.IsStatusBarEnabled = false;
        c.Settings.IsZoomControlEnabled = false;
        c.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
        {
            // 앱 안에서는 게임만 열고, 다른 주소는 브라우저로 보낸다
            if (e.Uri.StartsWith(Program.Url) || e.Uri.StartsWith("data:") || e.Uri == "about:blank") return;
            e.Cancel = true;
            Program.Open(e.Uri);
        };
        c.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Program.Open(e.Uri); };
        c.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) c.NavigateToString(Offline);
        };
        c.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (e.WebMessageAsJson == "\"retry\"") c.Navigate(Program.Url);
        };
        c.ContainsFullScreenElementChanged += delegate { Full(c.ContainsFullScreenElement); };
        c.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e)
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) c.Reload();
        };
        c.Navigate(Program.Url);
        web.Focus();
    }

    void Full(bool on)
    {
        if (on == full) return;
        full = on;
        if (on)
        {
            before = WindowState;
            WindowState = FormWindowState.Normal; // 최대화된 채로 테두리를 없애면 작업 표시줄이 남는다
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = before;
        }
    }
}
