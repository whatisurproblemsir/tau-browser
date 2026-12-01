// Per-site permissions for web pages.
//
// - Camera, microphone, location, notifications and clipboard reading are never
//   granted silently: the first time a site asks, Tau shows an "Allow?" prompt.
//   Allow/Block is remembered per site; "Allow once" is not.
// - Everything else that could reach hardware or the OS is denied.
// - Vault (zero-trace) tabs are denied without asking.
// - Only secure origins (https, or localhost for development) can ask at all.
// Decisions are stored with AES-256-GCM (secure-store.js).
const path = require('path');
const secure = require('./secure-store');
const lockdown = require('./lockdown');

const KINDS = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read'];
const ALWAYS_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
const PROMPT_TIMEOUT_MS = 60000;

function originOf(url) {
  try {
    const u = new URL(url);
    return u.origin === 'null' ? '' : u.origin;
  } catch {
    return '';
  }
}

function isSecureOrigin(origin) {
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

class PermissionManager {
  constructor(app, { onAudit } = {}) {
    this.file = path.join(app.getPath('userData'), 'tau-permissions.enc');
    this.data = secure.readJson(this.file, null) || { sites: {}, defaults: {} };
    this.pending = new Map();
    this.seq = 0;
    this.onAudit = onAudit || (() => {});
  }

  _save() {
    try {
      secure.writeJson(this.file, this.data);
    } catch (err) {
      console.warn('[Tau Permissions] save failed:', err.message);
    }
  }

  // Which of our permission kinds a Chromium permission request maps to; null = not promptable.
  _kinds(permission, details = {}) {
    if (permission === 'media') {
      const types = details.mediaTypes || (details.mediaType ? [details.mediaType] : []);
      const out = [];
      if (types.includes('video')) out.push('camera');
      if (types.includes('audio')) out.push('microphone');
      return out.length ? out : ['camera', 'microphone'];
    }
    if (permission === 'geolocation' || permission === 'notifications' || permission === 'clipboard-read') return [permission];
    return null;
  }

  _decision(origin, kind) {
    const site = this.data.sites[origin]?.[kind];
    if (site === 'allow' || site === 'block') return site;
    if (this.data.defaults[kind] === 'block') return 'block';
    return 'ask';
  }

  request(wc, permission, callback, details = {}, isVault = false) {
    if (ALWAYS_ALLOW.has(permission)) return callback(true);
    const kinds = this._kinds(permission, details);
    const origin = originOf(details.requestingUrl || wc?.getURL?.() || '');
    const deny = (why) => {
      this.onAudit({ type: 'permission-denied', isVault, host: origin, detail: `Denied ${permission} (${why})` });
      callback(false);
    };
    if (lockdown.isOn()) return deny('maximum security mode');
    if (!kinds) return deny('not allowed for web pages');
    if (isVault) return deny('vault tab');
    if (!origin || !isSecureOrigin(origin)) return deny('insecure origin');

    const decisions = kinds.map((k) => this._decision(origin, k));
    if (decisions.includes('block')) return deny('blocked by user');
    if (decisions.every((d) => d === 'allow')) return callback(true);

    const host = wc?.hostWebContents;
    if (!host || host.isDestroyed()) return deny('no browser window');
    const id = `perm-${++this.seq}`;
    const timer = setTimeout(() => this.respond(id, 'dismiss'), PROMPT_TIMEOUT_MS);
    this.pending.set(id, { callback, origin, kinds, timer, webContentsId: wc.id });
    host.send('perm:prompt', { id, origin, kinds, webContentsId: wc.id });
  }

  check(wc, permission, requestingOrigin, details = {}, isVault = false) {
    if (ALWAYS_ALLOW.has(permission)) return true;
    const kinds = this._kinds(permission, details);
    if (!kinds || isVault || lockdown.isOn()) return false;
    const origin = originOf(requestingOrigin || details.requestingUrl || '');
    if (!origin || !isSecureOrigin(origin)) return false;
    return kinds.every((k) => this._decision(origin, k) === 'allow');
  }

  // choice: 'allow' | 'allow-once' | 'block' | 'dismiss'
  respond(id, choice) {
    const p = this.pending.get(id);
    if (!p) return { ok: false };
    this.pending.delete(id);
    clearTimeout(p.timer);
    if (choice === 'allow' || choice === 'block') {
      const site = this.data.sites[p.origin] || (this.data.sites[p.origin] = {});
      for (const k of p.kinds) site[k] = choice;
      this._save();
    }
    p.callback(choice === 'allow' || choice === 'allow-once');
    return { ok: true };
  }

  list() {
    return { kinds: KINDS, sites: this.data.sites, defaults: this.data.defaults };
  }

  set(origin, kind, value) {
    const o = originOf(origin);
    if (!o || !KINDS.includes(kind)) return this.list();
    const site = this.data.sites[o] || (this.data.sites[o] = {});
    if (value === 'allow' || value === 'block') site[kind] = value;
    else delete site[kind];
    if (!Object.keys(site).length) delete this.data.sites[o];
    this._save();
    return this.list();
  }

  setDefault(kind, value) {
    if (!KINDS.includes(kind)) return this.list();
    if (value === 'block') this.data.defaults[kind] = 'block';
    else delete this.data.defaults[kind];
    this._save();
    return this.list();
  }

  resetAll() {
    this.data = { sites: {}, defaults: this.data.defaults };
    this._save();
    return this.list();
  }
}

module.exports = { PermissionManager, KINDS };
