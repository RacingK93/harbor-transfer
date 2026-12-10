const { Client: SSH } = require('ssh2');
const ftp = require('basic-ftp');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path').posix;
const { pipeline } = require('node:stream/promises');

class Remote {
  constructor(site, verifyHost, onClose) {
    this.site = site;
    this.verifyHost = verifyHost;
    this.onClose = onClose;
    this.tail = Promise.resolve();
    this.streams = new Set();
    this.closed = false;
  }
  exclusive(fn) {
    const next = this.tail.then(() => {
      if (this.closed) throw new Error('连接已关闭，请重新连接');
      return fn();
    });
    this.tail = next.catch(() => {});
    return next;
  }
  async open() {
    const s = this.site;
    if (s.protocol === 'sftp') {
      this.ssh = new SSH();
      await new Promise((resolve, reject) => {
        this.ssh.once('ready', resolve).once('error', reject).once('close', () => reject(new Error('SSH 连接已关闭')));
        this.ssh.on('error', () => {});
        this.ssh.once('close', () => { if (!this.closed) { this.closed = true; this.onClose?.(); } });
        this.ssh.connect({
          host: s.host, port: s.port, username: s.username,
          password: s.password || undefined,
          privateKey: s.keyPath ? fs.readFileSync(s.keyPath) : undefined,
          passphrase: s.passphrase || undefined,
          readyTimeout: 120000, keepaliveInterval: 15000, keepaliveCountMax: 3,
          hostVerifier: (key, callback) => {
            Promise.resolve(this.verifyHost(key)).then(v => callback(Boolean(v)), () => callback(false));
          }
        });
      });
      this.sftp = await new Promise((resolve, reject) => this.ssh.sftp((e, value) => e ? reject(e) : resolve(value)));
      this.home = await this.call('realpath', '.');
    } else {
      this.ftp = new ftp.Client(25000);
      await this.ftp.access({ host: s.host, port: s.port, user: s.username, password: s.password, secure: s.protocol === 'ftps' });
      this.home = await this.ftp.pwd();
    }
    return this.home;
  }
  call(method, ...args) {
    return new Promise((resolve, reject) => this.sftp[method](...args, (e, value) => e ? reject(e) : resolve(value)));
  }
  async list(dir) {
    if (this.sftp) {
      const entries = await this.call('readdir', dir);
      return entries.filter(e => !['.', '..'].includes(e.filename)).map(e => ({
        name: e.filename, path: path.join(dir, e.filename), isDirectory: e.attrs.isDirectory(),
        isLink: e.attrs.isSymbolicLink(), size: e.attrs.size, modified: e.attrs.mtime * 1000,
        permissions: (e.attrs.mode & 0o777).toString(8)
      }));
    }
    const entries = await this.ftp.list(dir);
    return entries.map(e => ({ name: e.name, path: path.join(dir, e.name), isDirectory: e.isDirectory,
      isLink: e.isSymbolicLink, size: e.size, modified: e.modifiedAt?.getTime() || null, permissions: '' }));
  }
  async exists(file) {
    try {
      if (this.sftp) { await this.call('lstat', file); return true; }
      const files = await this.list(path.dirname(file));
      return files.some(e => e.name === path.basename(file));
    } catch (e) { if (e.code === 2 || e.code === 'ENOENT') return false; throw e; }
  }
  async mkdir(dir) {
    if (this.sftp) {
      let current = '/';
      for (const part of dir.split('/').filter(Boolean)) {
        current = path.join(current, part);
        try { await this.call('mkdir', current); }
        catch (e) { const stats = await this.call('stat', current); if (!stats.isDirectory()) throw e; }
      }
    } else {
      const previous = await this.ftp.pwd();
      try { await this.ftp.ensureDir(dir); } finally { await this.ftp.cd(previous); }
    }
  }
  async rename(from, to) {
    if (this.sftp) {
      try { await this.call('ext_openssh_rename', from, to); }
      catch (e) { if (e.code !== 8 && !/unsupported|not support/i.test(e.message)) throw e; await this.call('rename', from, to); }
    } else await this.ftp.rename(from, to);
  }
  async remove(file, directory = false) {
    if (file === '/' || !file || file === '.') throw new Error('不能删除根目录');
    if (this.sftp) {
      if (directory) {
        for (const entry of await this.list(file)) await this.remove(entry.path, entry.isDirectory && !entry.isLink);
        await this.call('rmdir', file);
      } else await this.call('unlink', file);
    } else if (directory) await this.ftp.removeDir(file); else await this.ftp.remove(file);
  }
  async copy(direction, local, remote, progress, signal) {
    signal.throwIfAborted();
    if (this.sftp) {
      const source = direction === 'upload' ? fs.createReadStream(local) : this.sftp.createReadStream(remote);
      const dest = direction === 'upload' ? this.sftp.createWriteStream(remote) : fs.createWriteStream(local, { flags: 'wx' });
      this.streams.add(source); this.streams.add(dest);
      let transferred = 0;
      source.on('data', chunk => { transferred += chunk.length; progress(transferred); });
      try { await pipeline(source, dest, { signal }); }
      finally { this.streams.delete(source); this.streams.delete(dest); }
    } else {
      const abort = () => { this.close(); this.onClose?.(); };
      signal.addEventListener('abort', abort, { once: true });
      this.ftp.trackProgress(info => progress(info.bytes));
      try {
        if (direction === 'upload') await this.ftp.uploadFrom(local, remote);
        else await this.ftp.downloadTo(local, remote);
      } finally { this.ftp.trackProgress(); signal.removeEventListener('abort', abort); }
    }
  }
  close() {
    this.closed = true;
    for (const stream of this.streams) stream.destroy(new Error('连接已关闭'));
    this.ssh?.end(); this.ftp?.close();
  }
}
module.exports = { Remote };
