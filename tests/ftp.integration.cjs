const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { Remote } = require('../src/remote.cjs');

(async () => {
  for (const protocol of ['ftp', 'ftps']) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-ftp-')), remoteRoot = path.join(root, 'remote');
    await fs.mkdir(remoteRoot);
    const server = spawn('python', [path.join(__dirname, 'ftp-server.py'), remoteRoot, protocol === 'ftps' ? 'tls' : 'plain'], { windowsHide: true });
    let remote;
    try {
      let diagnostic = ''; server.stderr.on('data', chunk => { diagnostic += chunk; });
      const port = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { reject(new Error('FTP server timeout: ' + diagnostic)); }, 10000);
        server.stdout.once('data', chunk => { clearTimeout(timeout); resolve(Number(chunk.toString().trim())); });
        server.once('error', e => { clearTimeout(timeout); reject(e); });
        server.once('exit', code => { clearTimeout(timeout); reject(new Error(`FTP server exited ${code}: ${diagnostic}`)); });
      });
      remote = new Remote({ protocol, host: '127.0.0.1', port, username: 'tester', password: 'test-password' });
      if (protocol === 'ftps') {
        const { Client } = require('basic-ftp');
        const trustedCert = await fs.readFile(path.join(root, 'cert.pem'));
        const r = remote;
        r.open = async () => { r.ftp = new Client(10000); await r.ftp.access({ host: '127.0.0.1', port, user: 'tester', password: 'test-password', secure: true, secureOptions: { ca: trustedCert } }); r.home = await r.ftp.pwd(); return r.home; };
      }
      await remote.open(); await remote.mkdir('/测试/empty');
      const bytes = crypto.randomBytes(128 * 1024 + 1), input = path.join(root, 'input.bin'), output = path.join(root, 'output.bin');
      await fs.writeFile(input, bytes);
      const signal = new AbortController().signal;
      await remote.copy('upload', input, '/测试/file.bin', () => {}, signal);
      assert.equal((await remote.list('/测试')).find(e => e.name === 'file.bin').size, bytes.length);
      assert.equal(await remote.exists('/测试/missing'), false);
      await remote.rename('/测试/file.bin', '/测试/报告.bin');
      await remote.copy('download', output, '/测试/报告.bin', () => {}, signal);
      assert.deepEqual(await fs.readFile(output), bytes);
      await remote.remove('/测试', true); assert.equal(await remote.exists('/测试'), false);
      console.log(`PASS: ${protocol.toUpperCase()} 真实协议 / 中文路径 / 二进制上传下载 / 重命名 / 递归删除${protocol === 'ftps' ? ' / TLS 证书校验（本机测试 CA）' : ''}`);
    } finally {
      remote?.close(); const exit = once(server, 'exit'); server.kill(); await exit.catch(() => {});
      await fs.rm(root, { force: true, recursive: true, maxRetries: 5 });
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
