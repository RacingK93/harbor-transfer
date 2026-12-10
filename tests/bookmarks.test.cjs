const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Store } = require('../src/store.cjs');
const server = { protocol: 'sftp', host: 'example.test', port: 22, username: 'root' };

async function setup(t, legacy = false) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-bookmarks-'));
  t.after(() => fs.rm(dir, { force: true, recursive: true }));
  if (legacy) await fs.writeFile(path.join(dir, 'settings.json'), JSON.stringify({ sites: [{ id: 'old-site', name: '已有站点', secret: 'existing-encrypted-password' }], hosts: { 'example.test:22': 'SHA256:existing' } }));
  const store = new Store(dir, {}); await store.load(); return { dir, store };
}
test('旧配置平滑升级，收藏重启保留，已有站点、密文和指纹不变', async t => {
  const { dir, store } = await setup(t, true);
  assert.deepEqual(store.listBookmarks(server), []);
  await store.saveBookmark(server, { name: '部署目录', path: '/opt//app/../deploy/' });
  const reloaded = new Store(dir, {}); await reloaded.load();
  assert.equal(reloaded.listBookmarks(server)[0].path, '/opt/deploy');
  assert.equal(reloaded.listBookmarks(server)[0].name, '部署目录');
  assert.equal(reloaded.data.sites[0].secret, 'existing-encrypted-password');
  assert.equal(reloaded.data.hosts['example.test:22'], 'SHA256:existing');
});
test('收藏隔离服务器、协议、端口和用户名，主机名大小写一致', async t => {
  const { store } = await setup(t);
  await store.saveBookmark(server, { name: '应用', path: '/opt/app' });
  assert.equal(store.listBookmarks({ ...server, host: 'EXAMPLE.TEST' }).length, 1);
  for (const other of [{ host: 'other.test' }, { protocol: 'ftp' }, { port: 2222 }, { username: 'deploy' }, { username: 'ROOT' }]) {
    const different = { ...server, ...other };
    assert.deepEqual(store.listBookmarks(different), []);
    await store.saveBookmark(different, { name: '另一台', path: '/opt/app' });
    assert.equal(store.listBookmarks(different)[0].name, '另一台');
  }
  assert.equal(store.listBookmarks(server)[0].name, '应用');
});
test('同路径不重复，编辑与移除只影响当前服务器的收藏', async t => {
  const { store } = await setup(t);
  await store.saveBookmark(server, { name: '应用', path: '/opt/app' });
  const [first] = await store.saveBookmark(server, { name: '新名称', path: '/opt/app/' });
  assert.equal(store.listBookmarks(server).length, 1);
  assert.equal(first.name, '新名称');
  await store.saveBookmark(server, { name: '日志', path: '/var/log' });
  await assert.rejects(store.saveBookmark(server, { id: first.id, name: '重复', path: '/var/log/' }), /已经收藏/);
  await assert.rejects(store.saveBookmark({ ...server, username: 'another' }, { id: first.id, name: '非法修改', path: '/opt' }), /不存在/);
  await store.deleteBookmark({ ...server, port: 2222 }, first.id);
  assert.equal(store.listBookmarks(server).length, 2);
  await store.saveBookmark(server, { id: first.id, name: '部署', path: '/srv/app' });
  assert.equal(store.listBookmarks(server).find(b => b.id === first.id).path, '/srv/app');
  await store.deleteBookmark(server, first.id);
  assert.deepEqual(store.listBookmarks(server).map(b => b.name), ['日志']);
});
test('拒绝非法收藏，支持根目录和含空格中文路径', async t => {
  const { store } = await setup(t);
  for (const input of [{ name: '', path: '/opt' }, { name: ' '.repeat(4), path: '/opt' }, { name: 'a'.repeat(81), path: '/' }, { name: 'app', path: 'relative/path' }, { name: 'app', path: '/opt\0app' }, { name: 'app', path: '/opt\napp' }]) await assert.rejects(store.saveBookmark(server, input));
  await store.saveBookmark(server, { name: '根目录', path: '/' });
  await store.saveBookmark(server, { name: '中文资料', path: '/中文 目录/资料' });
  assert.deepEqual(store.listBookmarks(server).map(b => b.path), ['/', '/中文 目录/资料']);
});
