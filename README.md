# Harbor 文件传输

Harbor 2.0 是基于 **.NET 10 + WPF** 的 Windows 原生文件传输客户端，支持 SFTP、FTP 和显式 FTPS。本地 / 远程双栏布局，提供站点管理、目录收藏和传输队列。

正文使用 14px 字号，辅助文字以 12–13px 为主，提高对比度，启用 Per-Monitor V2 DPI、布局取整和 WPF Display 文字排版。窗口标题与左上角均显示实际运行版本。

## 运行

[**下载最新版本（GitHub Releases）**](https://github.com/RacingK93/harbor-transfer/releases/latest)

- [**Windows x64 安装版（推荐）**](https://github.com/RacingK93/harbor-transfer/releases/download/v2.0.1/Harbor-2.0.1-Windows-x64-Setup.exe)：自带 .NET，安装到当前用户，提供开始菜单快捷方式与卸载入口，无需管理员权限。
- [**Windows x64 免安装独立版**](https://github.com/RacingK93/harbor-transfer/releases/download/v2.0.1/Harbor-2.0.1-Windows-x64.exe)：自带 .NET，下载后直接运行，无需 Node.js、Electron 或预装 .NET。
- [精简版](https://github.com/RacingK93/harbor-transfer/releases/download/v2.0.1/Harbor-2.0.1-Windows-x64-FrameworkDependent.exe)：需要安装 Microsoft .NET 10 Desktop Runtime x64，已有该运行时可选此版本。
- [SHA256 校验文件](https://github.com/RacingK93/harbor-transfer/releases/download/v2.0.1/Harbor-2.0.1-SHA256.txt)。

支持 Windows 10 / 11 x64。普通用户选择上方安装版或免安装版即可，无需下载 Source code。卸载安装版会保留个人站点配置。`release/` 是本机构建输出，二进制通过 GitHub Releases 分发，不提交到 Git。

## 使用

1. 点击「新建连接」，填写主机、端口、用户名和密码，也可指定 OpenSSH 私钥与口令。连接站点后，双击左侧站点即可快速重连，右键可编辑或删除站点。
2. SFTP 首次连接需要核对服务器 SHA256 指纹，指纹变更时再次警告。FTP 不加密，建议优先使用 SFTP 或 FTPS。
3. 左栏浏览本地文件，右栏浏览服务器；路径栏可直接输入路径，回车跳转。支持排序、搜索、隐藏项、Ctrl / Shift 多选。
4. 选择文件后点击中间箭头，或跨栏拖动开始传输。也可把 Windows 资源管理器中的文件拖入远程栏。确认框中选择覆盖或跳过同名文件，默认跳过。
5. 底部查看进度、速度与日志，右键队列任务可取消。目录递归传输并保留空目录，符号链接跳过。
6. 远程路径旁的 ☆ 可收藏目录；点击收藏标签跳转，右键标签编辑；「管理」可修改或移除收藏。收藏按协议、主机、端口和用户名分开保存。

右键文件支持新建目录、重命名、复制路径、删除等。本地删除进入回收站，远程删除需确认且无法撤销。

快捷键：`F5` 刷新、`F2` 重命名、`Alt+↑` 上一级、`Delete` 删除。

## 从 Electron 版迁移

首次启动时，如果不存在 .NET 配置，会从 `%APPDATA%/harbor-transfer/settings.json` 导入站点、收藏和已信任的 SSH 主机指纹，并写入独立的 `settings-dotnet.json`。旧文件保持原样，旧版仍可运行。

凭据使用 Windows DPAPI 加密。能解密的旧凭据自动迁移；不支持的旧凭据格式会清除新配置中的密码并在日志提示重新输入，原始密文仍留在旧文件。重新输入并勾选记住密码后，以当前 Windows 用户身份加密保存。私钥保存文件路径，不复制私钥内容。

此后两版使用各自的配置文件，不会实时同步。可通过 `HARBOR_DATA_DIR` 环境变量为测试或多实例指定独立配置目录。

## 开发与构建

需要 Windows x64 和 .NET 10 SDK（可使用 Visual Studio / Rider / VS Code）。

```powershell
dotnet build Harbor.slnx
dotnet run --project dotnet/Harbor
powershell -ExecutionPolicy Bypass -File scripts/build-dotnet.ps1
# 仅发布需要 Desktop Runtime 的精简版
powershell -ExecutionPolicy Bypass -File scripts/build-dotnet.ps1 -FrameworkDependent
```

发布脚本优先使用项目本地 `.tools/dotnet/dotnet.exe`，否则使用系统 `dotnet`。本地 SDK 不纳入仓库。

安装版使用 NSIS 3 构建：先发布独立版，再执行 `scripts/build-installer.ps1 -MakeNsis 'C:\Program Files (x86)\NSIS\makensis.exe'`（按本机路径调整）。发布说明在 `docs/releases/`。

```text
dotnet/Harbor/             WPF 界面与 C# 应用
  App.xaml                统一字体、颜色和控件样式
  MainWindow.*            主窗口与操作协调
  FilePane.*              文件列表、路径、过滤、快捷键和拖拽
  Dialogs.cs              连接与收藏输入窗口
  RemoteClient.cs         SSH.NET / FluentFTP 协议适配
  TransferQueue.cs        串行队列、取消、递归与临时文件
  SettingsStore.cs        配置、DPAPI 凭据和旧版迁移
dotnet/Harbor.Tests/       无外部测试框架的集成检查
assets/                   WPF 应用和安装包共用图标
tests/                    .NET 集成测试入口与本机协议测试服务器
```

应用自身无需 Node.js 或 Python。只有协议集成测试需要本机 Node.js 和 Python：

```powershell
npm ci --ignore-scripts
python -m pip install -r tests/requirements.txt
node tests/dotnet-integration.cjs
```

测试脚本优先使用 `.tools/dotnet/dotnet.exe`，也可设置 `HARBOR_DOTNET` 指定 SDK，未找到本地 SDK 时使用系统 `dotnet`。测试只连接本机回环地址，使用临时账号、SSH 密钥及 TLS 证书，不连接生产服务器。

`VALIDATION.md` 记录测试范围。Electron 1.1.1 的源码、测试和开发说明已归档到 [`legacy/electron` 分支](https://github.com/RacingK93/harbor-transfer/tree/legacy/electron)。

## 当前边界

单窗口连接一个站点，远程浏览与传输依次执行；大文件传输中远程目录操作需排队。取消会在当前数据块或网络超时结束后生效；FTP 传输异常或取消可能断开连接。暂未实现断点续传、自动重连、目录同步、SSH 跳板机和终端。

SFTP 支持 OpenSSH 原子替换扩展时优先使用；服务器不支持该扩展时，覆盖采用先改名备份、替换成功后清理备份的方式。该回退方式不是原子操作，网络断开时可能保留 `.harbor-backup-*` 文件，可人工恢复，应用不会先删除原文件。

FTPS 使用系统证书链验证，不允许忽略不可信证书。原生 `.ppk` 私钥需先转换为 OpenSSH 格式。发布包尚未代码签名。
