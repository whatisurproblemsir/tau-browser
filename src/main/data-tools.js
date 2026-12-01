// Password-protected backup/restore, storage inspector and crash detection.
const { app, ipcMain, dialog, BrowserWindow } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { keychainGate } = require('./os-auth');

const MAGIC = 'TAUBACKUP1';
const SCRYPT = { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

function seal(obj, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase.normalize('NFKC'), salt, 32, SCRYPT);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(MAGIC));
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from(MAGIC), salt, iv, c.getAuthTag(), ct]);
}

function open(buf, passphrase) {
  if (buf.length < 54 || buf.subarray(0, 10).toString() !== MAGIC) throw new Error('not-a-backup');
  const salt = buf.subarray(10, 26);
  const iv = buf.subarray(26, 38);
  const tag = buf.subarray(38, 54);
  const key = crypto.scryptSync(passphrase.normalize('NFKC'), salt, 32, SCRYPT);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(MAGIC));
  d.setAuthTag(tag);
  try {
    return JSON.parse(Buffer.concat([d.update(buf.subarray(54)), d.final()]).toString('utf8'));
  } catch {
    throw new Error('wrong-password');
  }
}

const SETTING_KEYS = ['language', 'languageMode', 'appearance', 'motion', 'perf', 'gx', 'turbo', 'downloads', 'weather', 'autofill', 'searchEngine', 'startupAction', 'homeUrl', 'defaultSplit', 'railSites', 'bookmarkFolders', 'starredUrls', 'readingList', 'pinboards', 'flowNotes', 'notes', 'pageBoosts', 'snapshots', 'clearOnExit', 'updateChannel', 'tabArchiveDays'];

function initDataTools({ readUserState, writeUserState, flushUserState, keychainManager, permissionManager, getGuest }) {
  // Tests pass a file path instead of using the dialogs (throwaway profiles only).
  const testPath = () => (!app.isPackaged && process.env.TAU_USER_DATA_DIR ? process.env.TAU_TEST_BACKUP_PATH : '');
  const win = (e) => BrowserWindow.fromWebContents(e.sender) || undefined;

  ipcMain.handle('backup:export', async (e, { passphrase, includeHistory, includePasswords } = {}) => {
    if (String(passphrase || '').length < 10) return { ok: false, error: 'short' };
    const st = readUserState();
    const data = { createdAt: new Date().toISOString(), version: app.getVersion(), settings: {}, bookmarks: st.bookmarks || [], permissions: permissionManager.list() };
    for (const k of SETTING_KEYS) if (st[k] !== undefined) data.settings[k] = st[k];
    if (includeHistory) data.history = st.history || [];
    if (includePasswords) {
      const gate = await keychainGate.requireFresh('비밀번호를 백업 파일에 포함하려면 본인 확인이 필요합니다.');
      if (!gate.ok) return { ok: false, authFailed: true, reason: gate.reason };
      data.passwords = (keychainManager.data.passwords || []).map((p) => {
        const r = keychainManager.revealSecret({ collection: 'passwords', id: p.id });
        return { url: p.url || p.origin, displayName: p.displayName, username: p.username, password: r?.ok ? r.value : '', note: p.note || '' };
      });
    }
    let file = testPath();
    if (!file) {
      const res = await dialog.showSaveDialog(win(e), { defaultPath: path.join(app.getPath('documents'), `Tau-backup-${new Date().toISOString().slice(0, 10)}.taubackup`), filters: [{ name: 'Tau Backup', extensions: ['taubackup'] }] });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      file = res.filePath;
    }
    fs.writeFileSync(file, seal(data, passphrase));
    return { ok: true, path: file, bookmarks: data.bookmarks.length, passwords: data.passwords?.length || 0 };
  });

  ipcMain.handle('backup:import', async (e, { passphrase } = {}) => {
    let file = testPath();
    if (!file) {
      const res = await dialog.showOpenDialog(win(e), { properties: ['openFile'], filters: [{ name: 'Tau Backup', extensions: ['taubackup'] }] });
      if (res.canceled || !res.filePaths?.length) return { ok: false, canceled: true };
      file = res.filePaths[0];
    }
    let data;
    try {
      if (fs.statSync(file).size > 50 * 1024 * 1024) throw new Error('not-a-backup');
      data = open(fs.readFileSync(file), String(passphrase || ''));
    } catch (err) {
      return { ok: false, error: err.message };
    }
    const st = readUserState();
    for (const k of SETTING_KEYS) if (data.settings?.[k] !== undefined) st[k] = data.settings[k];
    const have = new Set((st.bookmarks || []).map((b) => b.url));
    let added = 0;
    for (const b of data.bookmarks || []) if (b?.url && !have.has(b.url)) { st.bookmarks.push(b); have.add(b.url); added += 1; }
    if (Array.isArray(data.history)) {
      const seen = new Set((st.history || []).map((h) => `${h.url}|${h.visitedAt}`));
      st.history = [...(st.history || []), ...data.history.filter((h) => h?.url && !seen.has(`${h.url}|${h.visitedAt}`))].sort((a, b) => String(b.visitedAt).localeCompare(String(a.visitedAt))).slice(0, 2000);
    }
    // Permissions: only restore "block" decisions automatically; "allow" is asked again.
    for (const [origin, kinds] of Object.entries(data.permissions?.sites || {})) for (const [kind, v] of Object.entries(kinds)) if (v === 'block') permissionManager.set(origin, kind, v);
    let passwords = 0;
    for (const p of data.passwords || []) if (p?.url && p.password) { keychainManager.upsertPassword(p); passwords += 1; }
    writeUserState(st);
    flushUserState();
    return { ok: true, bookmarks: added, passwords, userState: st };
  });

  // ---------- storage inspector (cookies) ----------
  ipcMain.handle('inspect:cookies', async (_e, { webContentsId } = {}) => {
    const wc = getGuest(_e, webContentsId);
    if (!wc) return [];
    const url = wc.getURL();
    if (!/^https?:/i.test(url)) return [];
    return wc.session.cookies.get({ url });
  });
  ipcMain.handle('inspect:cookie-remove', async (_e, { webContentsId, name } = {}) => {
    const wc = getGuest(_e, webContentsId);
    if (!wc) return false;
    await wc.session.cookies.remove(wc.getURL(), String(name));
    return true;
  });
  ipcMain.handle('inspect:cookie-set', async (_e, { webContentsId, name, value } = {}) => {
    const wc = getGuest(_e, webContentsId);
    if (!wc || !name) return { ok: false };
    try {
      const [old] = await wc.session.cookies.get({ url: wc.getURL(), name: String(name) });
      const details = { url: wc.getURL(), name: String(name), value: String(value ?? '') };
      if (old) Object.assign(details, { path: old.path, secure: old.secure, httpOnly: old.httpOnly, sameSite: old.sameSite, expirationDate: old.expirationDate, domain: old.hostOnly ? undefined : old.domain });
      await wc.session.cookies.set(details);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // ---------- crash detection ----------
  const marker = path.join(app.getPath('userData'), 'tau-running.flag');
  const crashed = fs.existsSync(marker);
  try { fs.writeFileSync(marker, String(Date.now())); } catch {}
  app.on('will-quit', () => { try { fs.rmSync(marker, { force: true }); } catch {} });
  let asked = false;
  ipcMain.handle('session:previous-crash', () => { const r = crashed && !asked; asked = true; return r; });
}

module.exports = { initDataTools, seal, open };
