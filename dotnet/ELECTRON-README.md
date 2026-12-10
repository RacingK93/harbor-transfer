# Harbor 文件传输

一个面向 Windows 的中文桌面文件传输工具，采用 Electron + Node.js，交互参考 Xftp 的本地 / 远程双栏布局。

## 使用

本仓库提供完整源码。首次从 GitHub 下载源码后，可按下方「开发与构建」执行 `npm install`、`npm start`，或运行 `npm run dist` 生成 Windows 便携版；`release/` 是本机构建输出，不纳入 Git 版本管理。

直接运行 `release/Harbor-1.1.1-Windows-x64.exe`，无需安装 Node.js。已有站点、保存的密码与主机指纹会继续使用。

便携版约 103 MB。`release/Harbor-1.1.1-SHA256.txt` 提供文件校验值，`VALIDATION.md` 记录了协议与界面验证结果。窗口左上角标题和 Harbor 标识下方显示当前运行版本（例如 `Harbor v1.1.1 · 文件传输`）；版本来自程序本身，无需依赖 EXE 文件名判断。

1. 点击「新建连接」，填写协议、主机、端口、用户名与密码。SFTP 也可选择 OpenSSH 格式的私钥及私钥口令。
2. 首次 SFTP 连接需要核对并确认服务器的 SHA256 指纹；指纹变化时会再次警告。
3. 左侧浏览本地目录，右侧浏览远程目录。选择文件后点击中间箭头，或将文件拖到另一侧。
4. 确认传输目的地与同名处理策略。默认跳过已有文件，可主动选择覆盖。
5. 在底部查看传输进度、速度和活动日志。右键文件可重命名、复制路径、删除等。

保存的站点会显示在左侧。点击站点连接，点击站点右侧的「⋯」或右键可编辑。密码默认不保存；勾选记住密码后，通过 Electron `safeStorage` 使用 Windows DPAPI 加密保存在当前用户的配置目录。私钥仅保存路径。

### 远程目录收藏（v1.1.0）

1. 连接服务器并打开常用目录，点击远程路径右侧的 **☆**，填写收藏名称并保存；也可以右键远程文件夹，选择「收藏此目录」。
2. 收藏会显示在远程路径下方，点击名称即可跳转；当前目录的收藏会高亮。多个收藏超出宽度时可横向滚动。
3. 点击「管理」可打开收藏目录、修改名称和路径、移除收藏。右键快捷标签或点击已收藏目录的星标，也可直接编辑。
4. 收藏保存在本机，关闭或重启应用后仍会保留。不同协议、主机、端口、用户名分别保存，即使未保存站点也可以收藏；更改站点名称不会影响收藏。

移除收藏只删除快捷入口，不会修改服务器目录。如果远程目录已被移动或删除，点击时会提示错误并保留原来的文件列表，可在管理中修改路径。

## 已实现

- SFTP、FTP、显式 FTPS（端口通常为 21，使用系统证书验证）。
- 密码认证、SFTP 私钥及加密私钥认证。
- 站点保存、编辑、搜索与删除。
- 远程目录收藏、快捷跳转、收藏名称与路径编辑、按服务器及账号分别持久保存。
- 双栏目录浏览、手动路径跳转、排序、搜索、隐藏文件切换。
- Ctrl / Shift 多选、应用内跨栏拖拽、文件夹递归传输与空目录保留。
- 串行传输队列、字节进度、速度、取消与清除历史。
- 临时文件传输与完成后改名，传输失败尽力清理临时文件。
- 创建文件夹、重命名、远程递归删除；本地删除进入 Windows 回收站。
- SFTP 首次主机身份确认、主机指纹变更提醒。

快捷键：`F5` 刷新，`F2` 重命名，`Alt+↑` 上一级，文件栏内 `Ctrl+A` 全选，`Delete` 删除（需确认），`Esc` 取消选择。

## 开发与构建

要求 Windows x64、Node.js 22 或更新版本。

```powershell
npm install
npm start
npm test
npm run test:ui
npm run test:bookmarks
npm run dist
```

如果 Electron 的 GitHub 下载缓慢，可在安装前配置下载镜像：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
npm install
```

如果本机没有 C++ 编译环境，可跳过 SSH2 的可选加密加速模块：先执行 `npm install --ignore-scripts`，再执行 `node node_modules/electron/install.js`。SSH2 会使用 Node.js 自带加密实现。

### 代码结构

```text
src/main.cjs             主进程、IPC、文件操作、服务器指纹确认
src/preload.cjs          隔离的桌面 API
src/remote.cjs           SFTP / FTP / FTPS 协议适配
src/store.cjs            站点与加密凭据持久化
src/transfers.cjs        队列、递归传输、冲突策略、取消与临时文件
src/renderer/           中文界面与交互
tests/                  单元测试、真实协议测试、Electron 界面集成测试
release/                Windows 构建输出
```

`npm test` 包括内存隔离的凭据存储和队列行为测试，以及通过回环地址启动 SSH2 测试服务器的真实 SFTP 协议测试。`npm run test:ui` 使用临时配置目录与本地测试服务器验证桌面完整操作，不使用现有站点与真实服务器账号。

可选的真实 FTP / FTPS 测试：先执行 `python -m pip install -r tests/requirements.txt`，再执行 `npm run test:ftp`。测试仅监听本机回环地址，FTPS 使用临时生成的测试证书并显式信任该测试 CA，不关闭 TLS 验证。

## 当前边界

这是可运行的首版，不具备 Xftp 的全部能力。目前单窗口只连接一个站点，同一连接的目录操作与传输依次执行，大文件传输期间远程浏览会等待；未实现断点续传、自动重连、目录同步、SSH 跳板机和内置终端。符号链接不会递归传输，FTP 取消正在进行的传输时会断开连接。SFTP 标准 rename 不支持替换时，覆盖会安全失败并保留原文件。

FTPS 使用有效受信任证书，不提供忽略证书验证的开关。原生 `.ppk` 私钥请先转换为 OpenSSH 格式。未签名的便携版 EXE 可能显示 Windows 发布者提示；正式分发建议配置代码签名证书。
