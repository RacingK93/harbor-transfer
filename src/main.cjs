const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Remote } = require('./remote.cjs');
const { Store, bookmarkScope } = require('./store.cjs');
const { Transfers, safeName, safeLocalName } = require('./transfers.cjs');
if (!app.isPackaged && process.env.HARBOR_TEST_USER_DATA) app.setPath('userData', process.env.HARBOR_TEST_USER_DATA);

let window, store, remote, connection = null, connecting = false, pendingRemote;
const hostRequests = new Map();
const emit = (event, data) => { if (window && !window.isDestroyed()) window.webContents.send(event, data); };
const log = (level, message) => emit('log', { level, message, time: Date.now() });
const transfers = new Transfers(() => remote, jobs => emit('state', { jobs }), log);
const state = () => emit('state', { connection, connecting, bookmarks: connection ? store.listBookmarks(connection) : [] });
const sortEntries = entries => entries.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
const wrap = (name, fn) => ipcMain.handle(name, async (event, ...args) => {
  if (event.sender !== window.webContents) throw new Error('无效的调用来源');
  try { return { ok: true, data: await fn(...args) }; }
  catch (error) { log('error', error.message); return { ok: false, error: error.message }; }
});
function validateSite(input) {
  if (!input || !['sftp', 'ftp', 'ftps'].includes(input.protocol)) throw new Error('请选择有效协议');
  const site = { ...input, host: String(input.host || '').trim(), username: String(input.username || '').trim(), port: Number(input.port) };
  if (!site.host || /[\s/\\\x00]/.test(site.host)) throw new Error('请输入有效的主机名或 IP 地址');
  if (!site.username) throw new Error('请输入用户名');
  if (!Number.isInteger(site.port) || site.port < 1 || site.port > 65535) throw new Error('端口应为 1–65535');
  site.name = String(site.name || site.host).trim();
  return site;
}
async function verifyHost(site, key) {
  const fingerprint = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
  const host = `${site.host}:${site.port}`;
  const previous = store.data.hosts[host];
  if (previous === fingerprint) return true;
  const id = crypto.randomUUID();
  return new Promise(resolve => {
    const timer = setTimeout(() => { hostRequests.delete(id); resolve(false); }, 90000);
    hostRequests.set(id, async accepted => {
      clearTimeout(timer); hostRequests.delete(id);
      try { if (accepted) await store.trust(host, fingerprint); resolve(Boolean(accepted)); }
      catch { resolve(false); }
    });
    emit('hostKey', { id, host, fingerprint, previous });
  });
}
async function disconnect() {
  transfers.cancel();
  for (const accept of hostRequests.values()) void accept(false);
  pendingRemote?.close(); pendingRemote = null;
  remote?.close(); remote = null; connection = null; state();
}
function requireRemote() { if (!remote) throw new Error('请先连接服务器'); return remote; }

