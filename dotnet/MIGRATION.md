# .NET 迁移说明

Harbor 2.0 的界面、文件管理、配置和传输均由 C# / WPF 实现，不嵌入 Electron 或 WebView，也不调用 Node.js 处理业务。

- 桌面框架：.NET 10 WPF，Windows x64。
- SFTP：SSH.NET 2026.0.1。
- FTP / 显式 FTPS：FluentFTP 55.1.0。
- 凭据：Windows DPAPI CurrentUser，站点文件不保存明文密码或私钥内容。
- 配置：`%APPDATA%/harbor-transfer/settings-dotnet.json`。
- 旧配置首次单向导入，新旧文件独立；不能解密的旧密码需要重新输入。
- 14px 正文、12–13px 辅助文字、40px 文件行，Per-Monitor V2 DPI。
- 原生 DataGrid 支持多选、排序、键盘和虚拟化；保留双栏、队列与收藏。

新版本开发入口是根目录的 `Harbor.slnx`。Electron 1.1.1 的源码、测试和开发说明已归档到 [`legacy/electron` 分支](https://github.com/RacingK93/harbor-transfer/tree/legacy/electron)。

尚未增加断点续传、目录同步、多连接和终端。SFTP 无原子覆盖扩展时会采用备份后替换的回退方式；断网时可能留下可恢复的备份文件。FTPS 不跳过证书验证。
