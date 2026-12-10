# 验证记录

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
