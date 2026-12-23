# 验证记录

## v2.0.1 Windows 修复版（2026-12-23）

- 修复远程新建目录和重命名时的 WPF 跨线程访问异常。
- 修复传输队列进度条对只读进度属性使用双向绑定导致的异常。
- .NET 集成测试 11 / 11 通过，覆盖 SFTP、FTP、FTPS、队列和故障保护。
- .NET 10 WPF Debug 构建 0 警告、0 错误。
- 生成 Windows x64 独立版、精简版和 NSIS 安装版，三个文件的 SHA256 记录在 `release/Harbor-2.0.1-SHA256.txt`。

## v2.0.0 GitHub Release 安装包（2026-12-10）

- NSIS 3 中文 / 英文安装程序编译成功，当前用户安装，无需管理员权限，安装程序自带 .NET 独立版。
- 在临时目录验证静默安装、安装后程序与发布 EXE 的 SHA256 一致、开始菜单快捷方式、Windows 卸载入口与版本号，以及卸载后程序 / 注册表入口清理，全部通过。
- 卸载脚本仅删除程序和快捷方式，不删除 `%APPDATA%/harbor-transfer` 的个人站点与收藏配置。
- 安装包：`Harbor-2.0.0-Windows-x64-Setup.exe`，62,364,837 字节；其他下载为免安装独立版和依赖运行时精简版。
- 三个 EXE 的 SHA256 均记录在 `Harbor-2.0.0-SHA256.txt`。

## v2.0.0 .NET / WPF 迁移（2026-12-10）

- .NET 10 WPF 项目编译成功，0 警告、0 错误；应用不依赖 Electron / Node.js。
- `node tests/dotnet-integration.cjs`：11 组检查通过。
- WPF 主窗口：14px 字号、实际运行版本、目录读取、渲染；真实 SFTP 连接、列表、搜索、路径跳转、收藏标签及最小窗口双栏。
- 配置：旧配置单向导入、旧文件不变、不兼容旧密文提醒、DPAPI 加密 / 解密、收藏作用域隔离、重启持久化。
- 协议：SFTP / FTP / FTPS 本机真实服务器，中文目录、300,001 字节随机二进制上传下载一致、重命名和递归删除。
- 信任验证：SFTP 拒绝不可信主机；FTPS 默认拒绝自签名证书；成功 FTPS 测试通过内部测试构造器信任临时 CA，产品界面不暴露忽略证书开关。
- 队列：真实 SFTP 递归上传下载、空目录、同名跳过与覆盖；故障清理临时文件、原文件保护、取消和清理历史。
- NuGet（含传递依赖）安全检查：当前源未发现已知漏洞。
- 使用 .NET SDK 10.0.405，SSH.NET 2026.0.1、FluentFTP 55.1.0。
- 独立单文件发布成功：`release/Harbor-2.0.0-Windows-x64.exe`，67,987,620 字节（约 64.8 MiB），自带 .NET 运行时。
- 依赖 Desktop Runtime 的精简单文件发布成功：`release/Harbor-2.0.0-Windows-x64-FrameworkDependent.exe`，6,642,370 字节（约 6.3 MiB）。
- 迁移时 Electron 回归测试 11 / 11 通过。SFTP 测试服务器扩展了标准文件打开标志与认证方法列表，以兼容 SSH.NET。
- 渲染产物：`test-results/wpf-workspace.png`、`test-results/wpf-connected.png`。本机 computer-use 可读取窗口控件，但抓屏被其他前台应用遮挡，因此视觉检查采用 WPF 渲染产物；尚未完成多显示器不同 DPI 的人工对比。

Electron 1.x 的验证记录见 [`legacy/electron` 分支的 VALIDATION.md](https://github.com/RacingK93/harbor-transfer/blob/legacy/electron/VALIDATION.md)。
