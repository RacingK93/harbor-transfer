const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { startSftp } = require('./sftp-server.cjs');
const { Remote } = require('../src/remote.cjs');

test('真实 SFTP：主机指纹、认证、列表、二进制上传下载、重命名和递归删除', { timeout: 20000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-sftp-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const server = await startSftp(root); t.after(() => server.close());
  let keySeen = false;
  const remote = new Remote({ protocol: 'sftp', host: '127.0.0.1', port: server.port, username: 'tester', password: 'test-password' }, key => { keySeen = Buffer.isBuffer(key); return true; });
  t.after(() => remote.close());
  assert.equal(await remote.open(), '/'); assert.equal(keySeen, true);
  await remote.mkdir('/资料/empty');
  const original = crypto.randomBytes(256 * 1024 + 13), input = path.join(root, 'input.bin'), output = path.join(root, 'output.bin');
  await fs.writeFile(input, original);
  const progress = []; const signal = new AbortController().signal;
  await remote.copy('upload', input, '/资料/file.bin', bytes => progress.push(bytes), signal);
  assert.equal(progress.at(-1), original.length);
  const listing = await remote.list('/资料'); assert.equal(listing.find(e => e.name === 'file.bin').size, original.length); assert.equal(listing.find(e => e.name === 'empty').isDirectory, true);
  assert.equal(await remote.exists('/资料/missing'), false);
  await remote.rename('/资料/file.bin', '/资料/报告.bin');
  await remote.copy('download', output, '/资料/报告.bin', () => {}, signal);
  assert.deepEqual(await fs.readFile(output), original);
  await remote.remove('/资料', true); assert.equal(await remote.exists('/资料'), false);
});
test('真实 SFTP：拒绝主机指纹时不允许连接', { timeout: 10000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-reject-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const server = await startSftp(root); t.after(() => server.close());
  const remote = new Remote({ protocol: 'sftp', host: '127.0.0.1', port: server.port, username: 'tester', password: 'test-password' }, () => false);
  t.after(() => remote.close()); await assert.rejects(remote.open(), /verification|denied|closed/i);
});
