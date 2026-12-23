using System.IO;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Harbor;

internal static class Program
{
    private static int count;
    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            var root = args[0]; var app = new App(); app.InitializeComponent(); app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
            Test("WPF 主窗口、14px 正文、版本与渲染", () =>
            {
                Environment.SetEnvironmentVariable("HARBOR_DATA_DIR", Path.Combine(root, "ui-profile"));
                var window = new MainWindow(); window.Show(); PumpUntil(() => ((FilePane)window.FindName("LocalPane")).CurrentPath.Length > 0);
                Check(window.Title.Contains($"v{App.Version}"), "窗口标题版本"); Check(window.FontSize >= 14, "正文字号");
                var jobs = (DataGrid)window.FindName("JobsGrid");
                var template = jobs.Columns.OfType<DataGridTemplateColumn>().Single().CellTemplate;
                var cell = (StackPanel)template.LoadContent();
                var job = new TransferJob { Entry = new FileEntry(), Destination = "/", Total = 200 };
                cell.DataContext = job;
                var progress = cell.Children.OfType<ProgressBar>().Single();
                var binding = progress.GetBindingExpression(ProgressBar.ValueProperty);
                Check(binding?.ParentBinding.Mode == System.Windows.Data.BindingMode.OneWay, "队列进度条单向读取任务进度");
                job.Transferred = 100;
                PumpUntil(() => progress.Value == 50);
                job.Status = "已完成";
                PumpUntil(() => progress.Value == 100);
                window.UpdateLayout();
                var bitmap = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight, 96, 96, PixelFormats.Pbgra32); bitmap.Render(window);
                Directory.CreateDirectory("test-results"); using var file = File.Create("test-results/wpf-workspace.png"); var encoder = new PngBitmapEncoder(); encoder.Frames.Add(BitmapFrame.Create(bitmap)); encoder.Save(file);
                window.Hide();
            });
            Test("旧配置导入、凭据加密、收藏隔离与持久化", () =>
            {
                var dir = Path.Combine(root, "settings"); Directory.CreateDirectory(dir);
                var legacy = "{\"sites\":[{\"id\":\"old\",\"name\":\"旧服务器\",\"host\":\"example.test\",\"protocol\":\"sftp\",\"port\":22,\"username\":\"root\",\"secret\":\"unsupported\"}],\"hosts\":{\"example.test:22\":\"SHA256:old\"},\"bookmarks\":[{\"id\":\"bookmark\",\"name\":\"应用\",\"path\":\"/opt/app\",\"scope\":\"[\\\"sftp\\\",\\\"example.test\\\",22,\\\"root\\\"]\"}]}";
                File.WriteAllText(Path.Combine(dir, "settings.json"), legacy);
                var store = new SettingsStore(dir); store.Load(); var site = store.Data.Sites[0];
                Check(store.Bookmarks(site).Count == 1, "旧收藏作用域"); Check(File.ReadAllText(Path.Combine(dir, "settings.json")) == legacy, "旧文件保持不变");
                Check(site.Secret == null && store.MigrationMessage.Contains("重新输入"), "不兼容旧密码提示");
                site.Password = "SECRET-TEST"; site.RememberPassword = true; store.SaveSite(site);
                Check(!File.ReadAllText(store.FilePath).Contains("SECRET-TEST"), "无明文密码"); Check(store.Hydrate(store.Data.Sites[0]).Password == "SECRET-TEST", "DPAPI 解密");
                store.SaveBookmark(site, "部署", "/srv/app"); store.SaveBookmark(site, "部署新名", "/srv/app/"); Check(store.Bookmarks(site).Count == 2, "重复不新增");
                var another = site.Copy(); another.Username = "deploy"; Check(store.Bookmarks(another).Count == 0, "不同账号隔离");
                var reopened = new SettingsStore(dir); reopened.Load(); Check(reopened.Bookmarks(site).Count == 2, "重启持久化");
                Check(reopened.Data.Hosts["example.test:22"] == "SHA256:old", "主机指纹保留");
            });
            Test("路径校验及 Windows 保留文件名", () =>
            {
                Check(RemotePath.Normalize("/opt//a/../app/") == "/opt/app", "标准路径"); Check(RemotePath.Parent("/opt") == "/", "上一级");
                foreach (var name in new[] { "..", "a/b", "a\\b", "CON", "nul.txt", "a.", "a:b" }) Throws(() => RemotePath.ValidateName(name, true));
                Throws(() => RemotePath.Normalize("relative"));
            });
            foreach (var (protocol, port) in new[] { ("sftp", int.Parse(args[1])), ("ftp", int.Parse(args[2])), ("ftps", int.Parse(args[3])) })
            {
                Test($"真实 {protocol.ToUpperInvariant()} 目录、中文路径、二进制往返、重命名与删除", () =>
                {
                    using var remote = protocol == "ftps" ? new RemoteClient(X509Certificate2.CreateFromPem(File.ReadAllText(Path.Combine(root, "cert.pem")))) : new RemoteClient(); bool seen = false;
                    var site = new Site { Host = "127.0.0.1", Port = port, Protocol = protocol, Username = "tester", Password = "test-password" };
                    remote.Connect(site, fingerprint => { seen = fingerprint.StartsWith("SHA256:"); return true; }); Check(protocol != "sftp" || seen, "主机指纹");
                    remote.CreateDirectory("/资料/empty"); var bytes = RandomNumberGenerator.GetBytes(300001); var input = Path.Combine(root, protocol + ".bin"); File.WriteAllBytes(input, bytes);
                    remote.Copy(true, input, "/资料/file.bin", _ => { }, CancellationToken.None);
                    Check(remote.List("/资料").Any(f => f.Name == "file.bin" && f.Size == bytes.Length), "列表大小");
                    remote.Rename("/资料/file.bin", "/资料/报告.bin"); var output = Path.Combine(root, protocol + "-download.bin");
                    remote.Copy(false, output, "/资料/报告.bin", _ => { }, CancellationToken.None); Check(File.ReadAllBytes(output).SequenceEqual(bytes), "文件字节一致");
                    remote.Delete("/资料", true); Check(!remote.Exists("/资料"), "递归删除");
                });
            }
            Test("SFTP 拒绝不信任的主机", () => { using var remote = new RemoteClient(); Throws(() => remote.Connect(new Site { Host = "127.0.0.1", Port = int.Parse(args[1]), Username = "tester", Password = "test-password" }, _ => false)); });
            Test("WPF 连接、文件列表、筛选、目录跳转、收藏标签、新建目录与重命名", () =>
            {
                var site = new Site { Name = "本地验证服务器", Host = "127.0.0.1", Port = int.Parse(args[1]), Username = "tester", Password = "test-password" };
                using (var probe = new RemoteClient())
                {
                    string fingerprint = ""; probe.Connect(site, value => { fingerprint = value; return true; }); probe.CreateDirectory("/应用目录");
                    var config = new SettingsStore(Path.Combine(root, "ui-profile")); config.Load(); config.Trust($"{site.Host}:{site.Port}", fingerprint); config.SaveBookmark(site, "应用部署", "/应用目录");
                }
                var window = new MainWindow(); window.Show(); PumpUntil(() => ((FilePane)window.FindName("LocalPane")).CurrentPath.Length > 0);
                var connected = window.Dispatcher.InvokeAsync(() => window.Connect(site)).Task.Unwrap(); PumpUntil(() => connected.IsCompleted); connected.GetAwaiter().GetResult();
                var pane = (FilePane)window.FindName("RemotePane"); Check(pane.Entries.Any(f => f.Name == "应用目录"), "远程文件列表");
                var search = (System.Windows.Controls.TextBox)pane.FindName("SearchBox"); search.Text = "应用目录"; Check(pane.Files.Items.Count == 1, "搜索筛选"); search.Clear();
                var nav = window.Dispatcher.InvokeAsync(() => window.Load(pane, "/应用目录")).Task.Unwrap(); PumpUntil(() => nav.IsCompleted); Check(pane.CurrentPath == "/应用目录", "打开路径");
                Check(((System.Windows.Controls.ItemsControl)pane.FindName("BookmarkItems")).Items.Count == 1, "收藏标签");
                RunNameDialog(window, "新建子目录", () => window.NewFolder(pane));
                var created = pane.Entries.Single(f => f.Name == "新建子目录" && f.IsDirectory);
                pane.Files.SelectedItem = created;
                RunNameDialog(window, "已重命名目录", () => window.Rename(pane));
                Check(pane.Entries.Any(f => f.FullPath == "/应用目录/已重命名目录" && f.IsDirectory), "远程重命名后刷新列表");
                Check(pane.Entries.All(f => f.Name != created.Name), "远程旧名称已移除");

                var bitmap = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight, 96, 96, PixelFormats.Pbgra32); window.UpdateLayout(); bitmap.Render(window);
                using (var file = File.Create("test-results/wpf-connected.png")) { var encoder = new PngBitmapEncoder(); encoder.Frames.Add(BitmapFrame.Create(bitmap)); encoder.Save(file); }
                window.Width = 1100; window.Height = 740; window.UpdateLayout(); Check(pane.ActualWidth > 300, "最小窗口双栏可见");
                window.Close(); PumpUntil(() => !window.IsVisible);
            });
            Test("FTPS 拒绝未受信任的自签名证书", () => { using var remote = new RemoteClient(); Throws(() => remote.Connect(new Site { Protocol = "ftps", Host = "127.0.0.1", Port = int.Parse(args[3]), Username = "tester", Password = "test-password" }, _ => true)); });
            Test("真实 SFTP 队列：递归、空目录、默认跳过及覆盖", () =>
            {
                using var remote = new RemoteClient(); remote.Connect(new Site { Host = "127.0.0.1", Port = int.Parse(args[1]), Username = "tester", Password = "test-password" }, _ => true);
                var dir = Path.Combine(root, "queue-local"); Directory.CreateDirectory(Path.Combine(dir, "项目", "empty")); File.WriteAllText(Path.Combine(dir, "项目", "报告.txt"), "original");
                var gate = new SemaphoreSlim(1); var queue = new TransferQueue(() => remote, gate, Dispatcher.CurrentDispatcher, text => Console.WriteLine("QUEUE: " + text));
                Console.WriteLine("QUEUE: enqueue recursive upload");
                queue.Enqueue(LocalFiles.List(dir), "/", true, false); PumpUntil(() => !queue.Active); Check(queue.Jobs[0].Status == "已完成", queue.Jobs[0].Message);
                Console.WriteLine("QUEUE: checking directory"); Check(remote.List("/项目").Any(f => f.Name == "empty" && f.IsDirectory), "保留空目录");
                Console.WriteLine("QUEUE: second upload"); File.WriteAllText(Path.Combine(dir, "项目", "报告.txt"), "updated"); queue.Enqueue(LocalFiles.List(dir), "/", true, false); PumpUntil(() => !queue.Active); Check(queue.Jobs.Last().Message.Contains("跳过"), "默认跳过");
                var downloads = Path.Combine(root, "queue-downloads"); Directory.CreateDirectory(downloads);
                Console.WriteLine("QUEUE: download"); queue.Enqueue(remote.List("/" ).Where(f => f.Name == "项目"), downloads, false, false); PumpUntil(() => !queue.Active);
                Check(File.ReadAllText(Path.Combine(downloads, "项目", "报告.txt")) == "original", "原文件保留");
                queue.Enqueue(LocalFiles.List(dir), "/", true, true); PumpUntil(() => !queue.Active); Check(queue.Jobs.Last().Status == "已完成", queue.Jobs.Last().Message);
                queue.Enqueue(remote.List("/").Where(f => f.Name == "项目"), downloads, false, true); PumpUntil(() => !queue.Active); Check(File.ReadAllText(Path.Combine(downloads, "项目", "报告.txt")) == "updated", "覆盖成功");
            });
            Test("队列取消与故障保护，失败不覆盖原文件", () =>
            {
                using var disk = new DiskRemote(Path.Combine(root, "failure-remote"));
                var local = Path.Combine(root, "failure-local"); Directory.CreateDirectory(local); File.WriteAllText(Path.Combine(local, "report.txt"), "new");
                File.WriteAllText(disk.Local("/report.txt"), "original");
                var queue = new TransferQueue(() => disk, new SemaphoreSlim(1), Dispatcher.CurrentDispatcher, _ => { });
                disk.Fail = true; queue.Enqueue(LocalFiles.List(local), "/", true, true); PumpUntil(() => !queue.Active);
                Check(queue.Jobs.Last().Status == "失败", "失败状态"); Check(File.ReadAllText(disk.Local("/report.txt")) == "original", "原文件保留");
                Check(Directory.GetFiles(disk.Root).Length == 1, "临时文件清理");
                disk.Fail = false; disk.Slow = true; queue.Enqueue(LocalFiles.List(local), "/", true, true); queue.Cancel(); PumpUntil(() => !queue.Active);
                Check(queue.Jobs.Last().Status == "已取消", "取消状态"); Check(File.ReadAllText(disk.Local("/report.txt")) == "original", "取消保护原文件");
                queue.Clear(); Check(queue.Jobs.Count == 0, "清理终态任务");
            });
            Console.WriteLine($"PASS: {count} .NET integration checks"); return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e); return 1; }
    }
    private static void Test(string name, Action body) { body(); count++; Console.WriteLine("PASS: " + name); }
    private static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }
    private static void Throws(Action body) { try { body(); } catch { return; } throw new Exception("Expected operation to fail"); }
    private static void RunNameDialog(MainWindow window, string name, Func<Task> action)
    {
        var operation = window.Dispatcher.InvokeAsync(async () =>
        {
            var confirm = window.Dispatcher.InvokeAsync(() =>
            {
                var dialog = Application.Current.Windows.OfType<InputDialog>().Single(w => w.Owner == window);
                try
                {
                    var form = (StackPanel)dialog.Content;
                    form.Children.OfType<TextBox>().Single().Text = name;
                    var footer = form.Children.OfType<StackPanel>().Single();
                    var button = footer.Children.OfType<Button>().Single(b => b.IsDefault);
                    button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                }
                finally
                {
                    if (dialog.IsVisible) dialog.Close();
                }
            }, DispatcherPriority.Background);
            await action();
            await confirm.Task;
        }).Task.Unwrap();
        PumpUntil(() => operation.IsCompleted);
        operation.GetAwaiter().GetResult();
    }
    private static void PumpUntil(Func<bool> done)
    {
        var timeout = DateTime.UtcNow.AddSeconds(25);
        while (!done())
        {
            if (DateTime.UtcNow > timeout) throw new TimeoutException("Dispatcher test timed out");
            var frame = new DispatcherFrame(); var timer = new DispatcherTimer(DispatcherPriority.Send) { Interval = TimeSpan.FromMilliseconds(10) }; timer.Tick += (_, _) => { frame.Continue = false; timer.Stop(); }; timer.Start(); Dispatcher.PushFrame(frame);
        }
    }
    private sealed class DiskRemote : IRemoteClient
    {
        public string Root { get; } public string Home => "/"; public bool Connected => true;
        public bool Fail, Slow;
        public DiskRemote(string root) { Root = root; Directory.CreateDirectory(root); }
        public string Local(string path) => Path.Combine(Root, path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        public void Connect(Site site, Func<string, bool> verifyHost) { }
        public List<FileEntry> List(string path) => LocalFiles.List(Local(path));
        public bool Exists(string path) => Path.Exists(Local(path));
        public void CreateDirectory(string path) => Directory.CreateDirectory(Local(path));
        public void Rename(string from, string to, bool overwrite = false) => File.Move(Local(from), Local(to), overwrite);
        public void Delete(string path, bool directory) { if (directory) Directory.Delete(Local(path), true); else File.Delete(Local(path)); }
        public void Copy(bool upload, string local, string remote, Action<long> progress, CancellationToken token)
        {
            if (Slow) { for (int i = 0; i < 100; i++) { token.ThrowIfCancellationRequested(); Thread.Sleep(5); } }
            token.ThrowIfCancellationRequested();
            if (Fail) { File.WriteAllText(Local(remote), "partial"); throw new IOException("simulated network failure"); }
            File.Copy(upload ? local : Local(remote), upload ? Local(remote) : local); progress(new FileInfo(local).Length);
        }
        public void Dispose() { }
    }
}
