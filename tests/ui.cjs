const { _electron: electron, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { startSftp } = require('./sftp-server.cjs');

(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-ui-'));
  let application, server;
  try {
    const remote = path.join(temp, 'remote'), local = path.join(temp, 'local'), downloads = path.join(temp, 'downloads');
    await Promise.all([remote, local, downloads].map(p => fs.mkdir(p)));
    const bytes = crypto.randomBytes(128 * 1024 + 7);
    await fs.writeFile(path.join(local, '测试文件.bin'), bytes); await fs.writeFile(path.join(remote, '欢迎.txt'), 'Hello Harbor');
    server = await startSftp(remote);
    application = await electron.launch({
      ...(process.env.HARBOR_EXECUTABLE ? { executablePath: process.env.HARBOR_EXECUTABLE } : {}),
      args: [process.env.HARBOR_EXECUTABLE ? '--user-data-dir=' + path.join(temp, 'profile') : path.resolve(__dirname, '..')],
      env: { ...process.env, HARBOR_TEST_USER_DATA: path.join(temp, 'profile') }
    });
    const page = await application.firstWindow(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await expect(page.locator('#local-path')).not.toHaveValue('');
    await page.locator('#local-path').fill(local); await page.locator('#local-path').press('Enter');
    await expect(page.locator('#local-list')).toContainText('测试文件.bin');
    await page.locator('#new-connection').click();
    await page.locator('[name=name]').fill('本地集成测试'); await page.locator('[name=host]').fill('127.0.0.1');
    await page.locator('[name=port]').fill(String(server.port)); await page.locator('[name=username]').fill('tester');
    await page.locator('[name=password]').fill('test-password');
    await page.locator('[name=rememberPassword]').check();
    await page.locator('#connect-submit').click();
    await expect(page.locator('#host-dialog')).toBeVisible(); await page.locator('#host-accept').click();
    await expect(page.locator('#connection-status')).toContainText('安全连接已建立');
    await expect(page.locator('#remote-list')).toContainText('欢迎.txt');
    const settings = await fs.readFile(path.join(temp, 'profile', 'settings.json'), 'utf8');
    if (settings.includes('test-password') || !JSON.parse(settings).sites[0].secret) throw new Error('密码未正确加密保存');
    await page.locator('#local-list tr').filter({ hasText: '测试文件.bin' }).click();
    await page.locator('#upload').click(); await page.locator('#action-form [type=submit]').click();
    await expect(page.locator('#queue-content')).toContainText('已完成');
    await expect(page.locator('#remote-list')).toContainText('测试文件.bin');
    if (!bytes.equals(await fs.readFile(path.join(remote, '测试文件.bin')))) throw new Error('上传文件内容不一致');
    await page.locator('#local-path').fill(downloads); await page.locator('#local-path').press('Enter');
    await expect(page.locator('#local-path')).toHaveValue(downloads);
    await expect(page.locator('#local-list')).toContainText('这个文件夹还是空的');
    await page.locator('#remote-list tr').filter({ hasText: '测试文件.bin' }).click();
    await page.locator('#download').click(); await page.locator('#action-form [type=submit]').click();
    await expect(page.locator('#queue-content .job-status.completed')).toHaveCount(2);
    await expect(page.locator('#local-list')).toContainText('测试文件.bin');
    if (!bytes.equals(await fs.readFile(path.join(downloads, '测试文件.bin')))) throw new Error('下载文件内容不一致');
    await page.locator('#remote-mkdir').click(); await page.locator('#action-value').fill('新目录'); await page.locator('#action-form [type=submit]').click();
    await expect(page.locator('#remote-list')).toContainText('新目录');
    await page.locator('#remote-list tr').filter({ hasText: '新目录' }).click(); await page.keyboard.press('F2');
    await page.locator('#action-value').fill('已重命名'); await page.locator('#action-form [type=submit]').click();
    await expect(page.locator('#remote-list')).toContainText('已重命名');
    await page.locator('#remote-filter').fill('欢迎'); await expect(page.locator('#remote-list tr[data-path]')).toHaveCount(1);
    await page.locator('#remote-filter').fill('');
    await page.locator('#new-connection').click(); await page.locator('#site-form [name=protocol]').selectOption('ftp');
    await expect(page.locator('#ftp-warning')).toBeVisible(); await expect(page.locator('[name=port]')).toHaveValue('21');
    await page.locator('#site-dialog .close-dialog').click();
    await fs.mkdir(path.resolve('test-results'), { recursive: true });
    await page.screenshot({ path: path.resolve('test-results/connected.png') });
    await page.locator('#disconnect').click(); await expect(page.locator('#connection-status')).toContainText('尚未连接');
    await page.locator('.site-item').click();
    await expect(page.locator('#connection-status')).toContainText('安全连接已建立');
    await expect(page.locator('#host-dialog')).not.toBeVisible();
    await expect(page.locator('#remote-list')).toContainText('欢迎.txt');
    await page.locator('#disconnect').click(); await expect(page.locator('#connection-status')).toContainText('尚未连接');
    await page.screenshot({ path: path.resolve('test-results/workspace.png') });
    await page.locator('#new-connection').click();
    await page.screenshot({ path: path.resolve('test-results/connection-dialog.png') });
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: Electron 真实界面 / SFTP 指纹确认 / Windows 密码加密与站点重连 / 上传下载字节一致 / 新建目录 / 重命名 / 搜索 / 协议切换 / 断开连接 / 无页面错误');
  } finally {
    if (application) await application.close();
    if (server) await server.close();
    await fs.rm(temp, { force: true, recursive: true, maxRetries: 5, retryDelay: 100 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
