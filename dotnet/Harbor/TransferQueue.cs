using System.Collections.ObjectModel;
using System.Diagnostics;
using System.IO;
using System.Windows.Threading;

namespace Harbor;

public sealed class TransferJob : Observable
{
    public string Id { get; } = Guid.NewGuid().ToString("N");
    public required FileEntry Entry { get; init; }
    public required string Destination { get; init; }
    public bool Upload { get; init; }
    public bool Overwrite { get; init; }
    public string Name => Entry.Name;
    public string Direction => Upload ? "上传 ↑" : "下载 ↓";
    private string status = "等待中";
    public string Status { get => status; set { Set(ref status, value); Changed(nameof(Active)); Changed(nameof(Progress)); } }
    public bool Active => Status is "等待中" or "传输中";
    private long total, transferred;
    public long Total { get => total; set { Set(ref total, value); Changed(nameof(Progress)); Changed(nameof(Details)); } }
    public long Transferred { get => transferred; set { Set(ref transferred, value); Changed(nameof(Progress)); Changed(nameof(Details)); } }
    public double Progress => Status == "已完成" ? 100 : Total == 0 ? 0 : Math.Min(100, 100d * Transferred / Total);
    private string message = "";
    public string Message { get => message; set => Set(ref message, value); }
    public string Details => $"{Format.Bytes(Transferred)} / {Format.Bytes(Total)}";
    public CancellationTokenSource Cancellation { get; } = new();
}
public sealed class TransferQueue
{
    private readonly Func<IRemoteClient?> getRemote;
    private readonly SemaphoreSlim remoteGate;
    private readonly Dispatcher dispatcher;
    private readonly Action<string> log;
    private bool running;
    public ObservableCollection<TransferJob> Jobs { get; } = [];
    public event Action? Finished;
    public bool Active => Jobs.Any(j => j.Active);
    public TransferQueue(Func<IRemoteClient?> getRemote, SemaphoreSlim gate, Dispatcher dispatcher, Action<string> log) { this.getRemote = getRemote; remoteGate = gate; this.dispatcher = dispatcher; this.log = log; }
    public void Enqueue(IEnumerable<FileEntry> entries, string destination, bool upload, bool overwrite)
    {
        if (getRemote() == null) throw new InvalidOperationException("请先连接服务器");
        foreach (var entry in entries) { if (Jobs.Count(j => j.Active) >= 500) throw new InvalidOperationException("队列最多 500 个任务"); Jobs.Add(new() { Entry = entry, Destination = destination, Upload = upload, Overwrite = overwrite }); }
        _ = Process();
    }
    public void Cancel(TransferJob? job = null) { foreach (var item in Jobs.Where(j => j.Active && (job == null || j == job))) { item.Cancellation.Cancel(); if (item.Status == "等待中") item.Status = "已取消"; } }
    public void Clear() { foreach (var item in Jobs.Where(j => !j.Active).ToArray()) Jobs.Remove(item); }
    private async Task Process()
    {
        if (running) return; running = true;
        try
        {
            TransferJob? job;
            while ((job = Jobs.FirstOrDefault(j => j.Status == "等待中")) != null)
            {
                job.Status = "传输中";
                try
                {
                    await remoteGate.WaitAsync(job.Cancellation.Token);
                    try { var remote = getRemote() ?? throw new IOException("连接已断开"); await Task.Run(() => Transfer(job, remote)); }
                    finally { remoteGate.Release(); }
                    job.Status = "已完成"; log($"{job.Direction}完成：{job.Name}");
                }
                catch (Exception e) { job.Status = job.Cancellation.IsCancellationRequested ? "已取消" : "失败"; job.Message = e.Message; log($"{job.Name}：{job.Status} {e.Message}"); }
                Finished?.Invoke();
            }
        }
        finally { running = false; }
    }
    private void Transfer(TransferJob job, IRemoteClient remote)
    {
        var token = job.Cancellation.Token; var files = new List<(FileEntry Entry, string Target)>(); long total = 0; int skipped = 0;
        void Walk(FileEntry entry, string target, int depth)
        {
            token.ThrowIfCancellationRequested(); if (depth > 64 || files.Count >= 50000) throw new IOException("目录过深或文件超过 50,000 个");
            if (entry.IsLink) { skipped++; return; }
            files.Add((entry, target));
            if (!entry.IsDirectory) { total += entry.Size; return; }
            var children = job.Upload ? LocalFiles.List(entry.FullPath) : remote.List(entry.FullPath);
            foreach (var child in children) { RemotePath.ValidateName(child.Name, !job.Upload); Walk(child, job.Upload ? RemotePath.Join(target, child.Name) : Path.Combine(target, child.Name), depth + 1); }
        }
        RemotePath.ValidateName(job.Name, !job.Upload);
        Walk(job.Entry, job.Upload ? RemotePath.Join(job.Destination, job.Name) : Path.Combine(job.Destination, job.Name), 0);
        dispatcher.Invoke(() => job.Total = total);
        long completed = 0; var watch = Stopwatch.StartNew(); long last = 0;
        foreach (var (entry, target) in files)
        {
            token.ThrowIfCancellationRequested();
            if (entry.IsDirectory)
            {
                if (job.Upload) remote.CreateDirectory(target);
                else { LocalFiles.RejectLinks(target); Directory.CreateDirectory(target); }
                continue;
            }
            if (!job.Upload) LocalFiles.RejectLinks(Path.GetDirectoryName(target)!);
            var exists = job.Upload ? remote.Exists(target) : Path.Exists(target);
            if (exists && !job.Overwrite) { skipped++; completed += entry.Size; continue; }
            var temporary = target + $".harbor-{job.Id}.part";
            try
            {
                remote.Copy(job.Upload, job.Upload ? entry.FullPath : temporary, job.Upload ? temporary : entry.FullPath, bytes =>
                {
                    if (watch.ElapsedMilliseconds - last < 100) return; last = watch.ElapsedMilliseconds;
                    var current = completed + bytes;
                    dispatcher.Invoke(() => { job.Transferred = current; job.Message = Format.Bytes(current / Math.Max(watch.Elapsed.TotalSeconds, .1)) + "/s"; });
                }, token);
                token.ThrowIfCancellationRequested();
                if (job.Upload)
                {
                    if (!job.Overwrite && remote.Exists(target)) { remote.Delete(temporary, false); skipped++; }
                    else remote.Rename(temporary, target, job.Overwrite);
                }
                else File.Move(temporary, target, job.Overwrite);
                completed += entry.Size; dispatcher.Invoke(() => job.Transferred = completed);
            }
            catch
            {
                try { if (job.Upload && remote.Connected) remote.Delete(temporary, false); else if (!job.Upload) File.Delete(temporary); } catch { }
                throw;
            }
        }
        dispatcher.Invoke(() => { job.Transferred = total; job.Message = skipped > 0 ? $"跳过 {skipped} 项（已有文件或符号链接）" : "传输完成"; });
    }
}
public static class LocalFiles
{
    public static List<FileEntry> List(string path) => new DirectoryInfo(path).EnumerateFileSystemInfos().Select(info =>
    {
        var link = info.Attributes.HasFlag(FileAttributes.ReparsePoint);
        return new FileEntry { Name = info.Name, FullPath = info.FullName, IsDirectory = info.Attributes.HasFlag(FileAttributes.Directory), IsLink = link, IsHidden = info.Attributes.HasFlag(FileAttributes.Hidden) || info.Attributes.HasFlag(FileAttributes.System), Size = info is FileInfo file ? file.Length : 0, Modified = info.LastWriteTime };
    }).ToList();
    public static void RejectLinks(string path)
    {
        for (var current = new DirectoryInfo(path); current != null; current = current.Parent)
            if (current.Exists && current.Attributes.HasFlag(FileAttributes.ReparsePoint)) throw new IOException("目标包含符号链接或目录联接，已停止以避免写入其他位置");
    }
}
