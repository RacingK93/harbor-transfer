using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace Harbor;

public sealed class AppSettings
{
    public List<Site> Sites { get; set; } = [];
    public Dictionary<string, string> Hosts { get; set; } = [];
    public List<Bookmark> Bookmarks { get; set; } = [];
}
public sealed class SettingsStore
{
    public static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true, WriteIndented = false, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private readonly string directory;
    public string FilePath => Path.Combine(directory, "settings-dotnet.json");
    public AppSettings Data { get; private set; } = new();
    public string MigrationMessage { get; private set; } = "";
    public SettingsStore(string? directory = null) => this.directory = directory ?? Environment.GetEnvironmentVariable("HARBOR_DATA_DIR") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "harbor-transfer");
    public void Load()
    {
        if (File.Exists(FilePath)) { Data = Read(FilePath); return; }
        var legacy = Path.Combine(directory, "settings.json");
        if (!File.Exists(legacy)) return;
        Data = Read(legacy);
        int reset = 0;
        foreach (var site in Data.Sites)
        {
            if (string.IsNullOrEmpty(site.Secret)) continue;
            try
            {
                // Electron on Windows uses DPAPI; unsupported Chromium formats remain in the untouched legacy file.
                var bytes = Convert.FromBase64String(site.Secret);
                var credentials = JsonSerializer.Deserialize<Credentials>(Encoding.UTF8.GetString(ProtectedData.Unprotect(bytes, null, DataProtectionScope.CurrentUser)), Json) ?? new();
                site.Secret = Protect(credentials);
            }
            catch { site.Secret = null; site.RememberPassword = false; reset++; }
        }
        Save();
        MigrationMessage = $"已导入旧版 {Data.Sites.Count} 个站点、{Data.Bookmarks.Count} 个目录收藏。" + (reset > 0 ? $"其中 {reset} 个站点需要重新输入密码。" : "") + "旧版配置已保留。";
    }
    private static AppSettings Read(string file)
    {
        var result = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(file), Json) ?? throw new InvalidDataException("配置文件为空");
        if (result.Sites == null || result.Hosts == null || result.Bookmarks == null) throw new InvalidDataException("配置格式无效");
        return result;
    }
    public Site Hydrate(Site source)
    {
        var site = source.Copy();
        if (!string.IsNullOrEmpty(site.Secret))
        {
            try { var saved = Unprotect(site.Secret); if (site.Password.Length == 0) site.Password = saved.Password; if (site.Passphrase.Length == 0) site.Passphrase = saved.Passphrase; }
            catch { site.NeedsPassword = true; }
        }
        return site;
    }
    public Site SaveSite(Site source)
    {
        source.Validate(); var record = source.Copy();
        record.Secret = record.RememberPassword ? Protect(new() { Password = record.Password, Passphrase = record.Passphrase }) : null;
        record.Password = ""; record.Passphrase = "";
        int index = Data.Sites.FindIndex(s => s.Id == record.Id); if (index >= 0) Data.Sites[index] = record; else Data.Sites.Add(record);
        Save(); return record;
    }
    public void DeleteSite(string id) { Data.Sites.RemoveAll(s => s.Id == id); Save(); }
    public List<Bookmark> Bookmarks(Site site) => Data.Bookmarks.Where(b => b.Scope == site.Scope).ToList();
    public void SaveBookmark(Site site, string name, string path, string? id = null)
    {
        name = name.Trim(); if (name.Length is < 1 or > 80 || name.Any(char.IsControl)) throw new InvalidOperationException("收藏名称应为 1–80 个字符");
        path = RemotePath.Normalize(path);
        var existing = id == null ? Bookmarks(site).FirstOrDefault(b => b.Path == path) : Bookmarks(site).FirstOrDefault(b => b.Id == id) ?? throw new InvalidOperationException("收藏不存在");
        if (Bookmarks(site).Any(b => b.Path == path && b.Id != existing?.Id)) throw new InvalidOperationException("该目录已经收藏");
        if (existing == null && Bookmarks(site).Count >= 100) throw new InvalidOperationException("每台服务器最多收藏 100 个目录");
        Data.Bookmarks.RemoveAll(b => b.Id == existing?.Id);
        Data.Bookmarks.Add(new() { Id = existing?.Id ?? Guid.NewGuid().ToString(), Scope = site.Scope, Name = name, Path = path }); Save();
    }
    public void DeleteBookmark(Site site, string id) { Data.Bookmarks.RemoveAll(b => b.Scope == site.Scope && b.Id == id); Save(); }
    public void Trust(string server, string fingerprint) { Data.Hosts[server] = fingerprint; Save(); }
    public void Save()
    {
        Directory.CreateDirectory(directory);
        var temporary = FilePath + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(Data, new JsonSerializerOptions(Json) { WriteIndented = true }), new UTF8Encoding(false));
        File.Move(temporary, FilePath, true);
    }
    public sealed class Credentials { public string Password { get; set; } = ""; public string Passphrase { get; set; } = ""; }
    private static string Protect(Credentials value) => Convert.ToBase64String(ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(value, Json), null, DataProtectionScope.CurrentUser));
    private static Credentials Unprotect(string value) => JsonSerializer.Deserialize<Credentials>(ProtectedData.Unprotect(Convert.FromBase64String(value), null, DataProtectionScope.CurrentUser), Json) ?? new();
}
