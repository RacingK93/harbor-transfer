# 验证记录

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
- 原有 Electron / Node 测试 `npm test` 回归 11 / 11 通过，旧测试服务器扩展了标准 SFTP flags 与认证方法列表以兼容 SSH.NET。
- 渲染产物：`test-results/wpf-workspace.png`、`test-results/wpf-connected.png`。本机 computer-use 可读取窗口控件，但抓屏被其他前台应用遮挡，因此视觉检查采用 WPF 渲染产物；尚未完成多显示器不同 DPI 的人工对比。


## v1.1.1 版本显示（2026-12-10）

- 原生窗口左上角标题显示 `Harbor v1.1.1 · 文件传输`，Harbor 标识下方和侧栏底部显示实际运行版本。
- 版本统一读取 Electron `app.getVersion()`；原生窗口阻止页面标题覆盖，加载时即可显示版本。
- 对构建后的 `release/version-1.1.1/win-unpacked/Harbor.exe` 执行启动验证，通过：原生窗口标题、页面标题、品牌区域版本均一致，本地目录读取及连接弹窗正常。
- 最终交付：`release/Harbor-1.1.1-Windows-x64.exe`；截图：`test-results/release.png`。

## v1.1.0 目录收藏（2026-12-10）

- `npm test`：11 / 11 通过，新增旧配置兼容、收藏持久化、服务器 / 协议 / 端口 / 账号隔离、重复路径、编辑与移除、非法名称和路径校验。
- `npm run test:bookmarks`：真实 Electron + 本机 SFTP 验证收藏当前目录、右键收藏文件夹、一键跳转、名称与路径编辑、重复路径提示、移除不删除服务器目录、完整退出重启后保留、切换服务器隔离，以及失效目录错误处理。
- `npm run test:ui`：原有站点、凭据加密、上传下载、目录操作和重连流程回归通过。
- 对最终构建的 `release/bookmarks-1.1.0/win-unpacked/Harbor.exe` 再次执行 `test:bookmarks` 和 `test:ui`，均通过；包含键盘 Enter 跳转和最小窗口下管理界面验证。
- 最终交付：`release/Harbor-1.1.0-Windows-x64.exe`，107,867,844 字节；校验文件 `release/Harbor-1.1.0-SHA256.txt`。
- 界面截图：`test-results/bookmarks.png`。

验证日期：2026-12-09。环境：Windows x64、Node.js 24.12.0、Electron 39.8.10。

## 自动化结果

- `npm test`：7 / 7 通过。
- `npm run test:ftp`：真实 FTP、显式 FTPS 上传下载、中文路径、目录管理与递归删除通过。
- `npm run test:ui`：真实 Electron 窗口的 SFTP 连接、首次指纹信任、Windows DPAPI 凭据加密、已保存站点重连、上传下载字节一致、新建目录、重命名、搜索、协议切换和断开连接均通过。
- 使用 `HARBOR_EXECUTABLE=release/final/win-unpacked/Harbor.exe` 对构建后的程序执行同一套界面集成测试，通过。
- 最终便携版 `release/Harbor-1.0.0-Windows-x64.exe` 已生成，用户实际打开并确认启动正常。
- `npm audit --omit=dev --registry=https://registry.npmjs.org`：生产依赖已知漏洞 0。

## 测试方式

测试服务器仅在本机回环地址启动，使用自动生成的临时目录、测试账号、SSH 主机密钥和 TLS 证书，不访问外部业务服务器。FTPS 通过显式信任临时测试 CA 验证加密连接；产品仍使用系统证书信任链。

自动化测试覆盖了首版主要流程，不等于所有第三方服务器兼容性验证。目前没有真实用户服务器，因此未验证特定生产服务器的认证策略、代理、网络防火墙及厂商扩展。

界面截图在 `test-results/`，运行 `npm run test:ui` 可重新生成。