app.whenReady().then(async () => {
  store = new Store(app.getPath('userData'), safeStorage);
  try { await store.load(); } catch (e) { dialog.showErrorBox('配置读取失败', e.message); app.quit(); return; }
  wrap('initialize', () => ({ sites: store.publicSites(), home: os.homedir(), connection, jobs: [], version: app.getVersion() }));
  wrap('listLocal', async directory => {
    const dir = path.resolve(directory || os.homedir());
    const items = await fs.readdir(dir, { withFileTypes: true });
    const entries = await Promise.all(items.map(async entry => {
      try {
        const file = path.join(dir, entry.name), stats = await fs.lstat(file);
        return { name: entry.name, path: file, isDirectory: stats.isDirectory(), isLink: stats.isSymbolicLink(), size: stats.size, modified: stats.mtimeMs };
      } catch { return null; }
    }));
    return { path: dir, parent: path.dirname(dir), entries: sortEntries(entries.filter(Boolean)) };
  });
  wrap('listRemote', async directory => {
    const r = requireRemote();
    const dir = path.posix.resolve('/', directory || connection.home);
    return r.exclusive(async () => ({ path: dir, parent: path.posix.dirname(dir), entries: sortEntries(await r.list(dir)) }));
  });
  wrap('saveSite', async input => { const id = await store.saveSite(validateSite(input)); return { id, sites: store.publicSites() }; });
  wrap('deleteSite', async id => { await store.deleteSite(id); return store.publicSites(); });
  wrap('connect', async input => {
    if (connecting) throw new Error('正在连接，请稍候');
    if (transfers.jobs.some(j => j.status === 'running' || j.status === 'queued')) throw new Error('请先完成或取消当前传输');
    connecting = true; state();
    let candidate;
    try {
      await disconnect();
      const site = store.hydrate(validateSite(input));
      candidate = new Remote(site, key => verifyHost(site, key), () => {
        if (remote === candidate) { remote = null; connection = null; transfers.cancel(); log('error', '服务器连接已断开'); state(); }
      });
      pendingRemote = candidate;
      log('info', `正在连接 ${site.protocol.toUpperCase()} · ${site.host}:${site.port}`);
      const home = await candidate.open();
      if (pendingRemote !== candidate || candidate.closed) throw new Error('连接已取消');
      remote = candidate; pendingRemote = null;
      connection = { name: site.name, host: site.host, username: site.username, protocol: site.protocol, port: site.port, home: site.remotePath || home, bookmarkScope: bookmarkScope(site) };
      log('success', `已连接 ${site.host}`);
      return { ...connection, bookmarks: store.listBookmarks(connection) };
    } catch (e) { candidate?.close(); pendingRemote = null; throw e; }
    finally { connecting = false; state(); }
  });
  wrap('disconnect', disconnect);
  const bookmarkServer = scope => {
    requireRemote();
    if (scope !== connection.bookmarkScope) throw new Error('服务器已切换，请重新打开目录收藏');
    return { ...connection };
  };
  wrap('saveBookmark', (scope, input) => store.saveBookmark(bookmarkServer(scope), input));
  wrap('deleteBookmark', (scope, id) => store.deleteBookmark(bookmarkServer(scope), id));
  wrap('trustHost', async (id, accept) => { const handler = hostRequests.get(id); if (!handler) throw new Error('指纹确认已过期，请重新连接'); await handler(accept === true); });
  wrap('chooseDirectory', async () => { const result = await dialog.showOpenDialog(window, { properties: ['openDirectory'] }); return result.canceled ? null : result.filePaths[0]; });
  wrap('chooseKey', async () => { const result = await dialog.showOpenDialog(window, { title: '选择 SSH 私钥', properties: ['openFile'] }); return result.canceled ? null : result.filePaths[0]; });
  wrap('enqueue', options => {
    if (!options || !path.isAbsolute(options.direction === 'upload' ? options.entries?.[0]?.path || '' : options.destination || '')) throw new Error('本地路径必须是绝对路径');
    transfers.enqueue(options);
  });
  wrap('cancelTransfer', id => transfers.cancel(id));
  wrap('clearTransfers', () => transfers.clear());
  wrap('mkdir', async (side, dir, name) => {
    (side === 'local' ? safeLocalName : safeName)(name);
    if (side === 'local') await fs.mkdir(path.join(dir, name));
    else { const r = requireRemote(); await r.exclusive(() => r.mkdir(path.posix.join(dir, name))); }
    log('success', `已新建文件夹：${name}`);
  });
  wrap('rename', async (side, file, name) => {
    (side === 'local' ? safeLocalName : safeName)(name);
    if (side === 'local') {
      const dest = path.join(path.dirname(file), name);
      if (dest === file) return;
      try { await fs.lstat(dest); throw new Error('同名文件已存在'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      await fs.rename(file, dest);
    } else {
      const r = requireRemote();
      await r.exclusive(async () => { const dest = path.posix.join(path.posix.dirname(file), name); if (dest === file) return; if (await r.exists(dest)) throw new Error('同名文件已存在'); await r.rename(file, dest); });
    }
    log('success', `已重命名为：${name}`);
  });
  wrap('remove', async (side, entries) => {
    if (!Array.isArray(entries) || !entries.length) throw new Error('请选择文件');
    const confirm = await dialog.showMessageBox(window, { type: 'warning', buttons: ['取消', '确认删除'], defaultId: 0, cancelId: 0,
      title: '确认删除', message: `删除这 ${entries.length} 个${side === 'remote' ? '远程' : '本地'}项目？`, detail: side === 'local' ? '文件会移入 Windows 回收站。' : '远程删除无法撤销，文件夹内的内容也会被删除。' });
    if (confirm.response !== 1) return false;
    if (side === 'local') for (const entry of entries) await shell.trashItem(path.resolve(entry.path));
    else { const r = requireRemote(); await r.exclusive(async () => { for (const entry of entries) await r.remove(entry.path, entry.isDirectory && !entry.isLink); }); }
    log('success', `已删除 ${entries.length} 个项目`); return true;
  });
  wrap('reveal', file => shell.showItemInFolder(path.resolve(file)));
  const windowTitle = `Harbor v${app.getVersion()} · 文件传输`;
  window = new BrowserWindow({ width: 1440, height: 940, minWidth: 1060, minHeight: 720, backgroundColor: '#f5f7fa',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    title: windowTitle, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.on('page-title-updated', event => { event.preventDefault(); });
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  await window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
});
app.on('window-all-closed', () => { void disconnect(); app.quit(); });
