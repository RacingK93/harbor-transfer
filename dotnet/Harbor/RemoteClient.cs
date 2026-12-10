using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Net.Security;
using FluentFTP;
using Renci.SshNet;

namespace Harbor;

public interface IRemoteClient : IDisposable
{
    string Home { get; }
    bool Connected { get; }
    void Connect(Site site, Func<string, bool> verifyHost);
    List<FileEntry> List(string path);
    bool Exists(string path);
    void CreateDirectory(string path);
    void Rename(string source, string destination, bool overwrite = false);
    void Delete(string path, bool directory);
    void Copy(bool upload, string local, string remote, Action<long> progress, CancellationToken token);
}
public sealed class RemoteClient : IRemoteClient
{
    private SftpClient? sftp;
    private FtpClient? ftp;
    private readonly List<PrivateKeyFile> keys = [];
    private readonly X509Certificate2? testAuthority;
    public RemoteClient() { }
    internal RemoteClient(X509Certificate2 testAuthority) => this.testAuthority = testAuthority;
    public string Home { get; private set; } = "/";
    public bool Connected => sftp?.IsConnected == true || ftp?.IsConnected == true;
    public void Connect(Site site, Func<string, bool> verifyHost)
    {
        if (site.Protocol == "sftp")
        {
            var methods = new List<AuthenticationMethod>();
            if (site.KeyPath.Length > 0)
            {
                var key = site.Passphrase.Length > 0 ? new PrivateKeyFile(site.KeyPath, site.Passphrase) : new PrivateKeyFile(site.KeyPath);
                keys.Add(key); methods.Add(new PrivateKeyAuthenticationMethod(site.Username, key));
            }
            if (site.Password.Length > 0 || methods.Count == 0) methods.Add(new PasswordAuthenticationMethod(site.Username, site.Password));
            var info = new ConnectionInfo(site.Host, site.Port, site.Username, methods.ToArray()) { Timeout = TimeSpan.FromSeconds(25) };
            sftp = new(info) { KeepAliveInterval = TimeSpan.FromSeconds(15), OperationTimeout = TimeSpan.FromSeconds(35) };
            sftp.HostKeyReceived += (_, e) => e.CanTrust = verifyHost("SHA256:" + Convert.ToBase64String(SHA256.HashData(e.HostKey)).TrimEnd('='));
            sftp.Connect(); Home = sftp.WorkingDirectory;
        }
        else
        {
            ftp = new FtpClient(site.Host, new NetworkCredential(site.Username, site.Password), site.Port);
            ftp.Config.EncryptionMode = site.Protocol == "ftps" ? FtpEncryptionMode.Explicit : FtpEncryptionMode.None;
            ftp.Config.ValidateAnyCertificate = false; ftp.Config.DataConnectionEncryption = true;
            if (testAuthority != null) ftp.ValidateCertificate += (_, e) =>
            {
                using var chain = new X509Chain(); chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
                chain.ChainPolicy.CustomTrustStore.Add(testAuthority); chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
                e.Accept = e.PolicyErrors is not (SslPolicyErrors.RemoteCertificateNameMismatch or SslPolicyErrors.RemoteCertificateNotAvailable)
                    && (e.PolicyErrors & SslPolicyErrors.RemoteCertificateNameMismatch) == 0 && chain.Build(new X509Certificate2(e.Certificate));
            };
            ftp.Config.ConnectTimeout = 25000; ftp.Config.ReadTimeout = 35000; ftp.Config.DataConnectionConnectTimeout = 25000; ftp.Config.DataConnectionReadTimeout = 35000;
            ftp.Connect(); Home = ftp.GetWorkingDirectory();
        }
        Home = RemotePath.Normalize(site.RemotePath.Length > 0 ? site.RemotePath : Home);
    }
    public List<FileEntry> List(string path)
    {
        if (sftp != null) return sftp.ListDirectory(path).Where(e => e.Name is not ("." or "..")).Select(e => new FileEntry { Name = e.Name, FullPath = RemotePath.Join(path, e.Name), IsDirectory = e.IsDirectory, IsLink = e.IsSymbolicLink, Size = e.Length, Modified = e.LastWriteTime }).ToList();
        return ftp!.GetListing(path).Where(e => e.Name is not ("." or "..")).Select(e => new FileEntry { Name = e.Name, FullPath = RemotePath.Join(path, e.Name), IsDirectory = e.Type == FtpObjectType.Directory, IsLink = e.Type == FtpObjectType.Link, Size = e.Size, Modified = e.Modified }).ToList();
    }
    public bool Exists(string path) => sftp != null ? sftp.Exists(path) : ftp!.FileExists(path) || ftp.DirectoryExists(path);
    public void CreateDirectory(string path)
    {
        if (sftp != null)
        {
            var current = "/";
            foreach (var part in RemotePath.Normalize(path).Split('/', StringSplitOptions.RemoveEmptyEntries)) { current = RemotePath.Join(current, part); if (!sftp.Exists(current)) sftp.CreateDirectory(current); else if (!sftp.GetAttributes(current).IsDirectory) throw new IOException("目标路径不是目录：" + current); }
        }
        else ftp!.CreateDirectory(path, true);
    }
    public void Rename(string source, string destination, bool overwrite = false)
    {
        if (sftp != null)
        {
            if (!overwrite && sftp.Exists(destination)) throw new IOException("同名项目已存在");
            if (overwrite && sftp.Exists(destination))
            {
                try { sftp.RenameFile(source, destination, true); }
                catch (Exception e) when (e is NotSupportedException || e.Message.Contains("not supported", StringComparison.OrdinalIgnoreCase))
                {
                    // Standard SFTP has no atomic replace. Keep a recoverable backup until the new file is in place.
                    var backup = destination + ".harbor-backup-" + Guid.NewGuid().ToString("N");
                    sftp.RenameFile(destination, backup);
                    try { sftp.RenameFile(source, destination); }
                    catch { sftp.RenameFile(backup, destination); throw; }
                    sftp.DeleteFile(backup);
                }
            }
            else sftp.RenameFile(source, destination);
        }
        else
        {
            if (!overwrite && Exists(destination)) throw new IOException("同名项目已存在");
            ftp!.Rename(source, destination);
        }
    }
    public void Delete(string path, bool directory)
    {
        if (RemotePath.Normalize(path) == "/") throw new InvalidOperationException("不能删除远程根目录");
        if (sftp != null)
        {
            if (!directory) sftp.DeleteFile(path);
            else { foreach (var entry in List(path)) Delete(entry.FullPath, entry.IsDirectory && !entry.IsLink); sftp.DeleteDirectory(path); }
        }
        else if (directory) ftp!.DeleteDirectory(path); else ftp!.DeleteFile(path);
    }
    public void Copy(bool upload, string local, string remote, Action<long> progress, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        using var localStream = new FileStream(local, upload ? FileMode.Open : FileMode.CreateNew, upload ? FileAccess.Read : FileAccess.Write, FileShare.None, 128 * 1024);
        using Stream remoteStream = sftp != null ? upload ? sftp.Open(remote, FileMode.CreateNew, FileAccess.Write) : sftp.OpenRead(remote) : upload ? ftp!.OpenWrite(remote, FtpDataType.Binary) : ftp!.OpenRead(remote, FtpDataType.Binary);
        var buffer = new byte[128 * 1024]; long bytes = 0; int count;
        var source = upload ? (Stream)localStream : remoteStream; var target = upload ? remoteStream : localStream;
        try { while (true) { token.ThrowIfCancellationRequested(); count = source.Read(buffer, 0, buffer.Length); if (count == 0) break; token.ThrowIfCancellationRequested(); target.Write(buffer, 0, count); bytes += count; progress(bytes); } }
        catch { if (ftp != null) ftp.Disconnect(); throw; }
        target.Flush();
        if (ftp != null)
        {
            remoteStream.Dispose();
            var reply = ftp.GetReply();
            if (!reply.Success) throw new IOException("服务器未确认传输完成：" + reply.Message);
        }
    }
    public void Dispose() { sftp?.Dispose(); ftp?.Dispose(); foreach (var key in keys) key.Dispose(); }
}
