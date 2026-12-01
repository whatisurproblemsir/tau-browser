// Separate user profiles: each has its own folder (data, encryption key,
// cookies, settings) and runs as its own Tau instance.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

let baseDir = '';
let currentId = '';

const ID = /^[a-z0-9]{6,20}$/;
const listFile = () => path.join(baseDir, 'tau-profiles.json');

function readList() {
  try {
    return JSON.parse(fs.readFileSync(listFile(), 'utf8')).filter((p) => p && ID.test(p.id));
  } catch {
    return [];
  }
}
function writeList(list) {
  fs.mkdirSync(baseDir, { recursive: true });
  fs.writeFileSync(listFile(), JSON.stringify(list, null, 2));
}

// Call before 'ready' and before the single-instance lock.
function init(app) {
  baseDir = app.getPath('userData');
  const arg = process.argv.find((a) => a.startsWith('--tau-profile='));
  const id = arg ? arg.slice('--tau-profile='.length) : '';
  if (!ID.test(id) || !readList().some((p) => p.id === id)) return '';
  currentId = id;
  app.setPath('userData', path.join(baseDir, 'profiles', id));
  return id;
}

function register(app, ipcMain) {
  ipcMain.handle('profiles:list', () => ({
    current: currentId,
    profiles: [{ id: '', name: '기본 프로필' }, ...readList()],
  }));
  ipcMain.handle('profiles:create', (_e, name) => {
    const clean = String(name || '').trim().slice(0, 30);
    if (!clean) return { ok: false };
    const list = readList();
    if (list.length >= 10) return { ok: false, error: 'limit' };
    const id = require('crypto').randomBytes(6).toString('hex');
    list.push({ id, name: clean });
    writeList(list);
    return { ok: true, id };
  });
  ipcMain.handle('profiles:open', (_e, id) => {
    if (id === currentId) return { ok: false };
    if (id && !readList().some((p) => p.id === id)) return { ok: false };
    const args = [];
    if (!app.isPackaged) args.push(app.getAppPath());
    if (id) args.push(`--tau-profile=${id}`);
    const env = { ...process.env };
    spawn(process.execPath, args, { detached: true, stdio: 'ignore', env }).unref();
    return { ok: true };
  });
  ipcMain.handle('profiles:remove', (_e, id) => {
    // The running profile and the default profile can't be removed.
    if (!id || id === currentId || !ID.test(id)) return { ok: false };
    const list = readList();
    if (!list.some((p) => p.id === id)) return { ok: false };
    const dir = path.join(baseDir, 'profiles', id);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      return { ok: false, error: 'in-use' };
    }
    writeList(list.filter((p) => p.id !== id));
    return { ok: true };
  });
}

const current = () => ({ id: currentId, name: readList().find((p) => p.id === currentId)?.name || '' });

module.exports = { init, register, current };
