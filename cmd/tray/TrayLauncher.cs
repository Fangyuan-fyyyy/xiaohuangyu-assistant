using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace XiaoHuangYuFreeTray
{
    static class Program
    {
        private const string BaseUrl = "http://127.0.0.1:59288";
        private const string RunRegKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunAppName = "XiaoHuangYuFree";
        private static Process _serverProc;
        private static NotifyIcon _trayIcon;
        private static string _baseDir;
        private static volatile bool _exiting;

        private const string AutoStartArg = "--autostart";

        [STAThread]
        static void Main(string[] args)
        {
            bool silentAutoStart = false;
            if (args != null)
            {
                foreach (string a in args)
                {
                    if (string.Equals(a, AutoStartArg, StringComparison.OrdinalIgnoreCase))
                    {
                        silentAutoStart = true;
                        break;
                    }
                }
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "XiaoHuangYuFreeTray_59288", out createdNew))
            {
                if (!createdNew)
                {
                    if (!silentAutoStart) OpenBrowser(BaseUrl);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                _baseDir = AppDomain.CurrentDomain.BaseDirectory;
                Directory.CreateDirectory(Path.Combine(_baseDir, "data"));

                string exePath = Path.Combine(_baseDir, "xiaohuangyu.exe");
                if (!File.Exists(exePath))
                {
                    MessageBox.Show("未找到 xiaohuangyu.exe，请先将压缩包完整解压到同一文件夹后再运行。", "小皇鱼助手", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                bool alreadyListening = IsHealthy();
                if (!alreadyListening)
                {
                    StartServer();
                }

                var autoStartItem = new ToolStripMenuItem("开机自动启动") { Checked = IsAutoStartEnabled(), CheckOnClick = true };
                autoStartItem.Click += (s, e) =>
                {
                    SetAutoStart(autoStartItem.Checked);
                    ShowTip(autoStartItem.Checked ? "已开启开机自动启动" : "已取消开机自动启动");
                };

                var menu = new ContextMenuStrip();
                menu.Items.Add("打开小皇鱼工作台", null, (s, e) => OpenBrowser(BaseUrl));
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(autoStartItem);
                menu.Items.Add("重启后台服务", null, (s, e) => { StopServer(); StartServer(); ShowTip("小皇鱼助手后台服务已重启"); });
                menu.Items.Add("退出小皇鱼助手", null, (s, e) => ExitApp());

                _trayIcon = new NotifyIcon();
                _trayIcon.Icon = LoadOwnIcon();
                _trayIcon.Text = "小皇鱼助手 · 后台静默托管中";
                _trayIcon.ContextMenuStrip = menu;
                _trayIcon.Visible = true;
                _trayIcon.DoubleClick += (s, e) => OpenBrowser(BaseUrl);

                ThreadPool.QueueUserWorkItem(_ =>
                {
                    WaitUntilReady();
                    if (!silentAutoStart)
                    {
                        OpenBrowser(BaseUrl);
                    }
                    ShowTip(silentAutoStart
                        ? "小皇鱼助手已随开机静默启动托管，双击托盘图标可打开工作台。"
                        : alreadyListening
                            ? "检测到小皇鱼后台已在运行，已为您直接打开工作台。"
                            : "小皇鱼助手已在右下角静默运行，双击图标可随时打开工作台。");
                });

                Application.ApplicationExit += (s, e) => { _exiting = true; StopServer(); };
                Application.Run();
            }
        }

        private static Icon LoadOwnIcon()
        {
            try
            {
                Icon ico = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (ico != null) return ico;
            }
            catch { }
            return SystemIcons.Application;
        }

        private static bool IsAutoStartEnabled()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunRegKey, false))
                {
                    return key != null && key.GetValue(RunAppName) != null;
                }
            }
            catch { return false; }
        }

        private static void SetAutoStart(bool enable)
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunRegKey, true))
                {
                    if (key == null) return;
                    if (enable)
                        key.SetValue(RunAppName, "\"" + Application.ExecutablePath + "\" " + AutoStartArg);
                    else
                        key.DeleteValue(RunAppName, false);
                }
            }
            catch { }
        }

        private static void StartServer()
        {
            try
            {
                string exePath = Path.Combine(_baseDir, "xiaohuangyu.exe");
                var psi = new ProcessStartInfo
                {
                    FileName = exePath,
                    Arguments = "-addr 127.0.0.1:59288 -db \"data\\xiaohuangyu.db\" -data-key-file \"data\\data-key\" -ensure-admin -admin-password XhyLocal#2026Auto -no-browser",
                    WorkingDirectory = _baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                psi.EnvironmentVariables["XHY_SUPERVISED_BAT"] = "1";
                var proc = Process.Start(psi);
                if (proc != null)
                {
                    proc.EnableRaisingEvents = true;
                    proc.Exited += (s, e) =>
                    {
                        if (!_exiting)
                        {
                            int exitCode = 0;
                            try { exitCode = proc.ExitCode; } catch { }
                            if (exitCode == 42)
                            {
                                Thread.Sleep(250);
                                if (!_exiting)
                                {
                                    StartServer();
                                    WaitUntilReady();
                                    ShowTip("已完成一键自动热更新，新版本正在后台继续托管。");
                                }
                                return;
                            }
                            Thread.Sleep(3000);
                            if (!_exiting && !IsHealthy()) StartServer();
                        }
                    };
                }
                _serverProc = proc;
            }
            catch (Exception ex)
            {
                MessageBox.Show("启动后台服务失败：" + ex.Message, "小皇鱼助手", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void StopServer()
        {
            try
            {
                if (_serverProc != null && !_serverProc.HasExited)
                {
                    _serverProc.Kill();
                    _serverProc.WaitForExit(3000);
                }
            }
            catch { }

            // 兼容用户先点过 .bat 再点托盘的场景：仅精准收束当前同一目录下的 xiaohuangyu.exe，绝不触碰其他目录进程
            try
            {
                string targetExe = Path.GetFullPath(Path.Combine(_baseDir, "xiaohuangyu.exe"));
                foreach (var p in Process.GetProcessesByName("xiaohuangyu"))
                {
                    try
                    {
                        if (!p.HasExited && string.Equals(Path.GetFullPath(p.MainModule.FileName), targetExe, StringComparison.OrdinalIgnoreCase))
                        {
                            p.Kill();
                            p.WaitForExit(2000);
                        }
                    }
                    catch { }
                    finally { p.Dispose(); }
                }
            }
            catch { }
        }

        private static bool IsHealthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/health");
                req.Proxy = null;
                req.Timeout = 700;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return (int)resp.StatusCode == 200;
                }
            }
            catch { return false; }
        }

        private static void WaitUntilReady()
        {
            for (int i = 0; i < 30; i++)
            {
                if (IsHealthy()) return;
                Thread.Sleep(250);
            }
        }

        private static void OpenBrowser(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        private static void ShowTip(string text)
        {
            try
            {
                if (_trayIcon != null)
                {
                    _trayIcon.ShowBalloonTip(3000, "小皇鱼助手", text, ToolTipIcon.Info);
                }
            }
            catch { }
        }

        private static void ExitApp()
        {
            _exiting = true;
            StopServer();
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }
            Application.Exit();
        }
    }
}
