const { app, BrowserWindow, ipcMain, nativeTheme, nativeImage, session, webContents, shell, clipboard, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { SecurityEngine } = require('./security-engine');
const { ExtensionManager } = require('./extension-manager');
const { AiService } = require('./ai-service');
const {
  ChromeKeychainManager,
  getSystemCpuInfo,
  getProcessMemoryMap,
} = require('./chrome-keychain-manager');
const {
  sendHttpRequest,
  sha256Hex,
  generateSecureSecret,
  scanLocalPorts,
  auditSecurityHeaders,
  getGxSystemMetrics,
  setNetworkThrottle,
} = require('./dev-workbench-ipc');
const { pathToFileURL } = require('url');
const { PermissionManager } = require('./permissions');
const { initUpdater } = require('./updater');
const { createVaultTor } = require('./vault-tor');
const { createReleaseDisplay, REFRESH_MS } = require('./release-display');
const { initFeatures } = require('./features');
const secure = require('./secure-store');
const lockdown = require('./lockdown');
const profiles = require('./profiles');
const safety = require('./safety');
const { maskSensitive } = require('./ai-guard');
const { initDataTools } = require('./data-tools');
const initSafety = () => safety.initSafety({ getUiLang: () => uiLang, keychainManager, broadcast: (ch, payload) => sendToAllWindows(ch, payload) });

// ---------------------------------------------------------------------------
// IPC hardening: only Tau's own UI (renderer/index.html, top frame, inside a Tau
// BrowserWindow) may call into the main process. Web pages, webviews, iframes and
// extension pages are rejected before any handler runs.
const RENDERER_URL = decodeURI(pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href).toLowerCase();
function isTrustedSender(e) {
  try {
    const frame = e.senderFrame;
    if (!frame || frame.parent) return false;
    if (e.sender.getType() !== 'window' || !browserWindows.has(BrowserWindow.fromWebContents(e.sender))) return false;
    const url = decodeURI(String(frame.url).split(/[?#]/)[0]).toLowerCase();
    return url === RENDERER_URL;
  } catch {
    return false;
  }
}
// The only channels a web page's preload may call: the userscript runtime.
// Their handlers check a per-page token, and vault tabs are always refused.
const GUEST_CHANNELS = new Set(['userscripts:for-page', 'userscripts:set-value', 'userscripts:xhr']);
function isAllowedGuest(e, channel) {
  try { return GUEST_CHANNELS.has(channel) && e.sender.getType() === 'webview' && e.senderFrame && !e.senderFrame.parent && !isVaultGuest(e.sender); } catch { return false; }
}
const rawHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, fn) => rawHandle(channel, (e, ...args) => {
  if (!isTrustedSender(e) && !isAllowedGuest(e, channel)) {
    console.warn('[Tau IPC] blocked untrusted sender on', channel);
    throw new Error('Blocked: untrusted IPC sender');
  }
  if (lockdown.isOn() && lockdown.BLOCKED_IPC[channel]) return lockdown.BLOCKED_IPC[channel]();
  return fn(e, ...args);
});
const rawOn = ipcMain.on.bind(ipcMain);
ipcMain.on = (channel, fn) => rawOn(channel, (e, ...args) => {
  if (!isTrustedSender(e)) return;
  fn(e, ...args);
});

// Tab commands may only target web page guests (<webview>), never Tau's own UI.
function guestFromId(sender, id) {
  const wc = webContents.fromId(Number(id));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || wc.hostWebContents !== sender?.sender) return null;
  return wc;
}

const ALLOWED_GUEST_SCHEMES = /^(https?:|about:blank|data:|blob:|chrome-extension:|tau-warning:)/i;
// Vault (Zero-Trace) sessions. The AI can never read a page in one of these:
// page text, translation and screen capture all refuse vault guests in the main
// process, whatever the renderer asks for.
const vaultSessions = new WeakSet();
function isVaultGuest(wc) {
  try { return Boolean(wc && !wc.isDestroyed() && vaultSessions.has(wc.session)); } catch { return true; }
}
function anyVaultGuestOpen() {
  return webContents.getAllWebContents().some((w) => isVaultGuest(w));
}
const VAULT_AI_BLOCKED = { ok: false, vaultBlocked: true, error: 'Vault tabs are never shared with AI.' };
const { createHangGuard } = require('./hang-guard');
const { createUserscripts } = require('./userscripts');
let userscriptsMgr = null;
const securityCenter = require('./security-center');
const chromeParity = require('./chrome-parity');
const { scanFile } = require('./download-scan');
const { createChromeApi } = require('./chrome-api');
const { createExternalProtocolHandler } = require('./external-protocol');
let chromeApi = null;
let externalProtocolHandler = null;
let hangGuardOn = true;
let hangGuard = null;
const ALLOWED_PARTITIONS = /^(persist:veynx|persist:ws-[a-z0-9_-]{1,32}|vault-[a-f0-9-]{8,64}|vault-[a-z0-9_-]{1,64})$/i;
const STANDARD_PARTITIONS = ['persist:veynx', 'persist:ws-default', 'persist:ws-work', 'persist:ws-personal', 'persist:ws-gaming', 'persist:ws-dev'];
function getAllStandardSessions() {
  return [...new Set(STANDARD_PARTITIONS.map((p) => session.fromPartition(p)))];
}
let permissionManager = null;
let safetyApi = null;

process.on('uncaughtException', (err) => {
  console.error('[Tau Main Uncaught]', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[Tau Main Rejection]', err);
});

// Testing: run against a separate profile folder (TAU_USER_DATA_DIR=...).
const CUSTOM_USER_DATA = (!app.isPackaged && process.env.TAU_USER_DATA_DIR) ? process.env.TAU_USER_DATA_DIR : '';
if (CUSTOM_USER_DATA) app.setPath('userData', CUSTOM_USER_DATA);
// Crash reports stay on this computer (never uploaded). Started early to catch startup crashes.
try { require('electron').crashReporter.start({ uploadToServer: false, compress: true }); } catch {}

const PROFILE_ID = profiles.init(app);
require('electron').protocol.registerSchemesAsPrivileged([{ scheme: 'tau-warning', privileges: { standard: true, secure: true } }]);

const IS_SMOKE_TEST = !app.isPackaged && process.argv.includes('--smoke-test');
const IS_DOGFOOD = !app.isPackaged && process.argv.includes('--dogfood');

if (!IS_SMOKE_TEST && !IS_DOGFOOD) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.tau.browser');
}

app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch(
  'disable-features',
  'AutofillServerCommunication,InterestFeedContentSuggestions,PrivacySandboxAdsAPIs'
);
const LOCKDOWN = lockdown.init(app);
if (!LOCKDOWN) app.commandLine.appendSwitch('enable-quic');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-lcd-text');
app.commandLine.appendSwitch(
  'enable-features',
  LOCKDOWN ? 'OverlayScrollbar,ParallelDownloading,CanvasOopRasterization' : 'OverlayScrollbar,BackForwardCache,ParallelDownloading,CanvasOopRasterization'
);

nativeTheme.themeSource = 'dark';

let mainWindow = null;
const browserWindows = new Set();
let securityEngine = null;
let extensionManager = null;
let aiService = null;
let keychainManager = null;
let currentAcceptLanguage = 'ko-KR,ko;q=0.9,en-US;q=0.8';
let lastContentProtection = false;
let pendingStateWriteTimer = null;
let pendingStatePayload = null;
const downloadsList = [];

function getSenderWindow(event) {
  try {
    const win = event?.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    if (win && !win.isDestroyed()) return win;
  } catch {}
  try {
    const focused = BrowserWindow.getFocusedWindow();
    if (focused && !focused.isDestroyed()) return focused;
  } catch {}
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : Array.from(browserWindows).find((w) => !w.isDestroyed()) || null;
}

function sendToAllWindows(channel, payload) {
  for (const win of browserWindows) {
    try {
      if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
    } catch {}
  }
}

const LOCALE_ACCEPT_MAP = {
  ko: { accept: 'ko-KR,ko;q=0.9,en-US;q=0.8', spell: ['ko', 'en-US'], target: 'Korean' },
  en: { accept: 'en-US,en;q=0.9', spell: ['en-US'], target: 'English' },
  ja: { accept: 'ja-JP,ja;q=0.9,en-US;q=0.8', spell: ['ja', 'en-US'], target: 'Japanese' },
  zh: { accept: 'zh-CN,zh;q=0.9,en-US;q=0.8', spell: ['zh-CN', 'en-US'], target: 'Chinese (Simplified)' },
  es: { accept: 'es-ES,es;q=0.9,en;q=0.8', spell: ['es', 'en-US'], target: 'Spanish' },
  de: { accept: 'de-DE,de;q=0.9,en;q=0.8', spell: ['de', 'en-US'], target: 'German' },
};

function getRawSystemLocale() {
  try {
    return (
      (typeof app.getPreferredSystemLanguages === 'function' && app.getPreferredSystemLanguages()?.[0]) ||
      (typeof app.getSystemLocale === 'function' && app.getSystemLocale()) ||
      (typeof app.getLocale === 'function' && app.getLocale()) ||
      Intl.DateTimeFormat().resolvedOptions().locale ||
      'en-US'
    );
  } catch {
    return 'en-US';
  }
}

function detectSystemLanguage() {
  const raw = String(getRawSystemLocale() || 'en').toLowerCase();
  const prefix = raw.split(/[-_]/)[0];
  if (LOCALE_ACCEPT_MAP[prefix]) return prefix;
  return 'en';
}

function targetNameForLang(code) {
  return (LOCALE_ACCEPT_MAP[code] || LOCALE_ACCEPT_MAP.en).target;
}

const DOH_SERVERS = {
  cloudflare: ['https://cloudflare-dns.com/dns-query'],
  google: ['https://dns.google/dns-query'],
  quad9: ['https://dns.quad9.net/dns-query'],
  off: [],
};

const LEGACY_LAYOUT_MAP = {
  safari: 'horizon',
  zen: 'monolith',
  opera: 'nexus',
  chrome: 'vector',
};

const LEGACY_THEME_MAP = {
  'liquid-glass': 'aether-glass',
  'safari-frost': 'lumen-frost',
  'opera-gx': 'crimson-pulse',
  obsidian: 'void-carbon',
  amethyst: 'astral-violet',
  nordic: 'glacier-slate',
  'tokyo-night': 'cobalt-eclipse',
  'solarized-dark': 'veridian-matrix',
};

const LEGACY_STYLE_MAP = {
  'safari-spring': 'kinetic-silk',
  'elastic-bounce': 'pulse-spring',
  'razor-snap': 'tachyon-snap',
  'velvet-morph': 'velvet-drift',
};

function getDefaultUserState() {
  const sysLang = detectSystemLanguage();
  return {
    onboardingCompleted: false,
    __v3PerfMigrated: true,
    __systemLanguageSyncDefaultApplied: true,
    languageMode: 'auto', // 'auto' | 'manual'
    language: sysLang,
    translateTarget: targetNameForLang(sysLang),
    preserveCodeOnTranslate: true,
    spellcheck: true,
    clock24h: true,
    searchEngine: 'duckduckgo',
    startupAction: 'home', // 'home' | 'restore' | 'url'
    homeUrl: 'https://duckduckgo.com',
    newTabPosition: 'end', // 'end' | 'right'
    doubleClickCloseTab: false,
    shredVaultOnExit: true,
    containerWorkspaces: true,
    zenGlanceEnabled: true,
    alwaysShowMute: false,
    showTabDomainColors: true,
    defaultZoom: 1.0,
    defaultSplit: 'single',
    dohProvider: 'cloudflare',
    vaultDefaultNoScript: false,
    vaultClearClipboardOnClose: false,
    autoCurtainMinutes: 0,
    userAgentPreset: 'default',
    downloadAutoOpen: false,
    externalProtocolAllow: {},
    appearance: {
      layout: 'horizon',
      theme: 'aether-glass',
      wallpaper: 'aurora',
      accentColor: '#38BDF8',
      glassEnabled: true,
      glassAlpha: 0.86,
      transparentTopbar: false,
      transparentSidebar: false,
      chromeGlassAlpha: 0.45,
      highContrastGlass: true,
      customGradientEnabled: false,
      gradientMode: 'mesh',
      gradientAngle: 135,
      gradientStops: [
        { x: 0.24, y: 0.32, color: '#38BDF8' },
        { x: 0.76, y: 0.68, color: '#A78BFA' },
      ],
      windowOpacity: 1.0,
      backgroundMaterial: 'mica',
      showBookmarksBar: false,
      showSpeedRail: true,
      uiDensity: 'standard', // 'compact' | 'standard' | 'spacious'
      uiScale: 100, // 90 | 100 | 108 | 115
      cornerRadius: 'rounded', // 'sharp' | 'rounded' | 'pill'
    },
    motion: {
      intensity: 'balanced',
      style: 'kinetic-silk',
      tabAnim: true,
      drawerAnim: true,
      hoverScale: true,
      reduceOnBattery: true,
    },
    gx: {
      memorySaver: true,
      autoSleepMinutes: 15,
      energySaver: false,
      netPreset: 'unlimited',
      ramLimitMB: 2048,
    },
    turbo: {
      preconnect: true,
      lazyImages: true,
      omniSuggestions: true,
      remoteSearchSuggestions: true,
      bangShortcuts: true,
      zeroLagShell: true,
    },
    profile: {
      name: 'User',
      email: '',
      avatarColor: '#007AFF',
      syncEnabled: true,
    },
    autofill: {
      offerSavePasswords: true,
      autoFillForms: true,
      blockInVault: true,
    },
    perf: {
      perfAlertEnabled: true,
      perfAlertRamMB: 10000,
      inactiveTabDashedRing: true,
      tabHoverCard: true,
      hoverShowMemory: true,
      hoverShowPreview: true,
      alwaysActiveSites: [],
      preloadMode: 'standard', // 'extended' | 'standard'
      preloadEnabled: true,
      cpuTierOverride: 'auto', // 'auto' | 'tier1' | 'tier2' | 'tier3' | 'tier4'
    },
    downloads: {
      downloadPath: app.getPath('downloads'),
      askWhereToSave: false,
      showOnComplete: true,
    },
    weather: {
      enabled: true,
      locationMode: 'approximate',
      unit: 'celsius',
      manualCity: '',
      manualLat: null,
      manualLon: null,
      cached: null,
    },
    pageBoosts: {},
    snapshots: [],
    screenshots: [],
    bookmarks: [
      { title: 'GitHub', url: 'https://github.com' },
      { title: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
      { title: 'Chrome Web Store', url: 'https://chromewebstore.google.com' },
      { title: 'Can I Use', url: 'https://caniuse.com' },
    ],
    readingList: [
      { id: 'rl-1', title: 'MDN Web Security Guidelines', url: 'https://developer.mozilla.org/en-US/docs/Web/Security', done: false },
    ],
    pinboards: [
      { id: 'pin-1', title: 'Tau Dev Stack', tag: 'Architecture', note: 'Quad Matrix Split + REST Client + Vault RAM Isolation', url: 'https://github.com' },
    ],
    starredUrls: [],
    recentlyClosedTabs: [],
    history: [],
    lastSessionTabs: [],
    flowNotes: [
      { id: 'flow-1', text: 'Tau DropNote: save quick notes, URLs and code snippets.', ts: new Date().toISOString() },
    ],
    notes: '',
  };
}

function migrateLegacyUserData() {
  if (CUSTOM_USER_DATA) return;
  try {
    const newDir = app.getPath('userData');
    const oldDir = path.join(app.getPath('appData'), 'veynx-browser');
    if (oldDir === newDir || !fs.existsSync(oldDir)) return;
    if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });
    for (const file of ['veynx-user-state.json', 'veynx-keychain.enc.json']) {
      const src = path.join(oldDir, file);
      const dst = path.join(newDir, file);
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
  } catch (err) {
    console.warn('[Tau Migration] non-fatal:', err.message);
  }
}

// History, bookmarks, profile and settings are stored with AES-256-GCM (secure-store.js).
function getUserStatePath() {
  return path.join(app.getPath('userData'), 'tau-user-state.enc');
}
function getLegacyUserStatePath() {
  return path.join(app.getPath('userData'), 'veynx-user-state.json');
}
function loadSavedUserState() {
  const p = getUserStatePath();
  if (fs.existsSync(p)) return secure.readJson(p, null);
  const legacy = getLegacyUserStatePath();
  if (!fs.existsSync(legacy)) return null;
  // One-time migration from the 1.0/1.1 plaintext file.
  const data = JSON.parse(fs.readFileSync(legacy, 'utf8'));
  secure.writeJson(p, data);
  if (secure.readJson(p, null)) fs.rmSync(legacy, { force: true });
  return data;
}

function readUserState() {
  const defaults = getDefaultUserState();
  try {
    const p = getUserStatePath();
    const rawSaved = pendingStatePayload
      ? JSON.parse(JSON.stringify(pendingStatePayload))
      : loadSavedUserState();
    if (rawSaved) {
      const saved = rawSaved;
      const merged = {
        ...defaults,
        ...saved,
        appearance: { ...defaults.appearance, ...(saved.appearance || {}) },
        motion: { ...defaults.motion, ...(saved.motion || {}) },
        gx: { ...defaults.gx, ...(saved.gx || {}) },
        turbo: { ...defaults.turbo, ...(saved.turbo || {}) },
        profile: { ...defaults.profile, ...(saved.profile || {}) },
        autofill: { ...defaults.autofill, ...(saved.autofill || {}) },
        perf: { ...defaults.perf, ...(saved.perf || {}) },
        downloads: { ...defaults.downloads, ...(saved.downloads || {}) },
        weather: { ...defaults.weather, ...(saved.weather || {}) },
        pageBoosts: saved.pageBoosts || {},
        recentlyClosedTabs: Array.isArray(saved.recentlyClosedTabs) ? saved.recentlyClosedTabs.filter((x) => x && x.url) : [],
        snapshots: Array.isArray(saved.snapshots) ? saved.snapshots.filter((s) => s && Array.isArray(s.tabs)) : [],
        screenshots: Array.isArray(saved.screenshots) ? saved.screenshots : [],
      };
      if (LEGACY_LAYOUT_MAP[merged.appearance.layout]) {
        merged.appearance.layout = LEGACY_LAYOUT_MAP[merged.appearance.layout];
      }
      if (LEGACY_THEME_MAP[merged.appearance.theme]) {
        merged.appearance.theme = LEGACY_THEME_MAP[merged.appearance.theme];
      }
      if (LEGACY_STYLE_MAP[merged.motion.style]) {
        merged.motion.style = LEGACY_STYLE_MAP[merged.motion.style];
      }
      if (!saved.__v3PerfMigrated) {
        if (merged.appearance.backgroundMaterial === 'acrylic') {
          merged.appearance.backgroundMaterial = 'mica';
        }
        merged.__v3PerfMigrated = true;
      }
      if (merged.appearance.glassAlpha < 0.76) merged.appearance.glassAlpha = 0.86;
      if (merged.appearance.windowOpacity < 0.85) merged.appearance.windowOpacity = 1.0;
      // Older versions could set manual mode while applying the startup language.
      if (!saved.__systemLanguageSyncDefaultApplied || merged.languageMode !== 'manual') {
        merged.languageMode = 'auto';
        const sysLang = detectSystemLanguage();
        merged.language = sysLang;
        merged.translateTarget = targetNameForLang(sysLang);
      }
      return merged;
    }
  } catch {}
  return defaults;
}

function writeUserState(data) {
  pendingStatePayload = data;
  if (pendingStateWriteTimer) clearTimeout(pendingStateWriteTimer);
  pendingStateWriteTimer = setTimeout(async () => {
    pendingStateWriteTimer = null;
    const payload = pendingStatePayload;
    pendingStatePayload = null;
    if (!payload) return;
    try {
      secure.writeJson(getUserStatePath(), payload);
    } catch (err) {
      console.warn('[Tau] could not save state:', err.message);
    }
  }, 250);
}

function flushUserStateSync() {
  if (pendingStateWriteTimer) {
    clearTimeout(pendingStateWriteTimer);
    pendingStateWriteTimer = null;
  }
  if (pendingStatePayload) {
    try {
      secure.writeJson(getUserStatePath(), pendingStatePayload);
      pendingStatePayload = null;
    } catch (err) {
      console.warn('[Tau] could not save state:', err.message);
    }
  }
}

function applyDohProvider(provider = 'cloudflare') {
  if (LOCKDOWN) return { ok: false, lockdown: true };
  try {
    const strict = securityCenter.get('strictDoh');
    if (provider === 'off' && !LOCKDOWN && !strict) {
      app.configureHostResolver({ secureDnsMode: 'off' });
    } else {
      const servers = DOH_SERVERS[provider] || DOH_SERVERS.cloudflare;
      app.configureHostResolver({ secureDnsMode: (LOCKDOWN || strict) ? 'secure' : 'automatic', secureDnsServers: servers });
    }
    return { ok: true, provider, strict };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function applyWindowAppearance({ material, opacity, theme } = {}, targetWin = null) {
  const win = targetWin && !targetWin.isDestroyed() ? targetWin : mainWindow;
  if (!win || win.isDestroyed()) return { ok: false };
  const valid = process.platform === 'darwin' ? 'none' :
    ['auto', 'none', 'mica', 'acrylic', 'tabbed'].includes(material) ? material : 'mica';
  const isLight = theme === 'lumen-frost';
  const targetBg = valid === 'none' ? (isLight ? '#EEF2F7' : '#090C14') : '#00000000';

  try {
    if (targetBg !== win.__lastBg && typeof win.setBackgroundColor === 'function') {
      win.setBackgroundColor(targetBg);
      win.__lastBg = targetBg;
    }
  } catch {}

  try {
    if (valid !== win.__lastMaterial && typeof win.setBackgroundMaterial === 'function') {
      win.setBackgroundMaterial(valid);
      win.__lastMaterial = valid;
    }
  } catch {}

  try {
    if (typeof opacity === 'number' && !Number.isNaN(opacity)) {
      const clamped = Math.max(0.85, Math.min(1.0, opacity));
      if (win.__lastOpacity == null || Math.abs(clamped - win.__lastOpacity) > 0.005) {
        win.setOpacity(clamped);
        win.__lastOpacity = clamped;
      }
    }
  } catch {}
  return { ok: true };
}

const trackedSessions = new Set();
const activeDownloadItems = new Map();

function sanitizeDownloadFilename(rawName) {
  const base = path.basename(String(rawName || 'download'))
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_')
    .replace(/[. ]+$/g, '');
  return base || 'download';
}

function attachDownloadTracking(ses, { isVault = false } = {}) {
  if (!ses || ses.__veynxDownloadTracked) return;
  ses.__veynxDownloadTracked = true;
  if (LOCKDOWN) trackedSessions.add(ses);

  safety.registerProtocol(ses);
  ses.on('will-download', (event, item) => {
    const id = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const filename = sanitizeDownloadFilename(item.getFilename());
    const curState = pendingStatePayload || readUserState();
    const dlCfg = curState.downloads || {};
    const targetDir = dlCfg.downloadPath || app.getPath('downloads');

    try {
      if (targetDir && !fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      if (!dlCfg.askWhereToSave && targetDir) {
        const parsed = path.parse(filename);
        let candidate = path.join(targetDir, filename);
        let counter = 1;
        while (fs.existsSync(candidate) && counter < 200) {
          candidate = path.join(targetDir, `${parsed.name} (${counter})${parsed.ext}`);
          counter += 1;
        }
        item.setSavePath(candidate);
      } else if (targetDir) {
        try { app.setPath('downloads', targetDir); } catch {}
      }
    } catch {}

    const record = {
      id,
      filename,
      url: item.getURL(),
      totalBytes: item.getTotalBytes(),
      receivedBytes: 0,
      speedBps: 0,
      paused: item.isPaused(),
      canResume: item.canResume(),
      state: 'progressing',
      savePath: item.getSavePath() || '',
      isVault,
      startedAt: new Date().toISOString(),
    };
    activeDownloadItems.set(id, item);
    let lastBytes = 0;
    let lastTick = Date.now();
    downloadsList.unshift(record);
    if (downloadsList.length > 40) downloadsList.length = 40;
    sendToAllWindows('downloads:update', downloadsList);
    safetyApi?.screenDownload(item, record);

    item.on('updated', (_e, state) => {
      const now = Date.now();
      const recv = item.getReceivedBytes();
      const dt = (now - lastTick) / 1000;
      if (dt >= 0.4) {
        record.speedBps = Math.max(0, Math.round((recv - lastBytes) / dt));
        lastBytes = recv;
        lastTick = now;
      }
      record.receivedBytes = recv;
      record.totalBytes = item.getTotalBytes();
      record.savePath = item.getSavePath();
      record.paused = item.isPaused();
      record.canResume = item.canResume();
      record.state = state;
      sendToAllWindows('downloads:update', downloadsList);
    });

    item.once('done', (_e, state) => {
      activeDownloadItems.delete(id);
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.savePath = item.getSavePath();
      record.speedBps = 0;
      record.paused = false;
      record.canResume = false;
      record.state = state;
      sendToAllWindows('downloads:update', downloadsList);
      if (state !== 'completed') { safetyApi?.recordDownload(record); return; }
      securityCenter.markOfTheWeb(record.savePath, item.getURL(), item.getURLChain?.()[0]);
      const finish = () => {
        safetyApi?.recordDownload(record);
        sendToAllWindows('downloads:update', downloadsList);
        if (record.scan !== 'threat') sendToAllWindows('downloads:completed', { ...record });
      };
      if (!securityCenter.get('virusScan')) { finish(); return; }
      // Scan before the file is announced as done (and before it can be opened).
      record.scan = 'scanning';
      sendToAllWindows('downloads:update', downloadsList);
      scanFile(record.savePath).then((r) => {
        record.scan = r.status;
        if (r.status === 'unavailable' || r.status === 'error') {
          record.scanUnavailable = true;
        }
        if (r.status === 'threat') {
          record.blocked = true;
          record.threat = r.threat || '';
          sendToAllWindows('veynx:download-threat', { filename: record.filename || path.basename(record.savePath || ''), threat: record.threat });
        }
        finish();
      });
    });
  });
}

function applyLocaleToSession(ses, langCode, spellEnabled = true) {
  const cfg = LOCALE_ACCEPT_MAP[langCode] || LOCALE_ACCEPT_MAP.ko;
  currentAcceptLanguage = cfg.accept;
  try {
    if (typeof ses.setSpellCheckerEnabled === 'function') {
      ses.setSpellCheckerEnabled(Boolean(spellEnabled));
    }
    if (spellEnabled && typeof ses.setSpellCheckerLanguages === 'function') {
      ses.setSpellCheckerLanguages(cfg.spell);
    }
  } catch {}
}

function createWindow({
  initialUrl = '',
  initialVault = false,
  initialWorkspace = '',
  x,
  y,
  width = 1440,
  height = 900,
  skipOnboarding = false,
} = {}) {
  const userState = readUserState();
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.ico');
  const wantsGlass = Boolean(
    userState.appearance?.glassEnabled ||
    userState.appearance?.transparentTopbar ||
    userState.appearance?.transparentSidebar
  );
  const initialMaterial = wantsGlass && process.platform !== 'darwin'
    ? (userState.appearance?.backgroundMaterial && userState.appearance.backgroundMaterial !== 'none'
        ? userState.appearance.backgroundMaterial
        : 'acrylic')
    : 'none';
  const isLight = userState.appearance?.theme === 'lumen-frost';

  const winOpts = {
    width: Math.max(960, Number(width) || 1440),
    height: Math.max(620, Number(height) || 900),
    minWidth: 720,
    minHeight: 520,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: initialMaterial === 'none' ? (isLight ? '#EEF2F7' : '#090C14') : '#00000000',
    show: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell-preload.js'),
      contextIsolation: true,
      additionalArguments: !app.isPackaged && (CUSTOM_USER_DATA || IS_SMOKE_TEST || IS_DOGFOOD) ? ['--tau-dev-test-hooks'] : [],
      nodeIntegration: false,
      webviewTag: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  };
  if (typeof x === 'number' && Number.isFinite(x)) winOpts.x = Math.round(x);
  if (typeof y === 'number' && Number.isFinite(y)) winOpts.y = Math.round(y);

  const win = new BrowserWindow(winOpts);
  if (process.platform === 'darwin') win.setWindowButtonVisibility(false);
  browserWindows.add(win);
  if (lockdown.isOn()) win.setContentProtection(true); // block screen capture of Tau
  if (!mainWindow || mainWindow.isDestroyed()) mainWindow = win;

  win.on('closed', () => {
    browserWindows.delete(win);
    if (mainWindow === win) {
      mainWindow = Array.from(browserWindows).find((w) => !w.isDestroyed()) || null;
    }
  });

  applyWindowAppearance(
    {
      material: initialMaterial,
      opacity: userState.appearance?.windowOpacity ?? 1.0,
      theme: userState.appearance?.theme,
    },
    win
  );

  // Tau's own UI never navigates away from index.html and never opens popups itself.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('will-redirect', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), {
    query: {
      initialUrl: String(initialUrl || ''),
      initialVault: initialVault ? '1' : '0',
      initialWorkspace: String(initialWorkspace || ''),
      skipOnboarding: skipOnboarding ? '1' : '0',
    },
  });

  win.on('maximize', () => !win.isDestroyed() && win.webContents.send('veynx:window-maximized', true));
  win.on('unmaximize', () => !win.isDestroyed() && win.webContents.send('veynx:window-maximized', false));

  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preloadURL;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.experimentalFeatures = false;
    webPreferences.plugins = !lockdown.isOn(); // built-in PDF viewer (off in maximum security mode)
    if (lockdown.isOn()) {
      webPreferences.webgl = false;
      webPreferences.javascript = true;
      webPreferences.images = true;
      webPreferences.navigateOnDragDrop = false;
    }

    // Only real web content in known Tau partitions may be attached.
    const src = String(params.src || 'about:blank');
    if (!ALLOWED_GUEST_SCHEMES.test(src) || (params.partition && !ALLOWED_PARTITIONS.test(params.partition))) {
      console.warn('[Tau] blocked webview attach:', src.slice(0, 60), params.partition);
      event.preventDefault();
      return;
    }
    webPreferences.v8CacheOptions = 'code';
    webPreferences.backgroundThrottling = true;

    const partition = params.partition || 'persist:veynx';
    if (partition.startsWith('vault-')) {
      const vaultSes = securityEngine.createVaultSession(partition);
      vaultSessions.add(vaultSes);
      attachDownloadTracking(vaultSes, { isVault: true });
      webPreferences.preload = path.join(__dirname, '..', 'preload', lockdown.isOn() ? 'lockdown-preload.js' : 'vault-preload.js');
    } else {
      const wsSes = session.fromPartition(partition);
      securityEngine.attachToSession(wsSes, { isVault: false, partitionName: partition });
      attachDownloadTracking(wsSes, { isVault: false });
      try {
        const st = pendingStatePayload || readUserState();
        applyLocaleToSession(wsSes, st.language || uiLang || 'ko', st.spellcheck !== false);
      } catch {}
      if (extensionManager && !lockdown.isOn()) {
        chromeApi?.ensureSession(wsSes);
        extensionManager.ensureLoadedInSession(wsSes).catch(() => {});
      }
      webPreferences.preload = path.join(__dirname, '..', 'preload', lockdown.isOn() ? 'lockdown-preload.js' : 'webview-preload.js');
    }
  });

  return win;
}

// UI language for menus built in the main process (set from the renderer).
let uiLang = 'ko';
const CONTEXT_MENU_LABELS = {
  en: {'새 탭에서 링크 열기': 'Open link in new tab', '분할 화면(Split)으로 열기': 'Open in split view', '무기록 보안탭(Vault)으로 열기': 'Open in vault tab', 'QuickPeek 미리보기': 'QuickPeek preview', '추적 제거 클린 URL 복사': 'Copy clean link (no trackers)', 'Tau Vision AI에게 질문하기': 'Ask Tau Vision AI', '선택 영역 검색': 'Search for selection', '복사': 'Copy', '뒤로': 'Back', '앞으로': 'Forward', '새로고침': 'Reload', '요소 검사 (Inspect)': 'Inspect element'},
  ja: {'새 탭에서 링크 열기': '新しいタブでリンクを開く', '분할 화면(Split)으로 열기': '分割ビューで開く', '무기록 보안탭(Vault)으로 열기': 'Vault タブで開く', 'QuickPeek 미리보기': 'QuickPeek プレビュー', '추적 제거 클린 URL 복사': 'トラッカー除去済みリンクをコピー', 'Tau Vision AI에게 질문하기': 'Tau Vision AI に質問', '선택 영역 검색': '選択範囲を検索', '복사': 'コピー', '뒤로': '戻る', '앞으로': '進む', '새로고침': '再読み込み', '요소 검사 (Inspect)': '要素を検証 (Inspect)'},
  zh: {'새 탭에서 링크 열기': '在新标签页中打开链接', '분할 화면(Split)으로 열기': '在分屏中打开', '무기록 보안탭(Vault)으로 열기': '在无痕 Vault 标签页中打开', 'QuickPeek 미리보기': 'QuickPeek 预览', '추적 제거 클린 URL 복사': '复制无追踪器洁净链接', 'Tau Vision AI에게 질문하기': '询问 Tau Vision AI', '선택 영역 검색': '搜索所选内容', '복사': '复制', '뒤로': '后退', '앞으로': '前进', '새로고침': '重新加载', '요소 검사 (Inspect)': '检查元素 (Inspect)'},
  es: {'새 탭에서 링크 열기': 'Abrir enlace en nueva pestaña', '분할 화면(Split)으로 열기': 'Abrir en vista dividida', '무기록 보안탭(Vault)으로 열기': 'Abrir en pestaña Vault', 'QuickPeek 미리보기': 'Vista previa QuickPeek', '추적 제거 클린 URL 복사': 'Copiar enlace limpio (sin rastreadores)', 'Tau Vision AI에게 질문하기': 'Preguntar a Tau Vision AI', '선택 영역 검색': 'Buscar selección', '복사': 'Copiar', '뒤로': 'Atrás', '앞으로': 'Adelante', '새로고침': 'Recargar', '요소 검사 (Inspect)': 'Inspeccionar elemento'},
  de: {'새 탭에서 링크 열기': 'Link in neuem Tab öffnen', '분할 화면(Split)으로 열기': 'In geteilter Ansicht öffnen', '무기록 보안탭(Vault)으로 열기': 'In Vault-Tab öffnen', 'QuickPeek 미리보기': 'QuickPeek-Vorschau', '추적 제거 클린 URL 복사': 'Bereinigten Link kopieren (ohne Tracker)', 'Tau Vision AI에게 질문하기': 'Tau Vision AI fragen', '선택 영역 검색': 'Auswahl suchen', '복사': 'Kopieren', '뒤로': 'Zurück', '앞으로': 'Vorwärts', '새로고침': 'Neu laden', '요소 검사 (Inspect)': 'Element untersuchen'},
};
function ctxLabel(ko) {
  if (uiLang === 'ko') return ko;
  return CONTEXT_MENU_LABELS[uiLang]?.[ko] || CONTEXT_MENU_LABELS.en[ko] || ko;
}

const JUMPLIST_LABELS = {
  ko: {
    recent: '최근에 닫은 탭',
    newWin: '새 창(N)',
    newVault: '새 Zero-Trace 탭',
    newWinDesc: '새 Tau 브라우저 창 열기',
    newVaultDesc: '격리된 Zero-Trace 탭 열기',
  },
  en: {
    recent: 'Recently Closed Tabs',
    newWin: 'New window (N)',
    newVault: 'New Zero-Trace tab',
    newWinDesc: 'Open a new Tau Browser window',
    newVaultDesc: 'Open an isolated Zero-Trace tab',
  },
  ja: {
    recent: '最近閉じたタブ',
    newWin: '新しいウィンドウ (N)',
    newVault: '新しい Zero-Trace タブ',
    newWinDesc: '新しいTauウィンドウを開く',
    newVaultDesc: '分離された Zero-Trace タブを開く',
  },
  zh: {
    recent: '最近关闭的标签页',
    newWin: '新建窗口 (N)',
    newVault: '新建 Zero-Trace 标签页',
    newWinDesc: '打开新的 Tau 窗口',
    newVaultDesc: '打开独立的 Zero-Trace 标签页',
  },
  es: {
    recent: 'Pestañas cerradas recientemente',
    newWin: 'Nueva ventana (N)',
    newVault: 'Nueva pestaña Zero-Trace',
    newWinDesc: 'Abrir una nueva ventana de Tau',
    newVaultDesc: 'Abrir una pestaña Zero-Trace aislada',
  },
  de: {
    recent: 'Zuletzt geschlossene Tabs',
    newWin: 'Neues Fenster (N)',
    newVault: 'Neuer Zero-Trace-Tab',
    newWinDesc: 'Neues Tau-Fenster öffnen',
    newVaultDesc: 'Einen isolierten Zero-Trace-Tab öffnen',
  },
};

function getJumpListIconsDir() {
  const dir = path.join(app.getPath('userData'), 'jumplist-icons');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function ensureJumpListIcons() {
  const dir = getJumpListIconsDir();
  const tauAppIcoPath = path.join(dir, 'tau-app.ico');
  const tauVaultIcoPath = path.join(dir, 'tau-vault.ico');
  const findAsset = (name) => {
    const candidates = [
      path.join(__dirname, '..', '..', 'assets', name),
      path.join(process.resourcesPath || '', 'app.asar.unpacked', 'assets', name),
      path.join(process.resourcesPath || '', 'assets', name),
    ];
    return candidates.find((p) => p && fs.existsSync(p)) || null;
  };
  try {
    const srcApp = findAsset('icon.ico');
    if (srcApp) fs.copyFileSync(srcApp, tauAppIcoPath);
  } catch {}
  try {
    const srcVault = findAsset('vault-icon.ico') || findAsset('icon.ico');
    if (srcVault) fs.copyFileSync(srcVault, tauVaultIcoPath);
  } catch {}
  return { tauAppIcoPath, tauVaultIcoPath };
}

function pngBufferToIco32(pngBuf) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 32;
  entry[1] = 32;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

async function resolveTabFaviconIco(pageUrl, faviconUrl = '') {
  const { tauAppIcoPath } = ensureJumpListIcons();
  if (lockdown.isOn()) return tauAppIcoPath;
  try {
    if (!pageUrl || !/^https?:\/\//i.test(pageUrl)) return tauAppIcoPath;
    const host = new URL(pageUrl).hostname || 'default';
    const hash = crypto.createHash('sha1').update(host).digest('hex').slice(0, 16);
    const outIco = path.join(getJumpListIconsDir(), `fav-${hash}.ico`);
    if (fs.existsSync(outIco) && fs.statSync(outIco).size > 30) return outIco;

    let img = null;
    if (faviconUrl && faviconUrl.startsWith('data:image/')) {
      img = nativeImage.createFromDataURL(faviconUrl);
    } else {
      const ses = session.fromPartition('persist:veynx');
      const candidates = [
        faviconUrl && /^https?:\/\//i.test(faviconUrl) ? faviconUrl : null,
        `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
      ].filter(Boolean);
      for (const target of candidates) {
        try {
          const resp = await ses.fetch(target, { signal: AbortSignal.timeout(2200) });
          if (resp.ok) {
            const ab = await resp.arrayBuffer();
            const candidateImg = nativeImage.createFromBuffer(Buffer.from(ab));
            if (candidateImg && !candidateImg.isEmpty()) {
              img = candidateImg;
              break;
            }
          }
        } catch {}
      }
    }
    if (img && !img.isEmpty()) {
      const resized = img.resize({ width: 32, height: 32 });
      const pngBuf = resized.toPNG();
      if (pngBuf && pngBuf.length > 20) {
        fs.writeFileSync(outIco, pngBufferToIco32(pngBuf));
        return outIco;
      }
    }
  } catch {}
  return tauAppIcoPath;
}

function syncWindowsJumpList() {
  if (process.platform !== 'win32') return { status: 'unsupported', closedCount: 0, tasksCount: 0 };
  if (lockdown.isOn()) {
    try { app.setJumpList([]); } catch {}
    return { status: 'lockdown', closedCount: 0, tasksCount: 0 };
  }
  const userState = readUserState();
  const labels = JUMPLIST_LABELS[userState.language] || JUMPLIST_LABELS.ko;
  const { tauAppIcoPath, tauVaultIcoPath } = ensureJumpListIcons();
  const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const devPrefix = app.isPackaged ? '' : `"${path.resolve(__dirname, '..', '..')}" `;

  const recentItems = (userState.recentlyClosedTabs || [])
    .filter((item) => item && item.url && !/^vault-/i.test(item.workspace || ''))
    .slice(0, 8)
    .map((item) => ({
      type: 'task',
      title: String(item.title || item.url).replace(/[\r\n]+/g, ' ').slice(0, 80),
      description: String(item.url).slice(0, 200),
      program: exePath,
      args: `${devPrefix}--jump-open-url=${encodeURIComponent(item.url)}`,
      iconPath: item.icoPath && fs.existsSync(item.icoPath) ? item.icoPath : tauAppIcoPath,
      iconIndex: 0,
    }));

  const taskItems = [
    {
      type: 'task',
      title: labels.newWin,
      description: labels.newWinDesc,
      program: exePath,
      args: `${devPrefix}--jump-new-window`,
      iconPath: tauAppIcoPath,
      iconIndex: 0,
    },
    {
      type: 'task',
      title: labels.newVault,
      description: labels.newVaultDesc,
      program: exePath,
      args: `${devPrefix}--jump-new-vault-tab`,
      iconPath: tauVaultIcoPath,
      iconIndex: 0,
    },
  ];

  const categories = [];
  if (recentItems.length > 0) {
    categories.push({ type: 'custom', name: labels.recent, items: recentItems });
  }
  categories.push({ type: 'tasks', items: taskItems });

  let status = 'ok';
  try {
    status = app.setJumpList(categories) || 'ok';
    if (status === 'customCategoryAccessDeniedError') {
      status = app.setJumpList([{ type: 'tasks', items: taskItems }]) || 'ok';
    }
  } catch (err) {
    status = err?.message || 'error';
  }
  return { status, closedCount: recentItems.length, tasksCount: taskItems.length };
}

function parseJumpArgs(argv = []) {
  const args = Array.isArray(argv) ? argv : [];
  let action = null;
  let url = '';
  for (const raw of args) {
    const a = String(raw || '');
    if (a === '--jump-new-window') action = 'new-window';
    else if (a === '--jump-new-vault-tab' || a === '--jump-new-vault-window') action = 'new-vault-tab';
    else if (/^https?:\/\//i.test(a) && !action) {
      action = 'open-url';
      url = a;
    } else if (a.startsWith('--jump-open-url=')) {
      action = 'open-url';
      try {
        url = decodeURIComponent(a.slice('--jump-open-url='.length));
      } catch {
        url = a.slice('--jump-open-url='.length);
      }
    }
  }
  return action ? { action, url } : null;
}

function handleJumpLaunch(argv, { isColdStart = false } = {}) {
  const parsed = parseJumpArgs(argv);
  if (!parsed) return false;
  if (parsed.action === 'new-window') {
    createWindow({ initialUrl: 'tau://home', skipOnboarding: true });
    return true;
  }
  const isVault = parsed.action === 'new-vault-tab';
  if (isVault || (parsed.action === 'open-url' && parsed.url)) {
    const url = isVault ? 'tau://vault' : parsed.url;
    if (!isVault) {
      const st = readUserState();
      st.recentlyClosedTabs = (st.recentlyClosedTabs || []).filter((item) => item.url !== url);
      writeUserState(st);
      flushUserStateSync();
      syncWindowsJumpList();
    }

    const targetWin =
      !isColdStart && mainWindow && !mainWindow.isDestroyed()
        ? mainWindow
        : Array.from(browserWindows).find((w) => !w.isDestroyed());
    if (!isColdStart && targetWin) {
      if (targetWin.isMinimized()) targetWin.restore();
      targetWin.focus();
      targetWin.webContents.send('veynx:open-url-in-tab', { url, isVault });
    } else {
      createWindow({ initialUrl: url, initialVault: isVault, skipOnboarding: true });
    }
    return true;
  }
  return false;
}

app.on('second-instance', (_event, argv) => {
  if (handleJumpLaunch(argv, { isColdStart: false })) return;
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : Array.from(browserWindows)[0];
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('web-contents-created', (event, contents) => {
  if (contents.getType() === 'webview') {
    const getOwnerWin = () => {
      try {
        const w = BrowserWindow.fromWebContents(contents.hostWebContents || contents);
        if (w && !w.isDestroyed()) return w;
      } catch {}
      return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    };

    safety.watchGuest(contents);
    if (!hangGuard) {
      try { hangGuardOn = readUserState().performance?.hangGuard !== false; } catch {}
      hangGuard = createHangGuard({
        isEnabled: () => hangGuardOn,
        notify: (wc, reason) => sendToAllWindows('veynx:page-stopped', { webContentsId: wc.id, reason }),
      });
    }
    hangGuard.watch(contents);
    // Normal (non-vault) tabs across all persistent workspaces are visible to extensions.
    if (chromeApi && !isVaultGuest(contents) && contents.session?.isPersistent()) chromeApi.addTab(contents);
    if (lockdown.isOn()) contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    else if (securityCenter.get('webrtcIp')) contents.setWebRTCIPHandlingPolicy('default_public_interface_only');
    securityCenter.applyFingerprint(contents.session);
    contents.on('did-navigate', (_e, navUrl) => {
      if (!securityCenter.get('idnWarning')) return;
      try {
        const lookalike = securityCenter.isLookalike(new URL(navUrl).hostname);
        if (lookalike) sendToAllWindows('veynx:security-warning', { webContentsId: contents.id, kind: 'idn', host: new URL(navUrl).hostname, unicode: lookalike });
      } catch {}
    });
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const win = getOwnerWin();
      if (!win) return;
      const ctrl = Boolean(input.control || input.meta);
      const shift = Boolean(input.shift);
      const key = String(input.key || '').toLowerCase();
      let action = '';
      if (key === 'f1' && !ctrl && !input.alt) action = 'settings';
      else if (key === 'f3' && !ctrl && !input.alt) action = shift ? 'find-prev' : 'find-next';
      else if (key === 'f5' && !input.alt) action = (ctrl || shift) ? 'hard-reload' : 'reload';
      else if (key === 'f6' && !ctrl && !input.alt) action = 'focus-url';
      else if (key === 'f10' && !ctrl && !input.alt) action = 'open-menu';
      else if (key === 'f11' && !ctrl && !input.alt) action = 'fullscreen';
      else if (key === 'f12' && !ctrl && !input.alt) action = 'devtools';
      else if (ctrl && !input.alt && !shift && key === 't') action = 'new-tab';
      else if (ctrl && !input.alt && shift && key === 't') action = 'reopen-tab';
      else if (ctrl && !input.alt && !shift && key === 'w') action = 'close-tab';
      else if (ctrl && !input.alt && !shift && key === 'l') action = 'focus-url';
      else if (ctrl && !input.alt && !shift && key === 'f') action = 'find';
      else if (ctrl && !input.alt && !shift && key === 'r') action = 'reload';
      else if (ctrl && !input.alt && shift && key === 'r') action = 'hard-reload';
      else if (ctrl && !input.alt && shift && key === 'i') action = 'devtools';
      else if (ctrl && !input.alt && !shift && key === ',') action = 'settings';
      else if (ctrl && !input.alt && key === 'tab') action = shift ? 'prev-tab' : 'next-tab';
      if (!action) action = chromeParity.shortcutAction(input);
      if (action) {
        event.preventDefault();
        win.webContents.send('veynx:shortcut', { action });
      }
    });

    const guardNav = (e, url) => {
      if (String(url).startsWith('tau-warning://')) {
        if (/^tau-warning:\/\/(back|proceed)\//.test(String(url))) { e.preventDefault(); safety.handleWarningNav(contents, String(url)); }
        return;
      }
      // Clicking a *.user.js link offers to install it instead of showing the source.
      if (userscriptsMgr?.isUserscriptUrl(url) && !lockdown.isOn() && !isVaultGuest(contents)) {
        e.preventDefault();
        sendToAllWindows('veynx:userscript-offer', { url: String(url) });
        return;
      }
      // Pages can't send the whole tab to a data: URL (a common phishing trick); Chrome blocks this too.
      if (!ALLOWED_GUEST_SCHEMES.test(String(url)) || /^data:/i.test(String(url))) {
        e.preventDefault();
        if (!/^data:/i.test(String(url)) && externalProtocolHandler) {
          externalProtocolHandler.handle(contents, String(url), getOwnerWin()).catch(() => {});
        } else {
          console.warn('[Tau] blocked navigation to', String(url).slice(0, 60));
        }
      }
    };
    contents.on('will-navigate', guardNav);
    // Web Bluetooth device pickers are never shown; like USB/HID/serial, devices stay private.
    contents.on('select-bluetooth-device', (e, _list, cb) => { e.preventDefault(); cb(''); });
    contents.on('will-redirect', guardNav);
    contents.on('will-frame-navigate', (e) => {
      const targetUrl = String(e.url || '');
      if (!ALLOWED_GUEST_SCHEMES.test(targetUrl)) {
        e.preventDefault();
        if (externalProtocolHandler) {
          externalProtocolHandler.handle(contents, targetUrl, getOwnerWin()).catch(() => {});
        }
      }
    });

    contents.setWindowOpenHandler(({ url }) => {
      if (!url || url === 'about:blank') return { action: 'deny' };
      if (/^https?:\/\//i.test(url)) {
        const isVault = Boolean(contents.session && !contents.session.isPersistent());
        getOwnerWin()?.webContents.send('veynx:open-url-in-tab', { url, isVault });
      } else if (!ALLOWED_GUEST_SCHEMES.test(String(url)) && externalProtocolHandler) {
        externalProtocolHandler.handle(contents, String(url), getOwnerWin()).catch(() => {});
      }
      return { action: 'deny' };
    });

    contents.on('context-menu', (_e, params) => {
      const ownerWin = getOwnerWin();
      if (!ownerWin || ownerWin.isDestroyed()) return;
      const isVault = Boolean(contents.session && !contents.session.isPersistent());
      const template = [];
      const extra = chromeParity.contextItems({ contents, params, isVault, L: ctxLabel, lang: uiLang, send: (p) => ownerWin.webContents.send('veynx:context-action', p) });
      template.push(...extra.top);

      if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
        const cleanUrl = securityEngine?.scrubUrl(params.linkURL) || params.linkURL;
        template.push(
          {
            label: ctxLabel('새 탭에서 링크 열기'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'open-tab', url: params.linkURL, isVault }),
          },
          {
            label: ctxLabel('분할 화면(Split)으로 열기'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'open-split', url: params.linkURL, isVault }),
          },
          {
            label: ctxLabel('무기록 보안탭(Vault)으로 열기'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'open-vault', url: params.linkURL }),
          },
          !isVault ? {
            label: ctxLabel('QuickPeek 미리보기'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'quick-peek', url: params.linkURL, isVault }),
          } : null,
          {
            label: ctxLabel('추적 제거 클린 URL 복사'),
            click: () => clipboard.writeText(cleanUrl),
          },
          ...extra.link,
          { type: 'separator' }
        );
      }
      template.push(...extra.media, ...extra.edit);

      if (params.selectionText && params.selectionText.trim()) {
        const sel = params.selectionText.trim().slice(0, 1500);
        template.push(
          !isVault ? {
            label: ctxLabel('Tau Vision AI에게 질문하기'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'ai-ask', text: sel, isVault }),
          } : null,
          {
            label: ctxLabel('선택 영역 검색'),
            click: () => ownerWin.webContents.send('veynx:context-action', { action: 'search-text', text: sel, isVault }),
          },
          params.isEditable ? null : {
            label: ctxLabel('복사'),
            role: 'copy',
          },
          ...extra.selection,
          { type: 'separator' }
        );
      }

      template.push(
        { label: ctxLabel('뒤로'), enabled: contents.canGoBack(), click: () => contents.goBack() },
        { label: ctxLabel('앞으로'), enabled: contents.canGoForward(), click: () => contents.goForward() },
        { label: ctxLabel('새로고침'), click: () => contents.reload() },
        ...extra.page,
        { type: 'separator' },
        {
          label: ctxLabel('요소 검사 (Inspect)'),
          click: () => contents.inspectElement(params.x, params.y),
        }
      );

      try {
        Menu.buildFromTemplate(template.filter(Boolean)).popup({ window: ownerWin });
      } catch {}
    });

    contents.on('devtools-opened', () => {});

    contents.on('did-finish-load', () => {
      try {
        const isVault = Boolean(contents.session && !contents.session.isPersistent());
        if (isVault && securityEngine?.settings.autoDarkModeDefault) {
          securityEngine.setWebContentsAutoDark(contents, true);
        }
        securityEngine?.injectCookieBannerHider(contents);
      } catch {}
    });

    contents.on('found-in-page', (_e, result) => {
      getOwnerWin()?.webContents.send('wc:found-in-page', {
        webContentsId: contents.id,
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
      });
    });
  }
});

const TIMEZONE_FALLBACK_COORDS = {
  'Asia/Seoul': { lat: 37.57, lon: 126.98, city: 'Seoul' },
  'Asia/Tokyo': { lat: 35.68, lon: 139.77, city: 'Tokyo' },
  'America/New_York': { lat: 40.71, lon: -74.01, city: 'New York' },
  'America/Los_Angeles': { lat: 34.05, lon: -118.24, city: 'Los Angeles' },
  'Europe/London': { lat: 51.51, lon: -0.13, city: 'London' },
  'Europe/Berlin': { lat: 52.52, lon: 13.41, city: 'Berlin' },
  'Asia/Shanghai': { lat: 31.23, lon: 121.47, city: 'Shanghai' },
};

async function resolveApproximateLocation() {
  const ses = session.fromPartition('persist:veynx');
  const providers = [
    async () => {
      const r = await ses.fetch('https://ipwho.is/', { signal: AbortSignal.timeout(2200) });
      if (!r.ok) return null;
      const d = await r.json();
      if (d && d.success !== false && typeof d.latitude === 'number' && typeof d.longitude === 'number') {
        return { lat: d.latitude, lon: d.longitude, city: d.city || d.region || d.country || '' };
      }
      return null;
    },
    async () => {
      const r = await ses.fetch('https://get.geojs.io/v1/ip/geo.json', { signal: AbortSignal.timeout(2200) });
      if (!r.ok) return null;
      const d = await r.json();
      const lat = parseFloat(d?.latitude);
      const lon = parseFloat(d?.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon, city: d.city || d.region || d.country || '' };
      }
      return null;
    },
    async () => {
      const r = await ses.fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(2200) });
      if (!r.ok) return null;
      const d = await r.json();
      if (typeof d?.latitude === 'number' && typeof d?.longitude === 'number') {
        return { lat: d.latitude, lon: d.longitude, city: d.city || d.region || d.country_name || '' };
      }
      return null;
    },
  ];
  for (const fn of providers) {
    try {
      const hit = await fn();
      if (hit) {
        return {
          lat: Number(hit.lat.toFixed(2)),
          lon: Number(hit.lon.toFixed(2)),
          locationName: String(hit.city || 'Seoul').trim(),
          precisionFallback: false,
        };
      }
    } catch {}
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
  const fb = TIMEZONE_FALLBACK_COORDS[tz] || TIMEZONE_FALLBACK_COORDS['Asia/Seoul'];
  return { lat: fb.lat, lon: fb.lon, locationName: fb.city, precisionFallback: false };
}

async function resolvePreciseWindowsLocation(lang = 'ko') {
  if (process.platform === 'win32') {
    const coords = await new Promise((resolve) => {
      const ps = [
        'Add-Type -AssemblyName System.Device',
        '$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High)',
        '$w.Start()',
        '$sw = [Diagnostics.Stopwatch]::StartNew()',
        'while ($w.Position.Location.IsUnknown -and $sw.ElapsedMilliseconds -lt 2600) { Start-Sleep -Milliseconds 120 }',
        '$loc = $w.Position.Location',
        '$w.Stop(); $w.Dispose()',
        'if (-not $loc.IsUnknown) { Write-Output ("COORDS:" + $loc.Latitude.ToString([Globalization.CultureInfo]::InvariantCulture) + "," + $loc.Longitude.ToString([Globalization.CultureInfo]::InvariantCulture)) }',
      ].join('; ');
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3500 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const m = String(stdout).match(/COORDS:([-\d.]+),([-\d.]+)/);
        if (!m) return resolve(null);
        const lat = Number(m[1]);
        const lon = Number(m[2]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) resolve({ lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) });
        else resolve(null);
      });
    });

    if (coords) {
      let locationName = `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}`;
      try {
        const ses = session.fromPartition('persist:veynx');
        const revUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.lat}&longitude=${coords.lon}&localityLanguage=${encodeURIComponent(lang || 'ko')}`;
        const r = await ses.fetch(revUrl, { signal: AbortSignal.timeout(2000) });
        if (r.ok) {
          const d = await r.json();
          const label = [d.city || d.principalSubdivision, d.locality].filter((x) => x && String(x).trim()).join(' ');
          if (label) locationName = label;
        }
      } catch {}
      return { lat: coords.lat, lon: coords.lon, locationName, precisionFallback: false };
    }
  }
  const approx = await resolveApproximateLocation();
  return { ...approx, precisionFallback: true };
}

async function fetchWeatherForecast({ force = false, overrideCoords = null } = {}, st = readUserState()) {
  const w = st.weather || {};
  const mode = w.locationMode || 'approximate';
  const unit = w.unit === 'fahrenheit' ? 'fahrenheit' : 'celsius';
  const lang = st.language || 'ko';

  if (
    !force &&
    w.cached &&
    typeof w.cached.temp === 'number' &&
    Date.now() - (w.cached.fetchedAtMs || 0) < 900000 &&
    w.cached.modeUsed === mode &&
    w.cached.unit === unit
  ) {
    return { ok: true, data: w.cached };
  }

  let loc;
  if (mode === 'manual' && typeof w.manualLat === 'number' && typeof w.manualLon === 'number') {
    loc = { lat: w.manualLat, lon: w.manualLon, locationName: w.manualCity || 'Custom', precisionFallback: false };
  } else if (mode === 'precise' && overrideCoords && typeof overrideCoords.lat === 'number' && typeof overrideCoords.lon === 'number') {
    loc = { lat: overrideCoords.lat, lon: overrideCoords.lon, locationName: overrideCoords.name || 'GPS', precisionFallback: false };
  } else if (mode === 'precise') {
    loc = await resolvePreciseWindowsLocation(lang);
  } else {
    loc = await resolveApproximateLocation();
  }

  try {
    const ses = session.fromPartition('persist:veynx');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(loc.lat)}&longitude=${encodeURIComponent(loc.lon)}` +
      `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code` +
      `&temperature_unit=${unit}&timezone=auto&forecast_days=2`;
    const res = await ses.fetch(url, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json = await res.json();
      const curTemp = Number(json?.current?.temperature_2m);
      const tMax = Number(json?.daily?.temperature_2m_max?.[1] ?? json?.daily?.temperature_2m_max?.[0] ?? curTemp);
      const payload = {
        lat: loc.lat,
        lon: loc.lon,
        locationName: loc.locationName || 'Local',
        modeUsed: mode,
        precisionFallback: Boolean(loc.precisionFallback),
        unit,
        temp: Number.isFinite(curTemp) ? Math.round(curTemp) : 14,
        tomorrowMax: Number.isFinite(tMax) ? Math.round(tMax) : 17,
        weatherCode: Number(json?.current?.weather_code ?? 0),
        isDay: json?.current?.is_day !== 0,
        fetchedAtMs: Date.now(),
      };
      st.weather = { ...w, cached: payload };
      writeUserState(st);
      return { ok: true, data: payload };
    }
  } catch {}

  if (w.cached && typeof w.cached.temp === 'number') {
    return { ok: true, data: { ...w.cached, offlineFallback: true } };
  }
  const hour = new Date().getHours();
  return {
    ok: true,
    data: {
      lat: loc.lat,
      lon: loc.lon,
      locationName: loc.locationName || 'Seoul',
      modeUsed: mode,
      precisionFallback: Boolean(loc.precisionFallback),
      unit,
      temp: unit === 'fahrenheit' ? 54 : 12,
      tomorrowMax: unit === 'fahrenheit' ? 59 : 15,
      weatherCode: 0,
      isDay: hour >= 6 && hour < 19,
      fetchedAtMs: Date.now(),
      offlineFallback: true,
    },
  };
}

function registerIpc() {
  ipcMain.handle('app:get-version', () => app.getVersion());
  ipcMain.handle('perm:list', () => permissionManager.list());
  ipcMain.handle('perm:set', (e, { origin, kind, value } = {}) => permissionManager.set(origin, kind, value));
  ipcMain.handle('perm:set-default', (e, { kind, value } = {}) => permissionManager.setDefault(kind, value));
  ipcMain.handle('perm:reset-all', () => permissionManager.resetAll());
  ipcMain.handle('perm:respond', (e, { id, choice } = {}) => permissionManager.respond(String(id), String(choice)));

  ipcMain.handle('window:minimize', (e) => getSenderWindow(e)?.minimize());
  ipcMain.handle('window:maximize', (e) => {
    const win = getSenderWindow(e);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', (e) => getSenderWindow(e)?.close());
  ipcMain.handle('window:is-maximized', (e) => Boolean(getSenderWindow(e)?.isMaximized()));
  ipcMain.handle('window:toggle-fullscreen', (e) => {
    const win = getSenderWindow(e);
    if (!win) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  });
  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });
  ipcMain.handle('wc:print', (e, webContentsId) => {
    const wc = webContentsId ? guestFromId(e, webContentsId) : getSenderWindow(e)?.webContents;
    if (!wc || wc.isDestroyed()) return { ok: false };
    wc.print({ silent: false, printBackground: true });
    return { ok: true };
  });
  ipcMain.handle('wc:save-page', async (e, { webContentsId, title = 'page' } = {}) => {
    const win = getSenderWindow(e);
    const wc = webContentsId ? guestFromId(e, webContentsId) : win?.webContents;
    if (!wc || wc.isDestroyed()) return { ok: false, error: uiLang === 'ko' ? '웹페이지 탭에서만 저장할 수 있습니다.' : 'Pages can only be saved from web page tabs.' };
    const safeName = String(title || 'page').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'page';
    const res = await dialog.showSaveDialog(win || mainWindow, {
      defaultPath: path.join(app.getPath('downloads'), `${safeName}.html`),
      filters: [
        { name: 'Webpage, Complete', extensions: ['html', 'htm'] },
        { name: 'HTML Only', extensions: ['html'] },
      ],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    await wc.savePage(res.filePath, 'HTMLComplete');
    return { ok: true, filePath: res.filePath };
  });
  ipcMain.handle('window:set-appearance', (e, payload) => applyWindowAppearance(payload, getSenderWindow(e)));
  ipcMain.handle('window:open-new', (_e, { url = 'veynx://home', isVault = false, workspace = 'DEV', screenX, screenY } = {}) => {
    const win = createWindow({
      initialUrl: url,
      initialVault: Boolean(isVault),
      initialWorkspace: workspace || 'DEV',
      x: typeof screenX === 'number' && Number.isFinite(screenX) ? Math.max(0, screenX - 180) : undefined,
      y: typeof screenY === 'number' && Number.isFinite(screenY) ? Math.max(0, screenY - 30) : undefined,
      width: 1280,
      height: 840,
      skipOnboarding: true,
    });
    return { ok: true, id: win.id, windowCount: browserWindows.size };
  });

  ipcMain.handle('net:preconnect', (e, { url, partition = 'persist:veynx' } = {}) => {
    if (String(partition).startsWith('vault-')) return { ok: false };
    try {
      if (!url || !/^https?:\/\//i.test(url)) return { ok: false };
      const origin = new URL(url).origin;
      const ses = partition.startsWith('vault-')
        ? session.fromPartition(partition, { cache: false })
        : session.fromPartition(partition);
      if (ses && typeof ses.preconnect === 'function') {
        ses.preconnect({ url: origin, numSockets: 2 });
        return { ok: true, origin };
      }
      return { ok: false };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('weather:get-forecast', async (_e, opts = {}) => {
    const state = readUserState();
    if (state.weather?.enabled !== true) return { ok: false, disabled: true };
    return fetchWeatherForecast(opts, state);
  });
  ipcMain.handle('weather:search-city', async (_e, { query, lang = 'ko' } = {}) => {
    const q = String(query || '').trim();
    if (!q || q.length < 1) return { ok: false, results: [] };
    try {
      const ses = session.fromPartition('persist:veynx');
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=${encodeURIComponent(lang || 'ko')}&format=json`;
      const res = await ses.fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return { ok: false, results: [] };
      const json = await res.json();
      const results = (json.results || []).map((r) => ({
        name: r.name,
        admin1: r.admin1 || '',
        country: r.country || '',
        lat: r.latitude,
        lon: r.longitude,
      }));
      return { ok: true, results };
    } catch {
      return { ok: false, results: [] };
    }
  });

  ipcMain.handle('net:search-suggest', async (_e, { query, lang = 'ko' } = {}) => {
    if ((pendingStatePayload || readUserState()).turbo?.remoteSearchSuggestions === false) return { ok: true, suggestions: [] };
    const q = String(query || '').trimStart();
    if (!q.trim() || q.length > 120) return { ok: false, suggestions: [] };
    try {
      const hl = encodeURIComponent(String(lang || 'ko'));
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&q=${encodeURIComponent(q)}`;
      const ses = session.fromPartition('persist:veynx');
      const res = await ses.fetch(url, { signal: AbortSignal.timeout(1500) });
      if (!res.ok) return { ok: false, suggestions: [] };
      const data = await res.json();
      const arr = Array.isArray(data?.[1]) ? data[1].map((s) => String(s)).slice(0, 5) : [];
      return { ok: true, suggestions: arr };
    } catch {
      return { ok: false, suggestions: [] };
    }
  });

  ipcMain.handle('browser:record-closed-tab', async (_e, { title, url, favicon, workspace } = {}) => {
    if (!url || /^(?:tau|veynx):\/\/(?:home|vault)/i.test(url) || String(workspace || '') === 'VAULT') {
      return { ok: false };
    }
    const icoPath = await resolveTabFaviconIco(url, favicon);
    const st = readUserState();
    const filtered = (st.recentlyClosedTabs || []).filter((x) => x.url !== url);
    filtered.unshift({
      title: String(title || url),
      url: String(url),
      favicon: String(favicon || ''),
      workspace: String(workspace || 'DEV'),
      icoPath,
      closedAt: new Date().toISOString(),
    });
    st.recentlyClosedTabs = filtered.slice(0, 12);
    writeUserState(st);
    flushUserStateSync();
    const jump = syncWindowsJumpList();
    return { ok: true, list: st.recentlyClosedTabs, jump };
  });

  ipcMain.handle('browser:sync-closed-tabs', (_e, list) => {
    const st = readUserState();
    st.recentlyClosedTabs = Array.isArray(list) ? list.filter((x) => x && x.url).slice(0, 12) : [];
    writeUserState(st);
    flushUserStateSync();
    const jump = syncWindowsJumpList();
    return { ok: true, jump };
  });

  ipcMain.handle('i18n:set-locale', (e, payload) => {
    const langCode = typeof payload === 'string' ? payload : payload?.langCode || 'ko';
    uiLang = langCode;
    const spell = typeof payload === 'object' && payload !== null ? payload.spellcheck !== false : true;
    for (const ses of getAllStandardSessions()) applyLocaleToSession(ses, langCode, spell);
    syncWindowsJumpList();
    return { ok: true, acceptLanguage: currentAcceptLanguage };
  });

  ipcMain.handle('clipboard:clear', () => {
    try {
      clipboard.clear();
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('security:get-snapshot', () => securityEngine.getSnapshot());
  ipcMain.handle('security:update-settings', (e, partial) => {
    const snap = securityEngine.updateSettings(partial);
    const st = pendingStatePayload || readUserState();
    st.aegisSettings = { ...securityEngine.settings };
    writeUserState(st);
    return snap;
  });
  ipcMain.handle('security:set-doh', (e, provider) => applyDohProvider(provider));
  ipcMain.handle('security:set-site-shield', (e, { hostname, enabled }) =>
    securityEngine.setSiteShield(hostname, enabled)
  );
  ipcMain.handle('security:set-script-disabled', async (e, { webContentsId, disabled }) => {
    const wc = guestFromId(e, webContentsId);
    return await securityEngine.setWebContentsScriptDisabled(wc, disabled);
  });
  ipcMain.handle('security:set-proxy', async (e, payload) => await securityEngine.setVaultProxy(payload));
  ipcMain.handle('security:check-tor', () => ({ available: securityEngine.torStatus === 'connected', port: securityEngine.torPort }));
  ipcMain.handle('security:safety-check', () => {
    const exts = extensionManager.listLoadedExtensions();
    const warnings = exts.filter((x) => x.warnings && x.warnings.length > 0).length;
    return securityEngine.runSafetyCheck({ extensionsCount: exts.length, extensionWarnings: warnings });
  });
  ipcMain.handle('security:fix-all', () => securityEngine.fixSafetyIssues());
  ipcMain.handle('security:create-vault-session', (e, partitionName) => {
    const ses = securityEngine.createVaultSession(partitionName);
    attachDownloadTracking(ses, { isVault: true });
    return { ok: true, persistent: ses.isPersistent(), partitionName };
  });
  ipcMain.handle('security:shred-vault', async (e, partitionName) => {
    return await securityEngine.shredVaultPartition(partitionName);
  });
  ipcMain.handle('security:set-content-protection', (e, enabled) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    if (IS_SMOKE_TEST) return { ok: true, applied: false, smokeTest: true };
    const allow = lockdown.isOn() || (Boolean(enabled) && Boolean(securityEngine.settings.contentProtectionOnVault));
    if (allow !== lastContentProtection) {
      mainWindow.setContentProtection(allow);
      lastContentProtection = allow;
    }
    return { ok: true, applied: allow };
  });
  ipcMain.handle('security:set-autodark', async (e, { webContentsId, enabled }) => {
    const wc = guestFromId(e, webContentsId);
    return await securityEngine.setWebContentsAutoDark(wc, enabled);
  });
  ipcMain.handle('security:get-tab-blocked-count', (e, webContentsId) => {
    return securityEngine.getTabBlockedCount(Number(webContentsId));
  });

  ipcMain.handle('wc:toggle-devtools', (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    try {
      if (wc.debugger.isAttached()) wc.debugger.detach();
    } catch {}
    if (wc.isDevToolsOpened()) {
      wc.closeDevTools();
      return { ok: true, opened: false };
    }
    wc.openDevTools({ mode: 'detach' });
    return { ok: true, opened: true };
  });

  ipcMain.handle('wc:execute-js', async (e, { webContentsId, code }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'Tab webContents not ready' };
    try {
      const result = await wc.executeJavaScript(String(code), true);
      return { ok: true, result };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('wc:get-page-context', async (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'No active page' };
    if (isVaultGuest(wc)) return VAULT_AI_BLOCKED;
    try {
      const data = await wc.executeJavaScript(
        `(() => {
          const sel = window.getSelection ? String(window.getSelection()).trim() : '';
          const codes = Array.from(document.querySelectorAll('pre, code'))
            .map(el => (el.innerText || '').trim())
            .filter(t => t.length > 20)
            .slice(0, 5)
            .join('\\n---\\n')
            .slice(0, 6000);
          const text = (document.body ? document.body.innerText : '').trim().slice(0, 10000);
          return {
            title: document.title || '',
            url: location.href,
            selection: sel.slice(0, 4000),
            codeBlocks: codes,
            text
          };
        })()`,
        true
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('wc:find-in-page', (e, { webContentsId, text, forward = true, findNext = false }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed() || !text) return { ok: false };
    const reqId = wc.findInPage(String(text), { forward: Boolean(forward), findNext: Boolean(findNext) });
    return { ok: true, requestId: reqId };
  });

  ipcMain.handle('wc:stop-find', (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    wc.stopFindInPage('clearSelection');
    return { ok: true };
  });

  ipcMain.handle('wc:set-zoom', (e, { webContentsId, zoomFactor }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    const clamped = Math.max(0.5, Math.min(2.5, Number(zoomFactor) || 1));
    wc.setZoomFactor(clamped);
    return { ok: true, zoomFactor: clamped };
  });

  ipcMain.handle('wc:set-audio-muted', (e, { webContentsId, muted }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    wc.setAudioMuted(Boolean(muted));
    return { ok: true, muted: Boolean(muted) };
  });

  ipcMain.handle('wc:set-user-agent', (e, { webContentsId, userAgent }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    if (userAgent) wc.setUserAgent(String(userAgent));
    return { ok: true };
  });

  ipcMain.handle('wc:capture-screenshot', async (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (isVaultGuest(wc) || (!wc && anyVaultGuestOpen())) {
      return { ok: false, vaultBlocked: true, error: 'Vault tab screenshot is disabled.' };
    }
    if (webContentsId && (!wc || wc.isDestroyed())) {
      return { ok: false, error: 'Tab unavailable' };
    }
    const target = wc && !wc.isDestroyed() ? wc : mainWindow?.webContents;
    if (!target || target.isDestroyed()) return { ok: false, error: 'No target' };
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const img = await target.capturePage();
        const dlDir = readUserState().downloads?.downloadPath || app.getPath('downloads');
        if (!fs.existsSync(dlDir)) fs.mkdirSync(dlDir, { recursive: true });
        const filePath = path.join(dlDir, `Tau-Capture-${Date.now()}.png`);
        fs.writeFileSync(filePath, img.toPNG());
        return { ok: true, path: filePath, dataUrl: img.toDataURL() };
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 180));
      }
    }
    return { ok: false, error: lastErr?.message || 'Capture failed' };
  });

  ipcMain.handle('wc:get-tab-memory', (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ramMB: 0 };
    const pid = typeof wc.getOSProcessId === 'function' ? wc.getOSProcessId() : 0;
    const memMap = getProcessMemoryMap(app);
    return { ramMB: memMap.get(pid) || 0, pid };
  });

  ipcMain.handle('wc:capture-thumb', async (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    try {
      const img = await wc.capturePage();
      const resized = img.resize({ width: 280 });
      return { ok: true, dataUrl: `data:image/jpeg;base64,${resized.toJPEG(72).toString('base64')}` };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('perf:get-cpu-info', () => getSystemCpuInfo());

  ipcMain.handle('gx:get-metrics', () => getGxSystemMetrics(app));
  ipcMain.handle('gx:set-network-throttle', async (e, { webContentsId, preset }) => {
    const wc = guestFromId(e, webContentsId);
    return await setNetworkThrottle(wc, preset);
  });
  ipcMain.handle('gx:set-energy-saver', (e, enabled) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    mainWindow.webContents.setFrameRate(enabled ? 30 : 60);
    return { ok: true, enabled: Boolean(enabled) };
  });

  ipcMain.handle('downloads:list', () => downloadsList);
  ipcMain.handle('downloads:pause', (_e, id) => {
    const item = activeDownloadItems.get(id);
    if (!item || item.isPaused()) return { ok: false };
    item.pause();
    const rec = downloadsList.find((x) => x.id === id);
    if (rec) { rec.paused = item.isPaused(); rec.canResume = item.canResume(); sendToAllWindows('downloads:update', downloadsList); }
    return { ok: true };
  });
  ipcMain.handle('downloads:resume', (_e, id) => {
    const item = activeDownloadItems.get(id);
    if (!item || !item.canResume()) return { ok: false };
    item.resume();
    const rec = downloadsList.find((x) => x.id === id);
    if (rec) { rec.paused = item.isPaused(); rec.canResume = item.canResume(); sendToAllWindows('downloads:update', downloadsList); }
    return { ok: true };
  });
  ipcMain.handle('downloads:cancel', (_e, id) => {
    const item = activeDownloadItems.get(id);
    if (!item) return { ok: false };
    item.cancel();
    return { ok: true };
  });
  ipcMain.handle('downloads:choose-folder', async (e) => {
    const cur = readUserState().downloads?.downloadPath || app.getPath('downloads');
    const res = await dialog.showOpenDialog(getSenderWindow(e), {
      title: uiLang === 'ko' ? '다운로드 기본 저장 위치 선택' : 'Choose default download folder',
      defaultPath: fs.existsSync(cur) ? cur : app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    return { canceled: false, path: res.filePaths[0] };
  });
  ipcMain.handle('downloads:show-in-folder', (e, savePath) => {
    if (savePath && fs.existsSync(savePath)) shell.showItemInFolder(savePath);
  });

  ipcMain.handle('wc:apply-boost-css', async (e, { webContentsId, css } = {}) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'No active webContents' };
    try {
      if (wc.__veynxBoostCssKey) {
        await wc.removeInsertedCSS(wc.__veynxBoostCssKey).catch(() => {});
        wc.__veynxBoostCssKey = null;
      }
      const clean = String(css || '').trim();
      if (clean) {
        wc.__veynxBoostCssKey = await wc.insertCSS(clean, { cssOrigin: 'user' });
      }
      return { ok: true, applied: Boolean(clean) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('wc:hard-reload', (e, webContentsId) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false };
    wc.reloadIgnoringCache();
    return { ok: true };
  });

  ipcMain.handle('wc:clear-site-data', async (e, { webContentsId, origin } = {}) => {
    try {
      const wc = guestFromId(e, webContentsId);
      const ses = wc && !wc.isDestroyed() ? wc.session : session.fromPartition('persist:veynx');
      if (origin && /^https?:\/\//i.test(origin)) {
        await ses.clearStorageData({ origin, storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] });
      }
      await ses.clearCache();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Keychain & Autofill IPC
  // Viewing or exporting saved secrets requires OS authentication.
  // Saving a new login and filling on the matching site do not.
  const { keychainGate } = require('./os-auth');
  const keychainOverview = () => {
    const ov = keychainManager.getOverview();
    if (keychainGate.isUnlocked()) return { ...ov, locked: false };
    return { ...ov, locked: true, passwords: [], passkeys: [], cards: [], addresses: [], identities: [], travel: [] };
  };
  ipcMain.handle('keychain:get-overview', () => keychainOverview());
  ipcMain.handle('keychain:unlock', async () => {
    const r = await keychainGate.unlock('Tau 키체인에 저장된 항목을 보려면 본인 확인이 필요합니다.');
    return { ...r, overview: keychainOverview() };
  });
  ipcMain.handle('keychain:lock', () => { keychainGate.lock(); return { ok: true }; });
  ipcMain.handle('keychain:reveal-secret', async (e, payload) => {
    const r = await keychainGate.requireFresh('저장된 비밀번호를 표시하려면 본인 확인이 필요합니다.');
    if (!r.ok) return { ok: false, authFailed: true, reason: r.reason };
    return keychainManager.revealSecret(payload);
  });
  ipcMain.handle('keychain:upsert-password', (e, payload) => {
    keychainManager.upsertPassword(payload);
    return { ok: true, overview: keychainOverview() };
  });
  ipcMain.handle('keychain:add-item', (e, { collection, item }) => keychainManager.addItem(collection, item));
  ipcMain.handle('keychain:delete-item', (e, { collection, id }) => {
    if (!keychainGate.isUnlocked()) return { ok: false, locked: true };
    return keychainManager.deleteItem(collection, id);
  });
  userscriptsMgr = createUserscripts({ app, isLockdown: () => lockdown.isOn() });
  ipcMain.handle('ext:tab-activated', (e, webContentsId) => {
    const tab = guestFromId(e, webContentsId);
    if (!tab) return false;
    chromeApi?.selectTab(tab);
    return true;
  });
  ipcMain.handle('security-center:get', () => securityCenter.all());
  ipcMain.handle('security-center:set', (e, next) => {
    const out = securityCenter.set(next);
    const sessions = new Set(webContents.getAllWebContents().filter((w) => w.getType() === 'webview').map((w) => w.session));
    sessions.add(session.fromPartition('persist:veynx'));
    for (const ses of sessions) securityCenter.applyFingerprint(ses);
    for (const w of webContents.getAllWebContents()) {
      if (w.getType() !== 'webview' || lockdown.isOn()) continue;
      try { w.setWebRTCIPHandlingPolicy(securityCenter.get('webrtcIp') ? 'default_public_interface_only' : 'default'); } catch {}
    }
    if (!LOCKDOWN) {
      try { applyDohProvider((pendingStatePayload || readUserState()).dohProvider || 'cloudflare'); } catch {}
    }
    return out;
  });
  ipcMain.handle('perf:set-hang-guard', (e, on) => { hangGuardOn = Boolean(on); return { ok: true, on: hangGuardOn }; });
  ipcMain.handle('keychain:get-site-autofill', (e, url) => keychainManager.getSiteAutofill(url));
  // Fills one saved entry into a tab. The host comes from the tab itself (not the
  // UI), vault tabs are refused, passwords need https (or localhost) and cards https.
  ipcMain.handle('keychain:fill', async (e, { webContentsId, kind, id } = {}) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed() || isVaultGuest(wc)) return { ok: false };
    let u;
    try { u = new URL(wc.getURL()); } catch { return { ok: false }; }
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
    if (!(u.protocol === 'https:' || (local && u.protocol === 'http:'))) return { ok: false, insecure: true };
    if (kind === 'card') {
      if (u.protocol !== 'https:') return { ok: false, insecure: true };
      const r = await keychainGate.requireFresh('저장된 카드를 자동 완성하려면 본인 확인이 필요합니다.');
      if (!r.ok) return { ok: false, authFailed: true, reason: r.reason };
    }
    const payload = keychainManager.getFillPayload(String(kind), String(id), u.hostname);
    if (!payload) return { ok: false };
    wc.send('veynx-wv:autofill', { ...payload, expectHost: u.hostname });
    return { ok: true };
  });
  ipcMain.handle('keychain:import-csv-dialog', async (e) => {
    const r = await keychainGate.unlock('비밀번호를 가져오려면 본인 확인이 필요합니다.');
    if (!r.ok) return { ok: false, authFailed: true, reason: r.reason };
    return await keychainManager.importCsvFromDialog(getSenderWindow(e));
  });
  ipcMain.handle('keychain:import-csv-text', (e, csvText) => keychainManager.importCsvText(csvText));
  ipcMain.handle('keychain:export-csv-dialog', async (e) => {
    const r = await keychainGate.requireFresh('비밀번호를 파일로 내보내려면 본인 확인이 필요합니다.');
    if (!r.ok) return { ok: false, authFailed: true, reason: r.reason };
    return keychainManager.exportCsvWithDialog(getSenderWindow(e));
  });

  // Chrome Profile Scanner & One-Click Data Importer
  ipcMain.handle('chrome:scan-profiles', () => keychainManager.scanChromeProfiles());
  ipcMain.handle('chrome:import-profile', (e, opts) => {
    const res = keychainManager.importChromeProfile(opts);
    if (!res.ok) return res;
    const st = pendingStatePayload || readUserState();
    if (res.bookmarksList?.length) {
      const existingUrls = new Set((st.bookmarks || []).map((b) => b.url));
      for (const b of res.bookmarksList) {
        if (!existingUrls.has(b.url)) {
          st.bookmarks.push(b);
          existingUrls.add(b.url);
        }
      }
      st.bookmarks = st.bookmarks.slice(0, 260);
    }
    if (res.historyList?.length) {
      const existingH = new Set((st.history || []).map((h) => h.url));
      for (const h of res.historyList) {
        if (!existingH.has(h.url)) {
          st.history.push(h);
          existingH.add(h.url);
        }
      }
      st.history = st.history.slice(0, 200);
    }
    if (res.profileEmail && !st.profile?.email) {
      st.profile = {
        ...(st.profile || {}),
        name: res.profileName || st.profile?.name || 'User',
        email: res.profileEmail,
      };
    }
    writeUserState(st);
    return { ...res, userState: st };
  });

  ipcMain.handle('ext:list', () => extensionManager.listLoadedExtensions());
  ipcMain.handle('ext:action-click', (e, { id, webContentsId }) => {
    if (!chromeApi || lockdown.isOn()) return { ok: false, reason: 'unavailable' };
    const wc = webContentsId ? guestFromId(e, webContentsId) : null;
    return chromeApi.clickAction(String(id || ''), wc);
  });
  ipcMain.handle('ext:scan-chrome', () => extensionManager.scanLocalChromeExtensions());
  ipcMain.handle('ext:import-chrome', async (e, { id, sourceDir }) => {
    const item = await extensionManager.importLocalChromeExtension(id, sourceDir);
    return { ok: true, item, list: extensionManager.listLoadedExtensions() };
  });
  ipcMain.handle('ext:install-webstore', async (e, idOrUrl) => {
    const item = await extensionManager.installFromWebStore(idOrUrl);
    return { ok: true, item, list: extensionManager.listLoadedExtensions() };
  });
  ipcMain.handle('ext:load-unpacked', async () => {
    const res = await extensionManager.loadUnpackedWithDialog(mainWindow);
    return { ...res, list: extensionManager.listLoadedExtensions() };
  });
  ipcMain.handle('ext:remove', (e, id) => {
    const list = extensionManager.removeExtension(id);
    return { ok: true, list };
  });

  ipcMain.handle('ai:get-config', () => aiService.getConfig());
  ipcMain.handle('ai:update-config', (e, cfg) => aiService.updateConfig(cfg));
  ipcMain.handle('ai:ask', async (e, payload) => aiService.askGemini(payload));
  const GOOGLE_LANG_MAP = {
    korean: 'ko', ko: 'ko', 한국어: 'ko',
    english: 'en', en: 'en', 영어: 'en',
    japanese: 'ja', ja: 'ja', 일본어: 'ja',
    'chinese (simplified)': 'zh-CN', 'zh-cn': 'zh-CN', zh: 'zh-CN', 중국어: 'zh-CN',
    'chinese (traditional)': 'zh-TW', 'zh-tw': 'zh-TW',
    spanish: 'es', es: 'es', 스페인어: 'es',
    french: 'fr', fr: 'fr', 프랑스어: 'fr',
    german: 'de', de: 'de', 독일어: 'de',
    italian: 'it', it: 'it', 이탈리아어: 'it',
    portuguese: 'pt', pt: 'pt', 포르투갈어: 'pt',
    russian: 'ru', ru: 'ru', 러시아어: 'ru',
    vietnamese: 'vi', vi: 'vi', 베트남어: 'vi',
    thai: 'th', th: 'th', 태국어: 'th',
    indonesian: 'id', id: 'id', 인도네시아어: 'id',
    arabic: 'ar', ar: 'ar', 아랍어: 'ar',
    hindi: 'hi', hi: 'hi', 힌디어: 'hi',
    dutch: 'nl', nl: 'nl', 네덜란드어: 'nl',
    polish: 'pl', pl: 'pl', 폴란드어: 'pl',
    turkish: 'tr', tr: 'tr', 터키어: 'tr',
    ukrainian: 'uk', uk: 'uk', 우크라이나어: 'uk',
  };

  function toGoogleLangCode(lang) {
    const raw = String(lang || 'ko').trim();
    const key = raw.toLowerCase();
    return GOOGLE_LANG_MAP[key] || (raw.length <= 5 ? raw : 'ko');
  }

  async function googleTranslateSingle(text, targetCode, ses) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetCode)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await ses.fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const translated = Array.isArray(data?.[0]) ? data[0].map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('') : '';
    const detectedSource = typeof data?.[2] === 'string' ? data[2] : 'auto';
    return { translated, detectedSource };
  }

  async function translateTextsWithGoogle(texts, targetCode) {
    const ses = session.fromPartition('persist:veynx');
    const SEP = '\n[[TAU_SEG_941]]\n';
    const chunks = [];
    let cur = [];
    let curLen = 0;
    for (let i = 0; i < texts.length; i += 1) {
      const s = String(texts[i] || '');
      if (cur.length >= 14 || curLen + s.length > 1400) {
        if (cur.length > 0) chunks.push(cur);
        cur = [];
        curLen = 0;
      }
      cur.push({ idx: i, text: s });
      curLen += s.length + SEP.length;
    }
    if (cur.length > 0) chunks.push(cur);

    const out = new Array(texts.length);
    let detectedSource = 'auto';

    for (let c = 0; c < chunks.length; c += 4) {
      const wave = chunks.slice(c, c + 4);
      await Promise.all(
        wave.map(async (chunk) => {
          const joined = chunk.map((x) => x.text.replace(/\r?\n/g, ' ')).join(SEP);
          const { translated, detectedSource: src } = await googleTranslateSingle(joined, targetCode, ses);
          if (src && src !== 'auto') detectedSource = src;
          const parts = translated.split(/\s*\[\[\s*TAU_SEG_941\s*\]\]\s*/i);
          if (parts.length === chunk.length) {
            chunk.forEach((item, k) => {
              out[item.idx] = parts[k];
            });
          } else {
            await Promise.all(
              chunk.map(async (item) => {
                try {
                  const single = await googleTranslateSingle(item.text, targetCode, ses);
                  if (single.detectedSource && single.detectedSource !== 'auto') detectedSource = single.detectedSource;
                  out[item.idx] = single.translated || item.text;
                } catch {
                  out[item.idx] = item.text;
                }
              })
            );
          }
        })
      );
    }

    return { ok: true, translations: out, detectedSource };
  }

  ipcMain.handle('ai:translate-page', async (e, { webContentsId, targetLang = 'ko', preserveCode = true, incremental = false }) => {
    const wc = guestFromId(e, webContentsId);
    if (isVaultGuest(wc)) return VAULT_AI_BLOCKED;
    if (!wc || wc.isDestroyed()) return { ok: false, error: uiLang === 'ko' ? '웹페이지 탭에서만 페이지 번역을 사용할 수 있습니다.' : 'Page translation only works in web page tabs.' };
    try {
      const targetCode = toGoogleLangCode(targetLang);
      const skipSel = preserveCode ? 'pre, code, kbd, script, style, noscript, svg, textarea, input' : 'script, style, noscript, svg, textarea, input';
      const texts = await wc.executeJavaScript(
        `((targetCode) => {
          const nodes = [];
          const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
              if (node.__tauTransLang === targetCode) return NodeFilter.FILTER_SKIP;
              const p = node.parentElement;
              if (!p || p.closest('${skipSel}')) return NodeFilter.FILTER_REJECT;
              const style = getComputedStyle(p);
              if (style.display === 'none' || style.visibility === 'hidden') return NodeFilter.FILTER_REJECT;
              if (node.__tauOrigText === undefined) node.__tauOrigText = node.nodeValue || '';
              const v = (node.__tauOrigText || '').trim();
              if (v.length < 2 || /^[\\d\\s.,:/\\-+%()\\[\\]]+$/.test(v)) return NodeFilter.FILTER_SKIP;
              return NodeFilter.FILTER_ACCEPT;
            }
          });
          let cur;
          while ((cur = walker.nextNode()) && nodes.length < 450) nodes.push(cur);
          window.__veynxTransNodes = nodes;
          if (!Array.isArray(window.__veynxTransAllNodes)) window.__veynxTransAllNodes = [];
          return nodes.map(n => (n.__tauOrigText !== undefined ? n.__tauOrigText : n.nodeValue).trim());
        })(${JSON.stringify(targetCode)})`,
        true
      );
      if (!texts || texts.length === 0) {
        if (incremental) return { ok: true, count: 0, incremental: true };
        return { ok: false, error: (uiLang === 'ko' ? '번역할 텍스트를 찾지 못했습니다.' : 'No text to translate was found.') };
      }
      const maskedTexts = texts.map((t) => maskSensitive(String(t || '')).text);
      let res;
      let engine = 'google';
      try {
        res = await translateTextsWithGoogle(maskedTexts, targetCode);
      } catch {
        engine = 'ai';
        res = await aiService.translateTexts({ texts: maskedTexts, targetLang });
      }
      if (!res?.ok) return res || { ok: false, error: (uiLang === 'ko' ? '번역 서비스에 연결할 수 없습니다.' : "Couldn't reach the translation service.") };
      await wc.executeJavaScript(
        `((arr, targetCode) => {
          const nodes = window.__veynxTransNodes || [];
          const all = window.__veynxTransAllNodes || (window.__veynxTransAllNodes = []);
          arr.forEach((t, i) => {
            if (nodes[i] && typeof t === 'string') {
              const raw = nodes[i].__tauOrigText !== undefined ? nodes[i].__tauOrigText : (nodes[i].nodeValue || '');
              const lead = raw.match(/^\\s*/)?.[0] || '';
              const trail = raw.match(/\\s*$/)?.[0] || '';
              nodes[i].nodeValue = lead + t + trail;
              nodes[i].__tauTransLang = targetCode;
              if (!all.includes(nodes[i])) all.push(nodes[i]);
            }
          });
        })(${JSON.stringify(res.translations)}, ${JSON.stringify(targetCode)})`,
        true
      );
      return { ok: true, count: res.translations.length, targetLang: targetCode, detectedSource: res.detectedSource || 'auto', engine, incremental };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ai:restore-page', async (e, { webContentsId }) => {
    const wc = guestFromId(e, webContentsId);
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'Invalid webContents' };
    try {
      const restoredCount = await wc.executeJavaScript(
        `(() => {
          const nodes = window.__veynxTransAllNodes || window.__veynxTransNodes || [];
          let count = 0;
          nodes.forEach((n) => {
            if (n && n.__tauOrigText !== undefined) {
              n.nodeValue = n.__tauOrigText;
              delete n.__tauTransLang;
              count += 1;
            }
          });
          window.__veynxTransNodes = [];
          window.__veynxTransAllNodes = [];
          return count;
        })()`,
        true
      );
      return { ok: true, count: restoredCount };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('ai:lens-capture', async (e, { webContentsId, prompt, responseLanguage }) => {
    const wc = guestFromId(e, webContentsId);
    if (isVaultGuest(wc)) return VAULT_AI_BLOCKED;
    // A whole-window capture could include a vault tab (split view), so it's only
    // used when no vault tab is open at all.
    const windowCaptureOk = !anyVaultGuestOpen();
    const target = wc && !wc.isDestroyed() ? wc : windowCaptureOk ? mainWindow?.webContents : null;
    if (!target || target.isDestroyed()) return { ok: false, error: 'No active target' };
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const capTarget = attempt === 3 && windowCaptureOk && mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : target;
        const img = await capTarget.capturePage();
        const b64 = img.toPNG().toString('base64');
        return await aiService.askGemini({
          prompt: prompt || 'Analyze this browser screen capture visually: explain the UI, extract any key text/code, and point out notable details.',
          imageBase64: b64,
          mimeType: 'image/png',
          responseLanguage,
        });
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 180));
      }
    }
    return { ok: false, error: lastErr?.message || 'Vision capture failed' };
  });

  ipcMain.handle('dev:http-request', async (e, payload) => {
    try {
      return { ok: true, data: await sendHttpRequest(payload) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('dev:sha256', (e, input) => sha256Hex(input));
  ipcMain.handle('dev:generate-secret', (e, opts) => generateSecureSecret(opts));
  ipcMain.handle('dev:scan-ports', async () => await scanLocalPorts());
  ipcMain.handle('dev:security-headers-audit', async (e, url) => await auditSecurityHeaders(url));

  ipcMain.handle('storage:get-state', () => readUserState());
  ipcMain.handle('state:get-system-locale', () => ({
    rawLocale: getRawSystemLocale(),
    detected: detectSystemLanguage(),
    targetName: targetNameForLang(detectSystemLanguage()),
  }));
  ipcMain.handle('storage:save-state', (e, nextState) => {
    // Some entries are written by the main process (e.g. "always allow" for
    // external apps). The UI's copy may be older, so keep the main process's
    // entries instead of letting a UI save wipe them.
    try {
      const cur = readUserState();
      if (nextState && typeof nextState === 'object' && cur?.externalProtocolAllow && typeof cur.externalProtocolAllow === 'object') {
        nextState.externalProtocolAllow = { ...(nextState.externalProtocolAllow || {}), ...cur.externalProtocolAllow };
      }
    } catch {}
    writeUserState(nextState);
    return { ok: true };
  });
  ipcMain.handle('storage:reset-state', () => {
    const def = getDefaultUserState();
    def.onboardingCompleted = true;
    writeUserState(def);
    flushUserStateSync();
    syncWindowsJumpList();
    return def;
  });
  ipcMain.handle('storage:clear-browsing-data', async (e, { cache, cookies, history }) => {
    for (const ses of getAllStandardSessions()) {
      if (cache) {
        try { await ses.clearCache(); } catch {}
      }
      if (cookies) {
        try { await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers'] }); } catch {}
      }
    }
    if (history) {
      const st = readUserState();
      st.history = [];
      writeUserState(st);
    }
    return { ok: true };
  });
  ipcMain.handle('shell:open-external', (e, url) => {
    if (!LOCKDOWN && /^https?:\/\//i.test(url)) shell.openExternal(url);
  });
}

async function runSmokeTest() {
  const watchdog = setTimeout(() => {
    console.error('SMOKE_TEST_TIMEOUT');
    app.exit(1);
  }, 60000);

  const mark = (step) => console.log(`[smoke] ${step}`);
  mark('start');

  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Smoke assertion failed: ${msg}`);
  };

  let rendererErrors = [];
  mainWindow.webContents.on('console-message', (event, level, message) => {
    if (level >= 3) rendererErrors.push(message);
  });
  mainWindow.webContents.on('render-process-gone', (e, details) => {
    rendererErrors.push(`render-process-gone: ${details.reason}`);
  });

  await new Promise((resolve) => {
    if (!mainWindow.webContents.isLoading()) return resolve();
    mainWindow.webContents.once('did-finish-load', resolve);
  });
  await new Promise((r) => setTimeout(r, 950));
  mark('loaded');

  const shellOk = await mainWindow.webContents.executeJavaScript(
    'Boolean(window.veynx && document.getElementById("app") && window.__veynxTest)'
  );
  assert(shellOk, 'Renderer shell initialized');
  mark('shellOk');

  // Verify window drag hit-testing, zero-lag compositor, and bespoke UI
  const uiChecks = await mainWindow.webContents.executeJavaScript(`(() => {
    const tb = getComputedStyle(document.getElementById('topbar'));
    const ow = getComputedStyle(document.querySelector('.omnibox-wrap'));
    const omni = getComputedStyle(document.getElementById('omnibox'));
    const clutterWs = document.querySelectorAll('.workspace-switcher').length;
    const clutterEss = document.querySelectorAll('.essentials-grid').length;
    return {
      topbarRegion: tb.webkitAppRegion || tb.appRegion,
      topbarBg: tb.backgroundColor,
      topbarFilter: tb.backdropFilter || tb.webkitBackdropFilter,
      wrapRegion: ow.webkitAppRegion || ow.appRegion,
      omniRegion: omni.webkitAppRegion || omni.appRegion,
      clutterWs,
      clutterEss,
    };
  })()`);
  assert(uiChecks.topbarRegion === 'drag', `Topbar must be draggable, got ${uiChecks.topbarRegion}`);
  assert(uiChecks.wrapRegion === 'drag', `Omnibox-wrap must be draggable, got ${uiChecks.wrapRegion}`);
  assert(uiChecks.omniRegion === 'no-drag', `Omnibox itself must be no-drag, got ${uiChecks.omniRegion}`);
  assert(uiChecks.topbarBg !== 'rgba(0, 0, 0, 0)', `Topbar background must have non-zero alpha for Windows DWM drag, got ${uiChecks.topbarBg}`);
  assert(uiChecks.topbarFilter === 'none', `Zero-lag topbar should not run Skia backdrop-filter blur, got ${uiChecks.topbarFilter}`);
  assert(uiChecks.clutterWs === 0 && uiChecks.clutterEss === 0, 'Cluttered 4-box acronym grids must be removed');

  // HyperLoad Preconnect, O(1) Security, Crypto Secret & GX checks
  const mainSes = session.fromPartition('persist:veynx');
  mainSes.preconnect({ url: 'https://github.com', numSockets: 2 });
  const blk = securityEngine.inspectRequestForTest('https://www.google-analytics.com/analytics.js', 'script');
  assert(blk.action === 'block', 'O(1) Tracker host blocked');
  const deAmp = securityEngine.inspectRequestForTest('https://www.google.com/amp/s/example.com/news/1', 'mainFrame');
  assert(deAmp.action === 'redirect' && deAmp.redirectURL === 'https://example.com/news/1', 'De-AMP bypassed');
  const scrub = securityEngine.inspectRequestForTest('https://example.com/docs?utm_source=test&fbclid=abc&tab=1', 'mainFrame');
  assert(scrub.action === 'redirect' && scrub.redirectURL === 'https://example.com/docs?tab=1', 'Query scrubbed');
  const safety = securityEngine.runSafetyCheck({ extensionsCount: 0, extensionWarnings: 0 });
  assert(safety.score >= 90, 'Safety check >= 90');
  const secKey = generateSecureSecret({ length: 24, mode: 'hex256' });
  assert(secKey.value.length >= 32 && secKey.entropyBits === 256, 'Secret generator works');
  const gxMetrics = getGxSystemMetrics(app);
  assert(gxMetrics.ramMB > 0 && gxMetrics.processCount > 0, 'GX metrics active');
  const vaultSes = securityEngine.createVaultSession('vault-smoke-check');
  assert(vaultSes.isPersistent() === false, 'Vault partition RAM-only');
  const shredRes = await securityEngine.shredVaultPartition('vault-smoke-check');
  assert(shredRes.shredded === true, 'Vault partition shredded');

  // Keychain & DPAPI encryption verification (cleaned up immediately)
  const testKc = keychainManager.upsertPassword({
    url: 'https://smoke-test.veynx.local/login',
    displayName: 'SmokeTest',
    username: 'smoke@veynx.dev',
    password: 'SmokeSecret!99',
    source: 'smoke-test',
  });
  assert(Boolean(testKc && testKc.id), 'Keychain upsert works');
  const revealed = keychainManager.revealSecret({ collection: 'passwords', id: testKc.id });
  assert(revealed.ok && revealed.value === 'SmokeSecret!99', 'DPAPI Keychain encrypt/decrypt round-trip failed');
  const csvRes = keychainManager.importCsvText('name,url,username,password,note\nCsvSite,https://csv-smoke.veynx.local,csvuser,CsvPass123,smoke');
  assert(csvRes.ok && csvRes.imported === 1, 'Chrome CSV parser/importer works');
  const autofillMatch = keychainManager.getSiteAutofill('https://smoke-test.veynx.local/dashboard');
  assert(autofillMatch.credentials.length >= 1 && autofillMatch.credentials[0].password === 'SmokeSecret!99', 'Site autofill match failed');
  for (const p of keychainManager.data.passwords.filter((x) => x.source === 'smoke-test' || x.url.includes('csv-smoke.veynx.local'))) {
    keychainManager.deleteItem('passwords', p.id);
  }
  const cpuInfo = getSystemCpuInfo();
  assert(cpuInfo.cores >= 1 && typeof cpuInfo.model === 'string', 'System CPU detection failed');

  // i18n, 13 Apple Settings sections & v4 features check
  mark('before-i18n');
  const i18nOk = await mainWindow.webContents.executeJavaScript('window.__veynxTest.verifyI18n()');
  assert(i18nOk === true, 'All 6 UI languages verified');
  mark('before-settings');
  const settingsCatsOk = await mainWindow.webContents.executeJavaScript('window.__veynxTest.verifyAllSettingsCategories()');
  assert(settingsCatsOk === 13, `All 13 Apple settings sections must render, got ${settingsCatsOk}`);
  mark('before-features');
  const featuresOk = await mainWindow.webContents.executeJavaScript('window.__veynxTest.verifyFeatures()');
  assert(featuresOk && featuresOk.mathOk && featuresOk.bangOk && featuresOk.noLegacyBrands && featuresOk.qrOk && featuresOk.appleUiOk, `v4.0 feature checks failed: ${JSON.stringify(featuresOk)}`);

  mark('before-gemini');
  const aiRes = await aiService.askGemini({ prompt: 'Reply with only the single word: READY' });
  assert(aiRes.ok && typeof aiRes.text === 'string' && aiRes.text.length > 0, `Gemini API check failed: ${aiRes.error}`);
  mark('after-gemini');

  // Capture 5 v4 Showcase Screenshots
  const releaseDir = app.isPackaged
    ? path.join(app.getPath('temp'), 'veynx-smoke')
    : path.join(__dirname, '..', '..', 'release');
  fs.mkdirSync(releaseDir, { recursive: true });

  const settlePaint = async (fnName, waitMs = 260) => {
    mark(`paint:${fnName}:call`);
    const result = await mainWindow.webContents.executeJavaScript(
      `window.__veynxTest.${fnName}()`
    );
    mark(`paint:${fnName}:raf`);
    try { mainWindow.webContents.invalidate(); } catch {}
    await mainWindow.webContents.executeJavaScript(
      `new Promise(r => { const t = setTimeout(r, 180); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); })`
    );
    mark(`paint:${fnName}:wait`);
    await new Promise((r) => setTimeout(r, waitMs));
    mark(`paint:${fnName}:cap`);
    return result;
  };

  const capturePngWithRetry = async (outPath) => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        const img = await mainWindow.webContents.capturePage();
        fs.writeFileSync(outPath, img.toPNG());
        return true;
      } catch (err) {
        if (attempt === 4) {
          console.warn(`[smoke] capturePage skipped (${path.basename(outPath)}):`, err.message);
          return false;
        }
        try { mainWindow.showInactive(); } catch {}
        await new Promise((r) => setTimeout(r, 350));
      }
    }
    return false;
  };

  await settlePaint('openProfileChromeShowcase');
  await capturePngWithRetry(path.join(releaseDir, 'verify-v4-apple-profile-chrome.png'));

  await settlePaint('openAutofillKeychainShowcase');
  await capturePngWithRetry(path.join(releaseDir, 'verify-v4-apple-autofill-keychain.png'));

  await settlePaint('openPerformanceCpuShowcase');
  await capturePngWithRetry(path.join(releaseDir, 'verify-v4-apple-performance-cpu.png'));

  await settlePaint('openDownloadsSettingsShowcase');
  await capturePngWithRetry(path.join(releaseDir, 'verify-v4-apple-downloads.png'));

  await settlePaint('openThemesShowcase');
  await capturePngWithRetry(path.join(releaseDir, 'verify-v4-apple-appearance.png'));

  const tauV6 = await mainWindow.webContents.executeJavaScript('window.__veynxTest.verifyTauV6Interactions()');
  assert(
    tauV6 &&
      tauV6.wsWasOpen &&
      tauV6.wsClosedOnOmnibox &&
      tauV6.boostApplied &&
      tauV6.boostCleared &&
      tauV6.snapSaved &&
      tauV6.starredFirst &&
      tauV6.qlMenuExclusiveOk &&
      tauV6.qlDeleted &&
      tauV6.qlInlineDelOk &&
      tauV6.qlBulkClearOk &&
      tauV6.omniInlineAutocompleteOk &&
      tauV6.omniBackspaceSafeOk &&
      tauV6.gradientActive,
    `Tau v6 interaction checks failed: ${JSON.stringify(tauV6)}`
  );

  // Verify Windows Taskbar Jump List registration & argv parsing
  const origRecentlyClosed = readUserState().recentlyClosedTabs || [];
  const jumpIcoTest = ensureJumpListIcons();
  assert(fs.existsSync(jumpIcoTest.tauAppIcoPath) && fs.existsSync(jumpIcoTest.tauVaultIcoPath), 'Jump List .ico files must exist on disk');
  const jlTestState = readUserState();
  jlTestState.recentlyClosedTabs = [{ title: 'GitHub', url: 'https://github.com', workspace: 'DEV', icoPath: jumpIcoTest.tauAppIcoPath }];
  writeUserState(jlTestState);
  flushUserStateSync();
  const jumpListRes = syncWindowsJumpList();
  assert(jumpListRes.tasksCount === 2, `Jump List must register 2 task items, got ${JSON.stringify(jumpListRes)}`);
  assert(['ok', 'customCategoryAccessDeniedError'].includes(jumpListRes.status), `Unexpected Jump List status: ${jumpListRes.status}`);
  assert(parseJumpArgs(['Tau.exe', '--jump-new-vault-tab'])?.action === 'new-vault-tab', 'parseJumpArgs vault-tab failed');
  assert(parseJumpArgs(['Tau.exe', '--jump-open-url=https%3A%2F%2Fyoutube.com'])?.url === 'https://youtube.com', 'parseJumpArgs open-url failed');
  const jlRestoreState = readUserState();
  jlRestoreState.recentlyClosedTabs = origRecentlyClosed;
  writeUserState(jlRestoreState);
  flushUserStateSync();
  syncWindowsJumpList();

  // Verify detached secondary window opens & closes cleanly
  const secWin = createWindow({ initialUrl: 'tau://vault', initialVault: true, skipOnboarding: true, width: 1000, height: 700 });
  assert(Boolean(secWin && !secWin.isDestroyed() && browserWindows.size >= 2), 'Secondary detached window failed to open');
  await new Promise((r) => setTimeout(r, 250));
  if (!secWin.isDestroyed()) secWin.destroy();

  const qlMenuState = await settlePaint('openQuickLaunchMenuShowcase', 360);
  assert(qlMenuState && qlMenuState.qlMenuOpen && qlMenuState.tabMenuHidden, `Quick Launch menu check failed: ${JSON.stringify(qlMenuState)}`);
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-ql-context.png'));

  const omniAutoState = await settlePaint('openOmniboxAutocompleteShowcase', 360);
  assert(omniAutoState && omniAutoState.value === 'youtube.com' && omniAutoState.ddVisible, `Omnibox autocomplete showcase failed: ${JSON.stringify(omniAutoState)}`);
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-omnibox-autocomplete.png'));

  const introTitle = await settlePaint('openIntroSplashShowcase', 680);
  assert(introTitle.toLowerCase().includes('advanced browser'), `Expected A New Advanced Browser splash, got ${introTitle}`);
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-welcome.png'));

  const obSteps = await settlePaint('openOnboarding5StepsShowcase', 480);
  assert(obSteps === 5, `Expected 5 onboarding steps, got ${obSteps}`);
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-step1-split.png'));

  const colorStudioOk = await settlePaint('openOnboardingColorStudioShowcase', 420);
  assert(colorStudioOk === true, 'Color/Gradient/Opacity Studio must render in Step 2');
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-color-studio.png'));

  const showcaseCards = await settlePaint('openFeatureShowcaseTabTest', 450);
  assert(showcaseCards >= 10, `Expected >= 10 showcase cards (including moved Shield & Core Reactor), got ${showcaseCards}`);
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-showcase.png'));

  const weatherTest = await fetchWeatherForecast({ force: false });
  assert(
    weatherTest && weatherTest.ok && typeof weatherTest.data?.temp === 'number' && typeof weatherTest.data?.tomorrowMax === 'number',
    `Weather forecast fetch failed: ${JSON.stringify(weatherTest)}`
  );

  const homeDevCheck = await settlePaint('openHomeDevDashboardShowcase', 520);
  assert(
    homeDevCheck && homeDevCheck.logoTransparentImg && homeDevCheck.hasBottomSplit && homeDevCheck.hasWeatherStage,
    `Home/Weather check failed: ${JSON.stringify(homeDevCheck)}`
  );
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-home-weather.png'));

  const weatherSettingsOk = await settlePaint('openWeatherSettingsShowcase', 380);
  assert(
    weatherSettingsOk && weatherSettingsOk.approxCard && weatherSettingsOk.preciseCard && weatherSettingsOk.manualCard,
    `Weather settings UI check failed: ${JSON.stringify(weatherSettingsOk)}`
  );
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-weather-settings.png'));

  const transPopOk = await settlePaint('openTranslatePopoverShowcase', 360);
  assert(
    transPopOk && transPopOk.popoverVisible && transPopOk.quickPillsCount >= 4 && transPopOk.gridLangsCount >= 20,
    `Translate popover check failed: ${JSON.stringify(transPopOk)}`
  );
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-translate-popover.png'));

  const mainMenuOk = await settlePaint('openMainMenuShowcase', 360);
  assert(
    mainMenuOk && mainMenuOk.menuVisible && mainMenuOk.itemCount >= 14 && mainMenuOk.heightsAligned,
    `Main menu / button height check failed: ${JSON.stringify(mainMenuOk)}`
  );
  await capturePngWithRetry(path.join(releaseDir, 'verify-tau-main-menu.png'));

  const autoLocale = detectSystemLanguage();
  assert(Boolean(LOCALE_ACCEPT_MAP[autoLocale]), `Invalid auto-detected locale: ${autoLocale}`);

  assert(rendererErrors.length === 0, `Uncaught renderer errors: ${rendererErrors.join('; ')}`);

  clearTimeout(watchdog);
  console.log(
    JSON.stringify({
      status: 'SMOKE_TEST_PASSED',
      autoLocale,
      introTitle,
      obSteps,
      showcaseCards,
      tauV6,
      homeDevCheck,
      dragRegion: uiChecks.topbarRegion,
      zeroLagBlur: uiChecks.topbarFilter,
      settingsCategories: settingsCatsOk,
      cpuCores: cpuInfo.cores,
      gxRamMB: gxMetrics.ramMB,
      safetyScore: safety.score,
      geminiReply: aiRes.text.slice(0, 40),
    })
  );
  app.exit(0);
}

