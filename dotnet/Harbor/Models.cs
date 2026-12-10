using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Harbor;

public class Observable : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler? PropertyChanged;
    protected void Set<T>(ref T field, T value, [CallerMemberName] string? name = null) { if (EqualityComparer<T>.Default.Equals(field, value)) return; field = value; Changed(name); }
    protected void Changed([CallerMemberName] string? name = null) => PropertyChanged?.Invoke(this, new(name));
}
public sealed class Site
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Name { get; set; } = "";
    public string Protocol { get; set; } = "sftp";
    public string Host { get; set; } = "";
    public int Port { get; set; } = 22;
    public string Username { get; set; } = "";
    public string KeyPath { get; set; } = "";
    public string RemotePath { get; set; } = "";
    public bool RememberPassword { get; set; }
    public string? Secret { get; set; }
    [JsonIgnore] public string Password { get; set; } = "";
    [JsonIgnore] public string Passphrase { get; set; } = "";
    [JsonIgnore] public bool NeedsPassword { get; set; }
    [JsonIgnore] public string Detail => $"{Protocol.ToUpperInvariant()} · {Host}:{Port}";
    [JsonIgnore] public string Scope => JsonSerializer.Serialize(new object[] { Protocol, Host.ToLowerInvariant(), Port, Username }, SettingsStore.Json);
    public Site Copy() => (Site)MemberwiseClone();
    public void Validate()
    {
        Host = Host.Trim(); Username = Username.Trim(); Name = Name.Trim();
        if (Protocol is not ("sftp" or "ftp" or "ftps")) throw new InvalidOperationException("请选择有效的传输协议");
        if (string.IsNullOrWhiteSpace(Host) || Host.Any(c => char.IsWhiteSpace(c) || c is '/' or '\\' || char.IsControl(c))) throw new InvalidOperationException("请输入有效的主机名或 IP 地址");
        if (string.IsNullOrWhiteSpace(Username)) throw new InvalidOperationException("请输入用户名");
        if (Port is < 1 or > 65535) throw new InvalidOperationException("端口必须介于 1–65535");
        if (Name.Length == 0) Name = Host;
    }
}
public sealed class Bookmark
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Scope { get; set; } = "";
    public string Name { get; set; } = "";
    public string Path { get; set; } = "/";
}
public sealed class FileEntry
{
    public string Name { get; init; } = "";
    public string FullPath { get; init; } = "";
    public bool IsDirectory { get; init; }
    public bool IsLink { get; init; }
    public bool IsHidden { get; init; }
    public long Size { get; init; }
    public DateTime Modified { get; init; }
    public string Icon => IsDirectory ? "\uE8B7" : "\uE8A5";
    public string SizeText => IsDirectory ? "文件夹" : Format.Bytes(Size);
    public string ModifiedText => Modified == default ? "—" : Modified.ToString("yyyy-MM-dd HH:mm");
}
public static class Format
{
    public static string Bytes(double value) { string[] units = ["B", "KB", "MB", "GB", "TB"]; int i = 0; while (value >= 1024 && i < 4) { value /= 1024; i++; } return $"{value:0.#} {units[i]}"; }
}
public static class RemotePath
{
    public static string Normalize(string input)
    {
        if (string.IsNullOrEmpty(input) || !input.StartsWith('/') || input.Any(char.IsControl)) throw new InvalidOperationException("请输入以 / 开头的远程目录");
        var parts = new List<string>(); foreach (var part in input.Split('/', StringSplitOptions.RemoveEmptyEntries)) { if (part == ".") continue; if (part == "..") { if (parts.Count > 0) parts.RemoveAt(parts.Count - 1); } else parts.Add(part); }
        return "/" + string.Join('/', parts);
    }
    public static string Join(string parent, string name) { ValidateName(name); return Normalize(parent.TrimEnd('/') + "/" + name); }
    public static string Parent(string path) { path = Normalize(path); return path == "/" ? "/" : path[..Math.Max(path.LastIndexOf('/'), 1)]; }
    public static void ValidateName(string name, bool windows = false)
    {
        if (string.IsNullOrWhiteSpace(name) || name is "." or ".." || name.Any(c => c is '/' or '\\' || char.IsControl(c))) throw new InvalidOperationException("文件名不能包含路径分隔符或控制字符");
        if (windows && (name.IndexOfAny(System.IO.Path.GetInvalidFileNameChars()) >= 0 || name.EndsWith('.') || name.EndsWith(' ') || System.Text.RegularExpressions.Regex.IsMatch(name, @"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase))) throw new InvalidOperationException("此文件名不受 Windows 支持");
    }
}
