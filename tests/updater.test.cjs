const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { test } = require('node:test');

test('an installed or older build never gets an install prompt', async (t) => {
  const handlers = new Map();
  const statuses = [];
  const autoUpdater = new EventEmitter();
  Object.defineProperty(autoUpdater, 'channel', {
    set() { this.allowDowngrade = true; },
  });
  const load = Module._load;
  t.mock.method(Module, '_load', (id, ...args) => {
    if (id === 'electron') return { ipcMain: { handle: (topic, handler) => handlers.set(topic, handler) } };
    if (id === 'electron-updater') return { autoUpdater };
    return load(id, ...args);
  });
  t.mock.method(global, 'setTimeout', () => null);
  t.mock.method(global, 'setInterval', () => null);
  const { initUpdater } = require('../src/main/updater');
  initUpdater({
    app: { getVersion: () => '1.4.4', isPackaged: true },
    broadcast: (_event, status) => statuses.push(status),
    channel: 'beta',
  });
  assert.equal(autoUpdater.allowDowngrade, false);
  for (const version of ['1.4.3', '1.4.4']) {
    autoUpdater.emit('update-downloaded', { version });
    assert.equal(statuses.at(-1).state, 'latest');
    assert.deepEqual(await handlers.get('update:install')(), { ok: false });
  }
  autoUpdater.emit('update-downloaded', { version: '1.4.5' });
  assert.equal(statuses.at(-1).state, process.platform === 'win32' ? 'error' : 'ready');
});


test('the update banner is passive until automatic status reports an installable update', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('../src/renderer/app.js'), 'utf8');
  const text = { textContent: '' };
  const badge = {};
  const dot = new Set();
  let onClick;
  const banner = { addEventListener: (_event, callback) => { onClick = callback; }, classList: { toggle() {} } };
  const nodes = {
    '.mm-status-banner': banner,
    '#mm-status-text': text,
    '#mm-status-badge': badge,
    '#btn-main-menu': { classList: { toggle: (name, enabled) => enabled ? dot.add(name) : dot.delete(name) } },
  };
  let onStatus;
  let installCalls = 0;
  let checkCalls = 0;
  let toastCalls = 0;
  const context = {
    $: (selector) => nodes[selector],
    document: { querySelectorAll: () => [] },
    window: { veynx: {
      app: { getDisplayVersion: async () => '0.45 Beta', onDisplayVersion() {} },
      updates: {
        getStatus: async () => ({ state: 'latest' }),
        onStatus: (callback) => { onStatus = callback; },
        install: async () => { installCalls++; return { ok: true }; },
        check: async () => { checkCalls++; return { state: 'checking' }; },
      },
    } },
    showToast: () => { toastCalls++; },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf("let displayVersion = '';"), source.indexOf('async function init() {')), context);
  await context.initUpdateStatus();
  for (const state of ['latest', 'checking', 'downloading', 'error', 'dev', 'idle']) {
    onStatus({ state });
    await onClick();
    assert.equal(banner.disabled, true, state);
    assert.equal(dot.has('has-update'), false, state);
  }
  assert.equal(checkCalls, 0);
  assert.equal(installCalls, 0);
  onStatus({ state: 'ready' });
  assert.equal(banner.disabled, false);
  assert.equal(dot.has('has-update'), true);
  assert.equal(toastCalls, 1);
  await onClick();
  assert.equal(installCalls, 1);
  onStatus({ state: 'latest' });
  assert.equal(banner.disabled, true);
  assert.equal(dot.has('has-update'), false);
});


test('update checks are frequent but throttled and skipped while an update is in progress', (t) => {
  const appEvents = new Map();
  const intervals = [];
  const timeouts = [];
  let checks = 0;
  const autoUpdater = new (require('node:events').EventEmitter)();
  autoUpdater.checkForUpdates = () => { checks += 1; return Promise.resolve(); };
  const load = Module._load;
  t.mock.method(Module, '_load', (id, ...args) => {
    if (id === 'electron') return { ipcMain: { handle() {}, removeHandler() {} }, powerMonitor: null, net: { fetch: () => new Promise(() => {}) } };
    if (id === 'electron-updater') return { autoUpdater };
    return load(id, ...args);
  });
  t.mock.method(global, 'setTimeout', (fn, ms) => { timeouts.push([fn, ms]); return null; });
  t.mock.method(global, 'setInterval', (fn, ms) => { intervals.push([fn, ms]); return null; });
  delete require.cache[require.resolve('../src/main/updater')];
  const { initUpdater } = require('../src/main/updater');
  initUpdater({ app: { getVersion: () => '1.6.0', isPackaged: true, on: (ev, fn) => appEvents.set(ev, fn) }, broadcast: () => {} });

  assert.equal(intervals[0][1], 15 * 60 * 1000);
  assert.ok(timeouts.some(([, ms]) => ms === 5000));
  const focus = appEvents.get('browser-window-focus');
  focus();
  focus(); // within 5 minutes: ignored
  assert.equal(checks, 1);
  autoUpdater.emit('update-available', { version: '1.6.1' });
  intervals[0][0](); // downloading: the periodic check is skipped too
  assert.equal(checks, 1);
});
