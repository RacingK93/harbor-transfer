const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const posix = path.posix;

function safeName(name) {
  if (!name || name === '.' || name === '..' || /[\\/\x00-\x1f]/.test(name)) throw new Error(`不安全的文件名：${name}`);
  return name;
}
function safeLocalName(name) {
  safeName(name);
  if (/[<>:"|?*]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) throw new Error(`Windows 不支持此文件名：${name}`);
  return name;
}
class Transfers {
  constructor(getRemote, changed, log) { this.getRemote = getRemote; this.changed = changed; this.log = log; this.jobs = []; this.running = false; }
  enqueue({ direction, entries, destination, conflict = 'skip' }) {
    if (!['upload', 'download'].includes(direction) || !Array.isArray(entries) || !entries.length) throw new Error('无效的传输任务');
    if (!this.getRemote()) throw new Error('请先连接服务器');
    if (this.jobs.filter(j => ['queued', 'running'].includes(j.status)).length + entries.length > 500) throw new Error('队列最多容纳 500 个待处理任务');
    for (const entry of entries) {
      safeName(entry.name);
      this.jobs.push({ id: crypto.randomUUID(), direction, source: entry.path, name: entry.name, destination,
        conflict, status: 'queued', transferred: 0, total: 0, files: 0, skipped: 0, speed: 0, error: '', created: Date.now() });
    }
    this.notify(); void this.process();
  }
  notify() { this.changed(this.jobs.map(({ controller, ...job }) => job)); }
  cancel(id) {
    for (const job of this.jobs) if ((!id || job.id === id) && ['queued', 'running'].includes(job.status)) {
      if (job.status === 'queued') job.status = 'cancelled'; else job.controller?.abort();
    }
    this.notify();
  }
  clear() { this.jobs = this.jobs.filter(j => ['queued', 'running'].includes(j.status)); this.notify(); }
  async process() {
    if (this.running) return;
    this.running = true;
    try {
      let job;
      while ((job = this.jobs.find(j => j.status === 'queued'))) {
        const remote = this.getRemote();
        if (!remote) { job.status = 'failed'; job.error = '连接已断开'; this.notify(); continue; }
        job.status = 'running'; job.controller = new AbortController(); job.started = Date.now(); this.notify();
        try {
          await remote.exclusive(() => this.run(job, remote));
          job.status = 'completed';
          this.log('success', `${job.direction === 'upload' ? '上传' : '下载'}完成：${job.name}${job.skipped ? `（跳过 ${job.skipped} 项）` : ''}`);
        } catch (e) {
          job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
          job.error = job.status === 'cancelled' ? '已取消' : e.message;
          this.log(job.status === 'cancelled' ? 'info' : 'error', `${job.name}：${job.error}`);
        } finally { delete job.controller; job.speed = 0; this.notify(); }
      }
    } finally { this.running = false; }
  }
  async run(job, remote) {
    const signal = job.controller.signal;
    const items = [];
    const walk = async (source, target, depth = 0, knownEntry = null) => {
      signal.throwIfAborted();
      if (depth > 64 || items.length > 50000) throw new Error('目录过深或文件数超过 50,000');
      let entry, children;
      if (job.direction === 'upload') {
        const stat = await fs.lstat(source);
        entry = { isLink: stat.isSymbolicLink(), isDirectory: stat.isDirectory(), size: stat.size };
        if (entry.isDirectory && !entry.isLink) children = (await fs.readdir(source)).map(name => ({ name, path: path.join(source, name) }));
      } else {
        entry = knownEntry || (await remote.list(posix.dirname(source))).find(e => e.name === posix.basename(source));
        if (!entry) throw new Error(`文件不存在：${source}`);
        if (entry.isDirectory && !entry.isLink) children = await remote.list(source);
      }
      if (entry.isLink) { job.skipped++; return; }
      items.push({ source, target, directory: entry.isDirectory, size: entry.isDirectory ? 0 : entry.size });
      if (!entry.isDirectory) job.total += entry.size;
      if (children) for (const child of children) {
        if (job.direction === 'download') safeLocalName(child.name); else safeName(child.name);
        await walk(child.path, job.direction === 'upload' ? posix.join(target, child.name) : path.join(target, child.name), depth + 1, job.direction === 'download' ? child : null);
      }
    };
    if (job.direction === 'download') safeLocalName(job.name);
    await walk(job.source, job.direction === 'upload' ? posix.join(job.destination, job.name) : path.join(job.destination, job.name));
    this.notify();
    let lastNotify = 0;
    for (const item of items) {
      signal.throwIfAborted();
      if (item.directory) {
        if (job.direction === 'upload') await remote.mkdir(item.target);
        else {
          const existing = await fs.lstat(item.target).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
          if (existing?.isSymbolicLink()) throw new Error('目标包含符号链接或目录联接，已停止以避免写入其他位置');
          await fs.mkdir(item.target, { recursive: true });
        }
        continue;
      }
      const exists = job.direction === 'upload' ? await remote.exists(item.target) : await fs.lstat(item.target).then(() => true, e => { if (e.code === 'ENOENT') return false; throw e; });
      if (exists && job.conflict !== 'overwrite') { job.skipped++; job.transferred += item.size; continue; }
      const temporary = `${item.target}.harbor-${job.id}.part`;
      const before = job.transferred;
      job.current = job.direction === 'upload' ? posix.basename(item.target) : path.basename(item.target);
      try {
        await remote.copy(job.direction, job.direction === 'upload' ? item.source : temporary, job.direction === 'upload' ? temporary : item.source, bytes => {
          job.transferred = before + bytes;
          job.speed = job.transferred / Math.max((Date.now() - job.started) / 1000, 0.1);
          if (Date.now() - lastNotify > 120) { lastNotify = Date.now(); this.notify(); }
        }, signal);
        signal.throwIfAborted();
        if (job.direction === 'upload') {
          if (job.conflict !== 'overwrite' && await remote.exists(item.target)) { await remote.remove(temporary); job.skipped++; job.transferred = before + item.size; continue; }
          await remote.rename(temporary, item.target);
        }
        else {
          if (job.conflict === 'overwrite') await fs.rename(temporary, item.target);
          else { await fs.link(temporary, item.target); await fs.unlink(temporary); }
        }
        job.transferred = before + item.size; job.files++;
      } catch (e) {
        if (job.direction === 'upload') { try { await remote.remove(temporary); } catch {} }
        else await fs.rm(temporary, { force: true }).catch(() => {});
        throw e;
      }
      this.notify();
    }
  }
}
module.exports = { Transfers, safeName, safeLocalName };
