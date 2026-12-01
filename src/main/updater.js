// Automatic updates via electron-updater.
// The feed (latest.yml + installer) lives at the "publish" URL in package.json.
// electron-updater checks the SHA-512 of the download against latest.yml before
// installing, so a corrupted or swapped file is rejected.
const { ipcMain } = require('electron');
const semver = require('semver');
const fs = require('node:fs');
const path = require('node:path');
const { net } = require('electron');
const { verifyUpdateManifest, authorizeUpdate, fetchSignedManifest, hashInstaller } = require('./signed-update');

let status = { state: 'idle', version: null, percent: 0, message: '' };
let autoUpdater = null;
let downloadedFile = '';

// The NSIS installer doesn't relaunch Tau after a silent update, so a small
// hidden helper does it: wait for Tau to exit, wait for the installer to finish,
// then start Tau (unless something already started it).
function dirBytes(dir) {
  const fs = require('fs');
  const path = require('path');
  let total = 0;
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else { try { total += fs.statSync(full).size; } catch {} }
    }
  };
  walk(dir);
  return total;
}

function spawnRelauncher(app, lang = 'en') {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const path = require('path');
  const fs = require('fs');
  const os = require('os');
  const { execFileSync } = require('child_process');
  const installerName = downloadedFile ? path.basename(downloadedFile, path.extname(downloadedFile)) : '';
  const instDir = path.dirname(process.execPath);
  let script = '';
  try { script = fs.readFileSync(path.join(__dirname, 'update-helper.ps1'), 'utf8'); } catch { return; }
  const helperFile = path.join(os.tmpdir(), `tau-update-helper-${process.pid}.ps1`);
  const env = {
    TAU_PID: String(process.pid),
    TAU_EXE: process.execPath,
    TAU_INSTALLER: installerName,
    TAU_INSTDIR: instDir,
    TAU_EXPECTED_BYTES: String(dirBytes(instDir)),
    TAU_LANG: lang === 'ko' ? 'ko' : 'en',
    TAU_HELPER_FILE: helperFile,
  };
  const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
  const NL = String.fromCharCode(10);
  const fullScript = '\ufeff' + Object.entries(env).map(([k, v]) => `$env:${k} = ${q(v)}`).join(NL) + NL + script;
  try {
    fs.writeFileSync(helperFile, fullScript, 'utf8');
  } catch {
    return;
  }
  // Started via WMI with a short -File command line (avoiding WMI 8KB/16KB command limits)
  // and explicit -STA so WPF XAML ShowDialog() runs cleanly independent of Tau.
  const helperCmd = `powershell.exe -STA -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${helperFile}"`;
  const launcher = "$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; "
    + "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:TAU_HELPER_CMD; ProcessStartupInformation = $si }; $r.ReturnValue";
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', launcher], {
      env: { ...process.env, TAU_HELPER_CMD: helperCmd }, windowsHide: true, timeout: 10000,
    });
  } catch {}
}

