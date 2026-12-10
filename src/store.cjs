const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

function bookmarkScope(server) {
  if (!server || !['sftp', 'ftp', 'ftps'].includes(server.protocol) || !server.host || !server.username || !Number.isInteger(server.port)) throw new Error('无效的服务器信息');
  return JSON.stringify([server.protocol, server.host.toLowerCase(), server.port, server.username]);
}

class Store {
  constructor(directory, encryption) { this.file = path.join(directory, 'settings.json'); this.encryption = encryption; this.data = { sites: [], hosts: {}, bookmarks: [] }; this.tail = Promise.resolve(); }
  async load() {
    try { this.data = JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw new Error(`无法读取站点配置，请检查 ${this.file}：${e.message}`); }
    if (!Array.isArray(this.data.sites) || !this.data.hosts || typeof this.data.hosts !== 'object') throw new Error('站点配置格式无效');
    if (this.data.bookmarks === undefined) this.data.bookmarks = [];
    if (!Array.isArray(this.data.bookmarks)) throw new Error('目录收藏配置格式无效');
  }
  listBookmarks(server) { const scope = bookmarkScope(server); return this.data.bookmarks.filter(b => b.scope === scope).map(({ scope, ...b }) => ({ ...b })); }
  async saveBookmark(server, input) {
    const scope = bookmarkScope(server);
    if (!input || typeof input.path !== 'string' || !input.path.startsWith('/') || /[\x00-\x1f]/.test(input.path) || input.path.length > 4096) throw new Error('请输入有效的远程绝对路径（以 / 开头）');
    const directory = path.posix.normalize(input.path).replace(/\/$/, '') || '/';
    const name = String(input.name || '').trim();
    if (!name || name.length > 80 || /[\x00-\x1f]/.test(name)) throw new Error('收藏名称应为 1–80 个字符');
    const existing = input.id ? this.data.bookmarks.find(b => b.scope === scope && b.id === input.id) : this.data.bookmarks.find(b => b.scope === scope && b.path === directory);
    if (input.id && !existing) throw new Error('收藏不存在，请重新打开');
    if (this.data.bookmarks.some(b => b.scope === scope && b.path === directory && b.id !== existing?.id)) throw new Error('该目录已经收藏');
    if (!existing && this.listBookmarks(server).length >= 100) throw new Error('每个服务器最多收藏 100 个目录');
    const record = { id: existing?.id || crypto.randomUUID(), scope, path: directory, name };
    this.data.bookmarks = [...this.data.bookmarks.filter(b => b.id !== record.id), record];
    await this.persist(); return this.listBookmarks(server);
  }
  async deleteBookmark(server, id) {
    const scope = bookmarkScope(server);
    this.data.bookmarks = this.data.bookmarks.filter(b => b.scope !== scope || b.id !== id);
    await this.persist(); return this.listBookmarks(server);
  }
  publicSites() { return this.data.sites.map(({ secret, ...s }) => ({ ...s, hasPassword: Boolean(secret) })); }
  hydrate(site) {
    const saved = this.data.sites.find(s => s.id === site.id);
    let credentials = {};
    if (saved?.secret) credentials = JSON.parse(this.encryption.decryptString(Buffer.from(saved.secret, 'base64')));
    return { ...credentials, ...site, password: site.password ?? credentials.password ?? '', passphrase: site.passphrase ?? credentials.passphrase ?? '' };
  }
  async saveSite(site) {
    const { password, passphrase, hasPassword, secret: ignoredSecret, ...rest } = site;
    const existing = this.data.sites.find(s => s.id === site.id);
    const record = { ...rest, id: existing?.id || crypto.randomUUID() };
    if (site.rememberPassword) {
      const credentials = this.hydrate(site);
      if (!this.encryption.isEncryptionAvailable()) throw new Error('Windows 凭据加密不可用，无法保存密码');
      record.secret = this.encryption.encryptString(JSON.stringify({ password: credentials.password, passphrase: credentials.passphrase })).toString('base64');
    }
    this.data.sites = [...this.data.sites.filter(s => s.id !== record.id), record];
    await this.persist(); return record.id;
  }
  async deleteSite(id) { this.data.sites = this.data.sites.filter(s => s.id !== id); await this.persist(); }
  async trust(key, fingerprint) { this.data.hosts[key] = fingerprint; await this.persist(); }
  persist() {
    const snapshot = JSON.stringify(this.data, null, 2);
    const operation = this.tail.then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(this.file + '.tmp', snapshot, { encoding: 'utf8', mode: 0o600 });
      await fs.rename(this.file + '.tmp', this.file);
    });
    this.tail = operation.catch(() => {}); return operation;
  }
}
module.exports = { Store, bookmarkScope };