app.whenReady().then(async () => {
  migrateLegacyUserData();
  const userState = readUserState();
  try { securityCenter.load(userState.securityCenter); } catch {}
  if (LOCKDOWN) app.configureHostResolver({ secureDnsMode: 'off' });
  else applyDohProvider(userState.dohProvider || 'cloudflare');

  keychainManager = new ChromeKeychainManager(app);

  const mainSession = session.fromPartition('persist:veynx');
  uiLang = userState.language || 'ko';
  applyLocaleToSession(mainSession, userState.language || 'ko', userState.spellcheck !== false);

  securityEngine = new SecurityEngine();
  if (userState.aegisSettings && typeof userState.aegisSettings === 'object') {
    securityEngine.updateSettings(userState.aegisSettings);
  }
  permissionManager = new PermissionManager(app, { onAudit: (entry) => securityEngine.pushAudit(entry) });
  securityEngine.permissionManager = permissionManager;
  securityEngine.vaultTor = createVaultTor({
    app, session, allowDownload: !LOCKDOWN, onDisconnect: () => securityEngine.onTorDisconnected(),
  });
  securityEngine.attachToSession(mainSession, { isVault: false, partitionName: 'persist:veynx' });
  securityEngine.attachToSession(session.defaultSession, { isVault: false, partitionName: 'default' });
  attachDownloadTracking(mainSession, { isVault: false });
  if (LOCKDOWN) void securityEngine.setVaultProxy({ mode: 'tor' });

  securityEngine.onUpdate((payload) => {
    sendToAllWindows('security:update', payload);
  });

  const extProtoWaiters = new Map();
  ipcMain.handle('ext-protocol:respond', (_e, { id, choice } = {}) => {
    const resolve = extProtoWaiters.get(String(id || ''));
    if (resolve) {
      extProtoWaiters.delete(String(id || ''));
      resolve(String(choice || 'block'));
    }
    return true;
  });

  externalProtocolHandler = createExternalProtocolHandler({
    app,
    shell,
    promptUser: ({ win, webContentsId, origin, scheme, appName, strings }) => new Promise((resolve) => {
      const targetWin = win && !win.isDestroyed() ? win : getActiveBrowserWindow();
      if (!targetWin || targetWin.isDestroyed()) return resolve('block');
      const id = `extp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        if (extProtoWaiters.delete(id)) resolve('block');
      }, 60000);
      extProtoWaiters.set(id, (choice) => {
        clearTimeout(timer);
        resolve(choice);
      });
      targetWin.webContents.send('ext-protocol:prompt', {
        id,
        webContentsId,
        origin,
        scheme,
        appName,
        strings,
      });
    }),
    getUserState: () => {
      const st = pendingStatePayload || userState || {};
      // Shared object, so "always allow" saved below lands in the real state
      // even when a copy is returned.
      if (!st.externalProtocolAllow || typeof st.externalProtocolAllow !== 'object') st.externalProtocolAllow = {};
      if (securityCenter.get('blockExternalProtocols')) {
        return { ...st, blockExternalProtocols: true };
      }
      return st;
    },
    saveUserState: () => {
      try {
        const st = pendingStatePayload || userState;
        if (st) writeUserState(st);
      } catch {}
    },
    isLockdown: () => lockdown.isOn(),
    getLang: () => uiLang || userState?.language || 'ko',
  });

  // Must exist before extensions load so their chrome.* calls are handled.
  if (!lockdown.isOn()) {
    try {
      chromeApi = createChromeApi({ session: mainSession, getWindow: () => mainWindow, send: (ch, p) => sendToAllWindows(ch, p) });
    } catch (err) { console.warn('[Tau] chrome extension API layer unavailable:', err.message); }
  }
  extensionManager = new ExtensionManager({ app, mainSession });
  if (!lockdown.isOn()) await extensionManager.loadSavedExtensions();

  aiService = new AiService(app);

  registerIpc();
  const releaseDisplay = createReleaseDisplay({
    version: app.getVersion(),
    fallback: require('../../package.json').displayVersion,
    onChange: (label) => sendToAllWindows('app:display-version', label),
  });
  ipcMain.handle('app:get-display-version', () => releaseDisplay.get());
  if (app.isPackaged && !CUSTOM_USER_DATA && !LOCKDOWN) {
    void releaseDisplay.refresh();
    setInterval(releaseDisplay.refresh, REFRESH_MS).unref();
  }
  const hasUpdateFeed = process.platform === 'win32' || (
    process.platform === 'darwin' && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))
  );
  initUpdater({ app, broadcast: (ch, payload) => sendToAllWindows(ch, payload), devMode: !hasUpdateFeed || LOCKDOWN || IS_SMOKE_TEST || IS_DOGFOOD || Boolean(CUSTOM_USER_DATA) || Boolean(PROFILE_ID), channel: readUserState().updateChannel || 'latest',
    getLanguage: () => uiLang,
    beforeInstall: () => {
      flushUserStateSync();
      keychainManager?.flushSync();
      try { securityEngine.vaultTor?.disconnect(); } catch {}
    },
  });
  initFeatures({ securityEngine, permissionManager, readUserState, getGuest: guestFromId, isVaultGuest });
  safetyApi = initSafety();
  initDataTools({ readUserState, writeUserState, flushUserState: flushUserStateSync, keychainManager, permissionManager, getGuest: guestFromId });
  profiles.register(app, ipcMain);
  ipcMain.handle('lockdown:get', () => ({ enabled: lockdown.isOn(), profile: profiles.current() }));
  ipcMain.handle('lockdown:set', async (e, on) => {
    const enable = Boolean(on);
    if (enable === lockdown.isOn()) return { ok: true, restart: false };
    // Turning protection OFF needs a native confirmation the UI can't click by itself.
    if (!enable && !CUSTOM_USER_DATA) {
      const ko = uiLang === 'ko';
      const r = await dialog.showMessageBox(getSenderWindow(e), { type: 'warning', title: 'Tau', message: ko ? '최고 보안 모드를 끌까요?' : 'Turn off maximum security mode?', detail: ko ? 'Tau가 다시 시작되고 일반 보호 수준으로 돌아갑니다.' : 'Tau will restart with the standard level of protection.', buttons: ko ? ['켜 둠', '끄기'] : ['Keep on', 'Turn off'], defaultId: 0, cancelId: 0, noLink: true });
      if (r.response !== 1) return { ok: false, canceled: true };
    }
    lockdown.writeFlag(app, enable);
    if (!CUSTOM_USER_DATA) {
      setTimeout(() => { app.relaunch(); app.quit(); }, 300);
    }
    return { ok: true, restart: true };
  });
  ipcMain.handle('browsers:scan', () => keychainManager.scanBrowsers());
  syncWindowsJumpList();
  if (IS_SMOKE_TEST || IS_DOGFOOD || !handleJumpLaunch(process.argv, { isColdStart: true })) {
    createWindow();
  }

  if (IS_SMOKE_TEST) {
    try {
      await runSmokeTest();
    } catch (err) {
      console.error('SMOKE_TEST_FAILED:', err);
      app.exit(1);
    }
  } else if (IS_DOGFOOD) {
    try {
      await runDogfoodAuditMain();
    } catch (err) {
      console.error('DOGFOOD_FAILED:', err);
      app.exit(1);
    }
  }
});

async function runDogfoodAuditMain() {
  const watchdog = setTimeout(() => { console.error('DOGFOOD_TIMEOUT'); app.exit(1); }, 45000);
  const dmark = (s) => console.log(`[dogfood] ${s}`);
  dmark('start');
  const errors = [];
  mainWindow.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) errors.push(msg); });
  await new Promise((resolve) => {
    if (!mainWindow.webContents.isLoading()) return resolve();
    mainWindow.webContents.once('did-finish-load', resolve);
  });
  await new Promise((r) => setTimeout(r, 900));
  dmark('loaded');

  const audit = await mainWindow.webContents.executeJavaScript('window.__veynxTest.runDogfoodAudit()');
  dmark(`audit:${JSON.stringify(audit)}`);
  const releaseDir = path.join(__dirname, '..', '..', 'release');
  const paintAndCap = async (fn, file) => {
    dmark(`shot:${fn}`);
    await mainWindow.webContents.executeJavaScript(`window.__veynxTest.${fn}()`);
    try { mainWindow.webContents.invalidate(); } catch {}
    await mainWindow.webContents.executeJavaScript(
      'new Promise(r => { const t = setTimeout(r, 180); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); })'
    );
    await new Promise((r) => setTimeout(r, 380));
    for (let i = 1; i <= 4; i++) {
      try {
        fs.writeFileSync(path.join(releaseDir, file), (await mainWindow.webContents.capturePage()).toPNG());
        dmark(`captured:${file}`);
        break;
      } catch {
        try { mainWindow.showInactive(); } catch {}
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  };
  await paintAndCap('dogfoodShotMonolithDarkGlass', 'dogfood-monolith-dark-glass.png');
  await paintAndCap('dogfoodShotAiMarkdownSplit', 'dogfood-ai-markdown-split.png');
  await paintAndCap('dogfoodShotCommandPalette', 'dogfood-command-palette.png');
  await paintAndCap('dogfoodShotHubBoosts', 'dogfood-hub-boosts.png');

  clearTimeout(watchdog);
  console.log(JSON.stringify({ status: 'DOGFOOD_PASSED', audit, errorsCount: errors.length, errors }));
  app.exit(errors.length === 0 ? 0 : 1);
}

app.on('before-quit', () => {
  flushUserStateSync();
  keychainManager?.flushSync();
});

// Maximum security mode keeps nothing: cookies, storage, cache and clipboard are wiped on exit.
let wiped = false;
app.on('before-quit', (e) => {
  if (!lockdown.isOn() || wiped) return;
  e.preventDefault();
  wiped = true;
  try { clipboard.clear(); } catch {}
  try { app.setJumpList([]); } catch {}
  try {
    const icoDir = getJumpListIconsDir();
    if (fs.existsSync(icoDir)) {
      for (const f of fs.readdirSync(icoDir)) {
        if (/^fav-.*\.ico$/i.test(f)) fs.rmSync(path.join(icoDir, f), { force: true });
      }
    }
  } catch {}
  const stdParts = ['persist:veynx', 'persist:ws-default', 'persist:ws-work', 'persist:ws-personal', 'persist:ws-gaming', 'persist:ws-dev'].map((p) => session.fromPartition(p));
  const all = [...new Set([session.defaultSession, ...stdParts, ...trackedSessions])];
  const jobs = all.flatMap((ses) => [ses.clearStorageData().catch(() => {}), ses.clearCache().catch(() => {}), ses.clearAuthCache().catch(() => {}), ses.clearHostResolverCache?.().catch(() => {})].filter(Boolean));
  Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 5000))]).finally(() => app.quit());
});

app.on('window-all-closed', () => {
  flushUserStateSync();
  keychainManager?.flushSync();
  if (process.platform !== 'darwin' || lockdown.isOn()) app.quit();
});

app.on('activate', () => {
  if (process.platform === 'darwin' && securityEngine && browserWindows.size === 0) createWindow();
});
