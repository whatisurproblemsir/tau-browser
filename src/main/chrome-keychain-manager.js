const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { safeStorage, dialog } = require('electron');
const secure = require('./secure-store');
const { isCredentialHostMatch } = require('./psl');

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {}

function parseHostname(rawUrl) {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return String(rawUrl || '').toLowerCase();
  }
}

function getOriginSafe(rawUrl) {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return String(rawUrl || '');
  }
}

function uid(prefix = 'kc') {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

// Secrets are encrypted with AES-256-GCM (see secure-store.js). There is no plaintext
// fallback: if OS encryption is unavailable, encrypt() throws and nothing is stored.
function encryptSecret(plain) {
  const str = String(plain ?? '');
  if (!str) return '';
  return secure.encrypt(str);
}

function decryptSecret(encoded) {
  const s = String(encoded || '');
  if (!s) return '';
  try {
    if (secure.isEncrypted(s)) return secure.decrypt(s);
    // Legacy formats from Tau 1.0/1.1, read once and re-encrypted on load.
    if (s.startsWith('dpapi:')) {
      const buf = Buffer.from(s.slice(6), 'base64');
      return safeStorage.decryptString(buf);
    }
    if (s.startsWith('b64:')) {
      return Buffer.from(s.slice(4), 'base64').toString('utf8');
    }
  } catch {}
  return '';
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function getSystemCpuInfo() {
  const cpus = os.cpus() || [];
  const rawModel = cpus[0]?.model ? cpus[0].model.trim().replace(/\s+/g, ' ') : 'x64 Processor';
  const cores = cpus.length || 4;
  const nominalTier = cores >= 12 ? 'tier4' : cores >= 8 ? 'tier3' : cores >= 4 ? 'tier2' : 'tier1';
  return { model: rawModel, cores, nominalTier };
}

function getProcessMemoryMap(app) {
  const map = new Map();
  try {
    const metrics = app.getAppMetrics();
    for (const m of metrics) {
      if (m && typeof m.pid === 'number') {
        map.set(m.pid, Math.round((m.memory?.workingSetSize || 0) / 1024));
      }
    }
  } catch {}
  return map;
}

function openSqliteSnapshot(srcPath, fn) {
  if (!DatabaseSync || !srcPath || !fs.existsSync(srcPath)) return null;
  const tmpPath = path.join(os.tmpdir(), `veynx-imp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`);
  let db = null;
  try {
    fs.copyFileSync(srcPath, tmpPath);
    db = new DatabaseSync(tmpPath, { readOnly: true });
    return fn(db);
  } catch {
    return null;
  } finally {
    try { if (db) db.close(); } catch {}
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
  }
}

class ChromeKeychainManager {
  constructor(app) {
    this.app = app;
    this.filePath = path.join(app.getPath('userData'), 'veynx-keychain.json'); // legacy plaintext, migrated
    this.encPath = path.join(app.getPath('userData'), 'tau-keychain.enc');
    this.writeTimer = null;
    this.data = this._read();
  }

  _defaultData() {
    return {
      passwords: [],
      passkeys: [],
      cards: [],
      addresses: [],
      identities: [],
      travel: [],
    };
  }

  _read() {
    const def = this._defaultData();
    try {
      let parsed = null;
      if (fs.existsSync(this.encPath)) {
        parsed = secure.readJson(this.encPath, null);
      } else if (fs.existsSync(this.filePath)) {
        // Migrate the 1.0/1.1 plaintext-JSON keychain into the encrypted file, then remove it.
        parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const reencrypt = (v) => (typeof v === 'string' && (v.startsWith('dpapi:') || v.startsWith('b64:')) ? encryptSecret(decryptSecret(v)) : v);
        for (const key of Object.keys(parsed)) {
          if (!Array.isArray(parsed[key])) continue;
          parsed[key] = parsed[key].map((item) => {
            if (!item || typeof item !== 'object') return item;
            const out = {};
            for (const [k, v] of Object.entries(item)) out[k] = reencrypt(v);
            return out;
          });
        }
        secure.writeJson(this.encPath, parsed);
        if (secure.readJson(this.encPath, null)) fs.rmSync(this.filePath, { force: true });
      }
      if (parsed) {
        return {
          passwords: Array.isArray(parsed.passwords) ? parsed.passwords : def.passwords,
          passkeys: Array.isArray(parsed.passkeys) ? parsed.passkeys : def.passkeys,
          cards: Array.isArray(parsed.cards) ? parsed.cards : def.cards,
          addresses: Array.isArray(parsed.addresses) ? parsed.addresses : def.addresses,
          identities: Array.isArray(parsed.identities) ? parsed.identities : def.identities,
          travel: Array.isArray(parsed.travel) ? parsed.travel : def.travel,
        };
      }
    } catch {}
    return def;
  }

  _save() {
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(async () => {
      this.writeTimer = null;
      try {
        secure.writeJson(this.encPath, this.data);
      } catch (err) {
        console.warn('[Tau Keychain] save failed:', err.message);
      }
    }, 150);
  }

  flushSync() {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    try {
      secure.writeJson(this.encPath, this.data);
    } catch (err) {
      console.warn('[Tau Keychain] save failed:', err.message);
    }
  }

  getOverview() {
    return {
      encryptionAvailable: Boolean(safeStorage?.isEncryptionAvailable?.()),
      sqliteAvailable: Boolean(DatabaseSync),
      counts: {
        passwords: this.data.passwords.length,
        passkeys: this.data.passkeys.length,
        cards: this.data.cards.length,
        addresses: this.data.addresses.length,
        identities: this.data.identities.length,
        travel: this.data.travel.length,
      },
      passwords: this.data.passwords.map((p) => ({
        id: p.id,
        displayName: p.displayName || p.hostname || p.origin,
        origin: p.origin,
        hostname: p.hostname,
        url: p.url,
        username: p.username,
        hasPassword: Boolean(p.passwordEnc),
        note: p.note || '',
        source: p.source || 'manual',
        updatedAt: p.updatedAt,
      })),
      passkeys: this.data.passkeys,
      cards: this.data.cards.map((c) => ({
        id: c.id,
        label: c.label || c.brand || 'Card',
        brand: c.brand || 'Card',
        holder: c.holder || '',
        last4: c.last4 || '****',
        expMonth: c.expMonth || '',
        expYear: c.expYear || '',
        kind: c.kind || 'card', // 'card' | 'loyalty'
        hasNumber: Boolean(c.cardNumberEnc),
      })),
      addresses: this.data.addresses,
      identities: this.data.identities.map((doc) => ({
        id: doc.id,
        docType: doc.docType || 'id', // 'driver' | 'id' | 'passport'
        fullName: doc.fullName || '',
        country: doc.country || 'KR',
        expiry: doc.expiry || '',
        maskedNumber: doc.maskedNumber || '••••',
        hasNumber: Boolean(doc.docNumberEnc),
      })),
      travel: this.data.travel,
    };
  }

  revealSecret({ collection, id }) {
    if (collection === 'passwords') {
      const item = this.data.passwords.find((x) => x.id === id);
      if (!item) return { ok: false, error: 'Not found' };
      return { ok: true, value: decryptSecret(item.passwordEnc) };
    }
    if (collection === 'cards') {
      const item = this.data.cards.find((x) => x.id === id);
      if (!item) return { ok: false, error: 'Not found' };
      return { ok: true, value: decryptSecret(item.cardNumberEnc) };
    }
    if (collection === 'identities') {
      const item = this.data.identities.find((x) => x.id === id);
      if (!item) return { ok: false, error: 'Not found' };
      return { ok: true, value: decryptSecret(item.docNumberEnc) };
    }
    return { ok: false, error: 'Unsupported collection' };
  }

  upsertPassword({ url, origin, username, password, displayName, note = '', source = 'manual' }) {
    const cleanUrl = String(url || origin || '').trim();
    if (!cleanUrl && !displayName) return null;
    const hostname = parseHostname(cleanUrl || displayName);
    const resolvedOrigin = getOriginSafe(cleanUrl) || hostname;
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password ?? '');

    const existing = this.data.passwords.find(
      (p) => p.hostname === hostname && p.username.toLowerCase() === cleanUser.toLowerCase()
    );

    const now = new Date().toISOString();
    if (existing) {
      if (cleanUrl) existing.url = cleanUrl;
      if (resolvedOrigin) existing.origin = resolvedOrigin;
      if (displayName) existing.displayName = displayName;
      if (note) existing.note = note;
      if (cleanPass) existing.passwordEnc = encryptSecret(cleanPass);
      if (source && source !== 'chrome-db') existing.source = source;
      existing.updatedAt = now;
      this._save();
      return existing;
    }

    const record = {
      id: uid('pw'),
      displayName: displayName || hostname || resolvedOrigin,
      origin: resolvedOrigin,
      hostname,
      url: cleanUrl || `https://${hostname}`,
      username: cleanUser,
      passwordEnc: cleanPass ? encryptSecret(cleanPass) : '',
      note: String(note || ''),
      source,
      createdAt: now,
      updatedAt: now,
    };
    this.data.passwords.unshift(record);
    this._save();
    return record;
  }

  addItem(collection, item) {
    if (!['passkeys', 'cards', 'addresses', 'identities', 'travel'].includes(collection) || !item) {
      return { ok: false, error: 'Invalid collection' };
    }
    const id = item.id || uid(collection.slice(0, 3));
    const now = new Date().toISOString();

    if (collection === 'cards') {
      const rawNum = String(item.number || '').replace(/\s+/g, '');
      const last4 = rawNum ? rawNum.slice(-4) : String(item.last4 || '****').slice(-4);
      const record = {
        id,
        label: item.label || item.brand || 'Card',
        brand: item.brand || (/^4/.test(rawNum) ? 'Visa' : /^5[1-5]/.test(rawNum) ? 'Mastercard' : 'Card'),
        holder: String(item.holder || ''),
        last4,
        expMonth: String(item.expMonth || ''),
        expYear: String(item.expYear || ''),
        kind: item.kind || 'card',
        cardNumberEnc: rawNum ? encryptSecret(rawNum) : '',
        cvcEnc: item.cvc ? encryptSecret(String(item.cvc)) : '',
        createdAt: now,
      };
      this.data.cards.unshift(record);
    } else if (collection === 'identities') {
      const rawDoc = String(item.docNumber || '').trim();
      const masked = rawDoc.length > 4 ? `${'•'.repeat(Math.max(4, rawDoc.length - 4))}${rawDoc.slice(-4)}` : '••••';
      this.data.identities.unshift({
        id,
        docType: item.docType || 'id',
        fullName: String(item.fullName || ''),
        country: String(item.country || 'KR'),
        expiry: String(item.expiry || ''),
        maskedNumber: masked,
        docNumberEnc: rawDoc ? encryptSecret(rawDoc) : '',
        createdAt: now,
      });
    } else if (collection === 'addresses') {
      this.data.addresses.unshift({
        id,
        fullName: String(item.fullName || ''),
        street: String(item.street || ''),
        city: String(item.city || ''),
        postalCode: String(item.postalCode || ''),
        country: String(item.country || 'South Korea'),
        phone: String(item.phone || ''),
        email: String(item.email || ''),
        createdAt: now,
      });
    } else if (collection === 'passkeys') {
      this.data.passkeys.unshift({
        id,
        rpId: String(item.rpId || ''),
        username: String(item.username || ''),
        device: String(item.device || 'Tau Platform Keychain'),
        createdAt: now,
      });
    } else if (collection === 'travel') {
      this.data.travel.unshift({
        id,
        category: item.category === 'vehicle' ? 'vehicle' : 'travel',
        title: String(item.title || ''),
        identifier: String(item.identifier || ''),
        note: String(item.note || ''),
        createdAt: now,
      });
    }

    this._save();
    return { ok: true, id, overview: this.getOverview() };
  }

  deleteItem(collection, id) {
    if (!Array.isArray(this.data[collection])) return { ok: false };
    this.data[collection] = this.data[collection].filter((x) => x.id !== id);
    this._save();
    return { ok: true, overview: this.getOverview() };
  }

  // Decrypted values for one fill, only if the entry belongs to `host`.
  getFillPayload(kind, id, host) {
    if (kind === 'password') {
      const p = this.data.passwords.find((x) => x.id === id);
      if (!p || !p.hostname || !p.passwordEnc) return null;
      return isCredentialHostMatch(host, p.hostname) ? { type: 'password', username: p.username, password: decryptSecret(p.passwordEnc) } : null;
    }
    if (kind === 'address') {
      const a = this.data.addresses.find((x) => x.id === id);
      if (!a) return null;
      return { type: 'address', ...a };
    }
    if (kind === 'card') {
      const c = this.data.cards.find((x) => x.id === id);
      if (!c) return null;
      return { type: 'card', holder: c.holder, number: decryptSecret(c.cardNumberEnc), expMonth: c.expMonth, expYear: c.expYear };
    }
    return null;
  }

  getSiteAutofill(rawUrl) {
    const host = parseHostname(rawUrl);
    if (!host) return { credentials: [], addresses: this.data.addresses.slice(0, 3), cards: [] };

    const matching = this.data.passwords.filter((p) => {
      if (!p.hostname || !p.passwordEnc) return false;
      return isCredentialHostMatch(host, p.hostname);
    });

    const credentials = matching.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      hostname: p.hostname,
      username: p.username,
    }));

    const cards = this.data.cards.slice(0, 3).map((c) => ({
      id: c.id,
      label: c.label,
      brand: c.brand,
      holder: c.holder,
      last4: c.last4,
      expMonth: c.expMonth,
      expYear: c.expYear,
    }));

    return {
      hostname: host,
      credentials,
      addresses: this.data.addresses.slice(0, 3),
      cards,
    };
  }

  importCsvText(csvText) {
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) return { ok: false, imported: 0, error: 'CSV rows empty or missing header' };

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxName = headers.indexOf('name');
    const idxUrl = headers.indexOf('url');
    const idxUser = headers.indexOf('username');
    const idxPass = headers.indexOf('password');
    const idxNote = headers.indexOf('note');

    if (idxUrl === -1 && idxUser === -1) {
      return { ok: false, imported: 0, error: 'Invalid password CSV header (expected name,url,username,password)' };
    }

    let imported = 0;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.every((c) => !c.trim())) continue;
      const url = idxUrl >= 0 ? r[idxUrl] : '';
      const name = idxName >= 0 ? r[idxName] : '';
      const username = idxUser >= 0 ? r[idxUser] : '';
      const password = idxPass >= 0 ? r[idxPass] : '';
      const note = idxNote >= 0 ? r[idxNote] : '';
      if (!url && !name) continue;
      this.upsertPassword({
        url,
        displayName: name || parseHostname(url),
        username,
        password,
        note,
        source: 'chrome-csv',
      });
      imported += 1;
    }

    return { ok: true, imported, overview: this.getOverview() };
  }

  async importCsvFromDialog(parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Import Chrome Passwords CSV',
      filters: [{ name: 'CSV Files', extensions: ['csv', 'txt'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const text = fs.readFileSync(res.filePaths[0], 'utf8');
    return this.importCsvText(text);
  }

  async exportCsvWithDialog(parentWindow) {
    const res = await dialog.showSaveDialog(parentWindow, {
      title: 'Tau Passwords CSV Export',
      defaultPath: 'Tau-Passwords.csv',
      filters: [{ name: 'CSV Files', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };

    const lines = ['name,url,username,password,note'];
    for (const p of this.data.passwords) {
      const plain = decryptSecret(p.passwordEnc);
      lines.push(
        [p.displayName, p.url, p.username, plain, p.note].map(csvCell).join(',')
      );
    }
    fs.writeFileSync(res.filePath, lines.join('\n'), 'utf8');
    return { ok: true, path: res.filePath, count: this.data.passwords.length };
  }

  // Chromium-based browsers share Chrome's profile format.
  _getChromeUserDataDir(browser = 'chrome') {
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) return null;
    const rel = {
      chrome: ['Google', 'Chrome', 'User Data'],
      edge: ['Microsoft', 'Edge', 'User Data'],
      whale: ['Naver', 'Naver Whale', 'User Data'],
      brave: ['BraveSoftware', 'Brave-Browser', 'User Data'],
    }[browser];
    if (!rel) return null;
    const dir = path.join(localAppData, ...rel);
    return fs.existsSync(dir) ? dir : null;
  }

  _firefoxProfiles() {
    const appData = process.env.APPDATA;
    if (!appData) return [];
    const base = path.join(appData, 'Mozilla', 'Firefox', 'Profiles');
    try {
      return fs.readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(base, d.name, 'places.sqlite')))
        .map((d) => ({ dirName: d.name, name: d.name.replace(/^[^.]+\./, ''), email: '', avatarText: 'FX', hasBookmarks: true, hasHistory: true, hasLogins: false, hasWebData: false, path: path.join(base, d.name) }));
    } catch {
      return [];
    }
  }

  // Which browsers with importable data exist on this PC.
  scanBrowsers() {
    const out = [];
    for (const [id, label] of [['chrome', 'Google Chrome'], ['edge', 'Microsoft Edge'], ['whale', 'Naver Whale'], ['brave', 'Brave']]) {
      const profiles = this.scanChromeProfiles(id);
      if (profiles.length) out.push({ id, label, profiles });
    }
    const fx = this._firefoxProfiles();
    if (fx.length) out.push({ id: 'firefox', label: 'Mozilla Firefox', profiles: fx });
    return out;
  }

  importFirefoxProfile({ profileDir, importBookmarks = true, importHistory = true } = {}) {
    const prof = this._firefoxProfiles().find((p) => p.dirName === path.basename(String(profileDir || '')));
    if (!prof) return { ok: false, error: 'Firefox profile not found' };
    const bookmarksList = [];
    const historyList = [];
    openSqliteSnapshot(path.join(prof.path, 'places.sqlite'), (db) => {
      if (importBookmarks) {
        const rows = db.prepare(`SELECT b.title AS title, p.url AS url, f.title AS folder
          FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id LEFT JOIN moz_bookmarks f ON b.parent = f.id
          WHERE b.type = 1 AND p.url LIKE 'http%' LIMIT 250`).all();
        for (const r of rows) bookmarksList.push({ title: r.title || r.url, url: r.url, folder: ['menu', 'toolbar', 'unfiled', 'mobile', ''].includes(r.folder || '') ? '' : String(r.folder || '') });
      }
      if (importHistory) {
        const rows = db.prepare("SELECT url, title, last_visit_date FROM moz_places WHERE url LIKE 'http%' AND visit_count > 0 ORDER BY last_visit_date DESC LIMIT 120").all();
        for (const r of rows) historyList.push({ title: r.title || r.url, url: r.url, visitedAt: r.last_visit_date ? new Date(Number(r.last_visit_date) / 1000).toISOString() : new Date().toISOString() });
      }
    });
    return { ok: true, profileName: prof.name, profileEmail: '', counts: { bookmarks: bookmarksList.length, history: historyList.length, logins: 0, addresses: 0 }, bookmarksList, historyList, overview: this.getOverview() };
  }

  scanChromeProfiles(browser = 'chrome') {
    const base = this._getChromeUserDataDir(browser);
    if (!base) return [];

    let infoCache = {};
    try {
      const lsPath = path.join(base, 'Local State');
      if (fs.existsSync(lsPath)) {
        const ls = JSON.parse(fs.readFileSync(lsPath, 'utf8'));
        infoCache = ls.profile?.info_cache || {};
      }
    } catch {}

    let dirs = [];
    try {
      dirs = fs
        .readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory() && (d.name === 'Default' || d.name.startsWith('Profile ')))
        .map((d) => d.name);
    } catch {
      return [];
    }

    return dirs.map((dirName) => {
      const pDir = path.join(base, dirName);
      const meta = infoCache[dirName] || {};
      return {
        dirName,
        name: meta.name || dirName,
        email: meta.user_name || '',
        avatarText: (meta.name || dirName).slice(0, 2).toUpperCase(),
        hasBookmarks: fs.existsSync(path.join(pDir, 'Bookmarks')),
        hasHistory: fs.existsSync(path.join(pDir, 'History')),
        hasLogins:
          fs.existsSync(path.join(pDir, 'Login Data')) ||
          fs.existsSync(path.join(pDir, 'Login Data For Account')),
        hasWebData: fs.existsSync(path.join(pDir, 'Web Data')),
      };
    });
  }

  importChromeProfile({
    browser = 'chrome',
    profileDir = 'Default',
    importBookmarks = true,
    importHistory = true,
    importLogins = true,
    importAutofill = true,
  } = {}) {
    if (browser === 'firefox') return this.importFirefoxProfile({ profileDir, importBookmarks, importHistory });
    const base = this._getChromeUserDataDir(browser);
    if (!base) return { ok: false, error: 'Browser profile data not found on this PC' };
    const safeDir = path.basename(String(profileDir || 'Default'));
    const pDir = path.join(base, safeDir);
    if (!fs.existsSync(pDir)) return { ok: false, error: `Profile not found: ${safeDir}` };

    const profiles = this.scanChromeProfiles(browser);
    const profileMeta = profiles.find((p) => p.dirName === safeDir) || { name: safeDir, email: '' };

    const bookmarksList = [];
    const historyList = [];
    let loginsCount = 0;
    let addressesCount = 0;

    if (importBookmarks) {
      const bmPath = path.join(pDir, 'Bookmarks');
      if (fs.existsSync(bmPath)) {
        try {
          const bmJson = JSON.parse(fs.readFileSync(bmPath, 'utf8'));
          const walk = (node, folder = '') => {
            if (!node || bookmarksList.length >= 250) return;
            if (node.type === 'url' && node.url && /^https?:\/\//i.test(node.url)) {
              bookmarksList.push({ title: node.name || node.url, url: node.url, folder });
            }
            if (Array.isArray(node.children)) {
              const sub = node.type === 'folder' && folder !== null && node.name && !['Bookmarks bar', 'Other bookmarks', '북마크바', '기타 북마크'].includes(node.name) ? node.name : folder;
              for (const child of node.children) walk(child, sub);
            }
          };
          walk(bmJson.roots?.bookmark_bar);
          walk(bmJson.roots?.other);
          walk(bmJson.roots?.synced);
        } catch {}
      }
    }

    if (importHistory) {
      openSqliteSnapshot(path.join(pDir, 'History'), (db) => {
        const rows = db
          .prepare("SELECT url, title, last_visit_time FROM urls WHERE url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT 120")
          .all();
        for (const r of rows) {
          historyList.push({
            title: r.title || r.url,
            url: r.url,
            visitedAt: r.last_visit_time ? new Date(Number(r.last_visit_time) / 1000 - 11644473600000).toISOString() : new Date().toISOString(),
          });
        }
      });
    }

    if (importLogins) {
      for (const dbFile of ['Login Data', 'Login Data For Account']) {
        openSqliteSnapshot(path.join(pDir, dbFile), (db) => {
          const rows = db
            .prepare('SELECT origin_url, username_value, display_name FROM logins WHERE blacklisted_by_user = 0 LIMIT 250')
            .all();
          for (const r of rows) {
            if (!r.origin_url || !/^https?:\/\//i.test(r.origin_url)) continue;
            this.upsertPassword({
              url: r.origin_url,
              displayName: r.display_name || parseHostname(r.origin_url),
              username: r.username_value || '',
              password: '', // App-Bound v20 blobs stay protected; import via Chrome CSV for plaintext transfer
              source: 'chrome-db',
            });
            loginsCount += 1;
          }
        });
      }
    }

    if (importAutofill) {
      openSqliteSnapshot(path.join(pDir, 'Web Data'), (db) => {
        try {
          const addrs = db.prepare('SELECT guid, label FROM addresses LIMIT 30').all();
          for (const a of addrs) {
            const tokens = db.prepare('SELECT type, value FROM address_type_tokens WHERE guid = ?').all(a.guid);
            if (!tokens.length) continue;
            const joined = tokens.map((t) => t.value).filter(Boolean);
            const emailTok = joined.find((v) => v.includes('@')) || '';
            const phoneTok = joined.find((v) => /^\+?[\d\s()-]{7,}$/.test(v)) || '';
            const fullName = a.label || joined[0] || 'Chrome Contact';
            if (!this.data.addresses.some((x) => x.fullName === fullName && x.street === joined.join(', '))) {
              this.addItem('addresses', {
                fullName,
                street: joined.slice(0, 3).join(', '),
                city: '',
                postalCode: '',
                country: 'Imported',
                phone: phoneTok,
                email: emailTok,
              });
              addressesCount += 1;
            }
          }
        } catch {}
      });
    }

    return {
      ok: true,
      profileName: profileMeta.name,
      profileEmail: profileMeta.email,
      counts: {
        bookmarks: bookmarksList.length,
        history: historyList.length,
        logins: loginsCount,
        addresses: addressesCount,
      },
      bookmarksList,
      historyList,
      overview: this.getOverview(),
    };
  }
}

module.exports = { ChromeKeychainManager, getSystemCpuInfo, getProcessMemoryMap, parseCsvRows };
