const lockdown = require('./lockdown');
// Tau 1.3 main-process features:
//  - tracker blocklist that updates itself (EasyPrivacy, daily)
//  - per-tab network log for the developer workbench
//  - site information (connection, certificate, cookies, permissions)
//  - "clear this site's data when Tau closes"
//  - device emulation presets
//  - local-only crash reports
//  - default-browser registration
const { app, ipcMain, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const tls = require('tls');

const BLOCKLIST_URL = 'https://easylist.to/easylist/easyprivacy.txt';
const BLOCKLIST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const DEVICE_PRESETS = {
  'iphone-15': { width: 393, height: 852, scale: 3, mobile: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  'galaxy-s24': { width: 384, height: 832, scale: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' },
  'ipad-air': { width: 820, height: 1180, scale: 2, mobile: true, ua: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  'laptop': { width: 1366, height: 768, scale: 1, mobile: false, ua: '' },
};

function parseEasyListDomains(text) {
  const out = new Set();
  for (const line of String(text).split('\n')) {
    // Only unconditional domain rules like "||tracker.example^" (no options), so
    // first-party sites are never broken by third-party-only rules.
    const m = line.trim().match(/^\|\|([a-z0-9.-]+\.[a-z]{2,})\^$/i);
    if (m) out.add(m[1].toLowerCase());
  }
  return out;
}

function initFeatures({ securityEngine, getGuest, readUserState, permissionManager, isVaultGuest }) {
  const userData = app.getPath('userData');

  // ---------- crash reports (saved locally, never uploaded) ----------
  const crashLog = path.join(app.getPath('crashDumps'), 'tau-crash.log');
  const logCrash = (what, details) => {
    try {
      fs.mkdirSync(path.dirname(crashLog), { recursive: true });
      fs.appendFileSync(crashLog, `${new Date().toISOString()} ${what} ${JSON.stringify(details)}\n`);
    } catch {}
  };
  app.on('render-process-gone', (_e, wc, details) => {
    if (details?.reason !== 'clean-exit') logCrash('renderer', { reason: details?.reason, exitCode: details?.exitCode, type: wc?.getType?.() });
  });
  app.on('child-process-gone', (_e, details) => {
    if (details?.reason !== 'clean-exit') logCrash('child', { type: details?.type, reason: details?.reason, exitCode: details?.exitCode });
  });
  ipcMain.handle('crash:info', () => {
    let reports = 0;
    try { reports = fs.readdirSync(app.getPath('crashDumps'), { recursive: true }).filter((f) => /\.dmp$/i.test(String(f))).length; } catch {}
    return { folder: app.getPath('crashDumps'), reports, hasLog: fs.existsSync(crashLog) };
  });
  ipcMain.handle('crash:open-folder', () => shell.openPath(app.getPath('crashDumps')));

  // ---------- tracker blocklist ----------
  const listFile = path.join(userData, 'tau-blocklist.json');
  const loadCachedList = () => {
    try {
      const j = JSON.parse(fs.readFileSync(listFile, 'utf8'));
      securityEngine.setExtraBlockedDomains(new Set(j.domains || []));
      return j;
    } catch {
      return null;
    }
  };
  const refreshList = async (force = false) => {
    const cached = loadCachedList();
    if (lockdown.isOn()) return { ok: false, lockdown: true, count: cached?.domains?.length || 0, fetchedAt: cached?.fetchedAt || 0 };
    if (!force && cached && Date.now() - (cached.fetchedAt || 0) < BLOCKLIST_MAX_AGE_MS) return { ok: true, count: cached.domains.length, fetchedAt: cached.fetchedAt };
    try {
      const res = await fetch(BLOCKLIST_URL, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const domains = [...parseEasyListDomains(await res.text())];
      if (domains.length < 100) throw new Error('list looks wrong');
      const data = { source: BLOCKLIST_URL, fetchedAt: Date.now(), domains };
      fs.writeFileSync(listFile, JSON.stringify(data));
      securityEngine.setExtraBlockedDomains(new Set(domains));
      return { ok: true, count: domains.length, fetchedAt: data.fetchedAt };
    } catch (err) {
      return { ok: false, error: err.message, count: cached?.domains?.length || 0, fetchedAt: cached?.fetchedAt || 0 };
    }
  };
  loadCachedList();
  setTimeout(() => refreshList(false), 20000);
  setInterval(() => refreshList(false), 6 * 60 * 60 * 1000);
  ipcMain.handle('blocklist:status', () => {
    const c = (() => { try { return JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch { return null; } })();
    return { count: c?.domains?.length || 0, fetchedAt: c?.fetchedAt || 0, source: BLOCKLIST_URL };
  });
  ipcMain.handle('blocklist:refresh', () => refreshList(true));

  // ---------- network log ----------
  ipcMain.handle('netlog:get', (e, id) => getGuest(e, id) ? securityEngine.getNetLog(Number(id)) : []);
  ipcMain.handle('netlog:clear', (e, id) => { if (!getGuest(e, id)) return false; securityEngine.clearNetLog(Number(id)); return true; });

  // ---------- device emulation ----------
  ipcMain.handle('wc:emulate-device', async (_e, { webContentsId, preset } = {}) => {
    const wc = getGuest(_e, webContentsId);
    if (!wc) return { ok: false };
    const p = DEVICE_PRESETS[preset];
    const dbg = wc.debugger;
    try {
      if (!dbg.isAttached()) dbg.attach('1.3');
      if (!p) {
        await dbg.sendCommand('Emulation.clearDeviceMetricsOverride');
        await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
        await dbg.sendCommand('Emulation.setUserAgentOverride', { userAgent: wc.session.getUserAgent() });
        dbg.detach();
        wc.reload();
        return { ok: true, preset: null };
      }
      await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: p.width, height: p.height, deviceScaleFactor: p.scale, mobile: p.mobile });
      await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: p.mobile, maxTouchPoints: p.mobile ? 5 : 0 });
      if (p.ua) await dbg.sendCommand('Emulation.setUserAgentOverride', { userAgent: p.ua });
      wc.reload();
      return { ok: true, preset };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // ---------- site information ----------
  const certCache = new Map();
  const getCert = (host) => new Promise((resolve) => {
    if (certCache.has(host)) return resolve(certCache.get(host));
    const sock = tls.connect({ host, port: 443, servername: host, timeout: 6000 }, () => {
      const c = sock.getPeerCertificate();
      const info = c && c.subject ? {
        subject: c.subject.CN || '',
        issuer: c.issuer?.O || c.issuer?.CN || '',
        validFrom: c.valid_from,
        validTo: c.valid_to,
        authorized: sock.authorized,
      } : null;
      sock.end();
      certCache.set(host, info);
      resolve(info);
    });
    sock.on('error', () => resolve(null));
    sock.on('timeout', () => { sock.destroy(); resolve(null); });
  });
  ipcMain.handle('site:info', async (_e, { url, webContentsId } = {}) => {
    if (lockdown.isOn()) return { ok: false, lockdown: true };
    let u;
    try { u = new URL(url); } catch { return { ok: false }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false };
    const wc = getGuest(_e, webContentsId);
    const isVault = Boolean(wc && typeof isVaultGuest === 'function' && isVaultGuest(wc));
    const ses = wc ? wc.session : session.fromPartition('persist:veynx');
    let cookies = 0;
    try { cookies = (await ses.cookies.get({ url: u.origin })).length; } catch {}
    let proxyRule = 'DIRECT';
    try { proxyRule = await ses.resolveProxy(u.origin); } catch {}
    const hostLow = u.hostname.toLowerCase();
    const isLocal = hostLow === 'localhost' || hostLow === '127.0.0.1' || hostLow === '[::1]' || hostLow.endsWith('.localhost') || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostLow);
    const torActive = Boolean(securityEngine.vaultTor?.getStatus?.()?.connected);
    const skipDirectTls = isVault || isLocal || (proxyRule && !/^DIRECT$/i.test(proxyRule.trim())) || (isVault && torActive);
    const cert = (u.protocol === 'https:' && !skipDirectTls) ? await getCert(u.hostname) : null;
    const perms = permissionManager.list().sites[u.origin] || {};
    return { ok: true, origin: u.origin, host: u.hostname, secure: u.protocol === 'https:', cert, cookies, permissions: perms };
  });
  ipcMain.handle('site:clear-data', async (_e, { origin, webContentsId } = {}) => {
    let o;
    try { o = new URL(origin).origin; } catch { return { ok: false }; }
    const wc = getGuest(_e, webContentsId);
    const sessions = wc ? [wc.session] : [session.fromPartition('persist:veynx')];
    for (const ses of sessions) await ses.clearStorageData({ origin: o }).catch(() => {});
    return { ok: true };
  });

  // Clear chosen sites' data on quit (list lives in the encrypted user state).
  let clearing = false;
  app.on('before-quit', (e) => {
    if (clearing) return;
    const origins = (readUserState().clearOnExit || []).filter((o) => /^https?:\/\//.test(o));
    if (!origins.length) return;
    e.preventDefault();
    clearing = true;
    const partitions = new Set(['persist:veynx']);
    for (const ws of ['research', 'docs', 'personal']) partitions.add(`persist:ws-${ws}`);
    const jobs = [];
    for (const p of partitions) {
      const ses = session.fromPartition(p);
      for (const o of origins) jobs.push(ses.clearStorageData({ origin: o }).catch(() => {}));
    }
    Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 4000))]).finally(() => app.quit());
  });

  // ---------- default browser ----------
  ipcMain.handle('app:default-browser', () => ({
    isDefault: app.isDefaultProtocolClient('https') && app.isDefaultProtocolClient('http'),
  }));
  ipcMain.handle('app:make-default-browser', async () => {
    app.setAsDefaultProtocolClient('http');
    app.setAsDefaultProtocolClient('https');
    // Windows only lets the user pick the default browser in Settings.
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Tau').catch(() => {});
    return { ok: true };
  });
}

module.exports = { initFeatures, DEVICE_PRESETS };
