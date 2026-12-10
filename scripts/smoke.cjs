const { _electron: electron, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-smoke-'));
  let application;
  try {
    application = await electron.launch({ executablePath: process.argv[2] || path.resolve('release/version-1.1.1/win-unpacked/Harbor.exe'), args: ['--user-data-dir=' + directory], timeout: 20000 });
    const page = await application.firstWindow();
    await expect(page.locator('#local-path')).not.toHaveValue('');
    const version = await application.evaluate(({ app }) => app.getVersion());
    await expect(page).toHaveTitle(`Harbor v${version} · 文件传输`);
    await expect(page.locator('.brand-version')).toHaveText(`v${version}`);
    const title = await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
    if (title !== `Harbor v${version} · 文件传输`) throw new Error('窗口标题未显示当前版本：' + title);
    await expect(page.locator('#connection-status')).toContainText('尚未连接');
    await page.locator('#new-connection').click(); await expect(page.locator('#site-dialog')).toBeVisible();
    await page.locator('#site-dialog .close-dialog').click();
    await page.screenshot({ path: path.resolve('test-results/release.png') });
    console.log(`PASS: 发布版启动 / 原生窗口标题与左上角版本 v${version} / 本地目录读取 / 中文界面 / 连接对话框`);
  } finally {
    if (application) await application.close();
    await fs.rm(directory, { force: true, recursive: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
