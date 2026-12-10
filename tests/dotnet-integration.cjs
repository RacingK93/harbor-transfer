const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { startSftp } = require('./sftp-server.cjs');

(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harbor-dotnet-tests-'));
  const peers = [];
  let sftp;
  try {
    for (const name of ['sftp', 'ftp', 'ftps']) await fs.mkdir(path.join(root, name));
    sftp = await startSftp(path.join(root, 'sftp'));
    async function startFtp(name) {
      const child = spawn('python', [path.join(__dirname, 'ftp-server.py'), path.join(root, name), name === 'ftps' ? 'tls' : 'plain'], { windowsHide: true }); peers.push(child);
      return new Promise((resolve, reject) => {
        let errors = ''; child.stderr.on('data', d => { errors += d; });
        const timer = setTimeout(() => reject(new Error(errors || 'FTP test server timeout')), 10000);
        child.stdout.once('data', d => { clearTimeout(timer); resolve(Number(d.toString().trim())); });
        child.once('error', e => { clearTimeout(timer); reject(e); });
      });
    }
    const ftp = await startFtp('ftp'), ftps = await startFtp('ftps');
    const localSdk = path.resolve('.tools/dotnet/dotnet.exe');
    const sdk = process.env.HARBOR_DOTNET || await fs.access(localSdk).then(() => localSdk, () => 'dotnet');
    const child = spawn(sdk, ['run', '--project', 'dotnet/Harbor.Tests', '--', root, String(sftp.port), String(ftp), String(ftps)], { stdio: 'inherit', windowsHide: true, env: { ...process.env, HTTPS_PROXY: 'http://127.0.0.1:7890', HTTP_PROXY: 'http://127.0.0.1:7890' } });
    const [code] = await once(child, 'exit'); if (code !== 0) throw new Error('.NET tests failed: ' + code);
  } finally {
    if (sftp) await sftp.close();
    for (const child of peers) { if (child.exitCode != null) continue; const ended = once(child, 'exit'); child.kill(); await ended; }
    await fs.rm(root, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
