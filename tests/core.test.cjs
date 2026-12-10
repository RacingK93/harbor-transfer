const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Store } = require('../src/store.cjs');
const { Transfers, safeName, safeLocalName } = require('../src/transfers.cjs');

test('拒绝目录穿越及 Windows 保留文件名', () => {
  for (const name of ['..', '../escape', 'a/b', 'a\\b', 'a\0b']) assert.throws(() => safeName(name));
  for (const name of ['CON', 'nul.txt', 'LPT1.log', 'foo.', 'foo ', 'a:b', 'x?']) assert.throws(() => safeLocalName(name));
  assert.equal(safeLocalName('报告 2026.txt'), '报告 2026.txt');
});

test('站点密码密文持久化、读取不泄漏、取消记忆移除凭据', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-store-')); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const encryption = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value).map(b => b ^ 0x55), decryptString: value => Buffer.from(value).map(b => b ^ 0x55).toString() };
  const store = new Store(dir, encryption); await store.load();
  const id = await store.saveSite({ name: '测试', protocol: 'sftp', host: 'localhost', password: 'SECRET-123', passphrase: 'PRIVATE', rememberPassword: true });
  assert.equal((await fs.readFile(store.file, 'utf8')).includes('SECRET-123'), false);
  assert.equal(JSON.stringify(store.publicSites()).includes('secret'), false);
  assert.equal(store.hydrate({ id }).password, 'SECRET-123');
  const reloaded = new Store(dir, encryption); await reloaded.load(); assert.equal(reloaded.hydrate({ id }).passphrase, 'PRIVATE');
  await reloaded.saveSite({ id, name: '测试', rememberPassword: false }); assert.equal(reloaded.hydrate({ id }).password, '');
});

class DiskRemote {
  constructor(root) { this.root = root; this.tail = Promise.resolve(); }
  file(remote) { return path.join(this.root, ...remote.split('/').filter(Boolean)); }
  exclusive(fn) { const p = this.tail.then(fn); this.tail = p.catch(() => {}); return p; }
  async exists(file) { return fs.lstat(this.file(file)).then(() => true, () => false); }
  async list(dir) {
    return Promise.all((await fs.readdir(this.file(dir))).map(async name => {
      const file = path.posix.join(dir, name), stat = await fs.lstat(this.file(file));
      return { name, path: file, size: stat.size, isDirectory: stat.isDirectory(), isLink: stat.isSymbolicLink() };
    }));
  }
  async mkdir(dir) { await fs.mkdir(this.file(dir), { recursive: true }); }
  async copy(direction, local, remote, progress, signal) {
    signal.throwIfAborted();
    if (this.failCopy) { await fs.writeFile(direction === 'upload' ? this.file(remote) : local, 'partial'); throw new Error('simulated network failure'); }
    const source = direction === 'upload' ? local : this.file(remote), target = direction === 'upload' ? this.file(remote) : local;
    const data = await fs.readFile(source); await fs.writeFile(target, data); progress(data.length);
  }
  async rename(from, to) { await fs.rename(this.file(from), this.file(to)); }
  async remove(file) { await fs.rm(this.file(file), { force: true }); }
}
async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-transfer-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const local = path.join(root, 'local'), remote = path.join(root, 'remote'), download = path.join(root, 'download');
  await Promise.all([local, remote, download].map(p => fs.mkdir(p)));
  const r = new DiskRemote(remote), logs = [];
  let done;
  const queue = new Transfers(() => r, jobs => { if (jobs.length && jobs.every(j => !['running', 'queued'].includes(j.status))) done?.(); }, (_l, message) => logs.push(message));
  const enqueue = async options => { const finished = new Promise(resolve => { done = resolve; }); queue.enqueue(options); await finished; return queue.jobs.at(-1); };
  return { local, remote, download, r, queue, enqueue, logs };
}
test('目录递归上传下载保持字节一致，空目录保留，同名默认跳过', async t => {
  const s = await setup(t);
  await fs.mkdir(path.join(s.local, '项目', 'empty'), { recursive: true });
  const bytes = Buffer.from(Array.from({ length: 10000 }, (_, i) => i % 256));
  await fs.writeFile(path.join(s.local, '项目', '报告.bin'), bytes);
  const first = await s.enqueue({ direction: 'upload', entries: [{ name: '项目', path: path.join(s.local, '项目') }], destination: '/' });
  assert.equal(first.status, 'completed'); assert.equal(first.files, 1); assert.deepEqual(await fs.readFile(path.join(s.remote, '项目', '报告.bin')), bytes);
  assert.equal((await fs.stat(path.join(s.remote, '项目', 'empty'))).isDirectory(), true);
  await fs.writeFile(path.join(s.remote, '项目', '报告.bin'), 'keep');
  const skipped = await s.enqueue({ direction: 'upload', entries: [{ name: '项目', path: path.join(s.local, '项目') }], destination: '/' });
  assert.equal(skipped.skipped, 1); assert.equal(await fs.readFile(path.join(s.remote, '项目', '报告.bin'), 'utf8'), 'keep');
  const overwrite = await s.enqueue({ direction: 'upload', entries: [{ name: '项目', path: path.join(s.local, '项目') }], destination: '/', conflict: 'overwrite' });
  assert.equal(overwrite.status, 'completed');
  const downloaded = await s.enqueue({ direction: 'download', entries: [{ name: '项目', path: '/项目' }], destination: s.download });
  assert.equal(downloaded.status, 'completed'); assert.deepEqual(await fs.readFile(path.join(s.download, '项目', '报告.bin')), bytes);
});
test('失败传输保留原文件并清理临时文件', async t => {
  const s = await setup(t);
  await fs.writeFile(path.join(s.local, 'file.txt'), 'new'); await fs.writeFile(path.join(s.remote, 'file.txt'), 'original'); s.r.failCopy = true;
  const job = await s.enqueue({ direction: 'upload', entries: [{ name: 'file.txt', path: path.join(s.local, 'file.txt') }], destination: '/', conflict: 'overwrite' });
  assert.equal(job.status, 'failed'); assert.equal(await fs.readFile(path.join(s.remote, 'file.txt'), 'utf8'), 'original');
  assert.deepEqual(await fs.readdir(s.remote), ['file.txt']);
});
test('取消等待任务，后续清除仅移除终态任务', async t => {
  const s = await setup(t); s.queue.running = true;
  s.queue.enqueue({ direction: 'upload', entries: [{ name: 'a', path: path.join(s.local, 'a') }, { name: 'b', path: path.join(s.local, 'b') }], destination: '/' });
  s.queue.cancel(s.queue.jobs[0].id); assert.equal(s.queue.jobs[0].status, 'cancelled');
  s.queue.clear(); assert.equal(s.queue.jobs.length, 1); assert.equal(s.queue.jobs[0].status, 'queued');
});
