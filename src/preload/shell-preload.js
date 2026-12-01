// Runs sandboxed: only the 'electron' module is available here.
// Webview preloads are assigned by the main process (will-attach-webview).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veynx', {
  app: {
    testHooks: process.argv.includes('--tau-dev-test-hooks'),
    isMac: process.platform === 'darwin',
    getVersion: () => ipcRenderer.invoke('app:get-version'),
    getDisplayVersion: () => ipcRenderer.invoke('app:get-display-version'),
    onDisplayVersion: (cb) => {
      ipcRenderer.on('app:display-version', (_event, label) => cb(label));
    },
    defaultBrowser: () => ipcRenderer.invoke('app:default-browser'),
    makeDefaultBrowser: () => ipcRenderer.invoke('app:make-default-browser'),
  },
  browsers: {
    scan: () => ipcRenderer.invoke('browsers:scan'),
  },
  lockdown: {
    get: () => ipcRenderer.invoke('lockdown:get'),
    set: (on) => ipcRenderer.invoke('lockdown:set', on),
  },
  safety: {
    status: () => ipcRenderer.invoke('safety:status'),
    refresh: () => ipcRenderer.invoke('safety:refresh'),
    checkLeaks: () => ipcRenderer.invoke('safety:check-leaks'),
    onDownloadBlocked: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('safety:download-blocked', handler);
      return () => ipcRenderer.removeListener('safety:download-blocked', handler);
    },
  },
  downloadHistory: {
    list: () => ipcRenderer.invoke('downloads:history'),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    clear: () => ipcRenderer.invoke('downloads:clear'),
    open: (id) => ipcRenderer.invoke('downloads:open', id),
    again: (id) => ipcRenderer.invoke('downloads:again', id),
  },
  profiles: {
    list: () => ipcRenderer.invoke('profiles:list'),
    create: (name) => ipcRenderer.invoke('profiles:create', name),
    open: (id) => ipcRenderer.invoke('profiles:open', id),
    remove: (id) => ipcRenderer.invoke('profiles:remove', id),
  },
  backup: {
    exportFile: (opts) => ipcRenderer.invoke('backup:export', opts),
    importFile: (opts) => ipcRenderer.invoke('backup:import', opts),
  },
  inspect: {
    cookies: (webContentsId) => ipcRenderer.invoke('inspect:cookies', { webContentsId }),
    removeCookie: (webContentsId, name) => ipcRenderer.invoke('inspect:cookie-remove', { webContentsId, name }),
    setCookie: (webContentsId, name, value) => ipcRenderer.invoke('inspect:cookie-set', { webContentsId, name, value }),
  },
  session: {
    previousCrash: () => ipcRenderer.invoke('session:previous-crash'),
  },
  crash: {
    info: () => ipcRenderer.invoke('crash:info'),
    openFolder: () => ipcRenderer.invoke('crash:open-folder'),
  },
  blocklist: {
    status: () => ipcRenderer.invoke('blocklist:status'),
    refresh: () => ipcRenderer.invoke('blocklist:refresh'),
  },
  netlog: {
    get: (webContentsId) => ipcRenderer.invoke('netlog:get', webContentsId),
    clear: (webContentsId) => ipcRenderer.invoke('netlog:clear', webContentsId),
  },
  site: {
    info: (url, webContentsId) => ipcRenderer.invoke('site:info', { url, webContentsId }),
    clearData: (origin, webContentsId) => ipcRenderer.invoke('site:clear-data', { origin, webContentsId }),
  },
  permissions: {
    list: () => ipcRenderer.invoke('perm:list'),
    set: (origin, kind, value) => ipcRenderer.invoke('perm:set', { origin, kind, value }),
    setDefault: (kind, value) => ipcRenderer.invoke('perm:set-default', { kind, value }),
    resetAll: () => ipcRenderer.invoke('perm:reset-all'),
    respond: (id, choice) => ipcRenderer.invoke('perm:respond', { id, choice }),
    onPrompt: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('perm:prompt', handler);
      return () => ipcRenderer.removeListener('perm:prompt', handler);
    },
  },
  externalProtocol: {
    respond: (id, choice) => ipcRenderer.invoke('ext-protocol:respond', { id, choice }),
    onPrompt: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('ext-protocol:prompt', handler);
      return () => ipcRenderer.removeListener('ext-protocol:prompt', handler);
    },
  },
  updates: {
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    getStatus: () => ipcRenderer.invoke('update:get-status'),
    setChannel: (channel) => ipcRenderer.invoke('update:set-channel', channel),
    onStatus: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('update:status', handler);
      return () => ipcRenderer.removeListener('update:status', handler);
    },
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
    quitApp: () => ipcRenderer.invoke('app:quit'),
    setAppearance: (payload) => ipcRenderer.invoke('window:set-appearance', payload),
    openNew: (payload) => ipcRenderer.invoke('window:open-new', payload),
    onMaximizedChange: (cb) => {
      const handler = (_e, val) => cb(val);
      ipcRenderer.on('veynx:window-maximized', handler);
      return () => ipcRenderer.removeListener('veynx:window-maximized', handler);
    },
  },
  i18n: {
    setLocale: (payload) => ipcRenderer.invoke('i18n:set-locale', payload),
    getSystemLocale: () => ipcRenderer.invoke('state:get-system-locale'),
  },
  clipboard: {
    clear: () => ipcRenderer.invoke('clipboard:clear'),
  },
  browser: {
    recordClosedTab: (payload) => ipcRenderer.invoke('browser:record-closed-tab', payload),
    syncClosedTabs: (list) => ipcRenderer.invoke('browser:sync-closed-tabs', list),
    onExtTabRequest: (cb) => {
      const sel = (_e, p) => cb({ ...p, action: 'select' });
      const close = (_e, p) => cb({ ...p, action: 'close' });
      ipcRenderer.on('veynx:ext-select-tab', sel);
      ipcRenderer.on('veynx:ext-close-tab', close);
      return () => { ipcRenderer.removeListener('veynx:ext-select-tab', sel); ipcRenderer.removeListener('veynx:ext-close-tab', close); };
    },
    extTabActivated: (webContentsId) => ipcRenderer.invoke('ext:tab-activated', webContentsId),
    onOpenUrlInTab: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('veynx:open-url-in-tab', handler);
      return () => ipcRenderer.removeListener('veynx:open-url-in-tab', handler);
    },
    onContextAction: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('veynx:context-action', handler);
      return () => ipcRenderer.removeListener('veynx:context-action', handler);
    },
    onShortcut: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('veynx:shortcut', handler);
      return () => ipcRenderer.removeListener('veynx:shortcut', handler);
    },
  },
  net: {
    preconnect: (url, partition) => ipcRenderer.invoke('net:preconnect', { url, partition }),
    searchSuggest: (query, lang) => ipcRenderer.invoke('net:search-suggest', { query, lang }),
  },
  weather: {
    getForecast: (opts) => ipcRenderer.invoke('weather:get-forecast', opts),
    searchCity: (query, lang) => ipcRenderer.invoke('weather:search-city', { query, lang }),
  },
  keychain: {
    getOverview: () => ipcRenderer.invoke('keychain:get-overview'),
    revealSecret: (payload) => ipcRenderer.invoke('keychain:reveal-secret', payload),
    upsertPassword: (payload) => ipcRenderer.invoke('keychain:upsert-password', payload),
    addItem: (collection, item) => ipcRenderer.invoke('keychain:add-item', { collection, item }),
    deleteItem: (collection, id) => ipcRenderer.invoke('keychain:delete-item', { collection, id }),
    getSiteAutofill: (url) => ipcRenderer.invoke('keychain:get-site-autofill', url),
    fill: (webContentsId, kind, id) => ipcRenderer.invoke('keychain:fill', { webContentsId, kind, id }),
    unlock: () => ipcRenderer.invoke('keychain:unlock'),
    lock: () => ipcRenderer.invoke('keychain:lock'),
    importCsvDialog: () => ipcRenderer.invoke('keychain:import-csv-dialog'),
    importCsvText: (csvText) => ipcRenderer.invoke('keychain:import-csv-text', csvText),
    exportCsvDialog: () => ipcRenderer.invoke('keychain:export-csv-dialog'),
  },
  userscripts: {
    fetchOffer: (url) => ipcRenderer.invoke('userscripts:fetch-offer', url),
    install: (id) => ipcRenderer.invoke('userscripts:install', id),
    list: () => ipcRenderer.invoke('userscripts:list'),
    setEnabled: (id, enabled) => ipcRenderer.invoke('userscripts:set-enabled', { id, enabled }),
    remove: (id) => ipcRenderer.invoke('userscripts:remove', id),
    onOffer: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('veynx:userscript-offer', h); return () => ipcRenderer.removeListener('veynx:userscript-offer', h); },
  },
  securityCenter: {
    get: () => ipcRenderer.invoke('security-center:get'),
    set: (next) => ipcRenderer.invoke('security-center:set', next),
    onWarning: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('veynx:security-warning', h); return () => ipcRenderer.removeListener('veynx:security-warning', h); },
    onDownloadThreat: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('veynx:download-threat', h); return () => ipcRenderer.removeListener('veynx:download-threat', h); },
  },
  hangGuard: {
    set: (on) => ipcRenderer.invoke('perf:set-hang-guard', on),
    onStopped: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('veynx:page-stopped', h); return () => ipcRenderer.removeListener('veynx:page-stopped', h); },
  },
  chromeImport: {
    scanProfiles: () => ipcRenderer.invoke('chrome:scan-profiles'),
    importProfile: (opts) => ipcRenderer.invoke('chrome:import-profile', opts),
  },
  perf: {
    getCpuInfo: () => ipcRenderer.invoke('perf:get-cpu-info'),
  },
  security: {
    getSnapshot: () => ipcRenderer.invoke('security:get-snapshot'),
    updateSettings: (partial) => ipcRenderer.invoke('security:update-settings', partial),
    setDoh: (provider) => ipcRenderer.invoke('security:set-doh', provider),
    setSiteShield: (hostname, enabled) => ipcRenderer.invoke('security:set-site-shield', { hostname, enabled }),
    setScriptDisabled: (webContentsId, disabled) =>
      ipcRenderer.invoke('security:set-script-disabled', { webContentsId, disabled }),
    setVaultProxy: (payload) => ipcRenderer.invoke('security:set-proxy', payload),
    checkTor: () => ipcRenderer.invoke('security:check-tor'),
    runSafetyCheck: () => ipcRenderer.invoke('security:safety-check'),
    fixSafetyIssues: () => ipcRenderer.invoke('security:fix-all'),
    createVaultSession: (partitionName) => ipcRenderer.invoke('security:create-vault-session', partitionName),
    shredVault: (partitionName) => ipcRenderer.invoke('security:shred-vault', partitionName),
    setContentProtection: (enabled) => ipcRenderer.invoke('security:set-content-protection', enabled),
    setAutoDark: (webContentsId, enabled) =>
      ipcRenderer.invoke('security:set-autodark', { webContentsId, enabled }),
    getTabBlockedCount: (webContentsId) => ipcRenderer.invoke('security:get-tab-blocked-count', webContentsId),
    onUpdate: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('security:update', handler);
      return () => ipcRenderer.removeListener('security:update', handler);
    },
  },
  gx: {
    getMetrics: () => ipcRenderer.invoke('gx:get-metrics'),
    setNetworkThrottle: (webContentsId, preset) =>
      ipcRenderer.invoke('gx:set-network-throttle', { webContentsId, preset }),
    setEnergySaver: (enabled) => ipcRenderer.invoke('gx:set-energy-saver', enabled),
  },
  wc: {
    toggleDevTools: (webContentsId) => ipcRenderer.invoke('wc:toggle-devtools', webContentsId),
    executeJs: (webContentsId, code) => ipcRenderer.invoke('wc:execute-js', { webContentsId, code }),
    getPageContext: (webContentsId) => ipcRenderer.invoke('wc:get-page-context', webContentsId),
    findInPage: (payload) => ipcRenderer.invoke('wc:find-in-page', payload),
    stopFind: (webContentsId) => ipcRenderer.invoke('wc:stop-find', webContentsId),
    onFoundInPage: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('wc:found-in-page', handler);
      return () => ipcRenderer.removeListener('wc:found-in-page', handler);
    },
    setZoom: (webContentsId, zoomFactor) => ipcRenderer.invoke('wc:set-zoom', { webContentsId, zoomFactor }),
    setAudioMuted: (webContentsId, muted) => ipcRenderer.invoke('wc:set-audio-muted', { webContentsId, muted }),
    setUserAgent: (webContentsId, userAgent) => ipcRenderer.invoke('wc:set-user-agent', { webContentsId, userAgent }),
    captureScreenshot: (webContentsId) => ipcRenderer.invoke('wc:capture-screenshot', webContentsId),
    emulateDevice: (webContentsId, preset) => ipcRenderer.invoke('wc:emulate-device', { webContentsId, preset }),
    getTabMemory: (webContentsId) => ipcRenderer.invoke('wc:get-tab-memory', webContentsId),
    captureThumb: (webContentsId) => ipcRenderer.invoke('wc:capture-thumb', webContentsId),
    applyBoostCss: (webContentsId, css) => ipcRenderer.invoke('wc:apply-boost-css', { webContentsId, css }),
    hardReload: (webContentsId) => ipcRenderer.invoke('wc:hard-reload', webContentsId),
    print: (webContentsId) => ipcRenderer.invoke('wc:print', webContentsId),
    savePage: (webContentsId, title) => ipcRenderer.invoke('wc:save-page', { webContentsId, title }),
    clearSiteData: (webContentsId, origin) => ipcRenderer.invoke('wc:clear-site-data', { webContentsId, origin }),
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    pause: (id) => ipcRenderer.invoke('downloads:pause', id),
    resume: (id) => ipcRenderer.invoke('downloads:resume', id),
    cancel: (id) => ipcRenderer.invoke('downloads:cancel', id),
    chooseFolder: () => ipcRenderer.invoke('downloads:choose-folder'),
    showInFolder: (savePath) => ipcRenderer.invoke('downloads:show-in-folder', savePath),
    onUpdate: (cb) => {
      const handler = (_e, list) => cb(list);
      ipcRenderer.on('downloads:update', handler);
      return () => ipcRenderer.removeListener('downloads:update', handler);
    },
    onCompleted: (cb) => {
      const handler = (_e, record) => cb(record);
      ipcRenderer.on('downloads:completed', handler);
      return () => ipcRenderer.removeListener('downloads:completed', handler);
    },
  },
  extensions: {
    list: () => ipcRenderer.invoke('ext:list'),
    clickAction: (id, webContentsId) => ipcRenderer.invoke('ext:action-click', { id, webContentsId }),
    scanChrome: () => ipcRenderer.invoke('ext:scan-chrome'),
    importChrome: (id, sourceDir) => ipcRenderer.invoke('ext:import-chrome', { id, sourceDir }),
    installWebStore: (idOrUrl) => ipcRenderer.invoke('ext:install-webstore', idOrUrl),
    loadUnpacked: () => ipcRenderer.invoke('ext:load-unpacked'),
    remove: (id) => ipcRenderer.invoke('ext:remove', id),
  },
  ai: {
    getConfig: () => ipcRenderer.invoke('ai:get-config'),
    updateConfig: (cfg) => ipcRenderer.invoke('ai:update-config', cfg),
    ask: (payload) => ipcRenderer.invoke('ai:ask', payload),
    translatePage: (webContentsId, targetLang, preserveCode, incremental = false) =>
      ipcRenderer.invoke('ai:translate-page', { webContentsId, targetLang, preserveCode, incremental }),
    restorePage: (webContentsId) => ipcRenderer.invoke('ai:restore-page', { webContentsId }),
    lensCapture: (webContentsId, prompt, responseLanguage) =>
      ipcRenderer.invoke('ai:lens-capture', { webContentsId, prompt, responseLanguage }),
  },
  dev: {
    httpRequest: (payload) => ipcRenderer.invoke('dev:http-request', payload),
    sha256: (input) => ipcRenderer.invoke('dev:sha256', input),
    generateSecret: (opts) => ipcRenderer.invoke('dev:generate-secret', opts),
    scanPorts: () => ipcRenderer.invoke('dev:scan-ports'),
    auditSecurityHeaders: (url) => ipcRenderer.invoke('dev:security-headers-audit', url),
  },
  storage: {
    getState: () => ipcRenderer.invoke('storage:get-state'),
    saveState: (nextState) => ipcRenderer.invoke('storage:save-state', nextState),
    resetState: () => ipcRenderer.invoke('storage:reset-state'),
    clearBrowsingData: (opts) => ipcRenderer.invoke('storage:clear-browsing-data', opts),
    openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  },
});
