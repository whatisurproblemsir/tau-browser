// Fuller Chrome extension API support (chrome.tabs, windows, action/browserAction,
// contextMenus, webNavigation, cookies, notifications, commands, permissions...)
// on top of Electron's built-in extension support, via electron-chrome-extensions (MIT).
// Supports multiple persistent workspace sessions (persist:veynx, persist:ws-*) and
// dispatches chrome.action.onClicked / browserAction.onClicked for extensions without
// a default_popup (e.g. BTRoblox).
const path = require('path');
const fs = require('fs');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');

function resolveExtensionModulePath() {
  try {
    const pkgDir = path.dirname(require.resolve('electron-chrome-extensions/package.json'));
    const distDir = path.join(pkgDir, 'dist');
    const unpacked = distDir.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
    if (unpacked !== distDir && fs.existsSync(unpacked)) {
      return unpacked;
    }
    return distDir;
  } catch {
    return undefined;
  }
}

function grantDeclaredOrigins(extApi, extension) {
  try {
    const map = extApi?.api?.permissions?.permissionMap;
    if (!map || !extension?.id || !extension?.manifest) return;
    let entry = map.get(extension.id);
    if (!entry) {
      entry = {
        permissions: [...(extension.manifest.permissions || [])],
        origins: [...(extension.manifest.host_permissions || [])],
      };
      map.set(extension.id, entry);
    }
    const scripts = Array.isArray(extension.manifest.content_scripts) ? extension.manifest.content_scripts : [];
    for (const cs of scripts) {
      const matches = Array.isArray(cs?.matches) ? cs.matches : [];
      for (const m of matches) {
        if (typeof m === 'string' && !entry.origins.includes(m)) {
          entry.origins.push(m);
        }
      }
    }
  } catch {}
}

function createChromeApi({ session: mainSession, getWindow, send }) {
  const instances = new Map(); // Session -> ElectronChromeExtensions
  const waitersBySession = new Map(); // Session -> Array<Function>
  const modulePath = resolveExtensionModulePath();

  function getWaiters(ses) {
    let arr = waitersBySession.get(ses);
    if (!arr) { arr = []; waitersBySession.set(ses, arr); }
    return arr;
  }

  function ensureSession(ses) {
    if (!ses || (typeof ses.isPersistent === 'function' && !ses.isPersistent())) return null;
    if (instances.has(ses)) return instances.get(ses);
    try {
      const existing = typeof ElectronChromeExtensions.fromSession === 'function'
        ? ElectronChromeExtensions.fromSession(ses)
        : null;
      if (existing) {
        instances.set(ses, existing);
        return existing;
      }
    } catch {}

    try {
      const waiters = getWaiters(ses);
      const extApi = new ElectronChromeExtensions({
        session: ses,
        modulePath,
        requestPermissions: async () => true,
        async createTab(details = {}) {
          const win = getWindow();
          const url = typeof details.url === 'string' && /^(https?|chrome-extension):/i.test(details.url) ? details.url : 'about:blank';
          send('veynx:open-url-in-tab', { url, isVault: false, activate: details.active !== false });
          const wc = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              const idx = waiters.indexOf(done);
              if (idx >= 0) waiters.splice(idx, 1);
              reject(new Error('tab not created'));
            }, 8000);
            const done = (c) => { clearTimeout(timer); resolve(c); };
            waiters.push(done);
          });
          return [wc, win];
        },
        selectTab(tab) { send('veynx:ext-select-tab', { webContentsId: tab.id }); },
        removeTab(tab) { send('veynx:ext-close-tab', { webContentsId: tab.id }); },
        createWindow(details = {}) {
          const urls = [].concat(details.url || []).filter((u) => /^(https?|chrome-extension):/i.test(u));
          for (const url of urls) send('veynx:open-url-in-tab', { url, isVault: false });
          return getWindow();
        },
      });

      const sesExt = ses.extensions || ses;
      try {
        if (typeof sesExt.getAllExtensions === 'function') {
          for (const ext of sesExt.getAllExtensions()) grantDeclaredOrigins(extApi, ext);
        }
        if (typeof sesExt.on === 'function') {
          sesExt.on('extension-loaded', (_ev, ext) => grantDeclaredOrigins(extApi, ext));
        }
      } catch {}

      instances.set(ses, extApi);
      return extApi;
    } catch (err) {
      console.warn('[Tau] chrome extension API init failed for session:', err.message);
      return null;
    }
  }

  if (mainSession) ensureSession(mainSession);

  return {
    ensureSession,
    addTab(wc) {
      const win = getWindow();
      if (!win || !wc || wc.isDestroyed()) return;
      const extApi = ensureSession(wc.session);
      if (!extApi) return;
      try { extApi.addTab(wc, win); } catch {}
      const waiters = getWaiters(wc.session);
      const done = waiters.shift();
      if (done) done(wc);
    },
    selectTab(wc) {
      if (!wc || wc.isDestroyed()) return;
      const extApi = ensureSession(wc.session);
      try { if (extApi) extApi.selectTab(wc); } catch {}
    },
    clickAction(extensionId, activeWc) {
      const targetSes = (activeWc && !activeWc.isDestroyed() && activeWc.session?.isPersistent?.())
        ? activeWc.session
        : mainSession;
      const extApi = ensureSession(targetSes);
      if (!extApi) return { ok: false, reason: 'no-api' };
      try {
        const win = getWindow();
        if (activeWc && !activeWc.isDestroyed() && win) {
          try {
            if (!extApi.ctx?.store?.tabs?.has(activeWc)) extApi.addTab(activeWc, win);
            extApi.selectTab(activeWc);
          } catch {}
        }
        // Resolve runtime extension ID in target session (in case it differs from store ID)
        let runtimeId = extensionId;
        const sesExt = targetSes.extensions || targetSes;
        if (typeof sesExt.getExtension === 'function' && !sesExt.getExtension(runtimeId)) {
          const all = typeof sesExt.getAllExtensions === 'function' ? sesExt.getAllExtensions() : [];
          const found = all.find((e) => e.id === extensionId || e.path?.endsWith(path.sep + extensionId));
          if (found) runtimeId = found.id;
        }
        const tabId = (activeWc && !activeWc.isDestroyed()) ? activeWc.id : -1;
        const tab = tabId >= 0 ? extApi.ctx?.store?.getTabById?.(tabId) : extApi.ctx?.store?.getActiveTabOfCurrentWindow?.();
        const tabDetails = tab ? extApi.ctx?.store?.tabDetailsCache?.get(tab.id) : { id: tabId, url: activeWc?.getURL?.() || '', active: true };
        if (extApi.ctx?.router?.sendEvent) {
          extApi.ctx.router.sendEvent(runtimeId, 'browserAction.onClicked', tabDetails);
          return { ok: true, dispatched: true, runtimeId };
        }
        if (extApi.api?.browserAction?.activateClick) {
          extApi.api.browserAction.activateClick({ eventType: 'click', extensionId: runtimeId, tabId });
          return { ok: true, dispatched: true, runtimeId };
        }
        return { ok: false, reason: 'no-router' };
      } catch (err) {
        return { ok: false, reason: String(err?.message || err) };
      }
    },
  };
}

module.exports = { createChromeApi };