function initUpdater({ app, broadcast, devMode = false, channel = 'latest', beforeInstall = () => {}, getLanguage = () => 'en' }) {
  const signedWindows = process.platform === 'win32';
  let approved = null;
  let publicKey;
  let feed;
  let installing = false;
  const isNewer = (version) => Boolean(semver.valid(version) && semver.gt(version, app.getVersion()));
  const set = (next) => {
    status = { ...status, ...next };
    broadcast('update:status', status);
  };

  ipcMain.handle('update:get-status', () => status);
  ipcMain.handle('update:check', async () => {
    if (!autoUpdater) return status;
    try { await autoUpdater.checkForUpdates(); } catch (err) { set({ state: 'error', message: String(err.message || err).slice(0, 160) }); }
    return status;
  });
  // 'beta' gets pre-release builds (beta.yml); 'latest' gets stable ones.
  const selectChannel = (value) => process.platform !== 'darwin' && value === 'beta' ? 'beta' : 'latest';
  let currentChannel = selectChannel(channel);
  const applyChannel = () => {
    if (!autoUpdater) return;
    autoUpdater.channel = currentChannel;
    autoUpdater.allowPrerelease = currentChannel === 'beta';
    autoUpdater.allowDowngrade = false;
  };
  ipcMain.handle('update:set-channel', async (_e, ch) => {
    if (signedWindows && ['checking', 'downloading', 'ready'].includes(status.state)) return { channel: currentChannel };
    currentChannel = selectChannel(ch);
    applyChannel();
    if (autoUpdater) autoUpdater.checkForUpdates().catch(() => {});
    return { channel: currentChannel };
  });
  ipcMain.handle('update:install', async () => {
    if (autoUpdater && !installing && status.state === 'ready' && isNewer(status.version)) {
      installing = true;
      if (signedWindows) {
        try {
          const actual = await hashInstaller(downloadedFile);
          if (!approved || approved.expiresAt <= Date.now() || actual.sha512 !== approved.sha512 || actual.size !== approved.size) {
            throw new Error('Tau installer failed final signature verification');
          }
        } catch (error) {
          approved = null;
          installing = false;
          set({ state: 'error', message: String(error.message).slice(0, 160) });
          return { ok: false };
        }
      }
      // Silent install, then Tau starts again by itself: no installer window.
      // Everything Tau runs (windows, helper processes, Tor) is shut down first;
      // if a quit handler hangs, Tau exits hard so the installer can replace files.
      setImmediate(() => {
        try { beforeInstall(); } catch {}
        if (process.platform === 'darwin') {
          autoUpdater.quitAndInstall();
          return;
        }
        spawnRelauncher(app, getLanguage());
        const { BrowserWindow } = require('electron');
        for (const w of BrowserWindow.getAllWindows()) { try { w.removeAllListeners('close'); w.destroy(); } catch {} }
        autoUpdater.quitAndInstall(true, true);
        setTimeout(() => app.exit(0), 6000).unref?.();
      });
      return { ok: true };
    }
    return { ok: false };
  });

  if (!app.isPackaged || devMode) {
    status = { state: 'dev', version: app.getVersion(), percent: 0, message: '' };
    return;
  }

  ({ autoUpdater } = require('electron-updater'));
  if (signedWindows) {
    publicKey = fs.readFileSync(path.join(__dirname, 'update-public-key.pem'), 'utf8');
    feed = new URL(require('../../package.json').build.publish[0].url.replace(/\/?$/, '/'));
  }
  autoUpdater.autoDownload = !signedWindows;
  autoUpdater.autoInstallOnAppQuit = !signedWindows;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;
  applyChannel();

  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ state: 'latest', version: app.getVersion(), percent: 0 }));
  autoUpdater.on('update-available', async (info) => {
    if (!isNewer(info?.version)) return;
    set({ state: 'downloading', version: info.version, percent: 0 });
    if (!signedWindows) return;
    try {
      approved = null;
      const envelope = await fetchSignedManifest(new URL(`${currentChannel}.signed.json`, feed), net.fetch);
      const manifest = verifyUpdateManifest(envelope, {
        publicKey, channel: currentChannel, installedVersion: app.getVersion(),
      });
      approved = { ...authorizeUpdate(manifest, info), version: info.version, expiresAt: Date.parse(manifest.expires) };
      await autoUpdater.downloadUpdate();
    } catch (error) {
      approved = null;
      set({ state: 'error', message: String(error.message || error).slice(0, 160) });
    }
  });
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p?.percent || 0) }));
  autoUpdater.on('update-downloaded', async (info) => {
    if (!isNewer(info?.version)) {
      set({ state: 'latest', version: app.getVersion(), percent: 0 });
      return;
    }
    downloadedFile = String(info?.downloadedFile || '');
    if (signedWindows) {
      try {
        if (!approved || approved.version !== info.version || approved.expiresAt <= Date.now()) {
          throw new Error('Tau downloaded installer was not authorized');
        }
        const actual = await hashInstaller(downloadedFile);
        if (!approved || approved.version !== info.version || approved.expiresAt <= Date.now() ||
          actual.sha512 !== approved.sha512 || actual.size !== approved.size) {
          throw new Error('Tau downloaded installer did not pass verification');
        }
      } catch (error) {
        approved = null;
        set({ state: 'error', message: String(error.message || error).slice(0, 160) });
        return;
      }
    }
    set({ state: 'ready', version: info.version, percent: 100 });
  });
  autoUpdater.on('error', (err) => set({ state: 'error', message: String(err?.message || err).slice(0, 160) }));

  // Light, frequent checks: each one is a single ~500-byte request for latest.yml.
  // Checks are skipped while an update is downloading or waiting to install, and
  // event-driven checks (window focus, wake from sleep) are throttled.
  const INTERVAL_MS = 15 * 60 * 1000;
  const MIN_GAP_MS = 5 * 60 * 1000;
  let lastCheck = 0;
  const check = (force = false) => {
    if (['checking', 'downloading', 'ready'].includes(status.state)) return;
    if (!force && Date.now() - lastCheck < MIN_GAP_MS) return;
    lastCheck = Date.now();
    autoUpdater.checkForUpdates().catch(() => {});
  };
  ipcMain.removeHandler?.('update:check');
  ipcMain.handle('update:check', async () => {
    lastCheck = Date.now();
    try { await autoUpdater.checkForUpdates(); } catch (err) { set({ state: 'error', message: String(err.message || err).slice(0, 160) }); }
    return status;
  });
  setTimeout(() => check(true), 5000);
  const timer = setInterval(() => check(true), INTERVAL_MS);
  timer?.unref?.();
  app.on?.('browser-window-focus', () => check());
  const { powerMonitor } = require('electron');
  if (powerMonitor?.on) {
    powerMonitor.on('resume', () => setTimeout(() => check(true), 10000)); // give the network a moment after sleep
    powerMonitor.on('unlock-screen', () => check());
  }
}

module.exports = { initUpdater };
