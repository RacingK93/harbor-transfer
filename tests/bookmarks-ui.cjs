const { _electron: electron, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { startSftp } = require('./sftp-server.cjs');

(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-bookmarks-ui-'));
  let application, server, secondServer, page;
  const errors = [];
  const launch = async () => {
    application = await electron.launch({
      ...(process.env.HARBOR_EXECUTABLE ? { executablePath: process.env.HARBOR_EXECUTABLE } : {}),
      args: [process.env.HARBOR_EXECUTABLE ? '--user-data-dir=' + path.join(temp, 'profile') : path.resolve(__dirname, '..')],
      env: { ...process.env, HARBOR_TEST_USER_DATA: path.join(temp, 'profile') }
    });
    page = await application.firstWindow(); page.on('pageerror', e => errors.push(e.message));
    await expect(page.locator('#local-path')).not.toHaveValue('');
  };
  const connect = async (name, port) => {
    await page.locator('#new-connection').click();
    for (const [field, value] of Object.entries({ name, host: '127.0.0.1', port: String(port), username: 'tester', password: 'test-password' })) await page.locator(`#site-form [name=${field}]`).fill(value);
    await page.locator('[name=rememberPassword]').check(); await page.locator('#connect-submit').click();
    await expect(page.locator('#host-dialog')).toBeVisible(); await page.locator('#host-accept').click();
    await expect(page.locator('#connection-status')).toContainText('安全连接已建立'); await expect(page.locator('#remote-path')).toHaveValue('/');
  };
  const go = async directory => { await page.locator('#remote-path').fill(directory); await page.locator('#remote-path').press('Enter'); await expect(page.locator('#remote-refresh')).not.toHaveClass(/spin/); };
  const save = async name => { await page.locator('#bookmark-name').fill(name); await page.locator('#bookmark-save').click(); await expect(page.locator('#bookmark-dialog')).not.toBeVisible(); };
  try {
    const root = path.join(temp, 'remote'); const second = path.join(temp, 'second');
    await fs.mkdir(path.join(root, 'opt', 'app'), { recursive: true }); await fs.mkdir(path.join(root, 'opt', 'logs'));
    await fs.mkdir(second); await fs.writeFile(path.join(root, 'opt', 'app', 'hello.txt'), 'bookmarked directory');
    await fs.mkdir(path.join(temp, 'profile'));
    await fs.writeFile(path.join(temp, 'profile', 'settings.json'), JSON.stringify({ sites: [], hosts: {} }));
    server = await startSftp(root); secondServer = await startSftp(second);
    await launch(); await expect(page.locator('#bookmark-current')).toBeDisabled(); await expect(page.locator('#bookmarks-bar')).not.toBeVisible();
    await connect('服务器一', server.port);
    await go('/opt'); await expect(page.locator('#remote-list')).toContainText('app');
    await page.locator('#bookmark-current').click(); await save('部署入口');
    await expect(page.locator('#bookmark-current')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bookmark-chip')).toHaveCount(1);
    await go('/'); await page.getByRole('button', { name: '部署入口', exact: true }).click();
    await expect(page.locator('#remote-path')).toHaveValue('/opt');
    await go('/'); await page.locator('.bookmark-chip').focus(); await page.locator('.bookmark-chip').press('Enter');
    await expect(page.locator('#remote-path')).toHaveValue('/opt');
    await page.locator('#remote-list tr[data-path]').filter({ hasText: 'app' }).click({ button: 'right' });
    await page.getByRole('button', { name: '收藏此目录', exact: true }).click(); await save('应用目录');
    await expect(page.locator('.bookmark-chip')).toHaveCount(2);
    await page.locator('#manage-bookmarks').click(); await page.getByRole('button', { name: '编辑 部署入口', exact: true }).click();
    await page.locator('#bookmark-name').fill('服务日志'); await page.locator('#bookmark-path').fill('/opt/logs'); await page.locator('#bookmark-save').click();
    await expect(page.locator('#bookmark-dialog')).not.toBeVisible(); await expect(page.locator('#bookmarks-list')).toContainText('/opt/logs');
    await page.getByRole('button', { name: '编辑 服务日志', exact: true }).click(); await page.locator('#bookmark-path').fill('/opt/app'); await page.locator('#bookmark-save').click();
    await expect(page.locator('#bookmark-error')).toContainText('已经收藏'); await page.locator('#bookmark-dialog .close-dialog').first().click();
    await page.getByRole('button', { name: '编辑 服务日志', exact: true }).click(); await page.locator('#bookmark-delete').click();
    await expect(page.locator('#bookmarks-list .bookmark-row')).toHaveCount(1);
    assert.equal((await fs.stat(path.join(root, 'opt', 'logs'))).isDirectory(), true);
    await page.locator('#bookmarks-dialog .close-dialog').first().click();
    await application.close(); application = null; await launch();
    await page.locator('.site-item').filter({ hasText: '服务器一' }).click();
    await expect(page.locator('.bookmark-chip')).toHaveText('应用目录');
    await page.locator('.bookmark-chip').click(); await expect(page.locator('#remote-path')).toHaveValue('/opt/app');
    await expect(page.locator('#remote-list')).toContainText('hello.txt');
    await page.locator('#disconnect').click(); await expect(page.locator('#bookmarks-bar')).not.toBeVisible();
    await connect('服务器二', secondServer.port); await expect(page.locator('.bookmark-chip')).toHaveCount(0);
    await page.locator('#disconnect').click(); await page.locator('.site-item').filter({ hasText: '服务器一' }).click();
    await expect(page.locator('.bookmark-chip')).toHaveText('应用目录');
    await page.locator('.bookmark-chip').click(); await expect(page.locator('#remote-path')).toHaveValue('/opt/app');
    await fs.mkdir(path.resolve('test-results'), { recursive: true });
    await page.screenshot({ path: path.resolve('test-results/bookmarks.png') });
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1060, 720));
    await page.locator('#manage-bookmarks').click();
    await expect(page.getByRole('button', { name: '编辑 应用目录', exact: true })).toBeVisible();
    await page.screenshot({ path: path.resolve('test-results/bookmarks-manager.png') });
    await page.locator('#bookmarks-dialog .close-dialog').first().click();
    // A saved path may disappear on the server. A failed jump keeps the current listing.
    await go('/'); await fs.rename(path.join(root, 'opt', 'app'), path.join(root, 'opt', 'moved'));
    await page.locator('.bookmark-chip').click(); await expect(page.locator('.toast.error').last()).toBeVisible();
    await expect(page.locator('#remote-path')).toHaveValue('/'); await expect(page.locator('#remote-list')).toContainText('opt');
    await page.locator('#manage-bookmarks').click(); await page.getByRole('button', { name: '移除 应用目录', exact: true }).click();
    await expect(page.locator('#bookmarks-list .bookmark-row')).toHaveCount(0);
    await expect(page.locator('.bookmark-chip')).toHaveCount(0);
    assert.equal((await fs.stat(path.join(root, 'opt', 'moved'))).isDirectory(), true);
    assert.deepEqual(errors, []);
    console.log('PASS: 目录收藏 / 右键收藏 / 快捷跳转 / 名称与路径编辑 / 重复校验 / 移除不删目录 / 重启持久化 / 服务器隔离 / 失效目录处理 / 旧配置兼容');
  } finally {
    if (application) await application.close();
    if (server) await server.close(); if (secondServer) await secondServer.close();
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
