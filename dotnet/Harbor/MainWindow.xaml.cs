using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using Microsoft.VisualBasic.FileIO;
using Microsoft.Win32;

namespace Harbor;
public partial class MainWindow : Window
{
    private readonly SettingsStore store = new();
    private readonly SemaphoreSlim gate = new(1, 1);
    private IRemoteClient? remote;
    private Site? connectedSite;
    private readonly TransferQueue queue;
    private bool connecting, closing;
    private long remoteRequest, localRequest;
    public MainWindow()
    {
        InitializeComponent(); Style = (Style)FindResource(typeof(Window)); Title = $"Harbor v{App.Version} · 文件传输"; BrandVersion.Text = $"v{App.Version} · .NET";
        queue = new(() => remote, gate, Dispatcher, Log); JobsGrid.ItemsSource = queue.Jobs;
        queue.Finished += () => { _ = Load(LocalPane, LocalPane.CurrentPath); if (remote?.Connected == true) _ = Load(RemotePane, RemotePane.CurrentPath); else if (remote != null) Guard(Disconnect); };
        foreach (var pane in new[] { LocalPane, RemotePane })
        {
            pane.Navigate = Load; pane.TransferRequested = p => Guard(() => Transfer(p)); pane.NewFolderRequested = p => Guard(() => NewFolder(p)); pane.RenameRequested = p => Guard(() => Rename(p)); pane.DeleteRequested = p => Guard(() => Delete(p));
            pane.RevealRequested = path => Guard(() => { Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + path + "\"") { UseShellExecute = true }); return Task.CompletedTask; });
            pane.DropRequested = (source, entries) => Guard(() => Transfer(source ?? LocalPane, entries));
        }
        RemotePane.BookmarkRequested = EditBookmark; RemotePane.ManageBookmarksRequested = ManageBookmarks;
        LocalPane.ChooseRequested = () => { var dialog = new OpenFolderDialog { Title = "选择本地目录" }; if (dialog.ShowDialog(this) == true) _ = Load(LocalPane, dialog.FolderName); };
        Loaded += async (_, _) =>
        {
            try { store.Load(); RefreshSites(); if (store.MigrationMessage.Length > 0) Log(store.MigrationMessage); }
            catch (Exception e) { MessageBox.Show(this, "无法读取配置：" + e.Message + "\n请先备份并检查配置文件。", "Harbor", MessageBoxButton.OK, MessageBoxImage.Error); Close(); return; }
            RemotePane.SetConnection(false, "等待连接"); await Load(LocalPane, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
        };
    }
    private void Log(string text)
    {
        if (!Dispatcher.CheckAccess()) { Dispatcher.Invoke(() => Log(text)); return; }
        Logs.Items.Insert(0, $"{DateTime.Now:HH:mm:ss}  {text}"); if (Logs.Items.Count > 500) Logs.Items.RemoveAt(Logs.Items.Count - 1);
        StatusText.Text = text;
    }
    private async void Guard(Func<Task> action) { try { await action(); } catch (Exception e) { Log("错误：" + e.Message); MessageBox.Show(this, e.Message, "Harbor", MessageBoxButton.OK, MessageBoxImage.Warning); } }
    public async Task Load(FilePane pane, string directory)
    {
        if (closing || directory.Length == 0 || pane.IsRemote && remote == null) return;
        var request = pane.IsRemote ? ++remoteRequest : ++localRequest; pane.SetBusy(true);
        try
        {
            string path; List<FileEntry> entries;
            if (pane.IsRemote)
            {
                path = RemotePath.Normalize(directory); var client = remote!;
                await gate.WaitAsync();
                try { if (client != remote) return; entries = await Task.Run(() => client.List(path)); }
                finally { gate.Release(); }
                if (request != remoteRequest || client != remote) return;
            }
            else { path = Path.GetFullPath(directory); entries = await Task.Run(() => LocalFiles.List(path)); if (request != localRequest) return; }
            pane.ShowFiles(path, entries); if (pane.IsRemote) RefreshBookmarks();
        }
        catch (Exception e) { pane.PathBox.Text = pane.CurrentPath; Log("无法打开目录：" + e.Message); if (!closing) MessageBox.Show(this, "无法打开目录：" + directory + "\n" + e.Message, "Harbor", MessageBoxButton.OK, MessageBoxImage.Warning); }
        finally { pane.SetBusy(false); }
    }
    private void RefreshSites() { if (SiteList == null || SiteSearch == null) return; var term = SiteSearch.Text.Trim(); SiteList.ItemsSource = store.Data.Sites.Where(s => (s.Name + " " + s.Host).Contains(term, StringComparison.CurrentCultureIgnoreCase)).ToList(); }
    private void SiteSearchChanged(object sender, TextChangedEventArgs e) => RefreshSites();
    private void NewSite(object sender, RoutedEventArgs e) => ShowSite(null);
    private void EditSite(object sender, RoutedEventArgs e) { if (SiteList.SelectedItem is Site site) ShowSite(site); }
    private void ShowSite(Site? source)
    {
        if (connecting) return;
        var dialog = new SiteDialog(this, source == null ? null : store.Hydrate(source));
        if (dialog.ShowDialog() != true) return;
        Guard(async () => { if (dialog.SaveSite) { store.SaveSite(dialog.Result); RefreshSites(); } if (dialog.ConnectNow) await Connect(dialog.Result); });
    }
    private void DeleteSite(object sender, RoutedEventArgs e)
    {
        if (SiteList.SelectedItem is not Site site || MessageBox.Show(this, $"删除站点“{site.Name}”？仅移除本机连接配置。", "Harbor", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) return;
        try { store.DeleteSite(site.Id); RefreshSites(); } catch (Exception ex) { Log(ex.Message); }
    }
    private void SiteDoubleClick(object sender, System.Windows.Input.MouseButtonEventArgs e) => ConnectSelectedSite(sender, e);
    private void ConnectSelectedSite(object sender, RoutedEventArgs e)
    {
        if (SiteList.SelectedItem is not Site saved || connecting) return;
        var site = store.Hydrate(saved);
        if (site.NeedsPassword || site.Password.Length == 0 && site.KeyPath.Length == 0) ShowSite(saved); else Guard(() => Connect(site));
    }
    internal async Task Connect(Site site)
    {
        if (connecting) return;
        if (queue.Active) throw new InvalidOperationException("请先完成或取消当前传输");
        connecting = true; ConnectButton.IsEnabled = false;
        IRemoteClient? candidate = null;
        try
        {
            await Disconnect(); site.Validate(); ConnectionState.Text = "● 正在连接…"; Log($"正在连接 {site.Protocol.ToUpperInvariant()} · {site.Host}:{site.Port}");
            candidate = new RemoteClient();
            await Task.Run(() => candidate.Connect(site, fingerprint => Dispatcher.Invoke(() =>
            {
                var key = $"{site.Host}:{site.Port}"; store.Data.Hosts.TryGetValue(key, out var previous);
                if (previous == fingerprint) return true;
                var title = previous == null ? "验证服务器身份" : "警告：服务器指纹已变更";
                var text = $"{site.Host}:{site.Port}\n\n{fingerprint}\n\n" + (previous == null ? "首次连接，请向管理员核对指纹。" : "与之前保存的指纹不同，请核实是否重装服务器或连接遭到拦截。") + "\n确认信任此服务器吗？";
                if (MessageBox.Show(this, text, title, MessageBoxButton.YesNo, MessageBoxImage.Warning, MessageBoxResult.No) != MessageBoxResult.Yes) return false;
                store.Trust(key, fingerprint); return true;
            })));
            if (closing) return;
            remote = candidate; candidate = null; connectedSite = site.Copy();
            RemotePane.HomePath = remote.Home; RemotePane.SetConnection(true, site.Host); DisconnectButton.IsEnabled = UploadButton.IsEnabled = DownloadButton.IsEnabled = true;
            ConnectionState.Text = site.Protocol == "ftp" ? "● FTP 已连接（未加密）" : "● 加密连接已建立";
            ConnectionName.Text = site.Name; ConnectionDetail.Text = $"{site.Username}@{site.Host}:{site.Port} · {site.Protocol.ToUpperInvariant()}";
            RefreshBookmarks(); await Load(RemotePane, remote.Home); Log("已连接 " + site.Host);
        }
        finally { candidate?.Dispose(); connecting = false; ConnectButton.IsEnabled = true; if (remote == null) ConnectionState.Text = "● 尚未连接"; }
    }
    private async Task Disconnect()
    {
        queue.Cancel(); await gate.WaitAsync();
        try { remote?.Dispose(); remote = null; connectedSite = null; remoteRequest++; }
        finally { gate.Release(); }
        RemotePane.SetConnection(false, "等待连接"); DisconnectButton.IsEnabled = UploadButton.IsEnabled = DownloadButton.IsEnabled = false; ConnectionState.Text = "● 尚未连接";
        ConnectionName.Text = "连接到你的服务器"; ConnectionDetail.Text = "双击左侧站点，或新建连接开始传输";
    }
    private void DisconnectClick(object sender, RoutedEventArgs e) => Guard(Disconnect);
    private void UploadClick(object sender, RoutedEventArgs e) => Guard(() => Transfer(LocalPane));
    private void DownloadClick(object sender, RoutedEventArgs e) => Guard(() => Transfer(RemotePane));
    private Task Transfer(FilePane source, List<FileEntry>? entries = null)
    {
        if (remote == null) throw new InvalidOperationException("请先连接服务器");
        entries ??= source.Selected; if (entries.Count == 0) throw new InvalidOperationException("请选择要传输的文件或目录");
        var destination = source.IsRemote ? LocalPane.CurrentPath : RemotePane.CurrentPath;
        if (destination.Length == 0) throw new InvalidOperationException("请先打开目标目录");
        var result = MessageBox.Show(this, $"将 {entries.Count} 个项目{(source.IsRemote ? "下载" : "上传")}到：\n{destination}\n\n遇到同名文件：\n“是”= 覆盖，“否”= 跳过，“取消”= 放弃传输。", "确认传输", MessageBoxButton.YesNoCancel, MessageBoxImage.Question, MessageBoxResult.No);
        if (result != MessageBoxResult.Cancel) queue.Enqueue(entries, destination, !source.IsRemote, result == MessageBoxResult.Yes);
        return Task.CompletedTask;
    }
    private async Task RemoteOperation(Action<IRemoteClient> action)
    {
        var client = remote ?? throw new InvalidOperationException("请先连接服务器");
        await gate.WaitAsync(); try { if (client != remote) throw new InvalidOperationException("连接已切换"); await Task.Run(() => action(client)); } finally { gate.Release(); }
    }
    internal async Task NewFolder(FilePane pane)
    {
        var directory = pane.CurrentPath;
        if (directory.Length == 0) throw new InvalidOperationException("请先打开目录");
        var input = new InputDialog(this, "新建目录", "位置：" + directory, "新建文件夹");
        if (input.ShowDialog() != true) return;

        var name = input.Value;
        RemotePath.ValidateName(name, !pane.IsRemote);
        if (pane.IsRemote)
        {
            var target = RemotePath.Join(directory, name);
            await RemoteOperation(r => r.CreateDirectory(target));
        }
        else
        {
            var target = Path.Combine(directory, name);
            if (Path.Exists(target)) throw new IOException("同名项目已存在");
            Directory.CreateDirectory(target);
        }
        await Load(pane, pane.CurrentPath);
        Log("已新建目录：" + name);
    }
    internal async Task Rename(FilePane pane)
    {
        var selected = pane.Selected;
        if (selected.Count != 1) throw new InvalidOperationException("请选择一个文件或目录");
        var entry = selected[0];
        var directory = pane.CurrentPath;
        var input = new InputDialog(this, "重命名", "请输入新的名称", entry.Name);
        if (input.ShowDialog() != true) return;

        var name = input.Value;
        if (name == entry.Name) return;
        RemotePath.ValidateName(name, !pane.IsRemote);
        if (pane.IsRemote)
        {
            var target = RemotePath.Join(directory, name);
            await RemoteOperation(r => r.Rename(entry.FullPath, target));
        }
        else
        {
            var target = Path.Combine(directory, name);
            if (Path.Exists(target)) throw new IOException("同名项目已存在");
            if (entry.IsDirectory) Directory.Move(entry.FullPath, target);
            else File.Move(entry.FullPath, target);
        }
        await Load(pane, pane.CurrentPath);
        Log("已重命名：" + name);
    }
    private async Task Delete(FilePane pane)
    {
        var entries = pane.Selected; if (entries.Count == 0) return;
        if (MessageBox.Show(this, $"删除选中的 {entries.Count} 个项目？\n" + (pane.IsRemote ? "远程删除无法撤销，目录内容也将被删除。" : "本地文件将移入 Windows 回收站。"), "确认删除", MessageBoxButton.YesNo, MessageBoxImage.Warning, MessageBoxResult.No) != MessageBoxResult.Yes) return;
        if (pane.IsRemote) await RemoteOperation(r => { foreach (var entry in entries) r.Delete(entry.FullPath, entry.IsDirectory && !entry.IsLink); });
        else await Task.Run(() => { foreach (var entry in entries) { if (entry.IsDirectory) FileSystem.DeleteDirectory(entry.FullPath, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin); else FileSystem.DeleteFile(entry.FullPath, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin); } });
        await Load(pane, pane.CurrentPath); Log($"已删除 {entries.Count} 个项目");
    }
    private void RefreshBookmarks() { if (connectedSite != null) RemotePane.SetBookmarks(store.Bookmarks(connectedSite)); }
    private void EditBookmark(string path, Bookmark? existing)
    {
        if (connectedSite == null) return; existing ??= store.Bookmarks(connectedSite).FirstOrDefault(b => b.Path == path);
        var input = new InputDialog(this, existing == null ? "收藏远程目录" : "编辑目录收藏", "保存常用位置，下次一键抵达。", existing?.Name ?? (path == "/" ? "根目录" : path.Split('/').Last()), path);
        if (input.ShowDialog() != true) return;
        try { store.SaveBookmark(connectedSite, input.Value, input.DirectoryPath, existing?.Id); RefreshBookmarks(); Log("目录收藏已保存"); }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, "Harbor"); }
    }
    private void ManageBookmarks()
    {
        if (connectedSite == null) return;
        var dialog = new Window { Owner = this, Title = "管理目录收藏", Width = 570, Height = 430, WindowStartupLocation = WindowStartupLocation.CenterOwner };
        var dock = new DockPanel { Margin = new Thickness(20) }; dialog.Content = dock;
        var list = new ListBox { DisplayMemberPath = "Name" }; var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        DockPanel.SetDock(buttons, Dock.Bottom); dock.Children.Add(buttons); dock.Children.Add(list);
        void Refresh() => list.ItemsSource = store.Bookmarks(connectedSite);
        foreach (var text in new[] { "打开", "添加", "编辑", "移除", "完成" })
        {
            var button = new Button { Content = text }; buttons.Children.Add(button);
            button.Click += async (_, _) =>
            {
                if (text == "完成") { dialog.Close(); return; }
                if (text == "添加") { EditBookmark(RemotePane.CurrentPath, null); Refresh(); return; }
                if (list.SelectedItem is not Bookmark bookmark) return;
                if (text == "打开") { dialog.Close(); await Load(RemotePane, bookmark.Path); }
                else if (text == "编辑") { EditBookmark(bookmark.Path, bookmark); Refresh(); }
                else if (text == "移除") { store.DeleteBookmark(connectedSite, bookmark.Id); Refresh(); RefreshBookmarks(); Log("已移除收藏，远程目录不受影响"); }
            };
        }
        list.SelectionChanged += (_, _) => { if (list.SelectedItem is Bookmark bookmark) dialog.Title = "目录收藏 · " + bookmark.Path; };
        Refresh(); dialog.ShowDialog();
    }
    private void CancelAll(object sender, RoutedEventArgs e) => queue.Cancel();
    private void ClearJobs(object sender, RoutedEventArgs e) => queue.Clear();
    private void CancelJob(object sender, RoutedEventArgs e) { if (JobsGrid.SelectedItem is TransferJob job) queue.Cancel(job); }
    private async void WindowClosing(object? sender, CancelEventArgs e)
    {
        if (closing) return;
        if (connecting) { e.Cancel = true; MessageBox.Show(this, "正在连接服务器，请等待连接完成后再退出。", "Harbor"); return; }
        if (queue.Active && MessageBox.Show(this, "有任务尚未完成，取消任务并退出？", "Harbor", MessageBoxButton.YesNo, MessageBoxImage.Question, MessageBoxResult.No) != MessageBoxResult.Yes) { e.Cancel = true; return; }
        e.Cancel = true; closing = true; IsEnabled = false; queue.Cancel(); await Disconnect(); _ = Dispatcher.BeginInvoke(Close);
    }
}
