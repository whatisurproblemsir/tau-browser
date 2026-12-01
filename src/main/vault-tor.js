const { createHash, randomUUID } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const { promisify } = require('node:util');

const BUNDLE_URL = 'https://dist.torproject.org/torbrowser/16.0.3/tor-expert-bundle-windows-x86_64-16.0.3.tar.gz';
// The archive was verified against the Tor Browser Developers signing key.
const BUNDLE_SHA256 = 'b70cabe2b93b5b1fd144466e42afaabe7a1a470228912657b3b5776e9cb7a9f1';
const TOR_SHA256 = 'a6fddb8087ece9e931b565a7289ed9e4da593c4d76db2ce16406884e83dd82b9';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const unpack = promisify(execFile);

function allocateLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function createVaultTor({ app, session, onDisconnect, allowDownload = true }) {
  let child = null;
  let port = null;
  let starting = null;
  let quitting = false;

  async function getExecutable() {
    if (process.platform === 'darwin') {
      const executable = process.arch === 'arm64' ? '/opt/homebrew/bin/tor' : '/usr/local/bin/tor';
      const stat = await fs.stat(executable).catch(() => null);
      if (!stat?.isFile()) throw new Error('tor-setup-required');
      await fs.access(executable, constants.X_OK);
      return executable;
    }
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('unsupported-platform');
    const folder = path.join(app.getPath('userData'), 'tau-tor', '16.0.3');
    const executable = path.join(folder, 'tor.exe');
    if (digest(await fs.readFile(executable).catch(() => Buffer.alloc(0))) === TOR_SHA256) return executable;

    if (!allowDownload) throw new Error('tor-setup-required');
    const response = await fetch(BUNDLE_URL, { signal: AbortSignal.timeout(90_000), redirect: 'error' });
    if (!response.ok) throw new Error('download-failed');
    const archive = Buffer.from(await response.arrayBuffer());
    if (digest(archive) !== BUNDLE_SHA256) throw new Error('invalid-tor-package');
    await fs.mkdir(folder, { recursive: true });
    const staging = await fs.mkdtemp(path.join(folder, 'extract-'));
    const bundle = path.join(staging, 'tor.tar.gz');
    try {
      await fs.writeFile(bundle, archive);
      const systemTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
      await unpack(systemTar, ['-xf', bundle, '-C', staging, 'tor/tor.exe'], { windowsHide: true, timeout: 25_000 });
      const verified = await fs.readFile(path.join(staging, 'tor', 'tor.exe'));
      if (digest(verified) !== TOR_SHA256) throw new Error('invalid-tor-executable');
      await fs.writeFile(executable, verified);
    } finally {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
    return executable;
  }

  async function connect() {
    const executable = await getExecutable();
    if (quitting) throw new Error('shutting-down');
    const profile = path.join(app.getPath('userData'), 'tau-tor', 'data');
    await fs.mkdir(profile, { recursive: true });
    const configFile = path.join(profile, 'torrc');
    await fs.writeFile(configFile, '');
    const candidate = await allocateLoopbackPort();
    const processHandle = spawn(executable, [
      '-f', configFile, '--SocksPort', `127.0.0.1:${candidate}`, '--DataDirectory', profile,
      '--SafeSocks', '1', '--Log', 'notice stdout',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    child = processHandle;
    processHandle.once('exit', () => {
      if (child !== processHandle) return;
      child = null;
      port = null;
      if (!quitting) onDisconnect();
    });

    await new Promise((resolve, reject) => {
      let tail = '';
      const timeout = setTimeout(() => finish(new Error('bootstrap-timeout')), 90_000);
      const output = (data) => {
        tail = (tail + data.toString()).slice(-2048);
        if (tail.includes('Bootstrapped 100%')) finish();
      };
      const failure = () => finish(new Error('tor-stopped'));
      function finish(error) {
        clearTimeout(timeout);
        processHandle.stdout.removeListener('data', output);
        processHandle.removeListener('exit', failure);
        error ? reject(error) : resolve();
      }
      processHandle.stdout.on('data', output);
      processHandle.once('error', failure);
      processHandle.once('exit', failure);
    });

    const verifier = session.fromPartition(`tau-tor-verification-${randomUUID()}`, { cache: false });
    const config = proxyConfig(candidate);
    try {
      await verifier.setProxy(config);
      const response = await verifier.fetch('https://check.torproject.org/api/ip', {
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok || (await response.json()).IsTor !== true) throw new Error('tor-check-failed');
    } finally {
      await verifier.closeAllConnections().catch(() => {});
    }
    if (child !== processHandle || quitting) throw new Error('tor-stopped');
    port = candidate;
    return port;
  }

  function ensure() {
    if (port && child?.exitCode === null) return Promise.resolve(port);
    if (!starting) starting = connect().catch((error) => {
      child?.kill();
      throw error;
    }).finally(() => { starting = null; });
    return starting;
  }

  function disconnect() {
    const processHandle = child;
    child = null;
    port = null;
    processHandle?.kill();
  }
  app.once('will-quit', () => {
    quitting = true;
    disconnect();
  });
  return { ensure, disconnect };
}

function proxyConfig(port) {
  return { mode: 'fixed_servers', proxyRules: `socks5://127.0.0.1:${port}`, proxyBypassRules: '<-loopback>' };
}

module.exports = { createVaultTor, proxyConfig };

