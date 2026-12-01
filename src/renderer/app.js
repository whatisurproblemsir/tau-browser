import { setUiHtml, replaceUiHtml } from './ui-html.mjs';
import { icon } from './icons.js';
import {
  SUPPORTED_LANGUAGES,
  setLanguage,
  getLanguage,
  getLanguageMeta,
  t,
  translateDOM,
  verifyAllLanguages,
} from './i18n.js';
import { setDomLanguage, translateString } from './dom-translate.js';
import { installTau13 } from './features/tau13.js';
import { installTau14 } from './features/tau14.js';
import { renderShowcase } from './features/showcase.js';
import { updateWeatherClock, weatherClock } from './features/weather-sky.mjs';

const WORKSPACES = [
  { id: 'DEV', labelKey: 'wsDEV', color: '#38BDF8' },
  { id: 'RESEARCH', labelKey: 'wsRESEARCH', color: '#A78BFA' },
  { id: 'DOCS', labelKey: 'wsDOCS', color: '#10B981' },
  { id: 'PERSONAL', labelKey: 'wsPERSONAL', color: '#F59E0B' },
];

const SEARCH_ENGINES = {
  duckduckgo: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  google: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  brave: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
  naver: (q) => `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`,
  bing: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
};

const BANG_RULES = {
  '!g': { label: 'Google Search', build: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  '!ddg': { label: 'DuckDuckGo', build: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  '!gh': { label: 'GitHub Code', build: (q) => `https://github.com/search?q=${encodeURIComponent(q)}` },
  '!mdn': { label: 'MDN Docs', build: (q) => `https://developer.mozilla.org/en-US/search?q=${encodeURIComponent(q)}` },
  '!npm': { label: 'npm Registry', build: (q) => `https://www.npmjs.com/search?q=${encodeURIComponent(q)}` },
  '!so': { label: 'StackOverflow', build: (q) => `https://stackoverflow.com/search?q=${encodeURIComponent(q)}` },
  '!yt': { label: 'YouTube', build: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
};

const BOOST_PRESET_CSS = {
  'kill-sticky': 'header, nav, [style*="position: fixed"], [style*="position:sticky"] { position: static !important; }',
  grayscale: 'html { filter: grayscale(1) contrast(1.06) !important; }',
  'dim-media': 'img, video, picture { filter: brightness(0.84) contrast(0.95) !important; }',
  'clean-typo': 'body { line-height: 1.72 !important; letter-spacing: 0.01em !important; } p, li { max-width: 72ch !important; }',
};

const TRACKING_PARAMS_CLIENT = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'dclid', 'msclkid', 'igshid', 'twclid', 'mc_eid', 'mc_cid',
]);

const ACCENT_SWATCHES = ['#007AFF', '#38BDF8', '#A78BFA', '#34C759', '#FF3B30', '#FF9500', '#FF2D55', '#14B8A6'];
const ISLAND_COLORS = ['#38BDF8', '#A78BFA', '#10B981', '#F59E0B', '#F43F5E'];

const CPU_TIER_CORES = { auto: 0, tier1: 2, tier2: 4, tier3: 8, tier4: 16 };

// 12 sidebar items + 'profile' Apple-ID card at top = 13 Apple System Settings sections
const SETTINGS_CATEGORIES = [
  { id: 'general', icon: 'settings', badge: '#8E8E93', labelKey: 'navGeneral', keywords: 'startup home tab exit shred onboarding 일반 시작 홈' },
  { id: 'autofill', icon: 'key', badge: '#007AFF', labelKey: 'navAutofill', keywords: 'password passkey card address identity travel autofill 비밀번호 패스키 카드 주소 신분증 여권 여행 자동완성' },
  { id: 'performance', icon: 'activity', badge: '#FF9500', labelKey: 'navPerformance', keywords: 'performance memory speed preload cpu hyperload reactor inactive tab 성능 메모리 속도 미리로드 비활성 cpu 가속' },
  { id: 'downloads', icon: 'download', badge: '#30B0C7', labelKey: 'navDownloads', keywords: 'downloads folder path ask complete location 위치 변경 다운로드' },
  { id: 'appearance', icon: 'droplet', badge: '#AF52DE', labelKey: 'navAppearance', keywords: 'theme glass aether lumen horizon monolith nexus vector design 디자인 투명 테마 레이아웃' },
  { id: 'tabs', icon: 'layers', badge: '#32ADE6', labelKey: 'navTabs', keywords: 'tab workspace container glance split zoom pin 탭 분할 워크스페이스' },
  { id: 'language', icon: 'languages', badge: '#5856D6', labelKey: 'navLanguage', keywords: 'language translate spellcheck locale 한국어 english 언어 번역' },
  { id: 'motion', icon: 'sliders', badge: '#FF2D55', labelKey: 'navMotion', keywords: 'animation spring curve intensity physics kinetic 애니메이션 모션' },
  { id: 'security', icon: 'shield', badge: '#34C759', labelKey: 'navSecurity', keywords: 'aegis sentinel ad tracker https doh dns safety clear cache 보안 방패 삭제' },
  { id: 'permissions', icon: 'lock', badge: '#FF3B30', labelKey: 'navPermissions', keywords: 'permission camera microphone location geolocation notifications clipboard 권한 카메라 마이크 위치 알림 클립보드' },
  { id: 'vault', icon: 'vault', badge: '#10B981', labelKey: 'navVault', keywords: 'vault privacy tor proxy noscript clipboard curtain 보안탭 토르' },
  { id: 'search_ai', icon: 'spark', badge: '#0A84FF', labelKey: 'navSearchAi', keywords: 'search engine gemini vision ai api key model 검색 엔진' },
  { id: 'dev_shortcuts', icon: 'terminal', badge: '#636366', labelKey: 'navDevShortcuts', keywords: 'user agent shortcuts export reset backup secret vitals 개발자 단축키 초기화' },
];

const ALL_SETTINGS_SECTIONS = ['profile', ...SETTINGS_CATEGORIES.map((c) => c.id)];

const state = {
  workspace: 'DEV',
  tabs: [],
  closedTabs: [],
  activeTabId: null,
  splitMode: 'single',
  paneTabIds: [null, null, null, null],
  activePaneIdx: 0,
  hubOpen: null,
  devDrawerOpen: false,
  aiDrawerOpen: false,
  sidebarCollapsed: false,
  zenMode: false,
  settingsSection: 'profile',
  settingsSearch: '',
  autofillSubTab: 'passwords', // 'passwords' | 'passkeys' | 'cards' | 'addresses' | 'identities' | 'travel'
  autofillSearch: '',
  chromeProfiles: null,
  chromeImportResult: '',
  keychainOverview: null,
  cpuInfo: null,
  revealedSecrets: {},
  userState: null,
  securitySnapshot: null,
  extensions: [],
  downloads: [],
  aiConfig: null,
  aiHistory: [],
  consoleFilter: 'all',
  cssOutlineActive: false,
  designModeActive: false,
  onboardingStep: 0,
  pomodoroSeconds: 25 * 60,
  pomodoroTimer: null,
  readerPaper: 'dark',
  readerFontSize: 16,
  readerPlainText: '',
  gxPollTimer: null,
  safetyReport: null,
  idleTimer: null,
  lastIdleResetAt: 0,
  renderTabsRaf: null,
  saveStateTimer: null,
  preconnectTimer: null,
  preconnectSent: new Set(),
  omniSelectedIdx: 0,
  omniItems: [],
  soundMode: 'off',
  soundEngine: null,
  hoverCardTimer: null,
  lastPerfAlertAt: 0,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function hydrateIcons() {
  for (const el of $$('[data-icon]')) {
    setUiHtml(el, icon(el.getAttribute('data-icon')));
  }
}

// Locale for dates/times shown in the UI: follows the Tau UI language, not the OS.
function uiLocale() {
  return getLanguageMeta(getLanguage()).region || 'en-US';
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#007AFF').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function getHostname(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

function scrubClientUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    for (const k of Array.from(u.searchParams.keys())) {
      if (TRACKING_PARAMS_CLIENT.has(k.toLowerCase())) u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return String(rawUrl || '');
  }
}

function preconnectUrl(rawUrl, partition = 'persist:veynx') {
  if (partition.startsWith('vault-')) return;
  if (state.userState?.turbo?.preconnect === false || state.userState?.perf?.preloadEnabled === false) return;
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return;
  try {
    const origin = new URL(rawUrl).origin;
    const key = `${partition}|${origin}`;
    if (state.preconnectSent.has(key)) return;
    state.preconnectSent.add(key);
    if (state.preconnectSent.size > 80) state.preconnectSent.clear();
    window.veynx.net.preconnect(origin, partition).catch(() => {});
  } catch {}
}

function evalSafeArithmetic(expr) {
  const s = String(expr || '').replace(/\s+/g, '');
  let pos = 0;
  const parseExpr = () => {
    let left = parseTerm();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = () => {
    let left = parseFactor();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/' || s[pos] === '%')) {
      const op = s[pos++];
      const right = parseFactor();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? NaN : left / right;
      else left = right === 0 ? NaN : left % right;
    }
    return left;
  };
  const parseFactor = () => {
    if (s[pos] === '+') { pos++; return parseFactor(); }
    if (s[pos] === '-') { pos++; return -parseFactor(); }
    if (s[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (s[pos] === ')') pos++;
      return val;
    }
    const start = pos;
    while (pos < s.length && ((s[pos] >= '0' && s[pos] <= '9') || s[pos] === '.')) pos++;
    if (start === pos) return NaN;
    return Number(s.slice(start, pos));
  };
  const res = parseExpr();
  return pos === s.length ? res : NaN;
}

function evalOmniboxMathOrColor(raw) {
  const txt = String(raw || '').trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(txt)) {
    const clean = txt.slice(1);
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    const rgb = `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
    return { kind: 'COLOR', title: rgb, sub: `Copy CSS color for ${txt.toUpperCase()}`, copy: rgb };
  }
  if (/^[0-9+\-*/().%\s]{2,}$/.test(txt) && /[+\-*/%]/.test(txt)) {
    const val = evalSafeArithmetic(txt);
    if (typeof val === 'number' && Number.isFinite(val)) {
      const resStr = String(Number(val.toFixed(6)));
      return { kind: 'CALC', title: `= ${resStr}`, sub: `Copy result (${txt})`, copy: resStr };
    }
  }
  return null;
}

function parseBangCommand(raw) {
  if (state.userState?.turbo?.bangShortcuts === false) return null;
  const txt = String(raw || '').trim();
  const spaceIdx = txt.indexOf(' ');
  const prefix = (spaceIdx === -1 ? txt : txt.slice(0, spaceIdx)).toLowerCase();
  const rest = spaceIdx === -1 ? '' : txt.slice(spaceIdx + 1).trim();
  if (prefix === '!ai' && rest) {
    return { kind: 'AI', label: 'Vision AI Copilot', query: rest };
  }
  if (BANG_RULES[prefix] && rest) {
    return { kind: 'BANG', label: BANG_RULES[prefix].label, url: BANG_RULES[prefix].build(rest), query: rest };
  }
  return null;
}

function isInternalUrl(url) {
  const s = String(url || '');
  return s.startsWith('tau://') || s.startsWith('veynx://');
}

function getInternalRoute(url) {
  return String(url || '').replace(/^(?:tau|veynx):\/\//, '').toLowerCase();
}

// Warning pages show the address they are about, not their internal one.
function displayUrl(url) {
  const s = String(url || '');
  if (!s.startsWith('tau-warning:')) return s;
  try { return new URL(s).searchParams.get('u') || s; } catch { return s; }
}

// Extension points used by feature modules (features/*.js).
const INTERNAL_PAGES = {}; // route -> { title(): string, render(tab): void }
function registerInternalPage(route, def) { INTERNAL_PAGES[route] = def; }
const SETTINGS_EXTRAS = {}; // settings section -> [{ html(): string|Promise<string>, bind(tab): void }]
function registerSettingsExtra(section, def) { (SETTINGS_EXTRAS[section] = SETTINGS_EXTRAS[section] || []).push(def); }

function normalizeInputToUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return 'tau://home';
  const bang = parseBangCommand(text);
  if (bang && bang.kind === 'BANG') return bang.url;
  if (text.startsWith('tau://') || text.startsWith('veynx://') || text.startsWith('data:') || text.startsWith('chrome-extension://')) return text;
  if (/^https?:\/\//i.test(text)) return text;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(text)) return `http://${text}`;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)\d+/.test(text)) return `http://${text}`;
  if (!/\s/.test(text) && /\.[a-z]{2,}(:\d+)?(\/|$)/i.test(text)) return `https://${text}`;
  return webSearchUrl(text);
}

function webSearchUrl(text) {
  const engineKey = state.userState?.searchEngine || 'duckduckgo';
  return (SEARCH_ENGINES[engineKey] || SEARCH_ENGINES.duckduckgo)(text);
}

function getActiveTab() { return state.tabs.find((t) => t.id === state.activeTabId) || null; }
function getTabById(id) { return state.tabs.find((t) => t.id === id) || null; }
function isWebStoreDetailUrl(url) { return /(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/.*[a-p]{32}/i.test(String(url || '')); }

function isSiteAlwaysActive(url) {
  const host = getHostname(url);
  if (!host) return false;
  return (state.userState?.perf?.alwaysActiveSites || []).some(
    (s) => host === s || host.endsWith('.' + s)
  );
}

function saveUserState(immediate = false) {
  if (!state.userState) return;
  const doSave = () => {
    // Maximum security mode keeps no session on disk.
    state.userState.lastSessionTabs = state.lockdown ? [] : state.tabs
      .filter((t) => !t.isVault && !isInternalUrl(t.url) && /^https?:/i.test(t.url || ''))
      .slice(0, 60)
      .map((t) => ({ url: t.url, workspace: t.workspace, title: t.title || '', pinned: Boolean(t.pinned), lastActiveAt: t.lastActiveAt || Date.now() }));
    window.veynx.storage.saveState(state.userState).catch(() => {});
  };
  if (immediate) {
    if (state.saveStateTimer) { clearTimeout(state.saveStateTimer); state.saveStateTimer = null; }
    doSave();
    return;
  }
  if (state.saveStateTimer) clearTimeout(state.saveStateTimer);
  state.saveStateTimer = setTimeout(() => {
    state.saveStateTimer = null;
    doSave();
  }, 400);
}

/* ==================== HYPERLOAD PROGRESS BAR & TELEMETRY ==================== */

function setHyperloadProgress(ratio, show = true) {
  const bar = $('#hyperload-bar');
  if (!bar) return;
  bar.classList.toggle('active', show);
  bar.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
}

function syncLoadBadge(tab) {
  const badge = $('#load-time-badge');
  if (!badge) return;
  if (!tab || !tab.loadDurationMs || tab.url.startsWith('veynx://')) {
    badge.classList.add('hidden');
    return;
  }
  badge.textContent = tab.loadDurationMs >= 1000 ? `${(tab.loadDurationMs / 1000).toFixed(2)}s` : `${tab.loadDurationMs}ms`;
  badge.classList.remove('hidden');
}

/* ==================== LANGUAGE, APPEARANCE & MOTION ENGINE ==================== */

function applyLanguage(langCode, persist = true, mode) {
  const code = setLanguage(langCode);
  if (state.userState) {
    state.userState.language = code;
    if (mode === 'auto' || mode === 'manual') state.userState.languageMode = mode;
    state.userState.translateTarget = getLanguageMeta(code).targetName;
    if (persist) saveUserState();
  }
  window.veynx.i18n.setLocale({ langCode: code, spellcheck: state.userState?.spellcheck !== false }).catch(() => {});
  translateDOM(document);
  setDomLanguage(code);
  renderWorkspaceLabel();
  const active = getActiveTab();
  if (active && getInternalRoute(active.url) === 'settings') renderTabSettingsSurface(active);
  // Re-render every built-in page (not just the active one) so dates and text follow the new language.
  for (const tb of state.tabs || []) {
    const r = getInternalRoute(tb.url);
    if (!isInternalUrl(tb.url) || !tb.slotEl) continue;
    if (['home', 'vault'].includes(r)) renderTabHomeSurface(tb);
    else if (['showcase', 'whats-new'].includes(r)) renderTabShowcaseSurface(tb);
    else if (INTERNAL_PAGES[r]) INTERNAL_PAGES[r].render(tb);
  }
  if (!$('#onboarding-overlay').classList.contains('hidden')) renderOnboardingStep();
}

function applyAppearanceAndMotion() {
  if (!state.userState) return;
  const app = state.userState.appearance || {};
  const mot = state.userState.motion || {};
  const perf = state.userState.perf || {};
  const appRoot = $('#app');

  appRoot.setAttribute('data-layout', app.layout || 'horizon');
  appRoot.setAttribute('data-density', app.uiDensity || 'standard');
  appRoot.classList.toggle('hide-rail', app.showSpeedRail === false);
  // Quick view tools stay in the ⋮ menu unless the user wants them on the top bar.
  appRoot.classList.toggle('quick-tools-off', app.showQuickTools !== true);

  document.body.setAttribute('data-theme', app.theme || 'aether-glass');
  document.body.setAttribute('data-glass', app.glassEnabled ? 'on' : 'off');
  document.body.setAttribute('data-glass-topbar', app.transparentTopbar ? 'on' : 'off');
  document.body.setAttribute('data-glass-sidebar', app.transparentSidebar ? 'on' : 'off');
  document.body.setAttribute('data-high-contrast-glass', app.highContrastGlass !== false ? 'on' : 'off');
  document.body.setAttribute('data-wallpaper', app.wallpaper || 'aurora');
  document.body.setAttribute('data-radius', app.cornerRadius || 'rounded');
  document.body.setAttribute('data-motion-intensity', mot.intensity || 'balanced');
  document.body.setAttribute('data-motion-style', mot.style || 'kinetic-silk');
  document.body.setAttribute('data-tab-anim', mot.tabAnim !== false ? 'on' : 'off');
  document.body.setAttribute('data-drawer-anim', mot.drawerAnim !== false ? 'on' : 'off');
  document.body.setAttribute('data-hover-scale', mot.hoverScale !== false ? 'on' : 'off');
  document.body.setAttribute('data-inactive-ring', perf.inactiveTabDashedRing !== false ? 'on' : 'off');

  const rootStyle = document.documentElement.style;
  const safeAlpha = Math.max(0.76, Math.min(0.96, Number(app.glassAlpha ?? 0.86)));
  const chromeAlpha = Math.max(0.15, Math.min(0.85, Number(app.chromeGlassAlpha ?? 0.45)));
  rootStyle.setProperty('--glass-alpha', String(safeAlpha));
  rootStyle.setProperty('--chrome-glass-alpha', String(chromeAlpha));
  rootStyle.setProperty('--ui-scale', String((app.uiScale || 100) / 100));

  const accent = app.theme === 'crimson-pulse' && app.accentColor === '#38BDF8' ? '#FA1E4E' : app.accentColor || '#38BDF8';
  rootStyle.setProperty('--accent', accent);
  rootStyle.setProperty('--accent-soft', hexToRgba(accent, 0.17));
  rootStyle.setProperty('--accent-border', hexToRgba(accent, 0.52));

  // Color / Gradient / Opacity Studio chrome application
  const stops = Array.isArray(app.gradientStops) && app.gradientStops.length > 0 ? app.gradientStops : null;
  if (app.gradientEnabled && stops) {
    const mode = app.gradientMode || 'mesh';
    const angle = Number(app.gradientAngle ?? 135);
    const alpha = Math.max(0.18, Math.min(0.95, Number(app.chromeGlassAlpha ?? 0.62)));
    let bgCss = hexToRgba(stops[0].color || '#1e1b4b', alpha);
    if (mode === 'linear' && stops.length >= 2) {
      bgCss = `linear-gradient(${angle}deg, ${stops.map((s, idx) => `${hexToRgba(s.color, alpha)} ${Math.round((idx / (stops.length - 1)) * 100)}%`).join(', ')})`;
    } else if (mode === 'mesh' && stops.length >= 2) {
      const rads = stops.map((s) => `radial-gradient(circle at ${s.x}% ${s.y}%, ${hexToRgba(s.color, Math.min(0.96, alpha + 0.12))} 0%, transparent 68%)`);
      rads.push(`linear-gradient(${angle}deg, rgba(16, 18, 28, ${alpha}), rgba(10, 12, 20, ${alpha}))`);
      bgCss = rads.join(', ');
    }
    document.body.setAttribute('data-custom-chrome-gradient', 'on');
    rootStyle.setProperty('--tau-chrome-bg', bgCss);
    rootStyle.setProperty('--tau-sidebar-bg', bgCss);
  } else {
    document.body.removeAttribute('data-custom-chrome-gradient');
    rootStyle.removeProperty('--tau-chrome-bg');
    rootStyle.removeProperty('--tau-sidebar-bg');
  }

  $('#btn-glass-quick')?.classList.toggle('active', Boolean(app.glassEnabled || app.transparentTopbar || app.transparentSidebar));
  renderBookmarksBar();

  const wantsDwm = Boolean(app.glassEnabled || app.transparentTopbar || app.transparentSidebar);
  const material = wantsDwm
    ? (app.backgroundMaterial && app.backgroundMaterial !== 'none' ? app.backgroundMaterial : 'acrylic')
    : 'none';
  window.veynx.window
    .setAppearance({
      material,
      opacity: app.windowOpacity ?? 1.0,
      theme: app.theme,
    })
    .catch(() => {});
}

function renderBookmarksBar() {
  renderRailSites();
  const bar = $('#bookmarks-bar');
  const show = Boolean(state.userState?.appearance?.showBookmarksBar);
  bar.classList.toggle('hidden', !show);
  if (!show) return;
  setUiHtml(bar, (state.userState.bookmarks || [])
    .slice(0, 18)
    .map((b) => `<button class="bm-chip" title="${escapeHtml(`${b.title} (${b.url})\n좌클릭: 이동 · 휠클릭: 새 탭 · 우클릭: 삭제`)}" data-bm-url="${escapeHtml(b.url)}">${icon('globe')}<span>${escapeHtml(b.title)}</span></button>`)
    .join(''));
  for (const btn of bar.querySelectorAll('[data-bm-url]')) {
    const u = btn.getAttribute('data-bm-url');
    btn.addEventListener('mouseenter', () => preconnectUrl(u));
    btn.addEventListener('click', () => {
      const tab = getActiveTab();
      if (tab) navigateTab(tab.id, u);
    });
    btn.addEventListener('auxclick', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        createTab({ url: u, activate: false });
      }
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      state.userState.bookmarks = (state.userState.bookmarks || []).filter((x) => x.url !== u);
      saveUserState();
      renderBookmarksBar();
      syncChromeToActiveTab();
      showToast('북마크를 삭제했습니다.');
    });
  }
}

/* ==================== WORKSPACE PILL & POPOVER ==================== */

function renderWorkspaceLabel() {
  const meta = WORKSPACES.find((w) => w.id === state.workspace) || WORKSPACES[0];
  const label = t(meta.labelKey);
  for (const el of $$('.ws-active-name')) el.textContent = label;
  for (const dot of $$('.ws-selector-pill .ws-dot')) dot.style.background = meta.color;
  const sideLabel = $('#workspace-label');
  if (sideLabel) sideLabel.textContent = `${label}`;
}

function toggleWorkspacePopover(anchorEl) {
  const pop = $('#workspace-popover');
  const willOpen = pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'workspace-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) return;

  if (anchorEl) {
    const r = anchorEl.getBoundingClientRect();
    pop.style.left = `${Math.max(12, Math.min(window.innerWidth - 280, r.left))}px`;
    pop.style.top = `${r.bottom + 6}px`;
  }

  setUiHtml($('#workspace-popover-list'), WORKSPACES.map((w) => {
    const count = state.tabs.filter((tab) => !tab.isVault && tab.workspace === w.id).length;
    return `
      <button class="ws-popover-item ${w.id === state.workspace ? 'active' : ''}" data-pick-ws="${w.id}">
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span class="ws-dot" style="background:${w.color}"></span>
          <span>${escapeHtml(t(w.labelKey))}</span>
        </span>
        <span class="status-badge tabular-nums">${count}</span>
      </button>`;
  }).join(''));

  for (const btn of $$('[data-pick-ws]')) {
    btn.addEventListener('click', () => {
      state.workspace = btn.getAttribute('data-pick-ws');
      pop.classList.add('hidden');
      renderWorkspaceLabel();
      const first = state.tabs.find((tab) => !tab.isVault && tab.workspace === state.workspace);
      if (first) setActiveTab(first.id);
      else createTab({ url: 'tau://home', workspace: state.workspace });
    });
  }
}

/* ==================== TAB & QUAD-SPLIT VIEWPORT ENGINE ==================== */

function getWorkspacePartition(ws) {
  if (!state.userState?.containerWorkspaces) return 'persist:veynx';
  if (ws === 'DEV') return 'persist:veynx';
  return `persist:ws-${String(ws || 'dev').toLowerCase()}`;
}

function scheduleRenderTabLists() {
  if (state.renderTabsRaf) return;
  state.renderTabsRaf = requestAnimationFrame(() => {
    state.renderTabsRaf = null;
    renderAllTabLists();
  });
}

function createTab({ url = 'tau://home', isVault = false, workspace = null, paneIdx = null, activate = true, pinned = false } = {}) {
  const id = uid('tab');
  const ws = isVault ? 'VAULT' : workspace || state.workspace;
  const partition = isVault ? `vault-${crypto.randomUUID()}` : getWorkspacePartition(ws);

  if (isVault) window.veynx.security.createVaultSession(partition).catch(() => {});

  const slotEl = document.createElement('div');
  slotEl.className = 'webview-slot';
  slotEl.dataset.slotTabId = id;

  const route = getInternalRoute(url);
  const resolvedUrl = (url === 'tau://home' || url === 'veynx://home') && isVault ? 'tau://vault' : url;
  const title =
    INTERNAL_PAGES[route]
      ? INTERNAL_PAGES[route].title()
      : route === 'settings'
      ? t('settingsTitle')
      : route === 'showcase' || route === 'whats-new'
        ? t('navShowcase')
        : isVault
          ? 'Zero-Trace Vault'
          : 'Tau Browser Start';

  const tab = {
    id,
    workspace: ws,
    title,
    url: resolvedUrl,
    isVault,
    partition,
    pinned: Boolean(pinned),
    favicon: null,
    previewThumb: null,
    slotEl,
    webviewEl: null,
    webContentsId: null,
    autoDark: isVault,
    scriptBlocked: Boolean(isVault && state.userState?.vaultDefaultNoScript),
    sleeping: false,
    translated: false,
    islandColor: null,
    loading: false,
    loadStartMs: 0,
    loadDurationMs: 0,
    lastActiveAt: Date.now(),
    justAdded: true,
    muted: false,
    zoom: state.userState?.defaultZoom || 1,
    canGoBack: false,
    canGoForward: false,
    deviceMode: 'desktop',
    consoleLogs: [],
  };

  setTimeout(() => { tab.justAdded = false; }, 350);

  if (state.userState?.newTabPosition === 'right' && state.activeTabId) {
    const activeIdx = state.tabs.findIndex((x) => x.id === state.activeTabId);
    state.tabs.splice(activeIdx + 1, 0, tab);
  } else {
    state.tabs.push(tab);
  }

  const targetPane = paneIdx !== null ? paneIdx : state.activePaneIdx;
  $(`#pane-hosts-${targetPane}`).appendChild(slotEl);

  renderTabSurface(tab);

  if (activate) {
    state.paneTabIds[targetPane] = id;
    state.activePaneIdx = targetPane;
    setActiveTab(id);
  } else {
    scheduleRenderTabLists();
  }
  return tab;
}

const STUDIO_PRESETS = [
  { name: 'Midnight Indigo', mode: 'mesh', angle: 135, stops: [{ color: '#1e1b4b', x: 24, y: 26 }, { color: '#3b0764', x: 76, y: 72 }] },
  { name: 'Warm Sand', mode: 'linear', angle: 145, stops: [{ color: '#44372c', x: 20, y: 24 }, { color: '#1f1b18', x: 80, y: 78 }] },
  { name: 'Ocean Glass', mode: 'mesh', angle: 120, stops: [{ color: '#0f172a', x: 22, y: 30 }, { color: '#0369a1', x: 78, y: 68 }] },
  { name: 'Emerald Calm', mode: 'mesh', angle: 160, stops: [{ color: '#064e3b', x: 26, y: 24 }, { color: '#0f172a', x: 74, y: 76 }] },
  { name: 'Crimson Dusk', mode: 'linear', angle: 130, stops: [{ color: '#4c0519', x: 24, y: 28 }, { color: '#18181b', x: 78, y: 74 }] },
  { name: 'Lavender Mist', mode: 'mesh', angle: 45, stops: [{ color: '#312e81', x: 30, y: 22 }, { color: '#7e22ce', x: 72, y: 78 }] },
  { name: 'Steel Slate', mode: 'solid', angle: 90, stops: [{ color: '#1e293b', x: 50, y: 50 }] },
  { name: 'Obsidian Matte', mode: 'solid', angle: 90, stops: [{ color: '#18181b', x: 50, y: 50 }] },
  { name: 'Solar Amber', mode: 'mesh', angle: 150, stops: [{ color: '#78350f', x: 25, y: 28 }, { color: '#1c1917', x: 76, y: 74 }] },
];

const STUDIO_STOP_PALETTE = ['#6366f1', '#8b5cf6', '#38bdf8', '#10b981', '#f59e0b', '#f43f5e', '#efe0d2', '#1e293b'];

function mountColorGradientStudio(containerEl) {
  if (!containerEl || !state.userState?.appearance) return;
  const appCfg = state.userState.appearance;
  if (!Array.isArray(appCfg.gradientStops) || appCfg.gradientStops.length === 0) {
    appCfg.gradientStops = [{ color: '#1e1b4b', x: 24, y: 26 }, { color: '#3b0764', x: 76, y: 72 }];
  }
  let selectedIdx = 0;

  const computeBg = () => {
    const stops = appCfg.gradientStops;
    const mode = appCfg.gradientMode || 'mesh';
    const angle = Number(appCfg.gradientAngle ?? 135);
    if (mode === 'solid' || stops.length === 1) return stops[0].color;
    if (mode === 'linear') return `linear-gradient(${angle}deg, ${stops.map((s, i) => `${s.color} ${Math.round((i / (stops.length - 1)) * 100)}%`).join(', ')})`;
    return `${stops.map((s) => `radial-gradient(circle at ${s.x}% ${s.y}%, ${hexToRgba(s.color, 0.92)} 0%, transparent 66%)`).join(', ')}, linear-gradient(${angle}deg, #14141a, #1d1d24)`;
  };

  const renderStudio = () => {
    const stops = appCfg.gradientStops;
    if (selectedIdx >= stops.length) selectedIdx = stops.length - 1;
    const activeStop = stops[selectedIdx] || stops[0];
    const alphaPct = Math.round((appCfg.chromeGlassAlpha ?? 0.62) * 100);
    const angle = Math.round(appCfg.gradientAngle ?? 135);
    const mode = appCfg.gradientMode || 'mesh';

    setUiHtml(containerEl, `
      <div class="tau-color-studio">
        <div class="studio-row">
          <div class="studio-orbs-row">
            ${STUDIO_PRESETS.map((p, idx) => {
              const bg = p.stops.length > 1 ? `linear-gradient(135deg, ${p.stops[0].color}, ${p.stops[1].color})` : p.stops[0].color;
              return `<button type="button" class="studio-orb" data-studio-preset="${idx}" title="${escapeHtml(p.name)}" style="background:${bg}"></button>`;
            }).join('')}
          </div>
          <button type="button" class="chip-btn xs ${appCfg.gradientEnabled ? '' : 'active'}" id="studio-reset-default">기본값 복원</button>
        </div>
        <div class="studio-main-grid">
          <div class="studio-canvas" id="studio-canvas" style="background:${computeBg()}">
            <div class="studio-canvas-dots"></div>
            ${stops.map((s, idx) => `<button type="button" class="studio-stop-pin ${idx === selectedIdx ? 'selected' : ''}" data-stop-idx="${idx}" style="left:${s.x}%;top:${s.y}%;background:${s.color}"></button>`).join('')}
          </div>
          <div class="studio-controls-col">
            <div class="studio-row">
              <span class="studio-label">모드</span>
              <div style="display:flex;gap:4px">
                <button type="button" class="chip-btn xs ${mode === 'solid' ? 'active' : ''}" data-studio-mode="solid">Solid</button>
                <button type="button" class="chip-btn xs ${mode === 'linear' ? 'active' : ''}" data-studio-mode="linear">Linear</button>
                <button type="button" class="chip-btn xs ${mode === 'mesh' ? 'active' : ''}" data-studio-mode="mesh">Mesh</button>
              </div>
            </div>
            <div class="studio-row">
              <span class="studio-label">색상 포인트 (${stops.length}/3)</span>
              <div style="display:flex;gap:4px;align-items:center">
                <input type="color" id="studio-stop-color" value="${escapeHtml(activeStop.color)}" class="color-picker-chip" />
                <button type="button" class="chip-btn xs" id="studio-add-stop" ${stops.length >= 3 ? 'disabled' : ''}>+</button>
                <button type="button" class="chip-btn xs" id="studio-del-stop" ${stops.length <= 1 ? 'disabled' : ''}>-</button>
              </div>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${STUDIO_STOP_PALETTE.map((c) => `<button type="button" class="studio-orb" data-stop-quick="${c}" style="width:18px;height:18px;background:${c}"></button>`).join('')}
            </div>
            <div class="studio-row">
              <span class="studio-label">투명도 (${alphaPct}%)</span>
              <input type="range" id="studio-alpha-range" min="18" max="95" value="${alphaPct}" style="flex:1" />
            </div>
            <div class="studio-row">
              <span class="studio-label">각도 (<span id="studio-angle-val">${angle}°</span>)</span>
              <div class="studio-dial" id="studio-angle-dial" title="드래그하여 그라데이션 각도 회전">
                <div class="studio-dial-needle" style="transform:translate(-50%, -100%) rotate(${angle}deg)"></div>
              </div>
            </div>
          </div>
        </div>
      </div>`);

    const commit = () => {
      appCfg.gradientEnabled = true;
      applyAppearanceAndMotion();
      saveUserState();
    };

    for (const b of containerEl.querySelectorAll('[data-studio-preset]')) {
      b.addEventListener('click', () => {
        const p = STUDIO_PRESETS[Number(b.dataset.studioPreset)];
        appCfg.gradientMode = p.mode;
        appCfg.gradientAngle = p.angle;
        appCfg.gradientStops = p.stops.map((s) => ({ ...s }));
        selectedIdx = 0;
        commit();
        renderStudio();
      });
    }
    containerEl.querySelector('#studio-reset-default')?.addEventListener('click', () => {
      appCfg.gradientEnabled = false;
      applyAppearanceAndMotion();
      saveUserState();
      renderStudio();
    });
    for (const b of containerEl.querySelectorAll('[data-studio-mode]')) {
      b.addEventListener('click', () => {
        appCfg.gradientMode = b.dataset.studioMode;
        commit();
        renderStudio();
      });
    }
    containerEl.querySelector('#studio-stop-color')?.addEventListener('input', (e) => {
      appCfg.gradientStops[selectedIdx].color = e.target.value;
      commit();
      const canvas = containerEl.querySelector('#studio-canvas');
      if (canvas) canvas.style.background = computeBg();
      const pin = containerEl.querySelector(`[data-stop-idx="${selectedIdx}"]`);
      if (pin) pin.style.background = e.target.value;
    });
    for (const q of containerEl.querySelectorAll('[data-stop-quick]')) {
      q.addEventListener('click', () => {
        appCfg.gradientStops[selectedIdx].color = q.dataset.stopQuick;
        commit();
        renderStudio();
      });
    }
    containerEl.querySelector('#studio-add-stop')?.addEventListener('click', () => {
      if (appCfg.gradientStops.length >= 3) return;
      appCfg.gradientStops.push({ color: '#38bdf8', x: 52, y: 48 });
      selectedIdx = appCfg.gradientStops.length - 1;
      if (appCfg.gradientMode === 'solid') appCfg.gradientMode = 'mesh';
      commit();
      renderStudio();
    });
    containerEl.querySelector('#studio-del-stop')?.addEventListener('click', () => {
      if (appCfg.gradientStops.length <= 1) return;
      appCfg.gradientStops.splice(selectedIdx, 1);
      selectedIdx = Math.max(0, selectedIdx - 1);
      commit();
      renderStudio();
    });
    containerEl.querySelector('#studio-alpha-range')?.addEventListener('input', (e) => {
      appCfg.chromeGlassAlpha = Number(e.target.value) / 100;
      commit();
      const lbl = containerEl.querySelector('.studio-label');
      renderStudio();
    });

    const canvasEl = containerEl.querySelector('#studio-canvas');
    for (const pin of containerEl.querySelectorAll('.studio-stop-pin')) {
      pin.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        selectedIdx = Number(pin.dataset.stopIdx);
        for (const p of containerEl.querySelectorAll('.studio-stop-pin')) p.classList.toggle('selected', Number(p.dataset.stopIdx) === selectedIdx);
        const moveFn = (ev) => {
          const rect = canvasEl.getBoundingClientRect();
          const x = Math.max(6, Math.min(94, Math.round(((ev.clientX - rect.left) / rect.width) * 100)));
          const y = Math.max(8, Math.min(92, Math.round(((ev.clientY - rect.top) / rect.height) * 100)));
          appCfg.gradientStops[selectedIdx].x = x;
          appCfg.gradientStops[selectedIdx].y = y;
          pin.style.left = `${x}%`;
          pin.style.top = `${y}%`;
          canvasEl.style.background = computeBg();
          commit();
        };
        const upFn = () => {
          window.removeEventListener('mousemove', moveFn);
          window.removeEventListener('mouseup', upFn);
        };
        window.addEventListener('mousemove', moveFn);
        window.addEventListener('mouseup', upFn);
      });
    }

    const dialEl = containerEl.querySelector('#studio-angle-dial');
    dialEl?.addEventListener('mousedown', (e) => {
      const updateDial = (ev) => {
        const rect = dialEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const deg = Math.round(((Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 450) % 360);
        appCfg.gradientAngle = deg;
        const needle = dialEl.querySelector('.studio-dial-needle');
        if (needle) needle.style.transform = `translate(-50%, -100%) rotate(${deg}deg)`;
        const valEl = containerEl.querySelector('#studio-angle-val');
        if (valEl) valEl.textContent = `${deg}°`;
        if (canvasEl) canvasEl.style.background = computeBg();
        commit();
      };
      updateDial(e);
      const upDial = () => { window.removeEventListener('mousemove', updateDial); window.removeEventListener('mouseup', upDial); };
      window.addEventListener('mousemove', updateDial);
      window.addEventListener('mouseup', upDial);
    });
  };

  renderStudio();
}

function openSettingsTab(section = null) {
  const mapped = section === 'turbo' || section === 'gx' ? 'performance' : section;
  if (mapped) state.settingsSection = mapped;
  const existing = state.tabs.find((tab) => !tab.isVault && getInternalRoute(tab.url) === 'settings');
  if (existing) {
    renderTabSettingsSurface(existing);
    setActiveTab(existing.id);
    return existing;
  }
  return createTab({ url: 'tau://settings', isVault: false });
}

function openShowcaseTab() {
  const existing = state.tabs.find((tab) => !tab.isVault && ['showcase', 'whats-new'].includes(getInternalRoute(tab.url)));
  if (existing) {
    renderTabShowcaseSurface(existing);
    setActiveTab(existing.id);
    return existing;
  }
  return createTab({ url: 'tau://showcase', isVault: false });
}

function renderTabShowcaseSurface(tab) {
  renderShowcase(tab, {
    korean: getLanguage() === 'ko',
    language: getLanguage(),
    replay: () => openOnboardingWizard(0, { showIntro: true }),
    settings: () => openSettingsTab('appearance'),
    run: (feature, option) => {
      if (feature === 'color-studio' || feature === 'apple-settings') openSettingsTab('appearance');
      else if (feature === 'vault-window') {
        if (option === 1) window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
        else createTab();
      } else if (feature === 'tab-tearoff') {
        if (option === 1) window.veynx.window.openNew({ url: 'tau://home', workspace: state.workspace });
        else createTab({ pinned: true });
      }
      else if (feature === 'dev-mode') toggleDevDrawer(true);
      else if (feature === 'page-boosts') openHub('boosts');
      else if (feature === 'chrome-sync') openSettingsTab('autofill');
      else if (feature === 'vision-ai') toggleAiDrawer(true);
      else if (feature === 'aegis-shield') $('#btn-security-shield')?.click();
      else if (feature === 'core-reactor') openHub('gx');
    },
  });
}

function normalizeQlUrl(u) {
  return String(u || '').trim().replace(/\/+$/, '').toLowerCase();
}

function removeQuickLaunchUrl(targetUrl) {
  const norm = normalizeQlUrl(targetUrl);
  if (!norm || !state.userState) return;
  state.userState.bookmarks = (state.userState.bookmarks || []).filter((x) => normalizeQlUrl(x.url) !== norm);
  state.userState.history = (state.userState.history || []).filter((x) => normalizeQlUrl(x.url) !== norm);
  state.userState.starredUrls = (state.userState.starredUrls || []).filter((u) => normalizeQlUrl(u) !== norm);
  saveUserState(true);
  renderBookmarksBar();
}

function showQuickLaunchContextMenu(item, clientX, clientY, onChanged) {
  closeAllFloatingPopovers('quicklaunch-context-menu');
  const menu = $('#quicklaunch-context-menu');
  if (!menu) return;
  const norm = normalizeQlUrl(item.url);
  const starredSet = new Set((state.userState.starredUrls || []).map(normalizeQlUrl));
  const isStarred = starredSet.has(norm);
  menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 220, clientX))}px`;
  menu.style.top = `${Math.max(8, Math.min(window.innerHeight - 280, clientY))}px`;
  setUiHtml(menu, `
    <button class="ctx-item" data-qlctx="star">${icon(isStarred ? 'starFilled' : 'star')}<span>${isStarred ? '별표 고정 해제' : '★ 별표 고정 (상단 우선)'}</span></button>
    <button class="ctx-item" data-qlctx="open-tab">${icon('plus')}<span>새 탭에서 열기</span></button>
    <button class="ctx-item" data-qlctx="open-win">${icon('externalLink')}<span>새 창으로 열기</span></button>
    <button class="ctx-item" data-qlctx="open-vault">${icon('vault')}<span>보안탭으로 열기</span></button>
    <button class="ctx-item" data-qlctx="copy">${icon('copy')}<span>URL 복사</span></button>
    <div class="ctx-sep"></div>
    <button class="ctx-item" data-qlctx="delete">${icon('trash')}<span>이 기록 지우기</span></button>
    <button class="ctx-item" data-qlctx="clear-unstarred">${icon('trash')}<span>비별표 항목 모두 지우기</span></button>`);
  menu.classList.remove('hidden');

  for (const b of menu.querySelectorAll('[data-qlctx]')) {
    b.addEventListener('click', async () => {
      const act = b.dataset.qlctx;
      menu.classList.add('hidden');
      if (act === 'star') {
        const list = state.userState.starredUrls || [];
        const idx = list.findIndex((u) => normalizeQlUrl(u) === norm);
        if (idx >= 0) list.splice(idx, 1);
        else list.unshift(item.url);
        state.userState.starredUrls = list;
        saveUserState(true);
        if (onChanged) onChanged();
        showToast(idx >= 0 ? '별표를 해제했습니다.' : '★ Quick Launch 상단에 고정했습니다.');
      } else if (act === 'open-tab') {
        createTab({ url: item.url, activate: false });
      } else if (act === 'open-win') {
        window.veynx.window.openNew({ url: item.url, workspace: state.workspace });
      } else if (act === 'open-vault') {
        createTab({ url: item.url, isVault: true });
      } else if (act === 'copy') {
        await navigator.clipboard?.writeText(item.url).catch(() => {});
        showToast('URL을 복사했습니다.');
      } else if (act === 'delete') {
        removeQuickLaunchUrl(item.url);
        if (onChanged) onChanged();
        showToast('선택한 기록을 지웠습니다.');
      } else if (act === 'clear-unstarred') {
        const keep = new Set((state.userState.starredUrls || []).map(normalizeQlUrl));
        state.userState.bookmarks = (state.userState.bookmarks || []).filter((x) => keep.has(normalizeQlUrl(x.url)));
        state.userState.history = (state.userState.history || []).filter((h) => keep.has(normalizeQlUrl(h.url)));
        saveUserState(true);
        renderBookmarksBar();
        if (onChanged) onChanged();
        showToast('별표 고정되지 않은 항목을 모두 지웠습니다.');
      }
    });
  }
}

function getWeatherVisual(weatherCode = 0, isDay = true) {
  const code = Number(weatherCode || 0);
  const lang = getLanguage();
  const condMap = {
    clear: { ko: 'Clear', en: 'Clear', ja: '晴れ', zh: '晴朗', es: 'Despejado', de: 'Klar' },
    partly: { ko: 'Partly Cloudy', en: 'Partly Cloudy', ja: '晴れ時々曇り', zh: '多云', es: 'Parcialmente nublado', de: 'Teilweise bewölkt' },
    cloudy: { ko: 'Cloudy', en: 'Cloudy', ja: '曇り', zh: '阴天', es: 'Nublado', de: 'Bewölkt' },
    fog: { ko: 'Foggy', en: 'Foggy', ja: '霧', zh: '有雾', es: 'Niebla', de: 'Nebel' },
    rain: { ko: 'Rain', en: 'Rain', ja: '雨', zh: '有雨', es: 'Lluvia', de: 'Regen' },
    snow: { ko: 'Snow', en: 'Snow', ja: '雪', zh: '下雪', es: 'Nieve', de: 'Schnee' },
    storm: { ko: 'Thunderstorm', en: 'Thunderstorm', ja: '雷雨', zh: '雷暴', es: 'Tormenta', de: 'Gewitter' },
  };
  let key = 'clear';
  if (code === 2) key = 'partly';
  else if (code === 3) key = 'cloudy';
  else if (code === 45 || code === 48) key = 'fog';
  else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) key = 'rain';
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) key = 'snow';
  else if (code >= 95) key = 'storm';

  const label = condMap[key]?.[lang] || condMap[key].en;
  let svg = '';
  if (key === 'clear' && !isDay) {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><path d="M29.8 11.2A13.6 13.6 0 1 0 38.6 32a11.4 11.4 0 0 1-8.8-20.8Z" fill="#E5E7EB"/><path d="M35.5 10l1.1 3.1 3.1 1.1-3.1 1.1-1.1 3.1-1.1-3.1-3.1-1.1 3.1-1.1 1.1-3.1Z" fill="#F3F4F6"/><path d="M41.5 18.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" fill="#F3F4F6"/></svg>`;
  } else if (key === 'clear') {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><circle cx="24" cy="24" r="9.5" fill="#FDE047"/><g stroke="#FDE047" stroke-width="2.6" stroke-linecap="round"><line x1="24" y1="6" x2="24" y2="10"/><line x1="24" y1="38" x2="24" y2="42"/><line x1="6" y1="24" x2="10" y2="24"/><line x1="38" y1="24" x2="42" y2="24"/><line x1="11.3" y1="11.3" x2="14.1" y2="14.1"/><line x1="33.9" y1="33.9" x2="36.7" y2="36.7"/><line x1="36.7" y1="11.3" x2="33.9" y2="14.1"/><line x1="14.1" y1="33.9" x2="11.3" y2="36.7"/></g></svg>`;
  } else if (key === 'partly') {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><circle cx="19" cy="18" r="6.5" fill="${isDay ? '#FDE047' : '#D1D5DB'}"/><path d="M16 34h18a7 7 0 0 0 .8-13.95A9.5 9.5 0 0 0 16.5 22a6 6 0 0 0-.5 12Z" fill="#E5E7EB"/></svg>`;
  } else if (key === 'rain') {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><path d="M14 28h20a6.5 6.5 0 0 0 .8-12.95A9 9 0 0 0 17.4 17a5.5 5.5 0 0 0-3.4 11Z" fill="#E2E8F0"/><g stroke="#7DD3FC" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="33" x2="16" y2="39"/><line x1="25" y1="33" x2="23" y2="39"/><line x1="32" y1="33" x2="30" y2="39"/></g></svg>`;
  } else if (key === 'snow') {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><path d="M14 28h20a6.5 6.5 0 0 0 .8-12.95A9 9 0 0 0 17.4 17a5.5 5.5 0 0 0-3.4 11Z" fill="#E2E8F0"/><circle cx="18" cy="35" r="2" fill="#F8FAFC"/><circle cx="25" cy="37" r="2" fill="#F8FAFC"/><circle cx="31" cy="34" r="2" fill="#F8FAFC"/></svg>`;
  } else if (key === 'storm') {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><path d="M14 27h20a6.5 6.5 0 0 0 .8-12.95A9 9 0 0 0 17.4 16a5.5 5.5 0 0 0-3.4 11Z" fill="#CBD5E1"/><polygon points="25,28 20,36 25,36 23,43 31,33 26,33" fill="#FACC15"/></svg>`;
  } else {
    svg = `<svg viewBox="0 0 48 48" width="40" height="40" fill="none"><path d="M13 33h22a7 7 0 0 0 .8-13.95A9.5 9.5 0 0 0 17.5 21a6 6 0 0 0-4.5 12Z" fill="#E2E8F0"/></svg>`;
  }
  return { key, label, svg };
}

function renderWeatherStageHtml(data) {
  const lang = getLanguage();
  const vis = getWeatherVisual(data?.weatherCode ?? 0, data?.isDay !== false);
  const temp = typeof data?.temp === 'number' ? data.temp : '--';
  const tmax = typeof data?.tomorrowMax === 'number' ? data.tomorrowMax : '--';
  const modeText =
    data?.modeUsed === 'precise'
      ? (data?.precisionFallback ? '정확 위치(대략 폴백)' : '정확 위치')
      : data?.modeUsed === 'manual'
        ? '직접 지정'
        : '대략 위치';
  const line1 =
    lang === 'ko'
      ? `${vis.label}. 현재 기온은 ${temp}°`
      : lang === 'ja'
        ? `${vis.label}。現在の気温は ${temp}°`
        : lang === 'zh'
          ? `${vis.label}。当前气温 ${temp}°`
          : `${vis.label}. Currently ${temp}°`;
  const line2 =
    lang === 'ko'
      ? `내일 최고 기온은 ${tmax}°입니다.`
      : lang === 'ja'
        ? `明日の最高気温は ${tmax}°です。`
        : lang === 'zh'
          ? `明日最高气温 ${tmax}°。`
          : `Tomorrow's high is ${tmax}°.`;

  return `
    <svg class="weather-ridge-svg" viewBox="0 0 920 90" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 90 L0 64 L115 48 L228 24 L310 52 L420 66 L545 42 L680 68 L805 34 L920 58 L920 90 Z" fill="rgba(15, 23, 42, 0.72)"/>
      <path d="M0 90 L165 72 L245 36 L340 68 L480 80 L640 54 L760 76 L920 62 L920 90 Z" fill="rgba(2, 6, 23, 0.84)"/>
    </svg>
    <div class="weather-top-meta">
      <span class="weather-loc-pill">${icon('mapPin')}<span>${escapeHtml(data?.locationName || 'Local')} · ${escapeHtml(modeText)}</span></span>
      <button type="button" class="weather-meta-btn" id="btn-weather-refresh" title="날씨 새로고침">${icon('reload')}</button>
      <button type="button" class="weather-meta-btn" id="btn-weather-open-settings" title="날씨 및 위치 정확도 설정">${icon('settings')}</button>
    </div>
    <div class="weather-content">
      <h2 class="weather-greeting">${escapeHtml(weatherClock(new Date(), lang).greeting)}</h2>
      <p class="weather-subline">${escapeHtml(line1)}</p>
      <p class="weather-subline">${escapeHtml(line2)}</p>
      <div class="weather-hero-row">
        <span class="weather-hero-icon">${vis.svg}</span>
        <span class="tabular-nums">${escapeHtml(String(temp))}°</span>
      </div>
    </div>`;
}

async function hydrateHomeWeatherStage(tab, { force = false } = {}) {
  const stage = tab?.slotEl?.querySelector('#home-weather-stage');
  if (!stage) return;
  updateWeatherClock(stage, getLanguage());
  try {
    const res = await window.veynx.weather?.getForecast?.({ force });
    if (!res?.ok || !res.data) return;
    if (state.userState) {
      if (!state.userState.weather) state.userState.weather = {};
      state.userState.weather.cached = res.data;
    }
    const freshStage = tab?.slotEl?.querySelector('#home-weather-stage');
    if (!freshStage) return;
    const freshForecast = freshStage.querySelector('.weather-forecast');
    if (!freshForecast) return;
    setUiHtml(freshForecast, renderWeatherStageHtml(res.data));
    updateWeatherClock(freshStage, getLanguage());
  } catch {}
}

function renderTabHomeSurface(tab) {
  const isVault = tab.isVault;
  const starredList = state.userState.starredUrls || [];
  const starredSet = new Set(starredList.map(normalizeQlUrl));
  const mergedMap = new Map();
  for (const bm of state.userState.bookmarks || []) {
    const key = normalizeQlUrl(bm?.url);
    if (key && !mergedMap.has(key)) mergedMap.set(key, { title: bm.title || bm.url, url: bm.url });
  }
  for (const h of state.userState.history || []) {
    const key = normalizeQlUrl(h?.url);
    if (key && !mergedMap.has(key)) mergedMap.set(key, { title: h.title || h.url, url: h.url });
  }
  const qlItems = Array.from(mergedMap.values())
    .sort((a, b) => Number(starredSet.has(normalizeQlUrl(b.url))) - Number(starredSet.has(normalizeQlUrl(a.url))))
    .slice(0, 14);

  const bookmarksHtml = qlItems
    .map((b) => {
      const isStarred = starredSet.has(normalizeQlUrl(b.url));
      return `<button class="home-link-btn ${isStarred ? 'starred' : ''}" data-home-nav="${escapeHtml(b.url)}" data-home-title="${escapeHtml(b.title)}" title="${escapeHtml(b.url)}\n우클릭: 별표 고정 / 기록 지우기">${isStarred ? `<span class="ql-star-mark">${icon('starFilled')}</span>` : icon('globe')}<span>${escapeHtml(b.title)}</span><span class="ql-del-mark" data-ql-del="${escapeHtml(b.url)}" title="삭제">×</span></button>`;
    })
    .join('');

  setUiHtml(tab.slotEl, `
    <div class="tab-home-surface ${isVault ? 'vault-surface' : ''}">
      <div class="home-inner">
        <div class="home-hero">
          <h1>${escapeHtml(isVault ? t('vaultTitle') : t('startTitle'))}</h1>
          <p>${escapeHtml(isVault ? t('vaultDesc') : t('startDesc'))}</p>
        </div>

        ${isVault ? `<div class="home-panel vault-tor-panel">
          <div class="home-panel-head home-ql-head">
            <span>Tor 모드</span><span class="status-badge" data-vault-tor-status role="status"></span>
          </div>
          <p>처음 켤 때 공식 Tor 구성 요소를 다운로드합니다. 연결이 끊기면 보안탭의 웹 요청을 차단합니다.</p>
          <div class="home-links-row"><button type="button" class="chip-btn" data-vault-tor-toggle></button><button type="button" class="chip-btn hidden" data-vault-tor-off>Tor 끄기</button></div>
        </div>` : ''}

        <form class="home-search-box" data-home-search="1">
          ${icon(isVault ? 'vault' : 'search')}
          <input type="text" placeholder="${escapeHtml(t('omniboxPlaceholder'))}" spellcheck="false" />
        </form>

        ${
          !isVault
            ? `<div class="home-panel">
                <div class="home-panel-head home-ql-head">
                  <span style="display:inline-flex;align-items:center;gap:8px">${icon('bookmark')}<span>Quick Launch</span></span>
                  <button class="chip-btn xs" id="btn-ql-clear-unstarred" title="별표 고정되지 않은 방문 기록 비우기">비별표 기록 지우기</button>
                </div>
                <div class="home-links-row">
                  ${bookmarksHtml}
                  <button class="home-link-btn" data-home-action="open-showcase">${icon('sparkles')}<span>${escapeHtml(t('navShowcase'))}</span></button>
                  <button class="home-link-btn" data-home-action="open-autofill">${icon('key')}<span>${escapeHtml(t('navAutofill'))}</span></button>
                  <button class="home-link-btn" data-home-action="open-perf">${icon('activity')}<span>${escapeHtml(t('navPerformance'))}</span></button>
                  <button class="home-link-btn" data-home-action="open-profile">${icon('user')}<span>${escapeHtml(t('navProfile'))}</span></button>
                  <button class="home-link-btn" data-home-action="open-boosts">${icon('wand')}<span>Page Boosts</span></button>
                  <button class="home-link-btn" data-home-action="open-vault">${icon('vault')}<span>${escapeHtml(t('newVault'))}</span></button>
                </div>
              </div>

              <div class="home-bottom-split">
                <div class="home-panel home-dev-radar">
                  <div class="home-panel-head home-ql-head">
                    <span style="display:inline-flex;align-items:center;gap:7px">${icon('wifi')}<span>Localhost Port Radar</span></span>
                    <button class="chip-btn xs accent" id="btn-home-scan-ports">스캔</button>
                  </div>
                  <p>실행 중인 로컬 개발 서버(3000, 5173, 8080 등)를 원클릭으로 엽니다.</p>
                  <div id="home-port-pills" class="home-port-pills">
                    <span style="font-size:11.5px;color:var(--text-muted)">스캔을 눌러 로컬 포트를 탐지하세요.</span>
                  </div>
                </div>

                <div class="home-panel home-dev-bar">
                  <div class="home-panel-head home-ql-head">
                    <span style="display:inline-flex;align-items:center;gap:7px">${icon('code')}<span>웹 개발자 모드 · Quick Bar</span></span>
                    <button class="chip-btn xs" data-home-dev="open-drawer">워크벤치 열기</button>
                  </div>
                  <p>일상 웹 개발에 필요한 요소 검사, CSS 레이아웃, 색상·폰트 추출 및 스토리지 도구를 바로 실행합니다.</p>
                  <div class="home-dev-tiles">
                    <button class="home-dev-chip" data-home-dev="inspector">${icon('inspect')}<span>요소 검사 HUD</span></button>
                    <button class="home-dev-chip" data-home-dev="grid-flex">${icon('grid')}<span>Grid / Flex 표시</span></button>
                    <button class="home-dev-chip" data-home-dev="palette">${icon('droplet')}<span>색상·폰트 추출</span></button>
                    <button class="home-dev-chip" data-home-dev="storage">${icon('archive')}<span>Cookie·Storage</span></button>
                    <button class="home-dev-chip" data-home-dev="hard-reload">${icon('reload')}<span>하드 리로드</span></button>
                    <button class="home-dev-chip" data-home-dev="mobile-vp">${icon('sliders')}<span>모바일 뷰포트</span></button>
                  </div>
                </div>
              </div>

              ${state.userState?.weather?.enabled !== false ? `<div id="home-weather-stage" class="home-weather-stage"><div class="weather-night-sky"></div><div class="weather-forecast">${renderWeatherStageHtml(state.userState?.weather?.cached || { locationName: '위치 확인 중...', modeUsed: state.userState?.weather?.locationMode || 'approximate' })}</div></div>` : ''}`
            : `<div class="home-panel">
                <div class="home-panel-head">${icon('lock')}<span>Zero-Trace Isolation</span></div>
                <div class="home-links-row">
                  <button class="home-link-btn" data-home-nav="https://duckduckgo.com">${icon('search')}<span>DuckDuckGo</span></button>
                  <button class="home-link-btn" data-home-nav="https://browserleaks.com/webrtc">${icon('shield')}<span>WebRTC Leak Test</span></button>
                  <button class="home-link-btn" data-home-action="open-vault-win">${icon('externalLink')}<span>독립 보안 창으로 열기</span></button>
                  <button class="home-link-btn" data-home-action="shred">${icon('shred')}<span>${escapeHtml(t('shred'))}</span></button>
                </div>
              </div>`
        }
      </div>
    </div>`);

  tab.slotEl.querySelector('[data-vault-tor-toggle]')?.addEventListener('click', () => {
    const current = state.securitySnapshot || {};
    const next = current.vaultProxyMode === 'tor' && current.torStatus === 'connected' ? 'direct' : 'tor';
    void changeVaultProxy(next);
  });
  tab.slotEl.querySelector('[data-vault-tor-off]')?.addEventListener('click', () => void changeVaultProxy('direct'));
  renderTorControls(state.securitySnapshot);

  const form = tab.slotEl.querySelector('[data-home-search]');
  form?.addEventListener('mousedown', () => closeAllFloatingPopovers());
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = form.querySelector('input')?.value || '';
    if (val.trim()) navigateTab(tab.id, val);
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-home-nav]')) {
    const u = btn.getAttribute('data-home-nav');
    const title = btn.getAttribute('data-home-title') || u;
    btn.addEventListener('mouseenter', () => preconnectUrl(u, tab.partition));
    btn.addEventListener('click', (e) => {
      const del = e.target.closest('[data-ql-del]');
      if (del) {
        e.preventDefault();
        e.stopPropagation();
        removeQuickLaunchUrl(del.getAttribute('data-ql-del'));
        renderTabHomeSurface(tab);
        showToast('선택한 기록을 지웠습니다.');
        return;
      }
      navigateTab(tab.id, u);
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showQuickLaunchContextMenu({ url: u, title }, e.clientX, e.clientY, () => renderTabHomeSurface(tab));
    });
  }
  tab.slotEl.querySelector('#btn-ql-clear-unstarred')?.addEventListener('click', () => {
    const keep = new Set((state.userState.starredUrls || []).map(normalizeQlUrl));
    const beforeTotal = (state.userState.bookmarks || []).length + (state.userState.history || []).length;
    state.userState.bookmarks = (state.userState.bookmarks || []).filter((b) => keep.has(normalizeQlUrl(b.url)));
    state.userState.history = (state.userState.history || []).filter((h) => keep.has(normalizeQlUrl(h.url)));
    const afterTotal = state.userState.bookmarks.length + state.userState.history.length;
    saveUserState(true);
    renderBookmarksBar();
    renderTabHomeSurface(tab);
    showToast(`별표 고정 외 ${Math.max(0, beforeTotal - afterTotal)}개 항목을 모두 삭제했습니다.`);
  });
  tab.slotEl.querySelector('#btn-home-scan-ports')?.addEventListener('click', async () => {
    const open = await window.veynx.dev.scanPorts();
    const box = tab.slotEl.querySelector('#home-port-pills');
    if (!box) return;
    setUiHtml(box, open.length
      ? open.map((p) => `<button class="chip-btn accent" data-home-port="${escapeHtml(p.url)}">localhost:${p.port}</button>`).join('')
      : `<span style="font-size:11.5px;color:var(--text-muted)">열려 있는 로컬 포트가 없습니다.</span>`);
    for (const pb of box.querySelectorAll('[data-home-port]')) {
      pb.addEventListener('click', () => createTab({ url: pb.dataset.homePort }));
    }
  });
  for (const db of tab.slotEl.querySelectorAll('[data-home-dev]')) {
    db.addEventListener('click', () => {
      const act = db.dataset.homeDev;
      toggleDevDrawer(true);
      const domBtn = document.querySelector('.dtab[data-devtab="dom"]');
      domBtn?.click();
      if (act === 'inspector') $('#btn-dev-inspector')?.click();
      if (act === 'grid-flex') $('#btn-dev-grid-flex')?.click();
      if (act === 'palette') $('#btn-dev-palette')?.click();
      if (act === 'storage') $('.dtab[data-devtab="storage"]')?.click();
      if (act === 'hard-reload') $('#btn-hard-reload')?.click();
      if (act === 'mobile-vp') {
        const active = getActiveTab();
        if (active) {
          active.deviceMode = active.deviceMode === 'mobile' ? 'desktop' : 'mobile';
          syncVisibleSlots();
          updatePaneBars();
        }
      }
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-home-action]')) {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-home-action');
      if (act === 'open-showcase') openShowcaseTab();
      if (act === 'open-boosts') openHub('boosts');
      if (act === 'open-vault') createTab({ isVault: true });
      if (act === 'open-vault-win') window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
      if (act === 'open-autofill') openSettingsTab('autofill');
      if (act === 'open-perf') openSettingsTab('performance');
      if (act === 'open-profile') openSettingsTab('profile');
      if (act === 'shred') panicShred();
    });
  }
  const weatherStage = tab.slotEl.querySelector('.home-weather-stage');
  if (weatherStage) {
    weatherStage.addEventListener('click', (event) => {
      if (event.target.closest('#btn-weather-refresh')) hydrateHomeWeatherStage(tab, { force: true });
      else if (event.target.closest('#btn-weather-open-settings')) {
        const stTab = openSettingsTab('general');
        setTimeout(() => stTab?.slotEl?.querySelector('#weather-settings-group')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
      }
    });
    hydrateHomeWeatherStage(tab);
  }
}

/* ==================== APPLE macOS SYSTEM SETTINGS (13 SECTIONS) ==================== */

async function renderTabSettingsSurface(tab) {
  const st = state.userState;
  const appCfg = st.appearance;
  const motCfg = st.motion;
  const gxCfg = st.gx;
  const turboCfg = st.turbo || {};
  const prof = st.profile || { name: 'User', email: '', avatarColor: '#007AFF', syncEnabled: true };
  const afCfg = st.autofill || {};
  const perf = st.perf || {};
  const dlCfg = st.downloads || {};
  const wCfg = st.weather || (st.weather = { enabled: true, locationMode: 'approximate', unit: 'celsius', manualCity: '', manualLat: null, manualLon: null, cached: null });
  const secSnap = state.securitySnapshot || { settings: {} };
  const sec = state.settingsSection || 'profile';
  const curLang = getLanguage();
  const q = state.settingsSearch.trim().toLowerCase();

  const card = (attr, val, title, desc, active, extra = '') => `
    <button class="opt-card ${active ? 'active' : ''}" data-${attr}="${escapeHtml(val)}">
      ${extra}
      <strong>${escapeHtml(title)}</strong>
      <span>${escapeHtml(desc)}</span>
    </button>
  `;

  const appleSwitch = (idOrAttr, title, sub, checked, isSec = false) => `
    <div class="apple-row">
      <div class="apple-row-text">
        <span class="apple-row-title">${escapeHtml(title)}</span>
        ${sub ? `<span class="apple-row-sub">${escapeHtml(sub)}</span>` : ''}
      </div>
      <div class="apple-row-trailing">
        <label class="ui-switch"><input type="checkbox" ${isSec ? `data-set-sec="${idOrAttr}"` : `id="${idOrAttr}"`} ${checked ? 'checked' : ''} /><span class="ui-slider"></span></label>
      </div>
    </div>
  `;

  const metaForSec =
    sec === 'profile'
      ? { title: t('navProfile'), sub: '계정 프로필 · Google 서비스 · Chrome 데이터 통합 가져오기', icon: 'user', badge: prof.avatarColor || '#007AFF' }
      : (() => {
          const cat = SETTINGS_CATEGORIES.find((c) => c.id === sec) || SETTINGS_CATEGORIES[0];
          return { title: t(cat.labelKey), sub: 'Tau System Preferences', icon: cat.icon, badge: cat.badge };
        })();

  const initials = (prof.name || 'U').slice(0, 2).toUpperCase();

  let bodyHtml = '';
  if (sec === 'profile') {
    if (!state.chromeProfiles) state.chromeProfiles = await window.veynx.chromeImport.scanProfiles();
    const cProfs = state.chromeProfiles || [];
    bodyHtml = `
      <div class="apple-group-label">내 프로필 및 동기화</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-leading">
            <div class="apple-avatar lg" style="background:${escapeHtml(prof.avatarColor || '#007AFF')}">${escapeHtml(initials)}</div>
            <div class="apple-row-text">
              <span class="apple-row-title">${escapeHtml(prof.name || 'User')}</span>
              <span class="apple-row-sub">${escapeHtml(prof.email ? `${prof.email} · ${prof.syncEnabled ? 'Tau 로컬 동기화 활성' : '동기화 중지됨'}` : '로컬 프로파일 · Chrome 계정을 가져오거나 직접 설정하세요')}</span>
            </div>
          </div>
          <div class="apple-row-trailing">
            <button id="btn-prof-toggle-sync" class="apple-pill-btn">${prof.syncEnabled ? '사용 중지' : '동기화 사용'}</button>
          </div>
        </div>
        <button class="apple-row clickable" data-jump-sec="autofill">
          <div class="apple-row-text">
            <span class="apple-row-title">동기화 및 자동 완성 서비스</span>
            <span class="apple-row-sub">비밀번호, 패스키, 결제 카드, 주소, 신분증 관리</span>
          </div>
          <span class="apple-row-trailing" style="color:var(--text-muted)">${icon('chevronRight')}</span>
        </button>
        <button class="apple-row clickable" data-open-ext-tab="https://myaccount.google.com">
          <div class="apple-row-text"><span class="apple-row-title">Google 계정 관리</span></div>
          <span class="apple-row-trailing" style="color:var(--text-muted)">${icon('externalLink')}</span>
        </button>
      </div>

      <div class="apple-group-label">프로필 맞춤설정</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">프로필 이름</span>
          <input id="set-prof-name" class="text-input" style="max-width:260px" type="text" value="${escapeHtml(prof.name || 'User')}" />
        </div>
        <div class="apple-row">
          <span class="apple-row-title">이메일 주소</span>
          <input id="set-prof-email" class="text-input" style="max-width:260px" type="text" placeholder="example@gmail.com" value="${escapeHtml(prof.email || '')}" />
        </div>
        <div class="apple-row">
          <span class="apple-row-title">아바타 테마 색상</span>
          <div class="swatch-row">
            ${['#007AFF', '#34C759', '#AF52DE', '#FF9500', '#FF2D55', '#5856D6'].map((c) => `<button class="swatch-btn ${(prof.avatarColor || '#007AFF').toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-prof-color="${c}"></button>`).join('')}
          </div>
        </div>
      </div>

      <div class="apple-group-label">북마크 및 설정 가져오기 (Google Chrome 통합)</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">감지된 Chrome 프로필 선택</span>
            <span class="apple-row-sub">${cProfs.length ? `로컬 PC에서 ${cProfs.length}개의 Chrome 프로필을 찾았습니다.` : '로컬 Chrome 프로필이 감지되지 않았습니다.'}</span>
          </div>
          <select id="chrome-prof-select" class="select-input">
            ${cProfs.length ? cProfs.map((cp) => `<option value="${escapeHtml(cp.dirName)}">${escapeHtml(cp.name)}${cp.email ? ` (${escapeHtml(cp.email)})` : ''}</option>`).join('') : '<option value="Default">Default</option>'}
          </select>
        </div>
        ${appleSwitch('imp-bm', 'Chrome 북마크 가져오기', 'bookmark_bar 및 저장된 폴더', true)}
        ${appleSwitch('imp-hist', 'Chrome 최근 방문 기록 가져오기', '최근 방문 URL 최대 120개', true)}
        ${appleSwitch('imp-logins', 'Chrome 로그인 계정·사이트 메타 가져오기', '비밀번호 본문은 Chrome 비밀번호 CSV 불러오기 사용', true)}
        ${appleSwitch('imp-addr', 'Chrome 자동 완성 주소·연락처 가져오기', 'Web Data 저장 연락처', true)}
        <div class="apple-row col">
          <div class="home-links-row">
            <button id="btn-run-chrome-import" class="apple-pill-btn primary">Chrome에서 선택한 항목 가져오기</button>
            <button id="btn-prof-import-csv" class="apple-pill-btn">Chrome 비밀번호 CSV 불러오기</button>
            <button id="btn-prof-open-ext" class="apple-pill-btn">Chrome 확장프로그램 가져오기</button>
          </div>
          ${state.chromeImportResult ? `<div class="ext-status-banner">${escapeHtml(state.chromeImportResult)}</div>` : ''}
        </div>
      </div>
    `;
  } else if (sec === 'autofill') {
    if (!state.keychainOverview || state.keychainOverview.locked) state.keychainOverview = await window.veynx.keychain.getOverview();
    const ov = state.keychainOverview;
    const sub = state.autofillSubTab || 'passwords';
    const afQ = state.autofillSearch.trim().toLowerCase();

    let detailHtml = '';
    if (sub === 'passwords') {
      const items = (ov.passwords || []).filter(
        (p) => !afQ || (p.displayName || '').toLowerCase().includes(afQ) || (p.username || '').toLowerCase().includes(afQ) || (p.url || '').toLowerCase().includes(afQ)
      );
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <input id="kc-pw-search" class="text-input" type="text" placeholder="저장된 사이트 또는 아이디 검색..." value="${escapeHtml(state.autofillSearch)}" />
            <button id="btn-kc-import-csv" class="apple-pill-btn">CSV 불러오기</button>
            <button id="btn-kc-export-csv" class="apple-pill-btn">CSV 내보내기</button>
          </div>
          <div class="api-url-row">
            <input id="kc-add-url" class="text-input" type="text" placeholder="사이트 URL (예: https://github.com)" />
            <input id="kc-add-user" class="text-input" type="text" placeholder="아이디 / 이메일" />
            <input id="kc-add-pass" class="text-input" type="password" placeholder="비밀번호" />
            <button id="btn-kc-add-pw" class="apple-pill-btn primary">+ 저장</button>
          </div>
        </div>
        <div class="keychain-list">
          ${
            items.length
              ? items.slice(0, 60).map((p) => {
                  const revealed = state.revealedSecrets[p.id];
                  return `
                    <div class="keychain-item-row">
                      <div style="min-width:0;flex:1;">
                        <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.displayName)}</strong>
                        <span style="color:var(--text-secondary);font-size:11px;">${escapeHtml(p.username || '(아이디 없음)')} · ${p.hasPassword ? (revealed ? escapeHtml(revealed) : '••••••••••') : '<span class="status-badge warn" style="font-size:10px;padding:1px 5px;">비밀번호 미포함 · CSV 가져오기 필요</span>'} · ${escapeHtml(p.source)}</span>
                      </div>
                      <div style="display:flex;gap:5px;flex-shrink:0;">
                        ${p.hasPassword ? `<button class="chip-btn xs" data-kc-reveal="passwords:${escapeHtml(p.id)}">${icon('eye')}</button>` : ''}
                        <button class="chip-btn xs" data-kc-del="passwords:${escapeHtml(p.id)}">삭제</button>
                      </div>
                    </div>`;
                }).join('')
              : `<div class="keychain-item-row" style="color:var(--text-muted)">저장된 비밀번호가 없습니다. 위 폼이나 Chrome CSV에서 불러오세요.</div>`
          }
        </div>`;
    } else if (sub === 'cards') {
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <input id="kc-card-label" class="text-input" type="text" placeholder="카드 별칭 (예: 개발용 법인카드)" />
            <input id="kc-card-holder" class="text-input" type="text" placeholder="소유자명" />
            <input id="kc-card-num" class="text-input" type="text" placeholder="카드 번호 16자리" />
            <input id="kc-card-exp" class="text-input" style="max-width:90px" type="text" placeholder="MM/YY" />
            <select id="kc-card-kind" class="select-input compact"><option value="card">신용/체크</option><option value="loyalty">포인트 카드</option></select>
            <button id="btn-kc-add-card" class="apple-pill-btn primary">+ 추가</button>
          </div>
        </div>
        <div class="keychain-list">
          ${(ov.cards || []).length ? ov.cards.map((c) => {
            const revealed = state.revealedSecrets[c.id];
            return `
            <div class="keychain-item-row">
              <div><strong>${escapeHtml(c.label)} (${escapeHtml(c.brand)})</strong> · <span>${revealed ? escapeHtml(revealed) : `•••• ${escapeHtml(c.last4)}`}</span> <span style="color:var(--text-secondary)">${escapeHtml(c.expMonth)}/${escapeHtml(c.expYear)}</span></div>
              <div style="display:flex;gap:5px;">
                ${c.hasNumber ? `<button class="chip-btn xs" data-kc-reveal="cards:${escapeHtml(c.id)}">${icon('eye')}</button>` : ''}
                <button class="chip-btn xs" data-kc-del="cards:${escapeHtml(c.id)}">삭제</button>
              </div>
            </div>`;
          }).join('') : '<div class="keychain-item-row" style="color:var(--text-muted)">등록된 결제/포인트 카드가 없습니다.</div>'}
        </div>`;
    } else if (sub === 'addresses') {
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <input id="kc-addr-name" class="text-input" type="text" placeholder="성명" />
            <input id="kc-addr-email" class="text-input" type="text" placeholder="이메일" />
            <input id="kc-addr-phone" class="text-input" type="text" placeholder="전화번호" />
          </div>
          <div class="api-url-row">
            <input id="kc-addr-street" class="text-input" type="text" placeholder="도로명 주소" />
            <input id="kc-addr-zip" class="text-input" style="max-width:110px" type="text" placeholder="우편번호" />
            <button id="btn-kc-add-addr" class="apple-pill-btn primary">+ 주소 추가</button>
          </div>
        </div>
        <div class="keychain-list">
          ${(ov.addresses || []).length ? ov.addresses.map((a) => `
            <div class="keychain-item-row">
              <div><strong>${escapeHtml(a.fullName)}</strong><br/><span style="color:var(--text-secondary);font-size:11px;">${escapeHtml(a.street)} ${escapeHtml(a.postalCode)} · ${escapeHtml(a.phone)} · ${escapeHtml(a.email)}</span></div>
              <button class="chip-btn xs" data-kc-del="addresses:${escapeHtml(a.id)}">삭제</button>
            </div>`).join('') : '<div class="keychain-item-row" style="color:var(--text-muted)">저장된 연락처/주소가 없습니다.</div>'}
        </div>`;
    } else if (sub === 'identities') {
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <select id="kc-id-type" class="select-input compact"><option value="driver">운전면허증</option><option value="id">신분증</option><option value="passport">여권</option></select>
            <input id="kc-id-name" class="text-input" type="text" placeholder="성명" />
            <input id="kc-id-num" class="text-input" type="text" placeholder="문서 번호 (암호화 저장)" />
            <input id="kc-id-exp" class="text-input" style="max-width:120px" type="text" placeholder="만료일" />
            <button id="btn-kc-add-id" class="apple-pill-btn primary">+ 문서 저장</button>
          </div>
        </div>
        <div class="keychain-list">
          ${(ov.identities || []).length ? ov.identities.map((d) => {
            const revealed = state.revealedSecrets[d.id];
            return `
              <div class="keychain-item-row">
                <div><strong>${escapeHtml(d.docType.toUpperCase())} · ${escapeHtml(d.fullName)}</strong> · <span>${revealed ? escapeHtml(revealed) : escapeHtml(d.maskedNumber)}</span></div>
                <div style="display:flex;gap:5px;">
                  <button class="chip-btn xs" data-kc-reveal="identities:${escapeHtml(d.id)}">${icon('eye')}</button>
                  <button class="chip-btn xs" data-kc-del="identities:${escapeHtml(d.id)}">삭제</button>
                </div>
              </div>`;
          }).join('') : '<div class="keychain-item-row" style="color:var(--text-muted)">저장된 운전면허증/신분증/여권 정보가 없습니다.</div>'}
        </div>`;
    } else if (sub === 'passkeys') {
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <input id="kc-pk-rp" class="text-input" type="text" placeholder="도메인 (예: github.com)" />
            <input id="kc-pk-user" class="text-input" type="text" placeholder="계정 이름" />
            <button id="btn-kc-add-pk" class="apple-pill-btn primary">+ 패스키 기록</button>
          </div>
        </div>
        <div class="keychain-list">
          ${(ov.passkeys || []).length ? ov.passkeys.map((pk) => `
            <div class="keychain-item-row">
              <div><strong>${escapeHtml(pk.rpId)}</strong> · <span>${escapeHtml(pk.username)}</span> (${escapeHtml(pk.device)})</div>
              <button class="chip-btn xs" data-kc-del="passkeys:${escapeHtml(pk.id)}">삭제</button>
            </div>`).join('') : '<div class="keychain-item-row" style="color:var(--text-muted)">등록된 패스키 메타데이터가 없습니다.</div>'}
        </div>`;
    } else {
      detailHtml = `
        <div class="apple-row col">
          <div class="api-url-row">
            <select id="kc-tr-cat" class="select-input compact"><option value="travel">여행 정보</option><option value="vehicle">차량</option></select>
            <input id="kc-tr-title" class="text-input" type="text" placeholder="항목 (예: 대한항공 마일리지 / 차량번호)" />
            <input id="kc-tr-id" class="text-input" type="text" placeholder="번호 또는 식별값" />
            <button id="btn-kc-add-tr" class="apple-pill-btn primary">+ 저장</button>
          </div>
        </div>
        <div class="keychain-list">
          ${(ov.travel || []).length ? ov.travel.map((tr) => `
            <div class="keychain-item-row">
              <div><strong>[${escapeHtml(tr.category === 'vehicle' ? '차량' : '여행 정보')}] ${escapeHtml(tr.title)}</strong> · <span>${escapeHtml(tr.identifier)}</span></div>
              <button class="chip-btn xs" data-kc-del="travel:${escapeHtml(tr.id)}">삭제</button>
            </div>`).join('') : '<div class="keychain-item-row" style="color:var(--text-muted)">저장된 여행/차량 정보가 없습니다.</div>'}
        </div>`;
    }

    // Saved items stay hidden until the user verifies with the OS.
    if (ov.locked) {
      detailHtml = `
        <div class="kc-lock">
          <div class="kc-lock-icon">${icon('lock')}</div>
          <strong>키체인이 잠겨 있습니다</strong>
          ${window.veynx.app.isMac ? '' : '<span>저장된 비밀번호와 카드를 보려면 Windows Hello(PIN·지문·얼굴)로 본인 확인을 하세요. 확인 후 5분 동안 열려 있습니다.</span>'}
          <button class="apple-pill-btn primary" id="btn-kc-unlock">${icon('key')}<span>${window.veynx.app.isMac ? 'Touch ID' : 'Windows Hello로 잠금 해제'}</span></button>
          <span class="kc-lock-err" id="kc-lock-err"></span>
        </div>`;
    }
    bodyHtml = `
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-leading">
            <div class="apple-avatar" style="background:${escapeHtml(prof.avatarColor || '#007AFF')}">${escapeHtml(initials)}</div>
            <div class="apple-row-text">
              <span class="apple-row-title">${escapeHtml(prof.name || 'User')}</span>
              <span class="apple-row-sub">${escapeHtml(prof.email ? `${prof.email}에 동기화` : 'Tau DPAPI OS 하드웨어 암호화 키체인 활성')}</span>
            </div>
          </div>
          <span class="status-badge ok">${ov.encryptionAvailable ? 'DPAPI ENCRYPTED' : 'LOCAL VAULT'}</span>
        </div>
      </div>

      <div class="apple-group-label">자동 완성 및 비밀번호</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="keychain-sub-grid">
            <button class="keychain-mini-tile ${sub === 'passwords' ? 'active' : ''}" data-af-tab="passwords">${icon('key')}<span>비밀번호 (${ov.counts.passwords})</span></button>
            <button class="keychain-mini-tile ${sub === 'passkeys' ? 'active' : ''}" data-af-tab="passkeys">${icon('passkey')}<span>패스키 (${ov.counts.passkeys})</span></button>
            <button class="keychain-mini-tile ${sub === 'cards' ? 'active' : ''}" data-af-tab="cards">${icon('creditCard')}<span>결제 카드 (${ov.counts.cards})</span></button>
            <button class="keychain-mini-tile ${sub === 'addresses' ? 'active' : ''}" data-af-tab="addresses">${icon('mapPin')}<span>연락처 주소 (${ov.counts.addresses})</span></button>
            <button class="keychain-mini-tile ${sub === 'identities' ? 'active' : ''}" data-af-tab="identities">${icon('idCard')}<span>신원 확인 (${ov.counts.identities})</span></button>
            <button class="keychain-mini-tile ${sub === 'travel' ? 'active' : ''}" data-af-tab="travel">${icon('plane')}<span>여행 · 차량 (${ov.counts.travel})</span></button>
          </div>
        </div>
        ${detailHtml}
      </div>

      <div class="apple-group-label">자동 완성 설정</div>
      <div class="apple-group">
        ${appleSwitch('set-af-offer', '비밀번호 저장 제안', '웹사이트 로그인 시 키체인 저장 팝업을 표시합니다.', afCfg.offerSavePasswords !== false)}
        ${appleSwitch('set-af-fill', '자동 완성 허용', '옴니박스 열쇠 버튼으로 저장된 비밀번호, 결제 수단, 주소를 원클릭 입력합니다.', afCfg.autoFillForms !== false)}
        <div class="apple-row"><div class="apple-row-text"><span class="apple-row-title">보안탭(Vault)에서는 항상 차단</span><span class="apple-row-sub">Zero-Trace 보안탭에서는 비밀번호를 저장하거나 불러오지 않습니다. 끌 수 없습니다.</span></div><span class="status-badge ok">항상 켜짐</span></div>
      </div>

      <div class="apple-group-label">관련 Google 서비스</div>
      <div class="apple-group">
        <button class="apple-row clickable" data-open-ext-tab="https://passwords.google.com">
          <div class="apple-row-leading">${icon('key')}<span class="apple-row-title">Google 비밀번호 관리자 열기</span></div>
          <span style="color:var(--text-muted)">${icon('externalLink')}</span>
        </button>
        <button class="apple-row clickable" data-open-ext-tab="https://wallet.google.com">
          <div class="apple-row-leading">${icon('creditCard')}<span class="apple-row-title">Google 월렛 열기</span></div>
          <span style="color:var(--text-muted)">${icon('externalLink')}</span>
        </button>
        <button class="apple-row clickable" data-open-ext-tab="https://myaccount.google.com">
          <div class="apple-row-leading">${icon('user')}<span class="apple-row-title">Google 계정</span></div>
          <span style="color:var(--text-muted)">${icon('externalLink')}</span>
        </button>
      </div>
    `;
  } else if (sec === 'performance') {
    if (!state.cpuInfo) state.cpuInfo = await window.veynx.perf.getCpuInfo();
    const cpu = state.cpuInfo || { model: 'CPU', cores: 8, nominalTier: 'tier3' };
    const m = await window.veynx.gx.getMetrics();
    const nominalLabel = cpu.nominalTier === 'tier4' ? '등급 4: 울트라' : cpu.nominalTier === 'tier3' ? '등급 3: 하이엔드' : cpu.nominalTier === 'tier2' ? '등급 2: 표준' : '등급 1: 에코';

    bodyHtml = `
      <div class="apple-group-label">일반</div>
      <div class="apple-group">
        ${appleSwitch('set-perf-alert', '성능 문제 알림', '브라우저 RAM이 설정한 기준을 넘을 때 알림을 받습니다.', perf.perfAlertEnabled !== false)}
        <div class="apple-row">
          <label class="apple-row-title" for="set-perf-ram-threshold">RAM 알림 기준</label>
          <select class="select-input" id="set-perf-ram-threshold" ${perf.perfAlertEnabled === false ? 'disabled' : ''}>
            <option value="10000" ${perf.perfAlertRamMB !== 50000 ? 'selected' : ''}>10,000 MB</option>
            <option value="50000" ${perf.perfAlertRamMB === 50000 ? 'selected' : ''}>50,000 MB</option>
          </select>
        </div>
        ${appleSwitch('set-perf-ring', '비활성 탭 모양', '절전 중인 비활성 탭 아이콘 주위에 점선으로 된 원이 표시됩니다.', perf.inactiveTabDashedRing !== false)}
        ${appleSwitch('set-perf-hover', '탭에 마우스를 가져가면 나타나는 미리보기 카드 모양', '탭에 마우스를 가져가면 나타나는 미리보기 카드에 메모리 사용량과 이미지를 표시합니다.', perf.tabHoverCard !== false)}
        <div class="apple-row col">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div class="apple-row-text">
              <span class="apple-row-title">다음 사이트를 항상 활성 상태로 유지</span>
              <span class="apple-row-sub">추가한 사이트는 항상 활성 상태로 유지되며 이러한 사이트에서 메모리가 절전되지 않습니다.</span>
            </div>
            <div style="display:flex;gap:6px;">
              <input id="inp-always-active" class="text-input" style="max-width:190px" type="text" placeholder="예: localhost 또는 github.com" />
              <button id="btn-add-always-active" class="apple-pill-btn">추가</button>
            </div>
          </div>
          <div class="apple-chip-list">
            ${(perf.alwaysActiveSites || []).length
              ? perf.alwaysActiveSites.map((s) => `<span class="apple-site-chip"><span>${escapeHtml(s)}</span><button data-del-always="${escapeHtml(s)}">×</button></span>`).join('')
              : '<span style="font-size:11.5px;color:var(--text-muted)">추가된 사이트 없음</span>'}
          </div>
        </div>
      </div>

      <div class="apple-group-label">메모리</div>
      <div class="apple-group">
        ${appleSwitch('set-gx-memsaver', '메모리 절약', 'Tau가 비활성 탭에서 메모리를 확보합니다. 비활성 탭으로 돌아가면 탭이 자동으로 다시 활성화됩니다.', gxCfg.memorySaver !== false)}
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">자동 절전 유휴 시간</span>
            <span class="apple-row-sub">고정된 탭, 오디오 재생 탭, 활성 허용 사이트는 제외됩니다.</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <select id="set-auto-sleep-mins" class="select-input">
              <option value="0" ${!gxCfg.autoSleepMinutes ? 'selected' : ''}>끄기</option>
              <option value="5" ${gxCfg.autoSleepMinutes === 5 ? 'selected' : ''}>5분 후 절전</option>
              <option value="15" ${(gxCfg.autoSleepMinutes || 15) === 15 ? 'selected' : ''}>15분 후 절전</option>
              <option value="30" ${gxCfg.autoSleepMinutes === 30 ? 'selected' : ''}>30분 후 절전</option>
            </select>
            <button class="apple-pill-btn primary" id="btn-set-sleep-now">지금 절전</button>
          </div>
        </div>
      </div>

      <div class="apple-group-label">속도 · 미리 로드 & CPU</div>
      <div class="apple-group">
        ${appleSwitch('set-perf-preload', '페이지 미리 로드', 'Tau에서 DNS/TLS 사전 연결 및 페이지를 미리 로드하여 더 빠르게 탐색하고 검색합니다.', perf.preloadEnabled !== false)}
        <label class="apple-radio-row">
          <input type="radio" name="preload-mode" value="extended" ${perf.preloadMode === 'extended' ? 'checked' : ''} />
          <div class="apple-row-text">
            <span class="apple-row-title">확장된 미리 로드</span>
            <span class="apple-row-sub">더 많은 페이지가 미리 로드됩니다. 링크에 마우스를 올리면 사전 Prefetch를 수행합니다.</span>
          </div>
        </label>
        <label class="apple-radio-row">
          <input type="radio" name="preload-mode" value="standard" ${perf.preloadMode !== 'extended' ? 'checked' : ''} />
          <div class="apple-row-text">
            <span class="apple-row-title">표준 미리 로드</span>
            <span class="apple-row-sub">자주 방문한 페이지와 검색 엔진·북마크 연결을 사전 구축합니다.</span>
          </div>
        </label>
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">CPU 성능 등급 재정의</span>
            <span class="apple-row-sub">CPU: ${escapeHtml(cpu.model)} (코어 ${cpu.cores}개) · 명목상 성능 등급: ${escapeHtml(nominalLabel)}</span>
          </div>
          <select id="set-cpu-tier" class="select-input">
            <option value="auto" ${(perf.cpuTierOverride || 'auto') === 'auto' ? 'selected' : ''}>자동 (${escapeHtml(nominalLabel)})</option>
            <option value="tier1" ${perf.cpuTierOverride === 'tier1' ? 'selected' : ''}>등급 1: 에코 (2 코어)</option>
            <option value="tier2" ${perf.cpuTierOverride === 'tier2' ? 'selected' : ''}>등급 2: 표준 (4 코어)</option>
            <option value="tier3" ${perf.cpuTierOverride === 'tier3' ? 'selected' : ''}>등급 3: 하이엔드 (8 코어)</option>
            <option value="tier4" ${perf.cpuTierOverride === 'tier4' ? 'selected' : ''}>등급 4: 울트라 (16 코어)</option>
          </select>
        </div>
        ${appleSwitch('set-turbo-preconnect', 'Preconnect 엔진', 'Omnibox 입력 시 도메인 TLS 소켓을 선행 연결합니다.', turboCfg.preconnect !== false)}
        ${appleSwitch('set-turbo-omni', 'Omnibox 수식 계산기 · HEX 색상 변환 · !bang', '주소창에서 계산/변환 및 !gh, !mdn, !ai 단축어를 즉시 실행합니다.', turboCfg.omniSuggestions !== false)}
        ${state.lockdown ? '' : appleSwitch('set-remote-search', curLang === 'ko' ? 'Google 검색 제안' : 'Google search suggestions', curLang === 'ko' ? '입력 중인 검색어가 Google로 전송됩니다. 끄면 기기에 저장된 제안만 표시됩니다.' : 'Sends what you type to Google. Local suggestions remain available when off.', turboCfg.remoteSearchSuggestions !== false)}
      </div>

      <div class="apple-group-label">Resource Monitor</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="security-stats-grid" style="width:100%;">
            <div class="stat-box"><span class="stat-value tabular-nums">${m.ramMB} MB</span><span class="stat-label">브라우저 RAM (${m.processCount} 프로세스)</span></div>
            <div class="stat-box"><span class="stat-value tabular-nums">${m.cpuPercent}%</span><span class="stat-label">CPU 사용률 · 여유 ${m.freeRamGB} GB</span></div>
          </div>
        </div>
        ${appleSwitch('set-hang-guard', '멈춤 방지 (렉 유발 페이지 자동 중지)', '브라우저를 멈추게 하는 페이지(6초 이상 응답 없음), 화면 밖에서 CPU를 계속 점유하는 탭, 메모리를 3.5GB 넘게 쓰는 페이지를 자동으로 중지합니다.', state.userState?.performance?.hangGuard !== false)}
        ${appleSwitch('set-gx-energy', 'Battery Saver (30fps 프레임 제한)', '배터리 사용 시간을 위해 UI 프레임 레이트를 제한합니다.', gxCfg.energySaver)}
      </div>
    `;
  } else if (sec === 'downloads') {
    const dlList = await window.veynx.downloads.list();
    bodyHtml = `
      <div class="apple-group-label">다운로드</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">위치</span>
            <span id="set-dl-path-label" class="apple-row-sub">${escapeHtml(dlCfg.downloadPath || 'Downloads')}</span>
          </div>
          <button id="btn-choose-dl-folder" class="apple-pill-btn">변경</button>
        </div>
        ${appleSwitch('set-dl-ask', '다운로드 전에 각 파일의 저장 위치 확인', '파일을 저장하기 전에 매번 폴더 선택 창을 엽니다.', Boolean(dlCfg.askWhereToSave))}
        ${appleSwitch('set-dl-show-done', '완료 시 다운로드 표시', '파일 다운로드가 완료되면 상단/하단 다운로드 목록을 자동으로 표시합니다.', dlCfg.showOnComplete !== false)}
      </div>

      <div class="apple-group-label">최근 다운로드 기록</div>
      <div class="apple-group">
        ${dlList.length ? dlList.slice(0, 10).map((d) => `
          <div class="apple-row">
            <div class="apple-row-text">
              <span class="apple-row-title">${escapeHtml(d.filename)}</span>
              <span class="apple-row-sub">${escapeHtml(d.state)} · ${Math.round((d.receivedBytes || 0) / 1024)} KB</span>
            </div>
            ${d.savePath ? `<button class="apple-pill-btn" data-set-dl-open="${escapeHtml(d.savePath)}">폴더</button>` : ''}
          </div>`).join('') : '<div class="apple-row"><span class="apple-row-sub">최근 다운로드 내역이 없습니다.</span></div>'}
      </div>
    `;
  } else if (sec === 'general') {
    bodyHtml = `
      <div class="apple-group-label">시작 및 세션 복원</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-startup', 'home', 'Tau 시작', '대시보드 및 빠른 검색', st.startupAction === 'home')}
            ${card('set-startup', 'restore', '이전 세션 자동 복원', '열었던 탭 이어서 열기', st.startupAction === 'restore')}
            ${card('set-startup', 'url', '지정 홈페이지 열기', st.homeUrl || 'https://duckduckgo.com', st.startupAction === 'url')}
          </div>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">홈페이지 URL</span>
          <input id="set-home-url" class="text-input" style="max-width:340px" type="text" value="${escapeHtml(st.homeUrl || 'https://duckduckgo.com')}" />
        </div>
      </div>

      <div class="apple-group-label" id="weather-settings-group">Start 화면 날씨 및 위치 정확도</div>
      <div class="apple-group">
        ${appleSwitch('set-weather-enabled', 'Start 화면에 실시간 날씨 및 인사말 표시', curLang === 'ko' ? '날씨 제공업체가 위치 정보를 사용합니다. 대략적인 위치 모드는 IP 주소를 사용합니다.' : 'The weather provider uses location data. Approximate mode uses your IP address.', wCfg.enabled === true)}
        <div class="apple-row col">
          <div class="option-cards-grid" style="grid-template-columns:repeat(3, minmax(0, 1fr))">
            ${card('set-weather-mode', 'approximate', '대략적인 위치 (기본)', 'IP 기반 도시 단위 · 정밀 좌표 미사용', (wCfg.locationMode || 'approximate') === 'approximate')}
            ${card('set-weather-mode', 'precise', '정확한 위치', 'Windows 위치 서비스(Wi-Fi/GPS) 정밀 좌표', wCfg.locationMode === 'precise')}
            ${card('set-weather-mode', 'manual', '직접 지역 지정', wCfg.manualCity ? `고정됨: ${wCfg.manualCity}` : '도시·구 이름을 검색해 고정', wCfg.locationMode === 'manual')}
          </div>
        </div>
        <div class="apple-row col">
          <div style="display:flex;align-items:center;gap:8px;width:100%">
            <input id="inp-weather-city" class="text-input" style="flex:1" type="text" value="${escapeHtml(wCfg.manualCity || '')}" placeholder="도시 이름 검색 (예: Seoul, 강남구, Tokyo, New York)..." />
            <button id="btn-weather-city-search" class="apple-pill-btn primary">도시 검색</button>
          </div>
          <div id="weather-city-results" class="weather-city-results"></div>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">기온 단위</span>
          <div class="apple-segmented">
            <button class="apple-seg-btn ${(wCfg.unit || 'celsius') === 'celsius' ? 'active' : ''}" data-set-weather-unit="celsius">°C 섭씨</button>
            <button class="apple-seg-btn ${wCfg.unit === 'fahrenheit' ? 'active' : ''}" data-set-weather-unit="fahrenheit">°F 화씨</button>
          </div>
        </div>
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">현재 적용 위치</span>
            <span id="set-weather-status" class="apple-row-sub">${escapeHtml(wCfg.cached ? `${wCfg.cached.locationName} (${wCfg.cached.temp}°) · ${wCfg.cached.precisionFallback ? 'OS 위치 서비스 꺼짐으로 대략 위치 폴백' : wCfg.cached.modeUsed}` : 'Start 화면에서 자동 로드됩니다.')}</span>
          </div>
          <button id="btn-set-weather-refresh" class="apple-pill-btn">지금 새로고침</button>
        </div>
      </div>

      <div class="apple-group-label">일반 브라우저 동작</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">새 탭 열리는 위치</span>
          <select id="set-newtab-pos" class="select-input">
            <option value="end" ${st.newTabPosition === 'end' ? 'selected' : ''}>탭 목록 맨 끝</option>
            <option value="right" ${st.newTabPosition === 'right' ? 'selected' : ''}>현재 탭 바로 오른쪽</option>
          </select>
        </div>
        ${appleSwitch('set-dblclick-close', '탭 더블클릭으로 빠르게 닫기', '', st.doubleClickCloseTab)}
        ${appleSwitch('set-shred-exit', '브라우저 종료 시 모든 보안탭 및 임시 데이터 자동 파쇄', 'RAM 보안탭 세션을 완전히 초기화합니다.', st.shredVaultOnExit !== false)}
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">초기 설정 마법사 &amp; 기능 쇼케이스</span>
            <span class="apple-row-sub">인트로 애니메이션과 5단계 설정 또는 쇼케이스 탭 열기</span>
          </div>
          <div class="apple-row-trailing" style="display:flex;gap:6px">
            <button class="apple-pill-btn" id="btn-open-showcase-tab">쇼케이스 열기</button>
            <button class="apple-pill-btn primary" id="btn-replay-onboarding">인트로 · 마법사 다시 열기</button>
          </div>
        </div>
      </div>
    `;
  } else if (sec === 'appearance') {
    bodyHtml = `
      <div class="apple-group-label">${escapeHtml(t('secLayout'))}</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-layout', 'horizon', 'Horizon Capsule', '캡슐 옴니박스 + 플로팅 필', appCfg.layout === 'horizon', '<div class="wireframe wf-horizon"></div>')}
            ${card('set-layout', 'monolith', 'Monolith Studio', '버티컬 사이드바 몰입', appCfg.layout === 'monolith', '<div class="wireframe wf-monolith"></div>')}
            ${card('set-layout', 'nexus', 'Nexus Dock', '사이드 레일 + 아일랜드', appCfg.layout === 'nexus', '<div class="wireframe wf-nexus"></div>')}
            ${card('set-layout', 'vector', 'Vector Deck', '클래식 상단 + 북마크 바', appCfg.layout === 'vector', '<div class="wireframe wf-vector"></div>')}
          </div>
        </div>
      </div>

      <div class="apple-group-label">${escapeHtml(t('secTheme'))}</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-theme', 'aether-glass', 'Glass', '크라이오 다크 투명', appCfg.theme === 'aether-glass')}
            ${card('set-theme', 'lumen-frost', 'Lumen Frost', '고대비 펄 라이트', appCfg.theme === 'lumen-frost')}
            ${card('set-theme', 'crimson-pulse', 'Crimson Pulse', '네온 오버드라이브', appCfg.theme === 'crimson-pulse')}
            ${card('set-theme', 'void-carbon', 'Void Carbon', '퓨어 OLED 블랙', appCfg.theme === 'void-carbon')}
            ${card('set-theme', 'astral-violet', 'Astral Violet', '딥 코스모스 바이올렛', appCfg.theme === 'astral-violet')}
            ${card('set-theme', 'glacier-slate', 'Glacier Slate', '서브제로 슬레이트 스틸', appCfg.theme === 'glacier-slate')}
            ${card('set-theme', 'cobalt-eclipse', 'Cobalt Eclipse', '미드나잇 인디고', appCfg.theme === 'cobalt-eclipse')}
            ${card('set-theme', 'veridian-matrix', 'Veridian Matrix', '바이오 틸 에디터', appCfg.theme === 'veridian-matrix')}
            ${card('set-theme', 'amber-forge', 'Amber Forge', '티타늄 골드 다크', appCfg.theme === 'amber-forge')}
            ${card('set-theme', 'prism-aurora', 'Prism Aurora', '스펙트럼 듀얼 글래스', appCfg.theme === 'prism-aurora')}
          </div>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">강조 색상 · 배경 메쉬</span>
          <div class="swatch-row">
            ${ACCENT_SWATCHES.map((c) => `<button class="swatch-btn ${appCfg.accentColor?.toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-set-accent="${c}"></button>`).join('')}
            <input type="color" id="set-accent-picker" class="color-picker-chip" value="${escapeHtml(appCfg.accentColor || '#38BDF8')}" title="커스텀 강조 색상" />
            <button class="apple-pill-btn" data-set-wallpaper="${appCfg.wallpaper === 'aurora' ? 'minimal' : 'aurora'}">${appCfg.wallpaper === 'aurora' ? 'Aurora ON' : 'Minimal'}</button>
          </div>
        </div>
        <div class="apple-row col">
          <span class="apple-row-title" style="margin-bottom:6px">Tau 그라데이션 &amp; 투명도 스튜디오 (상단바 · 사이드바 실시간 반영)</span>
          <div id="set-color-studio-mount"></div>
        </div>
      </div>

      <div class="apple-group-label">${escapeHtml(t('secGlass'))}</div>
      <div class="apple-group">
        ${appleSwitch('set-glass-enabled', '글래스 투명 효과 활성화', 'Windows DWM 하드웨어 합성 글래스 적용', appCfg.glassEnabled)}
        ${appleSwitch('set-glass-topbar', '상단바 · 탭바만 따로 투명하게', '상단 주소창과 탭 바만 글래스 투명 처리 (웹페이지 화면은 선명하게 유지)', Boolean(appCfg.transparentTopbar))}
        ${appleSwitch('set-glass-sidebar', '좌측 사이드바 · 레일만 따로 투명하게', '좌측 아이콘 레일과 사이드바만 글래스 투명 처리', Boolean(appCfg.transparentSidebar))}
        <div class="apple-row">
          <span class="apple-row-title">상단 · 사이드바 개별 불투명도 (<span class="tabular-nums" id="val-chrome-glass-alpha">${Math.round((appCfg.chromeGlassAlpha ?? 0.45) * 100)}%</span>)</span>
          <input type="range" id="set-chrome-glass-alpha" min="15" max="85" value="${Math.round((appCfg.chromeGlassAlpha ?? 0.45) * 100)}" />
        </div>
        ${appleSwitch('set-high-contrast-glass', '투명 모드 고대비 윤곽선', '반투명 UI 가독성과 테두리 선명도 강화', appCfg.highContrastGlass !== false)}
        <div class="apple-row">
          <span class="apple-row-title">글래스 선명도 (<span class="tabular-nums" id="val-glass-alpha">${Math.round((appCfg.glassAlpha ?? 0.86) * 100)}%</span>)</span>
          <input type="range" id="set-glass-alpha" min="76" max="96" value="${Math.round((appCfg.glassAlpha ?? 0.86) * 100)}" />
        </div>
        <div class="apple-row">
          <span class="apple-row-title">창 전체 투명도 (<span class="tabular-nums" id="val-win-opacity">${Math.round((appCfg.windowOpacity ?? 1.0) * 100)}%</span>)</span>
          <input type="range" id="set-win-opacity" min="85" max="100" value="${Math.round((appCfg.windowOpacity ?? 1.0) * 100)}" />
        </div>
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-material', 'mica', 'Mica', '제로 렉 하드웨어 틴트', appCfg.backgroundMaterial === 'mica')}
            ${card('set-material', 'tabbed', 'Deep Mica Alt', '깊은 OS 레이어 블러', appCfg.backgroundMaterial === 'tabbed')}
            ${card('set-material', 'acrylic', 'Cryo Acrylic', '프로스트 투과 글래스', appCfg.backgroundMaterial === 'acrylic')}
            ${card('set-material', 'none', 'Solid Backing', '완전 불투명', appCfg.backgroundMaterial === 'none')}
          </div>
        </div>
      </div>

      <div class="apple-group-label">UI 밀도 · 크기 · 모서리 곡률</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">인터페이스 밀도</span>
          <div class="apple-segmented">
            <button class="apple-seg-btn ${appCfg.uiDensity === 'compact' ? 'active' : ''}" data-seg-density="compact">Compact</button>
            <button class="apple-seg-btn ${(appCfg.uiDensity || 'standard') === 'standard' ? 'active' : ''}" data-seg-density="standard">Standard</button>
            <button class="apple-seg-btn ${appCfg.uiDensity === 'spacious' ? 'active' : ''}" data-seg-density="spacious">Spacious</button>
          </div>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">UI 글꼴 배율</span>
          <select id="set-ui-scale" class="select-input">
            <option value="90" ${appCfg.uiScale === 90 ? 'selected' : ''}>90%</option>
            <option value="100" ${(appCfg.uiScale || 100) === 100 ? 'selected' : ''}>100% (기본)</option>
            <option value="108" ${appCfg.uiScale === 108 ? 'selected' : ''}>108%</option>
            <option value="115" ${appCfg.uiScale === 115 ? 'selected' : ''}>115%</option>
          </select>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">모서리 곡률</span>
          <select id="set-corner-radius" class="select-input">
            <option value="sharp" ${appCfg.cornerRadius === 'sharp' ? 'selected' : ''}>Sharp (각진형)</option>
            <option value="rounded" ${(appCfg.cornerRadius || 'rounded') === 'rounded' ? 'selected' : ''}>Rounded (Apple 스타일)</option>
            <option value="pill" ${appCfg.cornerRadius === 'pill' ? 'selected' : ''}>Pill (캡슐형)</option>
          </select>
        </div>
        ${appleSwitch('set-show-rail', '좌측 Speed Rail 표시', '', appCfg.showSpeedRail !== false)}
        ${appleSwitch('set-quick-tools', '상단바에 빠른 도구 표시', '글래스·다크모드·분할·탭 그리드·커튼·포커스 버튼. 꺼져 있어도 ⋮ 메뉴의 도구 더보기에서 쓸 수 있습니다.', appCfg.showQuickTools === true)}
        ${appleSwitch('set-bookmarks-bar', '상단 북마크 바 표시', '', appCfg.showBookmarksBar)}
      </div>
    `;
  } else if (sec === 'language') {
    bodyHtml = `
      <div class="apple-group-label">${escapeHtml(t('secLangUi'))}</div>
      <div class="apple-group">
        ${appleSwitch('set-lang-auto', '컴퓨터 시스템 언어 자동 감지 및 동기화', `OS 설정에 맞춰 UI 언어를 자동으로 전환합니다. (현재: ${st.languageMode !== 'manual' ? '자동 동기화' : '수동 고정'})`, st.languageMode !== 'manual')}
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${SUPPORTED_LANGUAGES.map((l) => card('set-lang', l.code, l.nativeName, `${l.englishName} · ${l.region}`, curLang === l.code)).join('')}
          </div>
        </div>
      </div>
      <div class="apple-group-label">${escapeHtml(t('secLangTrans'))}</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">AI 웹페이지 번역 대상 언어</span>
          <select id="set-trans-target" class="select-input">
            ${SUPPORTED_LANGUAGES.map((l) => `<option value="${l.targetName}" ${st.translateTarget === l.targetName ? 'selected' : ''}>${l.nativeName} (${l.targetName})</option>`).join('')}
          </select>
        </div>
        ${appleSwitch('set-preserve-code', '번역 시 <code> / <pre> 코드 블록 원문 유지', '', st.preserveCodeOnTranslate !== false)}
        ${appleSwitch('set-spellcheck', '다국어 입력 맞춤법 검사', '', st.spellcheck !== false)}
        ${appleSwitch('set-clock24', '24시간제 타임스탬프 표기', '', st.clock24h !== false)}
        <div class="apple-row"><span class="apple-row-title">HTTP Accept-Language 로케일</span><span class="status-badge ok">${escapeHtml(getLanguageMeta(curLang).region)} ACTIVE</span></div>
      </div>
    `;
  } else if (sec === 'motion') {
    bodyHtml = `
      <div class="apple-group-label">${escapeHtml(t('secMotionInt'))}</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-intensity', 'off', 'Off (0ms)', '즉시 전환', motCfg.intensity === 'off')}
            ${card('set-intensity', 'subtle', 'Subtle', '90ms 절제됨', motCfg.intensity === 'subtle')}
            ${card('set-intensity', 'balanced', 'Balanced', '240ms 표준', motCfg.intensity === 'balanced')}
            ${card('set-intensity', 'expressive', 'Expressive', '340ms 스프링', motCfg.intensity === 'expressive')}
          </div>
        </div>
      </div>
      <div class="apple-group-label">${escapeHtml(t('secMotionCurve'))}</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-style', 'kinetic-silk', 'Kinetic Silk', '부드러운 5차 감속', motCfg.style === 'kinetic-silk')}
            ${card('set-style', 'pulse-spring', 'Pulse Spring', '탄성 오버슈트', motCfg.style === 'pulse-spring')}
            ${card('set-style', 'tachyon-snap', 'Tachyon Snap', '초고속 스냅', motCfg.style === 'tachyon-snap')}
            ${card('set-style', 'velvet-drift', 'Velvet Drift', '시네마틱 전환', motCfg.style === 'velvet-drift')}
          </div>
        </div>
        ${appleSwitch('set-tab-anim', '새 탭 추가 애니메이션', '', motCfg.tabAnim !== false)}
        ${appleSwitch('set-drawer-anim', '사이드 드로어 슬라이드 애니메이션', '', motCfg.drawerAnim !== false)}
        ${appleSwitch('set-hover-scale', '버튼 클릭 스프링 피드백', '', motCfg.hoverScale !== false)}
        <div class="apple-row col">
          <div class="motion-demo-box">
            <div id="settings-motion-pill" class="motion-demo-pill">Tau Live Motion Testbed</div>
            <button id="btn-settings-motion-play" class="apple-pill-btn primary">${escapeHtml(t('secMotionTest'))}</button>
          </div>
        </div>
      </div>
    `;
  } else if (sec === 'tabs') {
    bodyHtml = `
      <div class="apple-group-label">워크스페이스 · 분할 화면 · 탭 설정</div>
      <div class="apple-group">
        ${appleSwitch('set-container-ws', '멀티 컨테이너 격리', '워크스페이스별 독립 쿠키/로그인', st.containerWorkspaces !== false)}
        ${appleSwitch('set-zen-glance', 'Link Preview 활성화', 'Alt+클릭으로 링크 즉시 미리보기', st.zenGlanceEnabled !== false)}
        ${appleSwitch('set-domain-colors', 'Tab Cluster 자동 도메인 색상 표시', '', st.showTabDomainColors !== false)}
        <div class="apple-row">
          <span class="apple-row-title">기본 웹페이지 확대 배율</span>
          <select id="set-default-zoom" class="select-input">
            ${[0.8, 0.9, 1.0, 1.1, 1.25, 1.5].map((z) => `<option value="${z}" ${(st.defaultZoom || 1) === z ? 'selected' : ''}>${Math.round(z * 100)}%</option>`).join('')}
          </select>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">기본 분할 뷰 모드</span>
          <select id="set-default-split" class="select-input">
            <option value="single" ${st.defaultSplit === 'single' ? 'selected' : ''}>Single (단일 뷰)</option>
            <option value="2col" ${st.defaultSplit === '2col' ? 'selected' : ''}>2-Column (좌우 분할)</option>
            <option value="4quad" ${st.defaultSplit === '4quad' ? 'selected' : ''}>4분할 (4-Quad)</option>
          </select>
        </div>
      </div>
    `;
  } else if (sec === 'permissions') {
    const perm = await window.veynx.permissions.list();
    const KIND_META = {
      camera: { label: '카메라', icon: 'camera' },
      microphone: { label: '마이크', icon: 'volume' },
      geolocation: { label: '위치', icon: 'mapPin' },
      notifications: { label: '알림', icon: 'activity' },
      'clipboard-read': { label: '클립보드 읽기', icon: 'copy' },
    };
    const siteRow = (origin, kind, value) => `
      <div class="apple-row perm-site">
        <div class="apple-row-leading">${faviconImg(origin)}<span class="apple-row-title" data-no-translate>${escapeHtml(origin)}</span></div>
        <div class="apple-row-trailing">
          <select class="select-input compact" data-perm-origin="${escapeHtml(origin)}" data-perm-kind="${kind}">
            <option value="allow" ${value === 'allow' ? 'selected' : ''}>허용</option>
            <option value="block" ${value === 'block' ? 'selected' : ''}>차단</option>
            <option value="">다시 묻기</option>
          </select>
        </div>
      </div>`;
    bodyHtml = `
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">처음 요청할 때 묻기</span>
            <span class="apple-row-sub">사이트가 카메라·마이크·위치 등을 처음 요청하면 허용할지 물어봅니다. 허용한 적이 없으면 아무것도 허용되지 않습니다. 보안탭은 항상 차단되고, https 사이트만 요청할 수 있습니다.</span>
          </div>
        </div>
      </div>
      ${perm.kinds.map((kind) => {
        const meta = KIND_META[kind] || { label: kind, icon: 'lock' };
        const entries = Object.entries(perm.sites || {}).filter(([, v]) => v && v[kind]);
        const allowed = entries.filter(([, v]) => v[kind] === 'allow');
        const blocked = entries.filter(([, v]) => v[kind] === 'block');
        const blockAll = perm.defaults?.[kind] === 'block';
        return `
          <div class="apple-group-label perm-kind-label">${icon(meta.icon)}<span>${escapeHtml(meta.label)}</span></div>
          <div class="apple-group">
            <div class="apple-row">
              <div class="apple-row-text">
                <span class="apple-row-title">모든 사이트 차단 (묻지 않음)</span>
                <span class="apple-row-sub">${blockAll ? '모든 사이트의 요청을 묻지 않고 차단합니다.' : '사이트가 처음 요청하면 허용할지 묻습니다.'}</span>
              </div>
              <div class="apple-row-trailing"><label class="ui-switch"><input type="checkbox" data-perm-default="${kind}" ${blockAll ? 'checked' : ''} /><span class="ui-slider"></span></label></div>
            </div>
            ${allowed.length ? `<div class="perm-subhead">허용됨</div>${allowed.map(([o]) => siteRow(o, kind, 'allow')).join('')}` : ''}
            ${blocked.length ? `<div class="perm-subhead">차단됨</div>${blocked.map(([o]) => siteRow(o, kind, 'block')).join('')}` : ''}
            ${!allowed.length && !blocked.length ? '<div class="apple-row"><span class="apple-row-sub">아직 이 권한을 요청한 사이트가 없습니다.</span></div>' : ''}
          </div>`;
      }).join('')}
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">모든 사이트 권한 초기화</span>
            <span class="apple-row-sub">저장된 허용·차단 결정을 모두 지웁니다. 다음 요청 때 다시 묻습니다.</span>
          </div>
          <button class="apple-pill-btn" id="btn-perm-reset">초기화</button>
        </div>
      </div>`;
  } else if (sec === 'security') {
    const s = secSnap.settings || {};
    if (!state.safetyReport) state.safetyReport = await window.veynx.security.runSafetyCheck();
    const rep = state.safetyReport;
    bodyHtml = `
      <div class="apple-group-label">${escapeHtml(t('secSafetyCheck'))} — ${escapeHtml(rep.grade)} (${rep.score}/100)</div>
      <div class="apple-group">
        ${rep.checks.map((c) => `<div class="apple-row"><span class="apple-row-title">${escapeHtml(c.label)}</span><span class="status-badge ${c.ok ? 'ok' : 'err'}">${c.ok ? 'OK' : 'WARN'}</span></div>`).join('')}
        <div class="apple-row">
          <span class="apple-row-title">원클릭 보안 최적화</span>
          <button class="apple-pill-btn primary" id="btn-safety-fix">${escapeHtml(t('secSafetyFix'))}</button>
        </div>
      </div>

      <div class="apple-group-label">Shields & 보안 DNS (DoH)</div>
      <div class="apple-group">
        ${appleSwitch('adTrackerBlock', '광고 및 트래커 방화벽', 'O(1) 도메인 해시 차단', s.adTrackerBlock, true)}
        ${appleSwitch('deAmpEnabled', 'AMP Unwrap 원본 URL 우회', '', s.deAmpEnabled, true)}
        ${appleSwitch('queryScrubbing', 'URL 추적 파라미터 제거 (UTM/fbclid)', '', s.queryScrubbing, true)}
        ${appleSwitch('httpsOnly', 'HTTPS-Only 자동 승격 (Localhost 제외)', '', s.httpsOnly, true)}
        ${appleSwitch('cookieBannerBlock', '쿠키 동의 배너 자동 숨김', '', s.cookieBannerBlock, true)}
        <div class="apple-row">
          <span class="apple-row-title">DNS over HTTPS (DoH) 제공자</span>
          <select id="set-doh-provider" class="select-input">
            <option value="cloudflare" ${st.dohProvider === 'cloudflare' ? 'selected' : ''}>Cloudflare (1.1.1.1)</option>
            <option value="google" ${st.dohProvider === 'google' ? 'selected' : ''}>Google (8.8.8.8)</option>
            <option value="quad9" ${st.dohProvider === 'quad9' ? 'selected' : ''}>Quad9 (보안 필터)</option>
            <option value="off" ${st.dohProvider === 'off' ? 'selected' : ''}>사용 안 함</option>
          </select>
        </div>
      </div>

      <div class="apple-group-label">데이터 및 방문 기록 정리</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">로컬 캐시 · 쿠키 · 방문 기록 삭제</span>
          <div class="home-links-row">
            <button class="apple-pill-btn" id="btn-clear-cache">캐시만 삭제</button>
            <button class="apple-pill-btn" id="btn-clear-history">방문 기록 삭제</button>
            <button class="apple-pill-btn danger" id="btn-clear-all-data">전체 삭제</button>
          </div>
        </div>
      </div>
    `;
  } else if (sec === 'vault') {
    const s = secSnap.settings || {};
    bodyHtml = `
      <div class="apple-group-label">무기록 보안탭 (Zero-Trace Vault) 정책</div>
      <div class="apple-group">
        ${appleSwitch('contentProtectionOnVault', '보안탭 OS 화면 캡처 차단', 'setContentProtection 활성화', s.contentProtectionOnVault, true)}
        ${appleSwitch('autoDarkModeDefault', '보안탭 강제 다크모드 자동 적용', '', s.autoDarkModeDefault, true)}
        ${appleSwitch('set-vault-noscript', '보안탭 기본 JavaScript 차단 (NoScript)', '', st.vaultDefaultNoScript)}
        ${appleSwitch('set-vault-clipboard', '보안탭 종료 시 시스템 클립보드 비우기', '', st.vaultClearClipboardOnClose)}
        <div class="apple-row">
          <span class="apple-row-title">유휴 시 자동 프라이버시 커튼 잠금</span>
          <select id="set-auto-curtain" class="select-input">
            <option value="0" ${!st.autoCurtainMinutes ? 'selected' : ''}>끄기</option>
            <option value="3" ${st.autoCurtainMinutes === 3 ? 'selected' : ''}>3분 후 잠금</option>
            <option value="5" ${st.autoCurtainMinutes === 5 ? 'selected' : ''}>5분 후 잠금</option>
            <option value="15" ${st.autoCurtainMinutes === 15 ? 'selected' : ''}>15분 후 잠금</option>
          </select>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">Vault 네트워크 프록시 / Tor</span>
          <select id="set-vault-proxy" class="select-input">
            <option value="direct" ${(secSnap.vaultProxyMode || 'direct') === 'direct' ? 'selected' : ''}>Direct (RAM 격리)</option>
            <option value="tor" ${secSnap.vaultProxyMode === 'tor' ? 'selected' : ''}>Tor 모드</option>
            <option value="tor-chain" ${secSnap.vaultProxyMode === 'tor-chain' ? 'selected' : ''}>Tor → 출구 프록시 체인</option>
          </select>
        </div>
        <div class="apple-row ${secSnap.vaultProxyMode === 'tor-chain' ? '' : 'hidden'}" id="set-vault-chain-row">
          <div class="apple-row-text"><span class="apple-row-title">Tor 2단 출구 프록시 주소</span><span class="apple-row-sub">Tor를 거친 뒤 마지막으로 나갈 프록시를 지정해 웹사이트에 Tor 출구 IP 대신 사용자 프록시 IP가 보이게 합니다.</span></div>
          <div class="apple-row-trailing">
            <input id="set-vault-chain-rules" class="text-input" type="text" value="${escapeHtml(st.vaultChainProxy || secSnap.vaultProxyRules || '')}" placeholder="socks5://user:pass@host:1080" style="width:230px;" />
            <button class="apple-pill-btn primary" id="btn-set-vault-chain-apply" type="button">적용</button>
          </div>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">긴급 프라이버시 제어</span>
          <div class="home-links-row">
            <button class="apple-pill-btn" id="btn-set-curtain">커튼 잠금 (Alt+L)</button>
            <button class="apple-pill-btn danger" id="btn-set-shred">모든 보안탭 즉시 파쇄</button>
          </div>
        </div>
      </div>
    `;
  } else if (sec === 'search_ai') {
    const aiCfg = state.aiConfig || (await window.veynx.ai.getConfig());
    bodyHtml = `
      <div class="apple-group-label">기본 검색 엔진</div>
      <div class="apple-group">
        <div class="apple-row col">
          <div class="option-cards-grid">
            ${card('set-search', 'duckduckgo', 'DuckDuckGo', '추적 차단 검색', st.searchEngine === 'duckduckgo')}
            ${card('set-search', 'google', 'Google', '개발 문서 정확도', st.searchEngine === 'google')}
            ${card('set-search', 'brave', 'Brave Search', '독립 인덱스', st.searchEngine === 'brave')}
            ${card('set-search', 'naver', 'Naver', '한국어 검색', st.searchEngine === 'naver')}
            ${card('set-search', 'bing', 'Bing', 'Microsoft 검색', st.searchEngine === 'bing')}
          </div>
        </div>
      </div>
      <div class="apple-group-label">Tau Vision AI 설정</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">AI 연결</span>
            <span class="apple-row-sub">${aiCfg.hasOwnKey ? `내 API 키 사용 중 (${escapeHtml(aiCfg.keyHint)}) · AES-256으로 암호화되어 저장됨` : 'Tau Cloud (무료) · 키가 앱에 저장되지 않습니다'}</span>
          </div>
          ${aiCfg.hasOwnKey ? '<button class="apple-pill-btn" id="btn-set-clear-ai-key">내 키 삭제</button>' : ''}
        </div>
        <div class="apple-row">
          <div class="apple-row-text">
            <span class="apple-row-title">내 Gemini API 키 (선택)</span>
            <span class="apple-row-sub">입력하면 Tau Cloud 대신 내 키로 직접 연결합니다. 저장된 키는 다시 표시되지 않습니다.</span>
          </div>
          <input id="set-ai-key" class="text-input" style="max-width:300px" type="password" autocomplete="off" spellcheck="false" placeholder="${aiCfg.hasOwnKey ? escapeHtml(aiCfg.keyHint) : 'AIza...'}" value="" />
        </div>
        <div class="apple-row">
          <span class="apple-row-title">기본 AI 모델</span>
          <select id="set-ai-model" class="select-input">
            ${(aiCfg.availableModels || []).map((m) => `<option value="${escapeHtml(m.id)}" ${aiCfg.model === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
          </select>
        </div>
        <div class="apple-row">
          <span class="apple-row-title">구성 적용</span>
          <button class="apple-pill-btn primary" id="btn-set-save-ai">AI 설정 저장</button>
        </div>
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="apple-group-label">개발자 · 백업 및 초기화</div>
      <div class="apple-group">
        <div class="apple-row">
          <span class="apple-row-title">확장프로그램 및 설정 백업</span>
          <div class="home-links-row">
            <button class="apple-pill-btn" id="btn-set-open-ext">확장프로그램 센터</button>
            <button class="apple-pill-btn primary" id="btn-export-settings">JSON 복사</button>
            <button class="apple-pill-btn danger" id="btn-reset-settings">기본값 복원</button>
          </div>
        </div>
        <div id="settings-export-wrap" class="apple-row col hidden">
          <pre id="settings-export-out" class="code-output sm"></pre>
        </div>
      </div>
      <div class="apple-group-label">주요 키보드 단축키</div>
      <div class="apple-group">
        <div class="apple-row"><span class="apple-row-title">새 표준 탭 / 새 보안탭 / 닫은 탭 복구</span><span class="status-badge">Ctrl+T · Ctrl+Shift+N · Ctrl+Shift+T</span></div>
        <div class="apple-row"><span class="apple-row-title">보안탭 즉시 파쇄 (Panic Shred)</span><span class="status-badge">Ctrl+Shift+X</span></div>
        <div class="apple-row"><span class="apple-row-title">Quad 분할 / 몰입 모드 / PureRead / 커튼</span><span class="status-badge">Ctrl+\\ · Alt+Z · Alt+R · Alt+L</span></div>
        <div class="apple-row"><span class="apple-row-title">Dev 워크벤치 / Vision AI / 명령 팔레트 / 설정</span><span class="status-badge">Ctrl+Shift+D · Ctrl+J · Ctrl+K · Ctrl+,</span></div>
      </div>
    `;
  }

  const visibleCats = SETTINGS_CATEGORIES.filter((c) => !q || t(c.labelKey).toLowerCase().includes(q) || c.keywords.includes(q));

  for (const extra of SETTINGS_EXTRAS[sec] || []) {
    const html = await extra.html();
    bodyHtml = extra.top ? html + bodyHtml : bodyHtml + html;
  }
  setUiHtml(tab.slotEl, `
    <div class="tab-home-surface">
      <div class="apple-settings-shell">
        <aside class="apple-sidebar">
          <div class="apple-search-pill">
            ${icon('search')}
            <input id="settings-search-input" type="text" placeholder="설정 검색..." value="${escapeHtml(state.settingsSearch)}" />
          </div>
          <button class="apple-profile-card ${sec === 'profile' ? 'active' : ''}" data-sec="profile">
            <div class="apple-avatar" style="background:${escapeHtml(prof.avatarColor || '#007AFF')}">${escapeHtml(initials)}</div>
            <div class="apple-profile-meta">
              <span class="apple-profile-name">${escapeHtml(prof.name || 'User')}</span>
              <span class="apple-profile-sub">${escapeHtml(prof.email || '프로필 · Chrome 연동')}</span>
            </div>
            <span style="opacity:0.6">${icon('chevronRight')}</span>
          </button>
          <nav class="apple-nav">
            ${visibleCats.map((c) => `
              <button class="apple-nav-btn ${sec === c.id ? 'active' : ''}" data-sec="${c.id}" title="${escapeHtml(t(c.labelKey))}">
                <span class="apple-nav-icon" style="background:${c.badge}">${icon(c.icon)}</span>
                <span>${escapeHtml(t(c.labelKey))}</span>
              </button>`).join('')}
          </nav>
        </aside>
        <div class="apple-content">
          <div class="apple-pane-header">
            <span class="apple-nav-icon lg" style="background:${escapeHtml(metaForSec.badge)}">${icon(metaForSec.icon)}</span>
            <div>
              <h1>${escapeHtml(metaForSec.title)}</h1>
              <p>${escapeHtml(metaForSec.sub)}</p>
            </div>
          </div>
          ${bodyHtml}
        </div>
      </div>
    </div>
  `);

  // Bind sidebar search & navigation without recreating input (preserves Korean/CJK IME composition)
  const sSearch = tab.slotEl.querySelector('#settings-search-input');
  sSearch?.addEventListener('input', (e) => {
    state.settingsSearch = e.target.value;
    const ql = state.settingsSearch.trim().toLowerCase();
    for (const navBtn of tab.slotEl.querySelectorAll('.apple-nav [data-sec]')) {
      const cid = navBtn.getAttribute('data-sec');
      const cat = SETTINGS_CATEGORIES.find((c) => c.id === cid);
      const vis = !ql || (cat && (t(cat.labelKey).toLowerCase().includes(ql) || cat.keywords.includes(ql)));
      navBtn.classList.toggle('hidden', !vis);
    }
  });
  sSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const firstVis = tab.slotEl.querySelector('.apple-nav [data-sec]:not(.hidden)');
      if (firstVis) {
        state.settingsSection = firstVis.getAttribute('data-sec');
        renderTabSettingsSurface(tab);
      }
    }
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-sec]')) {
    btn.addEventListener('click', () => {
      state.settingsSection = btn.getAttribute('data-sec');
      renderTabSettingsSurface(tab);
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-jump-sec]')) {
    btn.addEventListener('click', () => {
      state.settingsSection = btn.getAttribute('data-jump-sec');
      renderTabSettingsSurface(tab);
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-open-ext-tab]')) {
    btn.addEventListener('click', () => createTab({ url: btn.getAttribute('data-open-ext-tab') }));
  }

  // Bind Profile & Chrome Import
  tab.slotEl.querySelector('#btn-prof-toggle-sync')?.addEventListener('click', () => {
    st.profile.syncEnabled = !st.profile.syncEnabled;
    saveUserState();
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#set-prof-name')?.addEventListener('change', (e) => {
    st.profile.name = e.target.value.trim() || 'User';
    saveUserState();
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#set-prof-email')?.addEventListener('change', (e) => {
    st.profile.email = e.target.value.trim();
    saveUserState();
    renderTabSettingsSurface(tab);
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-prof-color]')) {
    btn.addEventListener('click', () => {
      st.profile.avatarColor = btn.getAttribute('data-prof-color');
      saveUserState();
      renderTabSettingsSurface(tab);
    });
  }
  tab.slotEl.querySelector('#btn-run-chrome-import')?.addEventListener('click', async () => {
    const profileDir = tab.slotEl.querySelector('#chrome-prof-select')?.value || 'Default';
    const res = await window.veynx.chromeImport.importProfile({
      profileDir,
      importBookmarks: Boolean(tab.slotEl.querySelector('#imp-bm')?.checked),
      importHistory: Boolean(tab.slotEl.querySelector('#imp-hist')?.checked),
      importLogins: Boolean(tab.slotEl.querySelector('#imp-logins')?.checked),
      importAutofill: Boolean(tab.slotEl.querySelector('#imp-addr')?.checked),
    });
    if (res.ok) {
      if (res.userState) state.userState = res.userState;
      state.keychainOverview = res.overview;
      state.chromeImportResult = res.counts.logins > 0
        ? `완료: 북마크 ${res.counts.bookmarks}개 · 기록 ${res.counts.history}개 · 계정 사이트 ${res.counts.logins}개(비밀번호는 Chrome CSV로 가져오기 필요) · 주소 ${res.counts.addresses}개 가져옴`
        : `완료: 북마크 ${res.counts.bookmarks}개 · 기록 ${res.counts.history}개 · 계정 사이트 ${res.counts.logins}개 · 주소 ${res.counts.addresses}개 가져옴`;
      renderBookmarksBar();
    } else {
      state.chromeImportResult = res.error || '가져오기 실패';
    }
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-prof-import-csv')?.addEventListener('click', async () => {
    const res = await window.veynx.keychain.importCsvDialog();
    if (!res.canceled && res.ok) {
      state.keychainOverview = res.overview;
      state.chromeImportResult = `Chrome CSV에서 ${res.imported}개의 비밀번호가 DPAPI 암호화로 저장되었습니다.`;
      renderTabSettingsSurface(tab);
    }
  });
  tab.slotEl.querySelector('#btn-prof-open-ext')?.addEventListener('click', () => openExtensionsModal());

  // Bind Autofill & Keychain
  for (const btn of tab.slotEl.querySelectorAll('[data-af-tab]')) {
    btn.addEventListener('click', () => {
      state.autofillSubTab = btn.getAttribute('data-af-tab');
      renderTabSettingsSurface(tab);
    });
  }
  tab.slotEl.querySelector('#kc-pw-search')?.addEventListener('input', (e) => {
    if (e.isComposing) return;
    state.autofillSearch = e.target.value;
    renderTabSettingsSurface(tab);
    const next = tab.slotEl.querySelector('#kc-pw-search');
    if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
  });
  tab.slotEl.querySelector('#btn-kc-import-csv')?.addEventListener('click', async () => {
    const res = await window.veynx.keychain.importCsvDialog();
    if (!res.canceled && res.ok) { state.keychainOverview = res.overview; renderTabSettingsSurface(tab); showToast(`CSV에서 ${res.imported}개 비밀번호를 가져왔습니다.`); }
  });
  tab.slotEl.querySelector('#btn-kc-export-csv')?.addEventListener('click', async () => {
    const res = await window.veynx.keychain.exportCsvDialog();
    if (res?.ok) showToast(`CSV 내보내기 완료 (${res.count || 0}개)`);
    else if (res?.authFailed) showToast(keychainAuthMessage(res.reason), true);
  });
  tab.slotEl.querySelector('#btn-kc-unlock')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const res = await window.veynx.keychain.unlock();
    btn.disabled = false;
    if (!res.ok) { const err = tab.slotEl.querySelector('#kc-lock-err'); if (err) err.textContent = keychainAuthMessage(res.reason); return; }
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
    // Hide the list again when the unlock window ends.
    clearTimeout(state.keychainRelockTimer);
    state.keychainRelockTimer = setTimeout(() => {
      state.keychainOverview = null;
      state.revealedSecrets = {};
      if (getActiveTab() === tab && getInternalRoute(tab.url) === 'settings') renderTabSettingsSurface(tab);
    }, 5 * 60 * 1000);
  });
  tab.slotEl.querySelector('#btn-kc-add-pw')?.addEventListener('click', async () => {
    const url = tab.slotEl.querySelector('#kc-add-url')?.value.trim();
    const username = tab.slotEl.querySelector('#kc-add-user')?.value.trim();
    const password = tab.slotEl.querySelector('#kc-add-pass')?.value || '';
    if (!url) { showToast('사이트 URL 또는 이름을 입력하세요.', true); return; }
    const res = await window.veynx.keychain.upsertPassword({ url, username, password, source: 'manual' });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
    showToast('DPAPI 키체인에 저장했습니다.');
  });
  tab.slotEl.querySelector('#kc-add-pass')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') tab.slotEl.querySelector('#btn-kc-add-pw')?.click();
  });
  tab.slotEl.querySelector('#btn-kc-add-card')?.addEventListener('click', async () => {
    const label = tab.slotEl.querySelector('#kc-card-label')?.value.trim();
    const holder = tab.slotEl.querySelector('#kc-card-holder')?.value.trim();
    const number = tab.slotEl.querySelector('#kc-card-num')?.value.trim();
    const exp = (tab.slotEl.querySelector('#kc-card-exp')?.value || '').split('/');
    const kind = tab.slotEl.querySelector('#kc-card-kind')?.value || 'card';
    if (!label && !number) return;
    const res = await window.veynx.keychain.addItem('cards', { label, holder, number, expMonth: exp[0] || '', expYear: exp[1] || '', kind });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-kc-add-addr')?.addEventListener('click', async () => {
    const fullName = tab.slotEl.querySelector('#kc-addr-name')?.value.trim();
    const email = tab.slotEl.querySelector('#kc-addr-email')?.value.trim();
    const phone = tab.slotEl.querySelector('#kc-addr-phone')?.value.trim();
    const street = tab.slotEl.querySelector('#kc-addr-street')?.value.trim();
    const postalCode = tab.slotEl.querySelector('#kc-addr-zip')?.value.trim();
    if (!fullName && !street) return;
    const res = await window.veynx.keychain.addItem('addresses', { fullName, email, phone, street, postalCode });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-kc-add-id')?.addEventListener('click', async () => {
    const docType = tab.slotEl.querySelector('#kc-id-type')?.value;
    const fullName = tab.slotEl.querySelector('#kc-id-name')?.value.trim();
    const docNumber = tab.slotEl.querySelector('#kc-id-num')?.value.trim();
    const expiry = tab.slotEl.querySelector('#kc-id-exp')?.value.trim();
    if (!fullName && !docNumber) return;
    const res = await window.veynx.keychain.addItem('identities', { docType, fullName, docNumber, expiry });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-kc-add-pk')?.addEventListener('click', async () => {
    const rpId = tab.slotEl.querySelector('#kc-pk-rp')?.value.trim();
    const username = tab.slotEl.querySelector('#kc-pk-user')?.value.trim();
    if (!rpId) return;
    const res = await window.veynx.keychain.addItem('passkeys', { rpId, username });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-kc-add-tr')?.addEventListener('click', async () => {
    const category = tab.slotEl.querySelector('#kc-tr-cat')?.value;
    const title = tab.slotEl.querySelector('#kc-tr-title')?.value.trim();
    const identifier = tab.slotEl.querySelector('#kc-tr-id')?.value.trim();
    if (!title) return;
    const res = await window.veynx.keychain.addItem('travel', { category, title, identifier });
    state.keychainOverview = res.overview;
    renderTabSettingsSurface(tab);
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-kc-reveal]')) {
    btn.addEventListener('click', async () => {
      const [collection, id] = btn.getAttribute('data-kc-reveal').split(':');
      if (state.revealedSecrets[id]) { delete state.revealedSecrets[id]; renderTabSettingsSurface(tab); return; }
      const res = await window.veynx.keychain.revealSecret({ collection, id });
      if (res.authFailed) { showToast(keychainAuthMessage(res.reason), true); return; }
      if (res.ok) {
        state.revealedSecrets[id] = res.value || '(비어 있음)';
        renderTabSettingsSurface(tab);
        setTimeout(() => {
          if (!state.revealedSecrets[id]) return;
          delete state.revealedSecrets[id];
          if (getActiveTab() === tab && getInternalRoute(tab.url) === 'settings') renderTabSettingsSurface(tab);
        }, 30000);
      }
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-kc-del]')) {
    btn.addEventListener('click', async () => {
      const [collection, id] = btn.getAttribute('data-kc-del').split(':');
      const res = await window.veynx.keychain.deleteItem(collection, id);
      state.keychainOverview = res.overview;
      renderTabSettingsSurface(tab);
    });
  }
  tab.slotEl.querySelector('#set-af-offer')?.addEventListener('change', (e) => { st.autofill.offerSavePasswords = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-af-fill')?.addEventListener('change', (e) => { st.autofill.autoFillForms = e.target.checked; saveUserState(); });

  // Bind Performance & Memory & Speed
  const perfThreshold = tab.slotEl.querySelector('#set-perf-ram-threshold');
  perfThreshold?.addEventListener('change', () => {
    perf.perfAlertRamMB = Number(perfThreshold.value);
    $('#perf-alert-banner').classList.add('hidden');
    saveUserState();
  });
  tab.slotEl.querySelector('#set-perf-alert')?.addEventListener('change', (e) => {
    perf.perfAlertEnabled = e.target.checked;
    if (perfThreshold) perfThreshold.disabled = !perf.perfAlertEnabled;
    if (!perf.perfAlertEnabled) $('#perf-alert-banner').classList.add('hidden');
    saveUserState();
  });
  tab.slotEl.querySelector('#set-perf-ring')?.addEventListener('change', (e) => { perf.inactiveTabDashedRing = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-perf-hover')?.addEventListener('change', (e) => { perf.tabHoverCard = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#btn-add-always-active')?.addEventListener('click', () => {
    const raw = (tab.slotEl.querySelector('#inp-always-active')?.value || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!raw) return;
    if (!perf.alwaysActiveSites) perf.alwaysActiveSites = [];
    if (!perf.alwaysActiveSites.includes(raw)) perf.alwaysActiveSites.push(raw);
    saveUserState();
    renderTabSettingsSurface(tab);
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-del-always]')) {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-del-always');
      perf.alwaysActiveSites = (perf.alwaysActiveSites || []).filter((x) => x !== target);
      saveUserState();
      renderTabSettingsSurface(tab);
    });
  }
  tab.slotEl.querySelector('#set-perf-preload')?.addEventListener('change', (e) => { perf.preloadEnabled = e.target.checked; saveUserState(); pushConfigToAllWebviews(); });
  for (const r of tab.slotEl.querySelectorAll('input[name="preload-mode"]')) {
    r.addEventListener('change', () => { perf.preloadMode = r.value; saveUserState(); pushConfigToAllWebviews(); });
  }
  tab.slotEl.querySelector('#set-cpu-tier')?.addEventListener('change', (e) => { perf.cpuTierOverride = e.target.value; saveUserState(); pushConfigToAllWebviews(); });
  tab.slotEl.querySelector('#set-auto-sleep-mins')?.addEventListener('change', (e) => { gxCfg.autoSleepMinutes = Number(e.target.value); saveUserState(); });
  tab.slotEl.querySelector('#set-gx-memsaver')?.addEventListener('change', (e) => { gxCfg.memorySaver = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-gx-energy')?.addEventListener('change', async (e) => { gxCfg.energySaver = e.target.checked; saveUserState(); await window.veynx.gx.setEnergySaver(e.target.checked); });
  tab.slotEl.querySelector('#btn-set-sleep-now')?.addEventListener('click', () => sleepInactiveTabs());
  tab.slotEl.querySelector('#set-turbo-preconnect')?.addEventListener('change', (e) => { st.turbo.preconnect = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-turbo-omni')?.addEventListener('change', (e) => { st.turbo.omniSuggestions = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-hang-guard')?.addEventListener('change', (e) => {
    state.userState.performance = { ...(state.userState.performance || {}), hangGuard: e.target.checked };
    saveUserState();
    window.veynx.hangGuard?.set(e.target.checked);
  });
  tab.slotEl.querySelector('#set-remote-search')?.addEventListener('change', (e) => {
    st.turbo.remoteSearchSuggestions = e.target.checked;
    if (!e.target.checked) clearTimeout(omniSuggestTimer);
    saveUserState(true);
  });

  // Bind Downloads
  tab.slotEl.querySelector('#btn-choose-dl-folder')?.addEventListener('click', async () => {
    const res = await window.veynx.downloads.chooseFolder();
    if (!res.canceled && res.path) {
      st.downloads.downloadPath = res.path;
      saveUserState(true);
      renderTabSettingsSurface(tab);
    }
  });
  tab.slotEl.querySelector('#set-dl-ask')?.addEventListener('change', (e) => { st.downloads.askWhereToSave = e.target.checked; saveUserState(true); });
  tab.slotEl.querySelector('#set-dl-show-done')?.addEventListener('change', (e) => { st.downloads.showOnComplete = e.target.checked; saveUserState(true); });
  for (const btn of tab.slotEl.querySelectorAll('[data-set-dl-open]')) {
    btn.addEventListener('click', () => window.veynx.downloads.showInFolder(btn.getAttribute('data-set-dl-open')));
  }

  // Bind General
  for (const btn of tab.slotEl.querySelectorAll('[data-set-startup]')) {
    btn.addEventListener('click', () => { st.startupAction = btn.getAttribute('data-set-startup'); saveUserState(); renderTabSettingsSurface(tab); });
  }
  tab.slotEl.querySelector('#set-home-url')?.addEventListener('change', (e) => { st.homeUrl = e.target.value.trim(); saveUserState(); });
  tab.slotEl.querySelector('#set-newtab-pos')?.addEventListener('change', (e) => { st.newTabPosition = e.target.value; saveUserState(); });
  tab.slotEl.querySelector('#set-dblclick-close')?.addEventListener('change', (e) => { st.doubleClickCloseTab = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-shred-exit')?.addEventListener('change', (e) => { st.shredVaultOnExit = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#btn-open-showcase-tab')?.addEventListener('click', () => openShowcaseTab());
  tab.slotEl.querySelector('#btn-replay-onboarding')?.addEventListener('click', () => openOnboardingWizard(0, { showIntro: true }));

  // Bind Weather & Location Accuracy in General Settings
  const refreshAllHomeWeather = async (force = true) => {
    const res = await window.veynx.weather?.getForecast?.({ force });
    if (res?.ok && res.data) {
      wCfg.cached = res.data;
      saveUserState(true);
      const statusEl = tab.slotEl.querySelector('#set-weather-status');
      if (statusEl) {
        statusEl.textContent = `${res.data.locationName} (${res.data.temp}°) · ${res.data.precisionFallback ? 'OS 위치 서비스 꺼짐으로 대략 위치 폴백' : res.data.modeUsed}`;
      }
    }
    for (const hTab of state.tabs) {
      if (!hTab.isVault && ['home'].includes(getInternalRoute(hTab.url))) renderTabHomeSurface(hTab);
    }
  };
  tab.slotEl.querySelector('#set-weather-enabled')?.addEventListener('change', (e) => {
    wCfg.enabled = e.target.checked;
    saveUserState(true);
    for (const hTab of state.tabs) {
      if (!hTab.isVault && getInternalRoute(hTab.url) === 'home') renderTabHomeSurface(hTab);
    }
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-set-weather-mode]')) {
    btn.addEventListener('click', async () => {
      const mode = btn.getAttribute('data-set-weather-mode');
      wCfg.locationMode = mode;
      wCfg.cached = null;
      saveUserState(true);
      await renderTabSettingsSurface(tab);
      await refreshAllHomeWeather(true);
      showToast(mode === 'precise' ? '정확한 위치 기반 날씨로 전환했습니다.' : mode === 'manual' ? '직접 지역 지정 모드로 전환했습니다.' : '대략적인 위치 기반 날씨로 전환했습니다.');
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-set-weather-unit]')) {
    btn.addEventListener('click', async () => {
      wCfg.unit = btn.getAttribute('data-set-weather-unit');
      wCfg.cached = null;
      saveUserState(true);
      await renderTabSettingsSurface(tab);
      await refreshAllHomeWeather(true);
    });
  }
  const runCitySearch = async () => {
    const qCity = tab.slotEl.querySelector('#inp-weather-city')?.value.trim();
    if (!qCity) return;
    const out = tab.slotEl.querySelector('#weather-city-results');
    if (out) setUiHtml(out, `<span style="font-size:11.5px;color:var(--text-muted)">검색 중...</span>`);
    const res = await window.veynx.weather?.searchCity?.(qCity, curLang);
    if (!out) return;
    if (!res?.ok || !res.results?.length) {
      setUiHtml(out, `<span style="font-size:11.5px;color:var(--text-muted)">일치하는 도시를 찾지 못했습니다.</span>`);
      return;
    }
    setUiHtml(out, res.results
      .map((r, i) => `<button type="button" class="chip-btn xs" data-pick-city="${i}">${escapeHtml([r.name, r.admin1, r.country].filter(Boolean).join(', '))}</button>`)
      .join(''));
    for (const cb of out.querySelectorAll('[data-pick-city]')) {
      cb.addEventListener('click', async () => {
        const picked = res.results[Number(cb.dataset.pickCity)];
        if (!picked) return;
        wCfg.locationMode = 'manual';
        wCfg.manualCity = [picked.name, picked.admin1 || picked.country].filter(Boolean).join(', ');
        wCfg.manualLat = picked.lat;
        wCfg.manualLon = picked.lon;
        wCfg.cached = null;
        saveUserState(true);
        await renderTabSettingsSurface(tab);
        await refreshAllHomeWeather(true);
        showToast(`날씨 지역을 "${wCfg.manualCity}"(으)로 고정했습니다.`);
      });
    }
  };
  tab.slotEl.querySelector('#btn-weather-city-search')?.addEventListener('click', runCitySearch);
  tab.slotEl.querySelector('#inp-weather-city')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runCitySearch(); } });
  tab.slotEl.querySelector('#btn-set-weather-refresh')?.addEventListener('click', async () => {
    if (!wCfg.enabled) {
      showToast(curLang === 'ko' ? 'Start 화면의 날씨를 먼저 켜주세요.' : 'Turn on Start page weather first.');
      return;
    }
    await refreshAllHomeWeather(true);
    showToast('날씨 정보를 새로고침했습니다.');
  });

  // Bind Appearance
  for (const btn of tab.slotEl.querySelectorAll('[data-set-layout]')) {
    btn.addEventListener('click', () => { appCfg.layout = btn.getAttribute('data-set-layout'); saveUserState(); applyAppearanceAndMotion(); scheduleRenderTabLists(); renderTabSettingsSurface(tab); });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-set-theme]')) {
    btn.addEventListener('click', () => {
      appCfg.theme = btn.getAttribute('data-set-theme');
      if (['aether-glass', 'lumen-frost', 'prism-aurora'].includes(appCfg.theme)) appCfg.glassEnabled = true;
      saveUserState();
      applyAppearanceAndMotion();
      renderTabSettingsSurface(tab);
    });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-set-accent]')) {
    btn.addEventListener('click', () => { appCfg.accentColor = btn.getAttribute('data-set-accent'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  }
  tab.slotEl.querySelector('#set-accent-picker')?.addEventListener('input', (e) => { appCfg.accentColor = e.target.value; saveUserState(); applyAppearanceAndMotion(); });
  mountColorGradientStudio(tab.slotEl.querySelector('#set-color-studio-mount'));
  tab.slotEl.querySelector('[data-set-wallpaper]')?.addEventListener('click', (e) => { appCfg.wallpaper = e.currentTarget.getAttribute('data-set-wallpaper'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  for (const btn of tab.slotEl.querySelectorAll('[data-set-material]')) {
    btn.addEventListener('click', () => { appCfg.backgroundMaterial = btn.getAttribute('data-set-material'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-seg-density]')) {
    btn.addEventListener('click', () => { appCfg.uiDensity = btn.getAttribute('data-seg-density'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  }
  tab.slotEl.querySelector('#set-glass-enabled')?.addEventListener('change', (e) => { appCfg.glassEnabled = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-glass-topbar')?.addEventListener('change', (e) => { appCfg.transparentTopbar = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-glass-sidebar')?.addEventListener('change', (e) => { appCfg.transparentSidebar = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-chrome-glass-alpha')?.addEventListener('input', (e) => {
    appCfg.chromeGlassAlpha = Number(e.target.value) / 100;
    tab.slotEl.querySelector('#val-chrome-glass-alpha').textContent = `${e.target.value}%`;
    applyAppearanceAndMotion();
    saveUserState();
  });
  tab.slotEl.querySelector('#set-high-contrast-glass')?.addEventListener('change', (e) => { appCfg.highContrastGlass = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-bookmarks-bar')?.addEventListener('change', (e) => { appCfg.showBookmarksBar = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-show-rail')?.addEventListener('change', (e) => { appCfg.showSpeedRail = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-quick-tools')?.addEventListener('change', (e) => { appCfg.showQuickTools = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-ui-scale')?.addEventListener('change', (e) => { appCfg.uiScale = Number(e.target.value); saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-corner-radius')?.addEventListener('change', (e) => { appCfg.cornerRadius = e.target.value; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-glass-alpha')?.addEventListener('input', (e) => {
    appCfg.glassAlpha = Number(e.target.value) / 100;
    tab.slotEl.querySelector('#val-glass-alpha').textContent = `${e.target.value}%`;
    applyAppearanceAndMotion();
    saveUserState();
  });
  tab.slotEl.querySelector('#set-win-opacity')?.addEventListener('input', (e) => {
    appCfg.windowOpacity = Number(e.target.value) / 100;
    tab.slotEl.querySelector('#val-win-opacity').textContent = `${e.target.value}%`;
    applyAppearanceAndMotion();
    saveUserState();
  });

  // Bind Language
  tab.slotEl.querySelector('#set-lang-auto')?.addEventListener('change', async (e) => {
    if (e.target.checked) {
      const sys = await window.veynx.i18n.getSystemLocale();
      applyLanguage(sys?.detected || 'ko', true, 'auto');
      showToast(`시스템 언어(${sys?.rawLocale || sys?.detected})에 자동 동기화됨`);
    } else {
      st.languageMode = 'manual';
      saveUserState();
      renderTabSettingsSurface(tab);
    }
  });
  for (const btn of tab.slotEl.querySelectorAll('[data-set-lang]')) {
    btn.addEventListener('click', () => applyLanguage(btn.getAttribute('data-set-lang'), true, 'manual'));
  }
  tab.slotEl.querySelector('#set-trans-target')?.addEventListener('change', (e) => { st.translateTarget = e.target.value; saveUserState(); });
  tab.slotEl.querySelector('#set-preserve-code')?.addEventListener('change', (e) => { st.preserveCodeOnTranslate = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-spellcheck')?.addEventListener('change', (e) => { st.spellcheck = e.target.checked; saveUserState(); applyLanguage(getLanguage(), false); });
  tab.slotEl.querySelector('#set-clock24')?.addEventListener('change', (e) => { st.clock24h = e.target.checked; saveUserState(); });

  // Bind Motion
  for (const btn of tab.slotEl.querySelectorAll('[data-set-intensity]')) {
    btn.addEventListener('click', () => { motCfg.intensity = btn.getAttribute('data-set-intensity'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  }
  for (const btn of tab.slotEl.querySelectorAll('[data-set-style]')) {
    btn.addEventListener('click', () => { motCfg.style = btn.getAttribute('data-set-style'); saveUserState(); applyAppearanceAndMotion(); renderTabSettingsSurface(tab); });
  }
  tab.slotEl.querySelector('#set-tab-anim')?.addEventListener('change', (e) => { motCfg.tabAnim = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-drawer-anim')?.addEventListener('change', (e) => { motCfg.drawerAnim = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#set-hover-scale')?.addEventListener('change', (e) => { motCfg.hoverScale = e.target.checked; saveUserState(); applyAppearanceAndMotion(); });
  tab.slotEl.querySelector('#btn-settings-motion-play')?.addEventListener('click', () => {
    const pill = tab.slotEl.querySelector('#settings-motion-pill');
    if (pill) { pill.classList.remove('playing'); void pill.offsetWidth; pill.classList.add('playing'); }
  });

  // Bind Tabs
  tab.slotEl.querySelector('#set-container-ws')?.addEventListener('change', (e) => { st.containerWorkspaces = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-zen-glance')?.addEventListener('change', (e) => { st.zenGlanceEnabled = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-domain-colors')?.addEventListener('change', (e) => { st.showTabDomainColors = e.target.checked; saveUserState(); scheduleRenderTabLists(); });
  tab.slotEl.querySelector('#set-default-zoom')?.addEventListener('change', (e) => { st.defaultZoom = Number(e.target.value); saveUserState(); });
  tab.slotEl.querySelector('#set-default-split')?.addEventListener('change', (e) => { st.defaultSplit = e.target.value; saveUserState(); setSplitMode(e.target.value); });

  // Bind Security & Vault
  for (const cb of tab.slotEl.querySelectorAll('[data-set-sec]')) {
    cb.addEventListener('change', async () => renderSecuritySnapshot(await window.veynx.security.updateSettings({ [cb.getAttribute('data-set-sec')]: cb.checked })));
  }
  tab.slotEl.querySelector('#btn-safety-fix')?.addEventListener('click', async () => {
    renderSecuritySnapshot(await window.veynx.security.fixSafetyIssues());
    state.safetyReport = await window.veynx.security.runSafetyCheck();
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#set-doh-provider')?.addEventListener('change', async (e) => {
    st.dohProvider = e.target.value;
    saveUserState();
    await window.veynx.security.setDoh(st.dohProvider);
  });
  tab.slotEl.querySelector('#btn-clear-cache')?.addEventListener('click', () => window.veynx.storage.clearBrowsingData({ cache: true }));
  tab.slotEl.querySelector('#btn-clear-history')?.addEventListener('click', () => { st.history = []; window.veynx.storage.clearBrowsingData({ history: true }); });
  tab.slotEl.querySelector('#btn-clear-all-data')?.addEventListener('click', () => { st.history = []; window.veynx.storage.clearBrowsingData({ cache: true, cookies: true, history: true }); });

  tab.slotEl.querySelector('#set-vault-noscript')?.addEventListener('change', (e) => { st.vaultDefaultNoScript = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-vault-clipboard')?.addEventListener('change', (e) => { st.vaultClearClipboardOnClose = e.target.checked; saveUserState(); });
  tab.slotEl.querySelector('#set-auto-curtain')?.addEventListener('change', (e) => { st.autoCurtainMinutes = Number(e.target.value); saveUserState(); resetIdleTimer(); });
  tab.slotEl.querySelector('#set-vault-proxy')?.addEventListener('change', async (e) => {
    const mode = e.target.value;
    const row = tab.slotEl.querySelector('#set-vault-chain-row');
    if (row) row.classList.toggle('hidden', mode !== 'tor-chain');
    if (mode === 'tor-chain') {
      const rules = (tab.slotEl.querySelector('#set-vault-chain-rules')?.value || st.vaultChainProxy || '').trim();
      if (!rules) { tab.slotEl.querySelector('#set-vault-chain-rules')?.focus(); return; }
      await changeVaultProxy('tor-chain', rules);
    } else {
      await changeVaultProxy(mode);
    }
  });
  tab.slotEl.querySelector('#btn-set-vault-chain-apply')?.addEventListener('click', async () => {
    const rules = (tab.slotEl.querySelector('#set-vault-chain-rules')?.value || '').trim();
    st.vaultChainProxy = rules;
    saveUserState();
    await changeVaultProxy('tor-chain', rules);
  });
  tab.slotEl.querySelector('#btn-set-curtain')?.addEventListener('click', () => togglePrivacyCurtain(true));
  tab.slotEl.querySelector('#btn-set-shred')?.addEventListener('click', () => panicShred());

  for (const extra of SETTINGS_EXTRAS[state.settingsSection] || []) extra.bind?.(tab);

  // Bind site permissions
  for (const sel of tab.slotEl.querySelectorAll('[data-perm-origin]')) {
    sel.addEventListener('change', async () => {
      await window.veynx.permissions.set(sel.dataset.permOrigin, sel.dataset.permKind, sel.value || null);
      renderTabSettingsSurface(tab);
    });
  }
  for (const sw of tab.slotEl.querySelectorAll('[data-perm-default]')) {
    sw.addEventListener('change', async () => {
      await window.veynx.permissions.setDefault(sw.dataset.permDefault, sw.checked ? 'block' : 'ask');
      renderTabSettingsSurface(tab);
    });
  }
  tab.slotEl.querySelector('#btn-perm-reset')?.addEventListener('click', async () => {
    await window.veynx.permissions.resetAll();
    showToast('모든 사이트 권한을 초기화했습니다.');
    renderTabSettingsSurface(tab);
  });

  // Bind Search & AI
  for (const btn of tab.slotEl.querySelectorAll('[data-set-search]')) {
    btn.addEventListener('click', () => { st.searchEngine = btn.getAttribute('data-set-search'); saveUserState(); renderTabSettingsSurface(tab); });
  }
  tab.slotEl.querySelector('#btn-set-save-ai')?.addEventListener('click', async () => {
    const keyInput = tab.slotEl.querySelector('#set-ai-key');
    const next = await window.veynx.ai.updateConfig({
      apiKey: keyInput.value,
      model: tab.slotEl.querySelector('#set-ai-model').value,
    });
    keyInput.value = '';
    if (next.error) { showToast('API 키 형식이 올바르지 않습니다.', true); return; }
    state.aiConfig = next;
    $('#ai-model-select').value = next.model;
    showToast('Vision AI 설정을 저장했습니다.');
    renderTabSettingsSurface(tab);
  });
  tab.slotEl.querySelector('#btn-set-clear-ai-key')?.addEventListener('click', async () => {
    state.aiConfig = await window.veynx.ai.updateConfig({ clearKey: true });
    showToast('내 API 키를 삭제했습니다. Tau Cloud로 연결합니다.');
    renderTabSettingsSurface(tab);
  });

  // Bind Dev & Backup
  tab.slotEl.querySelector('#btn-set-open-ext')?.addEventListener('click', () => openExtensionsModal());
  tab.slotEl.querySelector('#btn-export-settings')?.addEventListener('click', async () => {
    const json = JSON.stringify(state.userState, null, 2);
    await navigator.clipboard?.writeText(json).catch(() => {});
    const out = tab.slotEl.querySelector('#settings-export-out');
    out.textContent = json;
    tab.slotEl.querySelector('#settings-export-wrap')?.classList.remove('hidden');
    showToast('설정 JSON을 클립보드에 복사했습니다.');
  });
  let resetArmedUntil = 0;
  tab.slotEl.querySelector('#btn-reset-settings')?.addEventListener('click', async (e) => {
    if (Date.now() > resetArmedUntil) {
      resetArmedUntil = Date.now() + 4500;
      e.currentTarget.textContent = '한 번 더 클릭하여 초기화';
      showToast('모든 설정을 기본값으로 되돌리려면 4초 내에 다시 클릭하세요.', true);
      return;
    }
    state.userState = await window.veynx.storage.resetState();
    applyLanguage(state.userState.language, false, state.userState.languageMode || 'auto');
    applyAppearanceAndMotion();
    renderTabSettingsSurface(tab);
    showToast('설정이 기본값으로 초기화되었습니다.');
  });
}

/* ==================== PAGE BOOSTS, KEYCHAIN SAVE/FILL & WEBVIEW ==================== */

function pushConfigToWebview(tab) {
  if (!tab?.webviewEl || tab.isVault) return;
  const perf = state.userState?.perf || {};
  const cpuCores = CPU_TIER_CORES[perf.cpuTierOverride || 'auto'] || 0;
  const extendedPreload = Boolean(perf.preloadEnabled !== false && perf.preloadMode === 'extended');
  try {
    tab.webviewEl.send('veynx-wv:config', { cpuCores, extendedPreload });
  } catch {}
}

function pushConfigToAllWebviews() {
  for (const tab of state.tabs) pushConfigToWebview(tab);
}

// accounts.google.com and gemini.google.com share a sign-in, so compare by registrable domain.
function siteKey(origin) {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    const parts = host.split('.');
    return parts.slice(/\.(co|com|net|org|ac|go|or|ne)\.[a-z]{2}$/.test(host) ? -3 : -2).join('.');
  } catch {
    return '';
  }
}

/* ==================== SAVED-LOGIN SUGGESTIONS ==================== */
// Drawn by the browser UI on top of the page, so the site never sees the list.
// Only the account the user clicks is sent to the page, and the preload only
// fills it if the page is still on the same host.
let loginSuggest = null; // { tabId, creds }
document.addEventListener('mousedown', (e) => { if (loginSuggest && !e.target.closest?.('#login-suggest')) hideLoginSuggestions(); }, true);
window.addEventListener('resize', () => hideLoginSuggestions());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideLoginSuggestions(); });

/* ==================== SECURITY CENTER (Major Security Update) ==================== */
// Protections that are on by default but can each be turned off. Separate from
// Maximum security mode, which is a fixed, stricter lockdown.
const SECURITY_CENTER_ITEMS = [
  ['fingerprint', '핑거프린팅 방지', '사이트가 캔버스·WebGL·하드웨어 정보로 기기를 식별하지 못하도록 값을 흐립니다. 다음에 페이지를 열 때부터 적용됩니다.'],
  ['thirdPartyCookies', '서드파티 쿠키 차단', '다른 사이트에 끼워진 광고·추적기가 쿠키를 읽거나 저장하지 못합니다. 일부 사이트의 삽입 로그인이 안 될 수 있습니다.'],
  ['trackingSignals', '추적 거부 신호 보내기', '모든 사이트에 추적·판매 거부 의사(Global Privacy Control, Do Not Track)를 보냅니다.'],
  ['crossSiteReferrer', '다른 사이트로 이동할 때 출처 숨기기', '링크로 다른 사이트에 갈 때 어디서 왔는지(리퍼러)를 보내지 않습니다. 일부 이미지·다운로드가 막힐 수 있습니다.'],
  ['webrtcIp', 'WebRTC IP 보호', '화상 통화·P2P 기능이 내 PC의 내부 IP 주소를 사이트에 노출하지 않게 합니다.'],
  ['virusScan', '다운로드 바이러스 검사', '다운로드가 끝나면 Microsoft Defender로 파일을 검사합니다. 바이러스가 발견되면 파일을 지우고 알려 드립니다.'],
  ['markOfTheWeb', '다운로드 출처 표시', '받은 파일에 인터넷 출처 표시를 남겨 실행할 때 Windows SmartScreen이 검사하게 합니다.'],
  ['idnWarning', '위장 주소 경고', '다른 문자로 유명 사이트를 흉내 낸 주소(예: 키릴 문자 а로 쓴 apple.com)에 들어가면 경고합니다.'],
  ['httpPasswordWarning', '암호화되지 않은 페이지 비밀번호 경고', 'http 페이지에서 비밀번호 칸을 누르면 경고합니다.'],
  ['privateNetworkBlock', '사설망 접근 차단 (로컬 CSRF 방지)', '외부 웹사이트가 내 PC의 localhost나 공유기·내부망 주소로 몰래 요청을 보내는 것을 차단합니다.'],
  ['strictDoh', 'DoH 강제 (평문 DNS 폴백 금지)', '암호화 DNS(DoH)가 실패해도 일반 평문 DNS로 내려가지 않습니다. 일부 공용 Wi-Fi 로그인 화면이 안 열릴 수 있습니다.'],
  ['blockExternalProtocols', '외부 앱 실행 완전 차단', '웹사이트가 Roblox Player·Steam·Discord 등 외부 앱을 실행하려는 요청을 묻지 않고 모두 차단합니다.'],
];
function scSwitch(id, title, sub, checked) {
  return `<div class="apple-row"><div class="apple-row-text"><span class="apple-row-title">${escapeHtml(title)}</span>${sub ? `<span class="apple-row-sub">${escapeHtml(sub)}</span>` : ''}</div>
    <div class="apple-row-trailing"><label class="ui-switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} /><span class="ui-slider"></span></label></div></div>`;
}
/* ==================== CHROME PARITY (context menu + shortcuts) ==================== */
// Page source view, QR code popup and the extra Chrome shortcuts. The menu
// itself is built in the main process (src/main/chrome-parity.js).
function openSourceView(url) {
  const from = getActiveTab();
  const t = createTab({ url: 'tau://source', workspace: state.workspace });
  t.sourceOf = { url, webContentsId: from?.webContentsId || null };
  t.title = `view-source:${url}`;
  renderTabSurface(t);
}
function showQrCode(url, image) {
  uiModal?.({
    title: 'QR 코드',
    bodyHtml: `<div class="qr-box"><img src="${escapeHtml(image)}" alt="QR" width="220" height="220" /><span data-no-translate>${escapeHtml(url.length > 80 ? `${url.slice(0, 80)}…` : url)}</span></div>`,
    actions: [
      { label: '닫기' },
      { label: '이미지 다운로드', primary: true, run: () => { const a = document.createElement('a'); a.href = image; a.download = 'tau-qr.png'; a.click(); } },
    ],
  });
}
function initChromeParity() {
  registerInternalPage('source', {
    title: (tab) => tab?.title || '페이지 소스',
    render: async (tab) => {
      const src = tab.sourceOf;
      setUiHtml(tab.slotEl, `<div class="tab-home-surface tau-page"><header class="tau-page-head"><div><h1>페이지 소스</h1><p data-no-translate>${escapeHtml(src?.url || '')}</p></div></header><pre class="source-view" data-no-translate>불러오는 중...</pre></div>`);
      const pre = tab.slotEl.querySelector('.source-view');
      if (!src?.webContentsId) { pre.textContent = '원래 탭이 닫혀 소스를 불러올 수 없습니다.'; return; }
      // Fetched inside the original page so its own cookies and cache apply.
      const res = await window.veynx.wc.executeJs(src.webContentsId, `fetch(${JSON.stringify(src.url)}, { cache: 'force-cache', credentials: 'include' }).then((r) => r.text()).then((t) => t.slice(0, 3000000))`).catch(() => null);
      const text = res?.ok ? String(res.result || '') : '';
      if (!text) { pre.textContent = '소스를 불러오지 못했습니다.'; return; }
      const lines = text.split(/\r?\n/);
      setUiHtml(pre, lines.map((l, i) => `<span class="sv-ln">${i + 1}</span>${escapeHtml(l)}`).join('\n'));
    },
  });
}

function initSecurityCenter() {
  window.veynx.securityCenter?.get().then((prefs) => {
    state.userState.securityCenter = { ...prefs, ...(state.userState.securityCenter || {}) };
    window.veynx.securityCenter.set(state.userState.securityCenter);
  }).catch(() => {});
  window.veynx.securityCenter?.onDownloadThreat?.(({ filename, threat }) => {
    uiModal?.({
      title: '바이러스가 발견되어 파일을 삭제했습니다',
      bodyHtml: `<ul class="lock-list"><li data-no-translate>${escapeHtml(filename)}</li>${threat ? `<li data-no-translate>${escapeHtml(threat)}</li>` : ''}</ul><p class="lock-note">Microsoft Defender가 이 파일에서 위협을 찾아 격리했습니다. 파일을 다시 받지 마세요.</p>`,
      actions: [{ label: '확인', primary: true }],
    });
  });
  window.veynx.securityCenter?.onWarning(({ webContentsId, kind, host, unicode }) => {
    if (kind !== 'idn') return;
    const t = state.tabs.find((x) => x.webContentsId === webContentsId);
    uiModal?.({
      title: '위장된 주소일 수 있습니다',
      bodyHtml: `<p class="lock-note">이 주소는 다른 문자를 섞어 유명 사이트처럼 보이게 만든 주소일 수 있습니다.</p><ul class="lock-list"><li data-no-translate>${escapeHtml(unicode)}</li><li data-no-translate>${escapeHtml(host)}</li></ul><p class="lock-note">비밀번호나 결제 정보를 입력하지 마세요.</p>`,
      actions: [{ label: '계속 보기' }, { label: '뒤로 가기', primary: true, run: () => { try { t?.webviewEl?.goBack(); } catch {} } }],
    });
  });
  registerSettingsExtra('security', {
    top: true,
    html: () => {
      const sc = state.userState?.securityCenter || {};
      const on = SECURITY_CENTER_ITEMS.filter(([k]) => sc[k] !== false && (sc[k] !== undefined || k !== 'crossSiteReferrer')).length;
      return `
        <div class="apple-group-label">Major Security Update · 보안 센터 <span class="sc-count">${on}/${SECURITY_CENTER_ITEMS.length} 켜짐</span></div>
        <div class="apple-group">
          ${SECURITY_CENTER_ITEMS.map(([k, title, sub]) => scSwitch(`sc-${k}`, title, sub, k === 'crossSiteReferrer' ? sc[k] === true : sc[k] !== false)).join('')}
          ${scSwitch('sc-hangGuard', '멈춤 방지', '브라우저를 멈추게 하는 페이지를 자동으로 중지합니다. (성능 설정과 같은 항목)', state.userState?.performance?.hangGuard !== false)}
        </div>`;
    },
    bind: (tab) => {
      for (const [k] of SECURITY_CENTER_ITEMS) {
        tab.slotEl.querySelector(`#sc-${k}`)?.addEventListener('change', (e) => {
          state.userState.securityCenter = { ...(state.userState.securityCenter || {}), [k]: e.target.checked };
          saveUserState();
          window.veynx.securityCenter.set({ [k]: e.target.checked });
          renderTabSettingsSurface(tab);
        });
      }
      tab.slotEl.querySelector('#sc-hangGuard')?.addEventListener('change', (e) => {
        state.userState.performance = { ...(state.userState.performance || {}), hangGuard: e.target.checked };
        saveUserState();
        window.veynx.hangGuard?.set(e.target.checked);
      });
    },
  });
}

/* ==================== USERSCRIPTS ==================== */
// Built-in Tampermonkey-style manager. Clicking a *.user.js link asks first;
// installed scripts are listed (toggle / remove) under Settings > General.
function initUserscripts() {
  window.veynx.userscripts?.onOffer(async ({ url }) => {
    const res = await window.veynx.userscripts.fetchOffer(url);
    if (!res.ok) { showToast(`유저스크립트를 불러오지 못했습니다: ${res.error}`, true); return; }
    const m = res.meta;
    const where = [...m.match, ...m.include].slice(0, 6).map((p) => `<li data-no-translate>${escapeHtml(p)}</li>`).join('') || '<li>(없음)</li>';
    const net = m.connect.length
      ? (m.connect.includes('*')
        ? `<p class="lock-note" style="color:var(--danger,#f87171);">⚠ 모든 공개 도메인(*)에 대한 외부 네트워크 요청 권한을 요청합니다. 신뢰할 수 있는 스크립트인지 확인하세요.</p>`
        : `<p class="lock-note">외부 접속 허용 도메인: <span data-no-translate>${escapeHtml(m.connect.slice(0, 8).join(', '))}</span></p>`)
      : '';
    uiModal?.({
      title: res.update ? `"${m.name}" 업데이트 (${res.oldVersion || '?'} → ${m.version || '?'})` : `"${m.name}" 유저스크립트를 설치할까요?`,
      bodyHtml: `<p class="lock-note" data-no-translate>${escapeHtml(m.description || '')}</p><p class="lock-note">실행되는 사이트:</p><ul class="lock-list">${where}</ul>${net}<p class="lock-note">유저스크립트는 해당 사이트의 내용을 읽고 바꿀 수 있습니다. 믿을 수 있는 출처의 스크립트만 설치하세요.</p>`,
      actions: [{ label: '취소' }, { label: res.update ? '업데이트' : '설치', primary: true, run: async () => {
        const r = await window.veynx.userscripts.install(res.id);
        showToast(r.ok ? '유저스크립트를 설치했습니다. 해당 사이트를 새로고침하면 적용됩니다.' : '설치하지 못했습니다.', !r.ok);
      } }],
    });
  });
  registerSettingsExtra('general', {
    html: async () => {
      const list = await window.veynx.userscripts.list().catch(() => []);
      return `
        <div class="apple-group-label">유저스크립트</div>
        <div class="apple-group">
          ${list.length ? list.map((sc) => `
            <div class="apple-row">
              <div class="apple-row-text"><span class="apple-row-title" data-no-translate>${escapeHtml(sc.name)} <span class="us-ver">${escapeHtml(sc.version || '')}</span></span><span class="apple-row-sub" data-no-translate>${escapeHtml(sc.match.join(' · ') || sc.description || '')}</span></div>
              <label class="ui-switch"><input type="checkbox" data-us-toggle="${escapeHtml(sc.id)}" ${sc.enabled ? 'checked' : ''} /><span class="ui-slider"></span></label>
              <button class="chip-btn danger" data-us-remove="${escapeHtml(sc.id)}">삭제</button>
            </div>`).join('') : `<div class="apple-row"><div class="apple-row-text"><span class="apple-row-title">설치된 유저스크립트가 없습니다</span><span class="apple-row-sub">Greasy Fork 같은 사이트에서 .user.js 설치 링크를 누르면 Tau가 설치할지 묻습니다.</span></div></div>`}
        </div>`;
    },
    bind: (tab) => {
      for (const t of tab.slotEl.querySelectorAll('[data-us-toggle]')) t.addEventListener('change', (e) => window.veynx.userscripts.setEnabled(t.dataset.usToggle, e.target.checked));
      for (const b of tab.slotEl.querySelectorAll('[data-us-remove]')) b.addEventListener('click', async () => { await window.veynx.userscripts.remove(b.dataset.usRemove); renderTabSettingsSurface(tab); });
    },
  });
}

async function installFromStoreUrl(url) {
  openExtensionsModal('Installing from Chrome Web Store...');
  try {
    const res = await window.veynx.extensions.installWebStore(url);
    state.extensions = res.list || [];
    renderExtensionToolbar();
    renderInstalledExtensionsList();
    showToast('확장 프로그램을 설치했습니다.');
  } catch (err) { $('#ext-status-banner').textContent = err.message; }
}

// "Add to Tau" on a Chrome Web Store page. The extension id is taken from the
// tab's own URL, never from the page, and the user confirms first.
function confirmStoreInstall(tab, info) {
  if (!tab || tab.isVault || !isWebStoreDetailUrl(tab.url)) return;
  const id = (String(tab.url).match(/([a-p]{32})/) || [])[1];
  if (!id || (info?.id && info.id !== id)) return;
  const name = String(info?.name || id).slice(0, 80);
  const run = () => installFromStoreUrl(tab.url);
  if (!uiModal) { run(); return; }
  uiModal({
    title: `"${name}"을(를) 추가할까요?`,
    bodyHtml: '<p class="lock-note">확장 프로그램은 방문하는 사이트의 데이터를 읽고 바꿀 수 있습니다. 믿을 수 있는 확장 프로그램만 설치하세요. 일부 확장 프로그램은 Tau에서 지원하지 않는 Chrome 기능이 필요해 제대로 작동하지 않을 수 있습니다.</p>',
    actions: [{ label: '취소' }, { label: '확장 프로그램 추가', primary: true, run }],
  });
}

function hideLoginSuggestions() {
  loginSuggest = null;
  document.querySelector('#login-suggest')?.remove();
}
async function showLoginSuggestions(tab, info) {
  if (!tab || tab.isVault || !info?.rect || !tab.webviewEl) return hideLoginSuggestions();
  const af = state.userState?.autofill || {};
  if (af.autoFillForms === false) return hideLoginSuggestions();
  let pageHost = '';
  try { pageHost = new URL(tab.url).hostname; } catch {}
  try { if (new URL(info.origin).hostname !== pageHost) return hideLoginSuggestions(); } catch { return hideLoginSuggestions(); }
  const res = await window.veynx.keychain.getSiteAutofill(tab.url).catch(() => null);
  const creds = res?.credentials || [];
  if (!creds.length || getActiveTab() !== tab) return hideLoginSuggestions();

  hideLoginSuggestions();
  loginSuggest = { tabId: tab.id, creds };
  const wv = tab.webviewEl.getBoundingClientRect();
  const left = Math.round(wv.left + info.rect.x);
  const top = Math.round(wv.top + info.rect.y + info.rect.h + 6);
  const box = document.createElement('div');
  box.id = 'login-suggest';
  box.className = 'login-suggest';
  box.setAttribute('role', 'listbox');
  setUiHtml(box, `
    <div class="ls-list">${creds.map((c, i) => `
      <button class="ls-item" role="option" data-ls="${i}">
        ${faviconImg(tab.url, 'key')}
        <span class="ls-text" data-no-translate><strong>${escapeHtml(c.username || '(아이디 없음)')}</strong><span>••••••••••</span></span>
      </button>`).join('')}</div>
    <div class="ls-foot"><button class="ls-manage" data-ls-manage>${icon('key')}<span>비밀번호 관리...</span></button></div>`);
  document.body.appendChild(box);
  const maxLeft = window.innerWidth - box.offsetWidth - 8;
  box.style.left = `${Math.max(8, Math.min(left, maxLeft))}px`;
  const below = top + box.offsetHeight < window.innerHeight - 8;
  box.style.top = `${below ? top : Math.max(8, Math.round(wv.top + info.rect.y - box.offsetHeight - 6))}px`;
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-ls-manage]')) { hideLoginSuggestions(); openSettingsTab('autofill'); return; }
    const item = e.target.closest('[data-ls]');
    if (!item || !loginSuggest) return;
    const cred = loginSuggest.creds[Number(item.dataset.ls)];
    const t = state.tabs.find((x) => x.id === loginSuggest.tabId);
    hideLoginSuggestions();
    if (!cred || !t?.webviewEl || t.isVault) return;
    window.veynx.keychain.fill(t.webContentsId, 'password', cred.id).catch(() => {});
    try { t.webviewEl.focus(); } catch {}
  });
}

function showPasswordSavePrompt({ origin, url, username, password }) {
  const pop = $('#password-save-popover');
  $('#pw-save-site').textContent = origin || url;
  $('#pw-save-user').value = username || '';
  $('#pw-save-pass').value = password || '';
  $('#pw-save-pass').type = 'password';
  $('#btn-pw-save-eye')?.classList.remove('active');
  pop.dataset.targetUrl = url || origin;
  pop.classList.remove('hidden');
}

function getBoostHostKey(tab) {
  if (!tab) return 'global';
  if (isInternalUrl(tab.url)) return `tau-${getInternalRoute(tab.url) || 'home'}`;
  return getHostname(tab.url) || 'global';
}

function applyPageBoostToTab(tab) {
  if (!tab) return;
  const host = getBoostHostKey(tab);
  const cfg = state.userState?.pageBoosts?.[host];
  const cssParts = [];
  if (cfg) {
    for (const pid of cfg.presetIds || []) {
      if (BOOST_PRESET_CSS[pid]) cssParts.push(BOOST_PRESET_CSS[pid]);
    }
    if (cfg.customCss) cssParts.push(cfg.customCss);
  }
  const combined = cssParts.join('\n').trim();

  if (tab.webContentsId && tab.webviewEl) {
    window.veynx.wc?.applyBoostCss?.(tab.webContentsId, combined).catch(() => {});
    if (!combined) {
      tab.webviewEl.executeJavaScript("document.getElementById('__veynx_page_boost')?.remove()").catch(() => {});
    }
  } else if (isInternalUrl(tab.url) && tab.slotEl) {
    let styleEl = tab.slotEl.querySelector('#__tau_internal_boost');
    if (!combined) {
      styleEl?.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = '__tau_internal_boost';
      tab.slotEl.appendChild(styleEl);
    }
    const sel = `[data-slot-tab-id="${tab.id}"]`;
    const filters = [];
    if ((cfg?.presetIds || []).includes('grayscale')) filters.push('grayscale(1)');
    if ((cfg?.presetIds || []).includes('dim-media')) filters.push('brightness(0.84) contrast(0.95)');
    const typoCss = (cfg?.presetIds || []).includes('clean-typo')
      ? `${sel} * { font-family: Georgia, 'Noto Serif KR', serif !important; line-height: 1.75 !important; }`
      : '';
    styleEl.textContent = `
      ${filters.length ? `${sel} { filter: ${filters.join(' ')} !important; }` : ''}
      ${typoCss}
      ${cfg?.customCss ? `${sel} { } ${cfg.customCss}` : ''}
    `;
  }
}

function attachWebviewToTab(tab, targetUrl) {
  tab.sleeping = false;
  setUiHtml(tab.slotEl, '');
  const wv = document.createElement('webview');
  wv.setAttribute('partition', tab.partition);
  // Preload scripts are assigned by the main process when the webview attaches.
  wv.setAttribute('plugins', ''); // built-in PDF viewer
  wv.setAttribute('allowpopups', '');
  wv.src = targetUrl;

  wv.addEventListener('dom-ready', () => {
    try {
      tab.webContentsId = wv.getWebContentsId();
      if (tab.zoom !== 1) window.veynx.wc.setZoom(tab.webContentsId, tab.zoom);
      if (tab.autoDark) window.veynx.security.setAutoDark(tab.webContentsId, true);
      if (tab.scriptBlocked) window.veynx.security.setScriptDisabled(tab.webContentsId, true);
      applyPageBoostToTab(tab);
      pushConfigToWebview(tab);
      if (tab.id === state.activeTabId) {
        setHyperloadProgress(0.82, true);
        syncChromeToActiveTab();
      }
    } catch {}
  });

  wv.addEventListener('ipc-message', (e) => {
    if (e.channel === 'tau-wv:mouse-nav') {
      const dir = e.args?.[0];
      if (dir === 'back' && wv.canGoBack()) wv.goBack();
      else if (dir === 'forward' && wv.canGoForward()) wv.goForward();
      return;
    }
    if (e.channel === 'tau-wv:zoom') {
      const dir = e.args?.[0];
      tab.zoom = Math.max(0.4, Math.min(2.4, Number(((tab.zoom || 1) + (dir === 'in' ? 0.1 : -0.1)).toFixed(2))));
      if (tab.webContentsId) window.veynx.wc.setZoom(tab.webContentsId, tab.zoom);
      updatePaneBars();
      return;
    }
    if (e.channel === 'tau-wv:quick-peek') {
      if (!tab.isVault && state.userState?.zenGlanceEnabled !== false) openZenGlance(e.args?.[0]);
      return;
    }
    if (e.channel === 'tau-wv:scroll') {
      if (tab.translated && tab.translatedLang && !tab.isVault && !translateBusy && tab.webContentsId) {
        window.veynx.ai.translatePage(
          tab.webContentsId,
          tab.translatedLang,
          state.userState?.preserveCodeOnTranslate !== false,
          true
        ).then((res) => {
          if (res?.ok && res.count > 0) {
            tab.translatedCount = (tab.translatedCount || 0) + res.count;
          }
        }).catch(() => {});
      }
      return;
    }
    if (tab.isVault) return; // vault tabs never touch the keychain or extensions
    if (e.channel === 'veynx-wv:insecure-password') {
      if (state.userState?.securityCenter?.httpPasswordWarning !== false) showToast('이 페이지는 암호화되지 않았습니다(http). 여기에 입력한 비밀번호는 다른 사람이 볼 수 있습니다.', true);
      return;
    }
    if (e.channel === 'veynx-wv:cws-install') { confirmStoreInstall(tab, e.args?.[0]); return; }
    if (e.channel === 'veynx-wv:login-field-focus') { showLoginSuggestions(tab, e.args?.[0]); return; }
    if (e.channel === 'veynx-wv:login-field-blur') { hideLoginSuggestions(); return; }
    if (e.channel === 'veynx-wv:username-seen') {
      const p = e.args?.[0];
      if (p?.username) tab.lastUsername = { site: siteKey(p.origin), value: String(p.username).slice(0, 200), at: Date.now() };
    }
    if (e.channel === 'veynx-wv:password-submitted') {
      const payload = { ...(e.args?.[0] || {}) };
      const af = state.userState?.autofill || {};
      const seen = tab.lastUsername;
      if (!payload.username && seen && seen.site === siteKey(payload.origin) && Date.now() - seen.at < 15 * 60 * 1000) payload.username = seen.value;
      if (payload.password && af.offerSavePasswords !== false) showPasswordSavePrompt(payload);
    }
  });

  wv.addEventListener('focus', () => closeAllFloatingPopovers());

  wv.addEventListener('did-fail-load', (e) => {
    // -3 aborted; -20 blocked by Tau, which then shows its own warning page.
    if (!e.isMainFrame || e.errorCode === -3 || e.errorCode === -20) return;
    tab.loading = false;
    tab.webviewEl = null;
    tab.webContentsId = null;
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface">
        <div class="home-inner">
          <div class="home-panel">
            <div class="home-panel-head">${icon('shield')}<span>페이지를 불러올 수 없습니다 (${escapeHtml(String(e.errorCode))})</span></div>
            <p>${escapeHtml(e.validatedURL || tab.url)} · ${escapeHtml(e.errorDescription || '네트워크 또는 DNS 연결을 확인하세요.')}</p>
            <div class="home-links-row">
              <button class="chip-btn accent" data-retry-tab="${tab.id}">다시 시도</button>
              <button class="chip-btn" data-home-tab="${tab.id}">홈으로 이동</button>
            </div>
          </div>
        </div>
      </div>`);
    tab.slotEl.querySelector('[data-retry-tab]')?.addEventListener('click', () => attachWebviewToTab(tab, tab.url));
    tab.slotEl.querySelector('[data-home-tab]')?.addEventListener('click', () => navigateTab(tab.id, 'tau://home'));
    if (tab.id === state.activeTabId) syncChromeToActiveTab();
  });

  wv.addEventListener('render-process-gone', () => {
    const why = tab.stoppedReason;
    tab.stoppedReason = null;
    const stoppedTitle = why ? '이 페이지를 중지했습니다' : '웹페이지 프로세스가 종료되었습니다';
    const stoppedBody = why === 'hang'
      ? `${escapeHtml(tab.url)} 페이지가 응답하지 않아 브라우저가 멈추지 않도록 중지했습니다.`
      : why === 'cpu'
        ? `${escapeHtml(tab.url)} 페이지가 화면 밖에서 CPU를 계속 과도하게 사용해 중지했습니다.`
        : why === 'memory'
          ? `${escapeHtml(tab.url)} 페이지가 메모리를 지나치게 많이 사용해 중지했습니다.`
          : `${escapeHtml(tab.url)} 페이지에서 일시적인 렌더러 오류가 발생했으나 브라우저 전체는 안전하게 격리되었습니다.`;
    tab.webviewEl = null;
    tab.webContentsId = null;
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface">
        <div class="home-inner">
          <div class="home-panel">
            <div class="home-panel-head">${icon('shield')}<span>${stoppedTitle}</span></div>
            <p>${stoppedBody}</p>
            <div class="home-links-row">
              <button class="chip-btn accent" data-recover-tab="${tab.id}">다시 로드</button>
            </div>
          </div>
        </div>
      </div>`);
    tab.slotEl.querySelector('[data-recover-tab]')?.addEventListener('click', () => attachWebviewToTab(tab, tab.url));
  });
  wv.addEventListener('did-start-loading', () => {
    tab.loading = true;
    tab.loadStartMs = performance.now();
    if (tab.id === state.activeTabId) {
      setHyperloadProgress(0.24, true);
      syncChromeToActiveTab();
    }
  });
  wv.addEventListener('did-stop-loading', () => {
    tab.loading = false;
    if (tab.loadStartMs > 0) {
      tab.loadDurationMs = Math.max(12, Math.round(performance.now() - tab.loadStartMs));
      tab.loadStartMs = 0;
    }
    try {
      tab.canGoBack = wv.canGoBack();
      tab.canGoForward = wv.canGoForward();
      tab.url = wv.getURL() || tab.url;
    } catch {}
    if (tab.id === state.activeTabId) {
      setHyperloadProgress(1, true);
      setTimeout(() => { if (!getActiveTab()?.loading) setHyperloadProgress(0, false); }, 220);
      syncChromeToActiveTab();
    }
    scheduleRenderTabLists();
  });
  wv.addEventListener('did-navigate', (e) => {
    hideLoginSuggestions();
    tab.url = e.url;
    tab.translated = false;
    if (!tab.isVault && /^https?:\/\//i.test(e.url)) recordStandardHistory(tab.title, e.url);
    if (tab.id === state.activeTabId) syncChromeToActiveTab();
    scheduleRenderTabLists();
  });
  wv.addEventListener('page-title-updated', (e) => {
    tab.title = e.title || tab.url;
    if (!tab.isVault && /^https?:\/\//i.test(tab.url)) recordStandardHistory(tab.title, tab.url);
    scheduleRenderTabLists();
    updatePaneBars();
  });
  wv.addEventListener('page-favicon-updated', (e) => {
    if (e.favicons?.length) {
      tab.favicon = e.favicons[0];
      scheduleRenderTabLists();
      // Remember this site's own icon for the rail/menus (not in vault tabs).
      const host = !tab.isVault && getHostname(tab.url || '');
      if (host && /^https:\/\//i.test(tab.favicon) && state.userState) {
        const fav = state.userState.favicons || (state.userState.favicons = {});
        const key = host.replace(/^www\./, '');
        if (fav[key] !== tab.favicon) {
          fav[key] = tab.favicon;
          const keys = Object.keys(fav);
          if (keys.length > 400) delete fav[keys[0]];
          saveUserState();
        }
      }
    }
  });
  wv.addEventListener('console-message', (e) => {
    const levelMap = ['log', 'warn', 'error', 'error'];
    tab.consoleLogs.push({ level: levelMap[e.level] || 'log', message: e.message, source: `${e.sourceId ? e.sourceId.split('/').pop() : 'page'}:${e.line}`, ts: new Date().toLocaleTimeString(uiLocale()) });
    if (tab.consoleLogs.length > 200) tab.consoleLogs.shift();
    if (tab.id === state.activeTabId && state.devDrawerOpen) renderConsoleLogs();
  });

  tab.webviewEl = wv;
  tab.slotEl.appendChild(wv);
}

function renderTabSurface(tab) {
  const route = getInternalRoute(tab.url);
  if (isInternalUrl(tab.url)) {
    tab.webviewEl = null;
    tab.webContentsId = null;
    if (route === 'settings') {
      tab.title = t('settingsTitle');
      renderTabSettingsSurface(tab);
    } else if (route === 'showcase' || route === 'whats-new') {
      tab.title = t('navShowcase');
      renderTabShowcaseSurface(tab);
    } else if (INTERNAL_PAGES[route]) {
      tab.title = INTERNAL_PAGES[route].title();
      INTERNAL_PAGES[route].render(tab);
    } else {
      tab.title = tab.isVault ? 'Zero-Trace Vault' : 'Tau Browser Start';
      renderTabHomeSurface(tab);
    }
    applyPageBoostToTab(tab);
  } else if (!tab.webviewEl) {
    attachWebviewToTab(tab, tab.url);
  } else {
    tab.webviewEl.loadURL(tab.url);
  }
}

function navigateTab(tabId, rawInput) {
  const tab = getTabById(tabId);
  if (!tab) return;
  const bang = parseBangCommand(rawInput);
  if (bang && bang.kind === 'AI') {
    toggleAiDrawer(true);
    sendAiPrompt(bang.query, 'chat');
    return;
  }
  const resolved = normalizeInputToUrl(rawInput);
  preconnectUrl(resolved, tab.partition);
  tab.url = resolved;
  const route = getInternalRoute(resolved);
  if (route === 'home' || route === 'vault') tab.title = tab.isVault ? 'Zero-Trace Vault' : 'Tau Browser Start';
  else if (route === 'showcase' || route === 'whats-new') tab.title = t('navShowcase');
  else if (INTERNAL_PAGES[route]) tab.title = INTERNAL_PAGES[route].title();
  renderTabSurface(tab);
  syncChromeToActiveTab();
  scheduleRenderTabLists();
}

function setActiveTab(tabId) {
  hideLoginSuggestions();
  const prevTab = getActiveTab();
  if (prevTab && prevTab.id !== tabId && prevTab.webContentsId && state.userState?.perf?.hoverShowPreview !== false) {
    window.veynx.wc.captureThumb(prevTab.webContentsId).then((res) => {
      if (res?.ok && res.dataUrl) prevTab.previewThumb = res.dataUrl;
    }).catch(() => {});
  }

  const tab = getTabById(tabId);
  if (!tab) return;
  tab.lastActiveAt = Date.now();
  if (tab.sleeping && !isInternalUrl(tab.url)) attachWebviewToTab(tab, tab.url);
  if (!tab.isVault && tab.workspace !== state.workspace) {
    state.workspace = tab.workspace;
    renderWorkspaceLabel();
  }
  state.activeTabId = tabId;
  state.paneTabIds[state.activePaneIdx] = tabId;
  if (tab.webContentsId && !tab.isVault) window.veynx.browser.extTabActivated?.(tab.webContentsId).catch(() => {});
  syncVisibleSlots();
  syncChromeToActiveTab();
  scheduleRenderTabLists();
  if (state.devDrawerOpen) renderConsoleLogs();
  if (state.hubOpen === 'boosts') renderBoostsPanel();
  updatePaneBars();
}

function syncVisibleSlots() {
  const paneCount = state.splitMode === '4quad' ? 4 : state.splitMode === '2col' ? 2 : 1;
  const visibleMap = new Map();
  for (let i = 0; i < paneCount; i++) if (state.paneTabIds[i]) visibleMap.set(state.paneTabIds[i], i);

  for (const tab of state.tabs) {
    if (visibleMap.has(tab.id)) {
      const host = $(`#pane-hosts-${visibleMap.get(tab.id)}`);
      if (tab.slotEl.parentElement !== host) host.appendChild(tab.slotEl);
      tab.slotEl.classList.add('visible');
    } else {
      tab.slotEl.classList.remove('visible');
    }
    const mode = tab.deviceMode;
    tab.slotEl.classList.toggle('device-mobile', mode === 'mobile');
    tab.slotEl.classList.toggle('device-tablet', mode === 'tablet');
    tab.slotEl.classList.toggle('device-laptop', mode === 'laptop');
    tab.slotEl.classList.toggle('device-rotated', Boolean(mode && mode !== 'desktop' && tab.deviceRotated));
  }
}

function updatePaneBars() {
  const paneCount = state.splitMode === '4quad' ? 4 : state.splitMode === '2col' ? 2 : 1;
  for (let i = 0; i < 4; i++) {
    const paneEl = $(`#pane-${i}`);
    paneEl.classList.toggle('hidden', i >= paneCount);
    paneEl.classList.toggle('active-pane', i === state.activePaneIdx);
    const tab = getTabById(state.paneTabIds[i]);
    if (i === 0) $(`#pane-bar-0`).classList.toggle('hidden', !(paneCount > 1 || (tab && (tab.deviceMode !== 'desktop' || tab.zoom !== 1))));
    $(`#pane-label-${i}`).textContent = tab ? `P${i + 1} · ${tab.title}` : `PANE ${i + 1}`;
  }
  const zoomTab = getTabById(state.paneTabIds[state.activePaneIdx]) || getActiveTab();
  $('#zoom-label').textContent = `${Math.round((zoomTab?.zoom || 1) * 100)}%`;
}

function setSplitMode(mode) {
  state.splitMode = mode;
  $('#viewport-stage').setAttribute('data-split-mode', mode);
  $('#btn-split-cycle').classList.toggle('active', mode !== 'single');
  const needed = mode === '4quad' ? 4 : mode === '2col' ? 2 : 1;
  for (let i = 0; i < needed; i++) {
    if (!state.paneTabIds[i] || !getTabById(state.paneTabIds[i])) {
      const unused = state.tabs.find((t) => !state.paneTabIds.slice(0, i).includes(t.id));
      state.paneTabIds[i] = unused ? unused.id : createTab({ url: 'tau://home', paneIdx: i, activate: false }).id;
    }
  }
  if (state.activePaneIdx >= needed) {
    state.activePaneIdx = 0;
    state.activeTabId = state.paneTabIds[0];
  }
  syncVisibleSlots();
  updatePaneBars();
  scheduleRenderTabLists();
  syncChromeToActiveTab();
}

async function closeTab(tabId) {
  const idx = state.tabs.findIndex((t) => t.id === tabId);
  if (idx < 0) return;
  const tab = state.tabs[idx];
  const route = getInternalRoute(tab.url);
  if (!tab.isVault && route !== 'home' && route !== 'vault') {
    const closedEntry = { title: tab.title || tab.url, url: tab.url, favicon: tab.favicon || '', workspace: tab.workspace };
    state.closedTabs = [closedEntry, ...state.closedTabs.filter((x) => x.url !== tab.url)].slice(0, 12);
    if (state.userState) state.userState.recentlyClosedTabs = state.closedTabs;
    window.veynx.browser?.recordClosedTab?.(closedEntry).catch(() => {});
  }
  tab.slotEl.remove();
  state.tabs.splice(idx, 1);
  if (tab.isVault) {
    await window.veynx.security.shredVault(tab.partition);
    if (state.userState?.vaultClearClipboardOnClose) await window.veynx.clipboard.clear();
  }
  if (state.tabs.length === 0) { createTab({ url: 'tau://home', isVault: false }); return; }
  for (let i = 0; i < 4; i++) if (state.paneTabIds[i] === tabId) state.paneTabIds[i] = null;
  if (state.activeTabId === tabId || !state.paneTabIds[state.activePaneIdx]) {
    const nextTab = state.tabs.find((t) => !t.isVault && t.workspace === state.workspace) || state.tabs[0];
    state.paneTabIds[state.activePaneIdx] = nextTab.id;
    setActiveTab(nextTab.id);
  } else {
    syncVisibleSlots();
    scheduleRenderTabLists();
  }
}

async function panicShred() {
  const vaultTabs = state.tabs.filter((t) => t.isVault);
  for (const vt of vaultTabs) {
    vt.slotEl.remove();
    await window.veynx.security.shredVault(vt.partition);
  }
  if (vaultTabs.length && state.userState?.vaultClearClipboardOnClose) await window.veynx.clipboard.clear();
  state.tabs = state.tabs.filter((t) => !t.isVault);
  for (let i = 0; i < 4; i++) if (state.paneTabIds[i] && !getTabById(state.paneTabIds[i])) state.paneTabIds[i] = null;
  if (state.tabs.length === 0) createTab({ url: 'veynx://home', isVault: false });
  else if (!getTabById(state.activeTabId)) setActiveTab(state.tabs[0].id);
  else { syncVisibleSlots(); syncChromeToActiveTab(); scheduleRenderTabLists(); }
  showToast(vaultTabs.length ? `보안탭 ${vaultTabs.length}개 및 RAM 흔적을 즉시 파쇄했습니다.` : '활성화된 보안탭이 없어 대기 상태입니다.');
}

function syncChromeToActiveTab() {
  const tab = getActiveTab();
  if (!tab) return;
  updateRailActive();
  const isVault = tab.isVault;
  document.body.classList.toggle('vault-mode', isVault);
  $('#vault-mode-pill').classList.toggle('hidden', !isVault);
  $('#ai-vault-notice').classList.toggle('hidden', !isVault);
  $('#extension-toolbar').classList.toggle('hidden', isVault);

  window.veynx.security.setContentProtection(isVault).catch(() => {});

  const urlInput = $('#url-input');
  if (document.activeElement !== urlInput) {
    const route = getInternalRoute(tab.url);
    const showInternalUrl = route === 'settings' || route === 'showcase' || route === 'whats-new' || Boolean(INTERNAL_PAGES[route]);
    urlInput.value = isInternalUrl(tab.url) ? (showInternalUrl ? tab.url : '') : displayUrl(tab.url);
    const matchIcon = $('#omni-match-icon');
    if (matchIcon) {
      matchIcon.classList.add('hidden');
      setUiHtml(matchIcon, '');
    }
  }

  syncLoadBadge(tab);
  $('#btn-back').disabled = !tab.canGoBack;
  $('#btn-forward').disabled = !tab.canGoForward;
  setUiHtml($('#btn-reload'), icon(tab.loading ? 'stop' : 'reload'));
  $('#btn-autodark').classList.toggle('active', Boolean(tab.autoDark));
  $('#btn-translate-page').classList.toggle('active', Boolean(tab.translated));
  $('#btn-cws-install').classList.toggle('hidden', !isWebStoreDetailUrl(tab.url));
  $('#btn-bookmark-toggle').classList.toggle('active', (state.userState?.bookmarks || []).some((b) => b.url === tab.url));

  if (!isVault && /^https?:\/\//i.test(tab.url)) {
    window.veynx.keychain.getSiteAutofill(tab.url).then((af) => {
      $('#btn-keychain-fill')?.classList.toggle('active', Boolean(af?.credentials?.length));
    }).catch(() => {});
  } else {
    $('#btn-keychain-fill')?.classList.remove('active');
  }

  const host = getHostname(tab.url) || 'Global Shields';
  $('#shield-site-host').textContent = host;
  const allowlisted = (state.securitySnapshot?.siteAllowlist || []).includes(host);
  $('#toggle-site-shield').checked = !allowlisted;
  $('#shield-site-sub').textContent = allowlisted ? '이 사이트 방패 꺼짐' : '보호 활성화됨';
  $('#toggle-tab-noscript').checked = Boolean(tab.scriptBlocked);
}

/* ==================== OMNIBOX INSTANT DROPDOWN ==================== */

const POPULAR_DOMAINS = [
  { domain: 'youtube.com', title: 'YouTube' },
  { domain: 'google.com', title: 'Google' },
  { domain: 'naver.com', title: 'NAVER' },
  { domain: 'github.com', title: 'GitHub' },
  { domain: 'chatgpt.com', title: 'ChatGPT' },
  { domain: 'claude.ai', title: 'Claude' },
  { domain: 'namu.wiki', title: '나무위키' },
  { domain: 'dcinside.com', title: '디시인사이드' },
  { domain: 'coupang.com', title: '쿠팡' },
  { domain: 'kakao.com', title: 'Kakao' },
  { domain: 'notion.so', title: 'Notion' },
  { domain: 'figma.com', title: 'Figma' },
  { domain: 'vercel.com', title: 'Vercel' },
  { domain: 'stackoverflow.com', title: 'Stack Overflow' },
  { domain: 'reddit.com', title: 'Reddit' },
  { domain: 'x.com', title: 'X' },
  { domain: 'instagram.com', title: 'Instagram' },
  { domain: 'netflix.com', title: 'Netflix' },
  { domain: 'chzzk.naver.com', title: '치지직' },
  { domain: 'velog.io', title: 'velog' },
  { domain: 'developer.mozilla.org', title: 'MDN Web Docs' },
];

function stripUrlToHostAndPath(rawUrl) {
  let s = String(rawUrl || '').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  if (s.endsWith('/') && s.indexOf('/') === s.length - 1) s = s.slice(0, -1);
  return s;
}

function faviconUrlForDomain(domainOrUrl) {
  const host = getHostname(/^https?:\/\//i.test(domainOrUrl) ? domainOrUrl : `https://${domainOrUrl}`) || stripUrlToHostAndPath(domainOrUrl).split('/')[0];
  if (!host) return '';
  // No third-party favicon service: use the icon a tab already loaded for this host,
  // otherwise ask the site itself. Site domains are never sent to anyone else.
  const cached = state.userState?.favicons?.[host.replace(/^www\./, '')];
  if (cached && /^https:\/\//i.test(cached)) return cached;
  return `https://${host}/favicon.ico`;
}

function highlightPrefixHtml(text, query) {
  const str = String(text || '');
  const q = String(query || '').trim();
  if (!q) return escapeHtml(str);
  const idx = str.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return escapeHtml(str);
  return `${escapeHtml(str.slice(0, idx))}<strong>${escapeHtml(str.slice(idx, idx + q.length))}</strong>${escapeHtml(str.slice(idx + q.length))}`;
}

function findInlineAutocomplete(typed) {
  const raw = String(typed || '').trim();
  if (!raw || /\s/.test(raw) || /^(?:tau|veynx):\/\//i.test(raw)) return null;
  const qLower = stripUrlToHostAndPath(raw).toLowerCase();
  if (!qLower) return null;

  const candidates = [];
  const starredSet = new Set((state.userState?.starredUrls || []).map(normalizeQlUrl));

  for (const bm of state.userState?.bookmarks || []) {
    if (!bm?.url || !/^https?:\/\//i.test(bm.url)) continue;
    const stripped = stripUrlToHostAndPath(bm.url);
    candidates.push({
      completion: stripped,
      fullUrl: bm.url,
      title: bm.title || stripped,
      domain: getHostname(bm.url) || stripped.split('/')[0],
      priority: starredSet.has(normalizeQlUrl(bm.url)) ? 4 : 3,
    });
  }
  for (const h of state.userState?.history || []) {
    if (!h?.url || !/^https?:\/\//i.test(h.url)) continue;
    const stripped = stripUrlToHostAndPath(h.url);
    candidates.push({
      completion: stripped,
      fullUrl: h.url,
      title: h.title || stripped,
      domain: getHostname(h.url) || stripped.split('/')[0],
      priority: starredSet.has(normalizeQlUrl(h.url)) ? 4 : 2,
    });
  }
  for (const pop of POPULAR_DOMAINS) {
    candidates.push({
      completion: pop.domain,
      fullUrl: `https://${pop.domain}`,
      title: pop.title,
      domain: pop.domain,
      priority: 1,
    });
  }

  let best = null;
  for (const c of candidates) {
    const compLower = c.completion.toLowerCase();
    const domLower = c.domain.toLowerCase();
    const matches = compLower.startsWith(qLower) || domLower.startsWith(qLower);
    if (!matches || c.completion.length <= qLower.length) continue;
    const exactRoot = compLower === domLower ? 1 : 0;
    const score = c.priority * 100 + exactRoot * 20 - c.completion.length * 0.05;
    if (!best || score > best.score) {
      best = {
        completion: raw.includes('://') ? `https://${c.completion}` : c.completion,
        fullUrl: c.fullUrl,
        title: c.title,
        domain: c.domain,
        favicon: faviconUrlForDomain(c.domain),
        score,
      };
    }
  }
  return best;
}

function updateOmniMatchIcon(match) {
  const el = $('#omni-match-icon');
  if (!el) return;
  if (!match?.favicon) {
    el.classList.add('hidden');
    setUiHtml(el, '');
    return;
  }
  el.classList.remove('hidden');
  setUiHtml(el, `<img src="${escapeHtml(match.favicon)}" alt="" />`);
  const img = el.querySelector('img');
  if (img) {
    img.addEventListener('error', () => {
      setUiHtml(el, icon('globe'));
    }, { once: true });
  }
}

function renderOmniboxItemsIntoDom() {
  const dd = $('#omnibox-dropdown');
  if (state.omniItems.length === 0) {
    dd.classList.add('hidden');
    return;
  }
  const topPre = getActiveTab()?.isVault ? null : state.omniItems.find((i) => i.preconnect)?.preconnect;
  if (topPre) preconnectUrl(topPre);

  const r = $('#omnibox').getBoundingClientRect();
  dd.style.left = `${r.left}px`;
  dd.style.width = `${r.width}px`;
  dd.style.top = `${r.bottom + 6}px`;

  const qRaw = state.omniTypedQuery || '';
  setUiHtml(dd, state.omniItems
    .map((it, idx) => {
      const icoHtml = it.favicon
        ? `<img class="omni-favicon" src="${escapeHtml(it.favicon)}" alt="" />`
        : icon(it.iconName || 'globe');
      const titleHtml = highlightPrefixHtml(it.title, qRaw);
      const subHtml = it.domainStyle
        ? `<span class="omni-sep-dash">-</span><span class="omni-domain-url">${highlightPrefixHtml(it.sub, qRaw)}</span>`
        : `<span class="omni-row-sub">${escapeHtml(it.sub)}</span>`;
      return `
      <button class="omni-row ${idx === state.omniSelectedIdx ? 'selected' : ''}" data-omni-idx="${idx}">
        <span class="omni-row-main">
          ${icoHtml}
          <span class="omni-row-title">${titleHtml}</span>
          ${subHtml}
        </span>
        <span class="omni-row-kind">${escapeHtml(it.kind)}</span>
      </button>`;
    })
    .join(''));
  dd.classList.remove('hidden');

  for (const img of dd.querySelectorAll('.omni-favicon')) {
    img.addEventListener('error', () => {
      replaceUiHtml(img, icon('globe'));
    }, { once: true });
  }

  for (const row of dd.querySelectorAll('[data-omni-idx]')) {
    row.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const idx = Number(row.getAttribute('data-omni-idx'));
      const chosen = state.omniItems[idx];
      dd.classList.add('hidden');
      $('#url-input').blur();
      chosen?.run();
    });
  }
}

let omniSuggestTimer = null;

function renderOmniboxDropdown(query, inlineMatch = null) {
  const dd = $('#omnibox-dropdown');
  if (state.userState?.turbo?.omniSuggestions === false) {
    dd.classList.add('hidden');
    return;
  }
  const raw = String(query || '');
  const q = raw.trim();
  if (!q) {
    dd.classList.add('hidden');
    state.omniItems = [];
    return;
  }

  const mathRes = evalOmniboxMathOrColor(q);
  const bang = parseBangCommand(q);
  const searchOnly = /\s/.test(raw.trimStart()) && !mathRes && !bang;
  const activeVault = Boolean(getActiveTab()?.isVault);
  const items = [];
  const addSearch = (text, subtitle) => ({
    kind: 'SEARCH', title: text, sub: subtitle, iconName: 'search', fillValue: text,
    run: () => { const tab = getActiveTab(); if (tab) navigateTab(tab.id, webSearchUrl(text)); },
  });
  if (searchOnly) items.push(addSearch(q, '웹 검색'));
  if (inlineMatch && !searchOnly) {
    items.push({
      kind: 'URL',
      domainStyle: true,
      title: inlineMatch.title,
      sub: inlineMatch.completion,
      favicon: activeVault ? null : inlineMatch.favicon,
      iconName: 'globe',
      fillValue: inlineMatch.completion,
      preconnect: inlineMatch.fullUrl,
      run: () => { const tab = getActiveTab(); if (tab) navigateTab(tab.id, inlineMatch.fullUrl); },
    });
  }

  if (mathRes) {
    items.push({
      kind: mathRes.kind,
      title: mathRes.title,
      sub: mathRes.sub,
      iconName: 'spark',
      run: () => navigator.clipboard?.writeText(mathRes.copy).catch(() => {}),
    });
  }

  if (bang) {
    items.push({
      kind: bang.kind,
      title: `${bang.label}: "${bang.query}"`,
      sub: bang.url || 'Send directly to Vision AI Copilot',
      iconName: 'rocket',
      run: () => {
        const tab = getActiveTab();
        if (tab) navigateTab(tab.id, q);
      },
    });
  }

  const qLower = q.toLowerCase();
  if (!searchOnly && !activeVault) {
    const seenUrls = new Set(inlineMatch ? [normalizeQlUrl(inlineMatch.fullUrl)] : []);
    for (const tab of state.tabs) {
      if (tab.id !== state.activeTabId && (tab.title.toLowerCase().includes(qLower) || tab.url.toLowerCase().includes(qLower))) {
        items.push({ kind: 'TAB', title: tab.title, sub: tab.url, favicon: tab.favicon, iconName: 'layers', fillValue: tab.url, run: () => setActiveTab(tab.id) });
      }
    }
    for (const bm of state.userState?.bookmarks || []) {
      if (!seenUrls.has(normalizeQlUrl(bm.url)) && (bm.title.toLowerCase().includes(qLower) || bm.url.toLowerCase().includes(qLower))) {
        seenUrls.add(normalizeQlUrl(bm.url));
        items.push({
          kind: 'BOOKMARK',
          domainStyle: true,
          title: bm.title,
          sub: stripUrlToHostAndPath(bm.url),
          favicon: faviconUrlForDomain(bm.url),
          iconName: 'bookmark',
          fillValue: stripUrlToHostAndPath(bm.url),
          preconnect: bm.url,
          run: () => { const tab = getActiveTab(); if (tab) navigateTab(tab.id, bm.url); },
        });
      }
    }
    for (const h of state.userState?.history || []) {
      if (!seenUrls.has(normalizeQlUrl(h.url)) && (h.title.toLowerCase().includes(qLower) || h.url.toLowerCase().includes(qLower))) {
        seenUrls.add(normalizeQlUrl(h.url));
        items.push({
          kind: 'HISTORY',
          domainStyle: true,
          title: h.title,
          sub: stripUrlToHostAndPath(h.url),
          favicon: faviconUrlForDomain(h.url),
          iconName: 'clock',
          fillValue: stripUrlToHostAndPath(h.url),
          preconnect: h.url,
          run: () => { const tab = getActiveTab(); if (tab) navigateTab(tab.id, h.url); },
        });
      }
    }
  }

  state.omniItems = items.slice(0, 7);
  state.omniSelectedIdx = 0;
  renderOmniboxItemsIntoDom();

  if (omniSuggestTimer) clearTimeout(omniSuggestTimer);
  if (!activeVault && !state.lockdown && state.userState?.turbo?.remoteSearchSuggestions !== false && q.length >= 2 && (searchOnly || !/^(?:https?:\/\/|localhost|\d+\.\d+)/i.test(q))) {
    omniSuggestTimer = setTimeout(async () => {
      try {
        const res = await window.veynx.net?.searchSuggest?.(searchOnly ? raw.trimStart() : q, getLanguage());
        if (!res?.ok || !res.suggestions?.length) return;
        if (getActiveTab()?.isVault || state.userState?.turbo?.remoteSearchSuggestions === false || state.omniTypedQuery !== query || dd.classList.contains('hidden')) return;
        const base = searchOnly ? state.omniItems.slice(0, 1) : state.omniItems.filter((x) => x.kind !== 'SEARCH');
        for (const suggestion of res.suggestions) {
          if (base.length >= 7) break;
          if (searchOnly && suggestion.trim().toLowerCase() === qLower) continue;
          base.push(addSearch(suggestion, 'Google 검색 제안'));
        }
        state.omniItems = base;
        renderOmniboxItemsIntoDom();
      } catch {}
    }, 110);
  }
}

/* ==================== TAB ISLANDS, HOVER CARD, MEMORY SAVER & CONTEXT MENU ==================== */

function autoGroupTabIslands() {
  const domainMap = new Map();
  let colorIdx = 0;
  for (const tab of state.tabs) {
    if (tab.isVault || tab.url.startsWith('veynx://')) continue;
    const host = getHostname(tab.url);
    if (!host) continue;
    if (!domainMap.has(host)) { domainMap.set(host, ISLAND_COLORS[colorIdx % ISLAND_COLORS.length]); colorIdx += 1; }
    tab.islandColor = domainMap.get(host);
  }
  scheduleRenderTabLists();
}

function hibernateSingleTab(tab) {
  if (!tab || tab.pinned || !tab.webviewEl || tab.url.startsWith('veynx://') || isSiteAlwaysActive(tab.url)) return false;
  setUiHtml(tab.slotEl, `<div class="tab-home-surface"><div class="home-inner"><h1>Tab Hibernating (RAM Saved)</h1><p>${escapeHtml(tab.url)}</p></div></div>`);
  tab.webviewEl = null;
  tab.webContentsId = null;
  tab.sleeping = true;
  scheduleRenderTabLists();
  return true;
}

function sleepInactiveTabs() {
  let count = 0;
  for (const tab of state.tabs) {
    if (tab.id !== state.activeTabId && !state.paneTabIds.includes(tab.id) && !tab.pinned && !tab.muted) {
      if (hibernateSingleTab(tab)) count += 1;
    }
  }
  scheduleRenderTabLists();
  return count;
}

function hideTabHoverCard() {
  if (state.hoverCardTimer) { clearTimeout(state.hoverCardTimer); state.hoverCardTimer = null; }
  state.hoveredTabId = null;
  state.hoveredTabEl = null;
  $('#tab-hover-card')?.classList.add('hidden');
}

function showTabHoverCard(tabId, anchorEl) {
  const perf = state.userState?.perf || {};
  if (perf.tabHoverCard === false) return;
  if (!anchorEl || !anchorEl.isConnected || state.hoveredTabId !== tabId) return;
  try {
    if (!anchorEl.matches(':hover')) return;
  } catch {
    return;
  }
  const r = anchorEl.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return;

  const tab = getTabById(tabId);
  if (!tab) return;

  const cardEl = $('#tab-hover-card');
  const isTopTab = Boolean(anchorEl.closest('#top-tabstrip'));
  let left;
  let top;
  if (isTopTab) {
    left = Math.max(8, Math.min(window.innerWidth - 260, Math.round(r.left)));
    top = Math.round(r.bottom + 6);
  } else {
    left = Math.min(window.innerWidth - 260, Math.round(r.right + 8));
    top = Math.max(8, Math.min(window.innerHeight - 210, Math.round(r.top)));
  }
  cardEl.style.left = `${left}px`;
  cardEl.style.top = `${top}px`;

  $('#tab-hover-title').textContent = tab.title || 'Tab';
  $('#tab-hover-domain').textContent = tab.isVault ? 'Zero-Trace RAM Partition' : getHostname(tab.url) || tab.url;

  const thumbEl = $('#tab-hover-thumb');
  if (perf.hoverShowPreview !== false && tab.previewThumb) {
    thumbEl.src = tab.previewThumb;
    thumbEl.classList.remove('hidden');
  } else {
    thumbEl.classList.add('hidden');
  }

  const memEl = $('#tab-hover-mem');
  if (perf.hoverShowMemory === false) {
    memEl.classList.add('hidden');
  } else {
    memEl.classList.remove('hidden');
    if (tab.sleeping) {
      memEl.textContent = '메모리 절전 중 (0 MB)';
    } else if (tab.webContentsId) {
      memEl.textContent = '메모리 측정 중...';
      window.veynx.wc.getTabMemory(tab.webContentsId).then((res) => {
        if (!cardEl.classList.contains('hidden')) {
          memEl.textContent = `메모리 사용량: ${res?.ramMB || 42} MB`;
        }
      }).catch(() => {});
    } else {
      memEl.textContent = '내장 Shell 표면';
    }
  }

  cardEl.classList.remove('hidden');
}

function showTabContextMenu(tabId, clientX, clientY) {
  hideTabHoverCard();
  closeAllFloatingPopovers('tab-context-menu');
  const tab = getTabById(tabId);
  if (!tab) return;
  const menu = $('#tab-context-menu');
  const left = Math.max(8, Math.min(window.innerWidth - 220, clientX));
  const top = Math.max(8, Math.min(window.innerHeight - 280, clientY));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  setUiHtml(menu, `
    <button class="ctx-item" data-tctx="reload">${icon('reload')}<span>새로고침</span></button>
    <button class="ctx-item" data-tctx="pin">${icon('pinTab')}<span>${tab.pinned ? '핀 고정 해제' : '탭 상단 고정 (Pin)'}</span></button>
    <button class="ctx-item" data-tctx="dup">${icon('copy')}<span>탭 복제 (Duplicate)</span></button>
    <button class="ctx-item" data-tctx="new-win">${icon('externalLink')}<span>새 창으로 이 탭 분리</span></button>
    <button class="ctx-item" data-tctx="split">${icon('split')}<span>분할 화면(Split)에 배치</span></button>
    <button class="ctx-item" data-tctx="sleep">${icon('sleep')}<span>수동 절전 (RAM 확보)</span></button>
    <div class="ctx-sep"></div>
    <button class="ctx-item" data-tctx="close-others">${icon('close')}<span>고정/현재 탭 외 모두 닫기</span></button>
    <button class="ctx-item" data-tctx="close">${icon('close')}<span>이 탭 닫기</span></button>
  `);
  menu.classList.remove('hidden');

  for (const item of menu.querySelectorAll('[data-tctx]')) {
    item.addEventListener('click', () => {
      const act = item.getAttribute('data-tctx');
      menu.classList.add('hidden');
      if (act === 'reload') {
        if (tab.webviewEl) tab.webviewEl.reload();
        else renderTabSurface(tab);
      } else if (act === 'pin') {
        tab.pinned = !tab.pinned;
        scheduleRenderTabLists();
      } else if (act === 'dup') {
        createTab({ url: tab.url, isVault: tab.isVault, workspace: tab.workspace });
      } else if (act === 'new-win') {
        window.veynx.window.openNew({ url: tab.url, isVault: tab.isVault, workspace: tab.workspace });
        if (state.tabs.length > 1) closeTab(tab.id);
      } else if (act === 'split') {
        if (state.splitMode === 'single') setSplitMode('2col');
        const created = createTab({ url: tab.url, isVault: tab.isVault, workspace: tab.workspace, paneIdx: 1, activate: false });
        state.paneTabIds[1] = created.id;
        syncVisibleSlots();
        updatePaneBars();
      } else if (act === 'sleep') {
        if (tab.id === state.activeTabId) showToast('현재 보고 있는 활성 탭은 절전할 수 없습니다.', true);
        else if (!hibernateSingleTab(tab)) showToast('웹페이지가 로드된 비고정 탭만 절전할 수 있습니다.', true);
        else showToast('탭을 절전 전환하여 RAM을 확보했습니다.');
      } else if (act === 'close-others') {
        const toClose = state.tabs.filter((x) => x.id !== tab.id && !x.pinned && x.workspace === tab.workspace);
        for (const x of toClose) closeTab(x.id);
      } else if (act === 'close') {
        closeTab(tab.id);
      }
    });
  }
}

const lastStandardTabMarkup = new WeakMap();

function renderAllTabLists() {
  const stdList = $('#standard-tab-list');
  const vaultList = $('#vault-tab-list');
  const topList = $('#top-tabs-list');
  const sortPinned = (a, b) => Number(b.pinned) - Number(a.pinned);
  const stdTabs = state.tabs.filter((t) => !t.isVault && t.workspace === state.workspace).sort(sortPinned);
  const vaultTabs = state.tabs.filter((t) => t.isVault).sort(sortPinned);
  const combinedForTop = [...stdTabs, ...vaultTabs].sort(sortPinned);

  const workspaceCount = $('#workspace-tab-count');
  const vaultCount = $('#vault-tab-count');
  if (workspaceCount.textContent !== String(stdTabs.length)) workspaceCount.textContent = String(stdTabs.length);
  if (vaultCount.textContent !== String(vaultTabs.length)) vaultCount.textContent = String(vaultTabs.length);
  // SHRED only matters while vault tabs exist.
  $('#app')?.classList.toggle('has-vault-tabs', vaultTabs.length > 0);

  const buildRow = (tab, cls) => {
    const isActive = tab.id === state.activeTabId;
    const favHtml = tab.isVault ? icon('vault') : getInternalRoute(tab.url) === 'settings' ? icon('settings') : tab.favicon ? `<img src="${escapeHtml(tab.favicon)}" alt="" />` : icon('globe');
    const islandHtml = tab.islandColor && state.userState?.showTabDomainColors !== false ? `<span class="island-dot" style="background:${tab.islandColor}"></span>` : '';
    const sleepHtml = tab.sleeping ? `<span class="sleep-tag">ZZZ</span>` : '';
    const animCls = tab.justAdded ? 'tab-just-added' : '';
    return `
      <div class="${cls} ${animCls} ${tab.isVault ? 'vault' : ''} ${tab.pinned ? 'pinned' : ''} ${isActive ? 'active' : ''} ${tab.sleeping ? 'sleeping' : ''}" data-tab-id="${tab.id}" draggable="true" title="${escapeHtml(tab.title)}">
        ${islandHtml}
        <span class="tab-favicon">${favHtml}</span>
        ${!tab.pinned || cls === 'tab-item' ? `<span class="tab-title">${escapeHtml(tab.title)}</span>` : ''}
        ${sleepHtml}
        ${tab.webContentsId && !tab.pinned ? `<button class="tab-close" data-mute-tab="${tab.id}">${icon(tab.muted ? 'volumeX' : 'volume')}</button>` : ''}
        ${!tab.pinned ? `<button class="tab-close" data-close-tab="${tab.id}">${icon('close')}</button>` : ''}
      </div>`;
  };

  const rebuilt = [];
  const replaceList = (list, markup, cacheable) => {
    if (cacheable && lastStandardTabMarkup.get(list) === markup) return;
    setUiHtml(list, markup);
    if (cacheable) lastStandardTabMarkup.set(list, markup);
    else lastStandardTabMarkup.delete(list);
    rebuilt.push(list);
  };
  replaceList(stdList, stdTabs.map((t) => buildRow(t, 'tab-item')).join(''), true);
  replaceList(vaultList, vaultTabs.length ? vaultTabs.map((t) => buildRow(t, 'tab-item')).join('') : `<div style="padding:6px 8px;color:var(--text-muted);font-size:11.5px;">No Vault tabs</div>`, !vaultTabs.length);
  replaceList(topList, combinedForTop.map((t) => buildRow(t, 'top-tab-pill')).join(''), !vaultTabs.length);

  const rebuiltMatches = (selector) => rebuilt.flatMap((list) => Array.from(list.querySelectorAll(selector)));
  for (const row of rebuiltMatches('.tab-item[data-tab-id], .top-tab-pill[data-tab-id]')) {
    const tid = row.getAttribute('data-tab-id');
    row.addEventListener('dragstart', (e) => {
      state.draggingTabId = tid;
      state.dragDroppedInside = false;
      row.classList.add('dragging');
      hideTabHoverCard();
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', tid);
      }
    });
    row.addEventListener('dragover', (e) => {
      if (!state.draggingTabId || state.draggingTabId === tid) return;
      e.preventDefault();
      row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const srcId = state.draggingTabId;
      state.dragDroppedInside = true;
      if (!srcId || srcId === tid) return;
      const fromIdx = state.tabs.findIndex((t) => t.id === srcId);
      const toIdx = state.tabs.findIndex((t) => t.id === tid);
      if (fromIdx >= 0 && toIdx >= 0) {
        const [moved] = state.tabs.splice(fromIdx, 1);
        state.tabs.splice(toIdx, 0, moved);
        scheduleRenderTabLists();
      }
    });
    row.addEventListener('dragend', (e) => {
      row.classList.remove('dragging');
      for (const r of $$('.drag-over')) r.classList.remove('drag-over');
      const droppedOutside =
        !state.dragDroppedInside &&
        (e.clientX < -16 || e.clientY < -16 || e.clientX > window.innerWidth + 16 || e.clientY > window.innerHeight + 16);
      const dragged = getTabById(state.draggingTabId);
      state.draggingTabId = null;
      if (droppedOutside && dragged) {
        window.veynx.window.openNew({
          url: dragged.url,
          isVault: dragged.isVault,
          workspace: dragged.workspace,
          screenX: e.screenX,
          screenY: e.screenY,
        });
        if (state.tabs.length > 1) closeTab(dragged.id);
      }
    });
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-tab]') || e.target.closest('[data-mute-tab]')) return;
      hideTabHoverCard();
      setActiveTab(tid);
    });
    row.addEventListener('auxclick', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        hideTabHoverCard();
        closeTab(tid);
      }
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showTabContextMenu(tid, e.clientX, e.clientY);
    });
    row.addEventListener('mouseenter', () => {
      if (state.hoverCardTimer) clearTimeout(state.hoverCardTimer);
      state.hoveredTabId = tid;
      state.hoveredTabEl = row;
      state.hoverCardTimer = setTimeout(() => showTabHoverCard(tid, row), 420);
    });
    row.addEventListener('mouseleave', hideTabHoverCard);
    row.addEventListener('pointerleave', hideTabHoverCard);
    row.addEventListener('dblclick', (e) => {
      if (state.userState?.doubleClickCloseTab && !e.target.closest('button')) closeTab(tid);
    });
  }
  for (const muteBtn of rebuiltMatches('[data-mute-tab]')) {
    muteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const tab = getTabById(muteBtn.getAttribute('data-mute-tab'));
      if (tab?.webContentsId) { tab.muted = !tab.muted; await window.veynx.wc.setAudioMuted(tab.webContentsId, tab.muted); scheduleRenderTabLists(); }
    });
  }
  for (const closeBtn of rebuiltMatches('[data-close-tab]')) {
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeTab(closeBtn.getAttribute('data-close-tab')); });
  }
}

function recordStandardHistory(title, url) {
  if (!url || !/^https?:\/\//i.test(url) || state.lockdown) return;
  const filtered = (state.userState.history || []).filter((h) => h.url !== url);
  filtered.unshift({ title: title || url, url, visitedAt: new Date().toISOString() });
  state.userState.history = filtered.slice(0, 120);
  saveUserState();
}

/* ==================== PROCEDURAL FOCUS SOUNDSCAPE SYNTHESIZER ==================== */

function cycleFocusSound() {
  const modes = ['off', 'brown', 'rain', 'gamma'];
  const labels = { off: 'Sound Off', brown: 'Brown Noise', rain: 'Rain Veil', gamma: '40Hz Gamma' };
  const next = modes[(modes.indexOf(state.soundMode) + 1) % modes.length];
  state.soundMode = next;

  if (state.soundEngine) {
    try { state.soundEngine.ctx.close(); } catch {}
    state.soundEngine = null;
  }

  const pill = $('#btn-focus-sound');
  $('#focus-sound-label').textContent = labels[next];
  pill.classList.toggle('active', next !== 'off');

  if (next === 'off' || typeof AudioContext === 'undefined') return;

  try {
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.gain.value = 0.055;
    gain.connect(ctx.destination);

    if (next === 'gamma') {
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.frequency.value = 220;
      oscR.frequency.value = 260;
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.connect(gain);
      oscR.connect(gain);
      oscL.start();
      oscR.start();
    } else {
      const bufferSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = next === 'brown' ? (lastOut + 0.02 * white) / 1.02 : (lastOut + 0.1 * white) / 1.1;
        data[i] = lastOut * (next === 'brown' ? 3.2 : 1.8);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = next === 'rain' ? 'bandpass' : 'lowpass';
      filter.frequency.value = next === 'rain' ? 1100 : 380;
      src.connect(filter);
      filter.connect(gain);
      src.start();
    }
    state.soundEngine = { ctx };
  } catch {}
}

/* ==================== DETERMINISTIC VISUAL QR MATRIX & CLEAN SHARE ==================== */

function generateMatrixSvg(inputText) {
  const str = String(inputText || 'Tau');
  let seed = 2166136261;
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const n = 21;
  const isFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const finderBit = (r, c) => {
    const lr = r < 7 ? r : r >= n - 7 ? r - (n - 7) : r;
    const lc = c < 7 ? c : c >= n - 7 ? c - (n - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return 1;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return 1;
    return 0;
  };
  let rects = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let dark = 0;
      if (isFinder(r, c)) {
        dark = finderBit(r, c);
      } else {
        seed ^= (r * 31 + c * 17);
        seed = Math.imul(seed, 1664525) + 1013904223;
        dark = (seed >>> 29) & 1;
      }
      if (dark) rects += `<rect x="${c}" y="${r}" width="1" height="1" fill="#090C14"/>`;
    }
  }
  return `<svg viewBox="0 0 ${n} ${n}" width="72" height="72" shape-rendering="crispEdges">${rects}</svg>`;
}

const POPOVER_IDS = [
  'workspace-popover',
  'security-popover',
  'downloads-popover',
  'share-popover',
  'translate-popover',
  'main-menu-popover',
  'password-save-popover',
  'keychain-fill-popover',
  'extension-popup-popover',
  'tab-context-menu',
  'quicklaunch-context-menu',
  'rail-site-menu',
  'rail-add-popover',
  'omnibox-dropdown',
];

function closeAllFloatingPopovers(exceptId = null) {
  for (const id of POPOVER_IDS) {
    if (id !== exceptId) $(`#${id}`)?.classList.add('hidden');
  }
}

function toggleSharePopover() {
  const pop = $('#share-popover');
  const willOpen = pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'share-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) return;
  const tab = getActiveTab();
  const raw = tab?.url && !isInternalUrl(tab.url) ? tab.url : 'https://github.com';
  const clean = scrubClientUrl(raw);
  $('#share-clean-url').textContent = clean;
  setUiHtml($('#qr-svg-wrap'), generateMatrixSvg(clean));
  pop.dataset.cleanUrl = clean;
  pop.dataset.cleanTitle = tab?.title || 'Tau Page';
}

/* ==================== GOOGLE TRANSLATE LANGUAGE PICKER POPOVER ==================== */

const TRANSLATE_LANGUAGES = [
  { code: 'ko', native: '한국어', label: 'Korean' },
  { code: 'en', native: 'English', label: '영어' },
  { code: 'ja', native: '日本語', label: '일본어' },
  { code: 'zh-CN', native: '中文 (简体)', label: '중국어 간체' },
  { code: 'zh-TW', native: '中文 (繁體)', label: '중국어 번체' },
  { code: 'es', native: 'Español', label: '스페인어' },
  { code: 'fr', native: 'Français', label: '프랑스어' },
  { code: 'de', native: 'Deutsch', label: '독일어' },
  { code: 'it', native: 'Italiano', label: '이탈리아어' },
  { code: 'pt', native: 'Português', label: '포르투갈어' },
  { code: 'ru', native: 'Русский', label: '러시아어' },
  { code: 'vi', native: 'Tiếng Việt', label: '베트남어' },
  { code: 'th', native: 'ภาษาไทย', label: '태국어' },
  { code: 'id', native: 'Bahasa Indonesia', label: '인도네시아어' },
  { code: 'ar', native: 'العربية', label: '아랍어' },
  { code: 'hi', native: 'हिन्दी', label: '힌디어' },
  { code: 'nl', native: 'Nederlands', label: '네덜란드어' },
  { code: 'pl', native: 'Polski', label: '폴란드어' },
  { code: 'tr', native: 'Türkçe', label: '터키어' },
  { code: 'uk', native: 'Українська', label: '우크라이나어' },
];

function getTranslateLangMeta(codeOrName) {
  const q = String(codeOrName || 'ko').trim().toLowerCase();
  return (
    TRANSLATE_LANGUAGES.find(
      (l) => l.code.toLowerCase() === q || l.native.toLowerCase() === q || l.label.toLowerCase() === q
    ) || TRANSLATE_LANGUAGES[0]
  );
}

let translateBusy = false;

function renderTranslatePopover(filterText = '') {
  const tab = getActiveTab();
  const preferred = getTranslateLangMeta(state.userState?.translateTarget || getLanguageMeta(getLanguage()).targetName);
  const activeCode = tab?.translated ? (tab.translatedLang || preferred.code) : null;

  const srcPill = $('#translate-source-pill');
  const tgtBadge = $('#translate-target-badge');
  if (srcPill) {
    if (tab?.translated && tab?.detectedSourceLang && tab.detectedSourceLang !== 'auto') {
      const srcMeta = getTranslateLangMeta(tab.detectedSourceLang);
      srcPill.textContent = `감지됨: ${srcMeta.native}`;
    } else {
      srcPill.textContent = '자동 감지';
    }
  }
  if (tgtBadge) {
    const shown = activeCode ? getTranslateLangMeta(activeCode) : preferred;
    tgtBadge.textContent = shown.native;
  }

  const quickCodes = ['ko', 'en', 'ja'];
  if (!quickCodes.includes(preferred.code)) quickCodes.push(preferred.code);
  if (activeCode && !quickCodes.includes(activeCode)) quickCodes.push(activeCode);

  const pillsEl = $('#translate-quick-pills');
  if (pillsEl) {
    const origBtn = `<button class="translate-pill ${!tab?.translated ? 'active' : ''}" data-trans-action="original" ${translateBusy ? 'disabled' : ''}>원본</button>`;
    const langBtns = quickCodes
      .map((code) => {
        const meta = getTranslateLangMeta(code);
        const isActive = activeCode === meta.code;
        return `<button class="translate-pill ${isActive ? 'active' : ''}" data-trans-lang="${meta.code}" ${translateBusy ? 'disabled' : ''}>${escapeHtml(meta.native)}</button>`;
      })
      .join('');
    setUiHtml(pillsEl, origBtn + langBtns);
    pillsEl.querySelector('[data-trans-action="original"]')?.addEventListener('click', () => restorePageTranslation());
    for (const b of pillsEl.querySelectorAll('[data-trans-lang]')) {
      b.addEventListener('click', () => runPageTranslation(b.getAttribute('data-trans-lang')));
    }
  }

  const gridEl = $('#translate-lang-grid');
  if (gridEl) {
    const q = String(filterText || '').trim().toLowerCase();
    const list = TRANSLATE_LANGUAGES.filter(
      (l) => !q || l.native.toLowerCase().includes(q) || l.label.toLowerCase().includes(q) || l.code.toLowerCase().includes(q)
    );
    setUiHtml(gridEl, list
      .map(
        (l) => `
        <button class="translate-lang-item ${(activeCode || preferred.code) === l.code ? 'active' : ''}" data-pick-trans-lang="${l.code}" ${translateBusy ? 'disabled' : ''}>
          <span>${escapeHtml(l.native)}</span>
          <span class="translate-lang-sub">${escapeHtml(l.label)}</span>
        </button>`
      )
      .join(''));
    for (const item of gridEl.querySelectorAll('[data-pick-trans-lang]')) {
      item.addEventListener('click', () => runPageTranslation(item.getAttribute('data-pick-trans-lang')));
    }
  }

  const statusEl = $('#translate-status-text');
  const restoreBtn = $('#btn-translate-restore');
  if (restoreBtn) restoreBtn.classList.toggle('hidden', !tab?.translated);
  const chkPreserve = $('#chk-translate-preserve-code');
  if (chkPreserve) chkPreserve.checked = state.userState?.preserveCodeOnTranslate !== false;

  if (statusEl && !translateBusy) {
    if (!tab?.webContentsId) {
      statusEl.textContent = '웹페이지 탭에서 원하는 언어를 선택하면 즉시 번역됩니다.';
    } else if (tab.translated) {
      const m = getTranslateLangMeta(tab.translatedLang || preferred.code);
      statusEl.textContent = `${m.native}로 번역됨 (${tab.translatedCount || 0}개 항목)`;
    } else {
      statusEl.textContent = '번역할 언어를 선택하세요.';
    }
  }
}

function toggleTranslatePopover(forceOpen = null) {
  const pop = $('#translate-popover');
  const willOpen = forceOpen !== null ? Boolean(forceOpen) : pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'translate-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) return;
  const searchInp = $('#inp-translate-lang-search');
  if (searchInp) searchInp.value = '';
  renderTranslatePopover('');
}

async function runPageTranslation(langCode) {
  const meta = getTranslateLangMeta(langCode);
  state.userState.translateTarget = meta.code;
  saveUserState();

  const tab = getActiveTab();
  if (!tab?.webContentsId) {
    renderTranslatePopover($('#inp-translate-lang-search')?.value || '');
    showToast(`기본 번역 언어를 ${meta.native}(으)로 설정했습니다. 웹페이지에서 바로 번역됩니다.`);
    return;
  }

  translateBusy = true;
  const statusEl = $('#translate-status-text');
  if (statusEl) statusEl.textContent = `${meta.native}로 번역 중...`;
  renderTranslatePopover($('#inp-translate-lang-search')?.value || '');

  const btn = $('#btn-translate-page');
  if (btn) btn.disabled = true;
  try {
    const res = await window.veynx.ai.translatePage(
      tab.webContentsId,
      meta.code,
      state.userState.preserveCodeOnTranslate !== false
    );
    if (res?.ok) {
      tab.translated = true;
      tab.translatedLang = meta.code;
      tab.translatedCount = res.count || 0;
      tab.detectedSourceLang = res.detectedSource || 'auto';
      syncChromeToActiveTab();
      showToast(`${meta.native} 번역 완료 (${res.count || 0}개 항목)`);
    } else {
      showToast(`번역 실패: ${res?.error || '알 수 없는 오류'}`, true);
    }
  } finally {
    translateBusy = false;
    if (btn) btn.disabled = false;
    renderTranslatePopover($('#inp-translate-lang-search')?.value || '');
  }
}

async function restorePageTranslation() {
  const tab = getActiveTab();
  if (!tab?.webContentsId || !tab.translated) {
    if (tab) { tab.translated = false; tab.translatedLang = null; }
    renderTranslatePopover($('#inp-translate-lang-search')?.value || '');
    return;
  }
  const res = await window.veynx.ai.restorePage(tab.webContentsId);
  if (!res?.ok) tab.webviewEl?.reload();
  tab.translated = false;
  tab.translatedLang = null;
  tab.translatedCount = 0;
  syncChromeToActiveTab();
  renderTranslatePopover($('#inp-translate-lang-search')?.value || '');
  showToast('원본 페이지로 복원했습니다.');
}

/* ==================== 3-DOT ZEN / CHROME MAIN MENU ==================== */

function updateMainMenuZoomLabel() {
  const tab = getActiveTab();
  const el = $('#mm-zoom-val');
  if (el) el.textContent = `${Math.round((tab?.zoom || 1) * 100)}%`;
}

function renderMainMenuSubmenu(kind, anchorEl) {
  const sub = $('#mm-submenu');
  if (!sub) return;
  if (!kind) {
    sub.classList.add('hidden');
    for (const r of $$('#main-menu-popover .mm-has-sub')) r.classList.remove('active');
    return;
  }

  for (const r of $$('#main-menu-popover .mm-has-sub')) {
    r.classList.toggle('active', r.getAttribute('data-mm-sub') === kind);
  }

  let html = '';
  if (kind === 'history') {
    const items = (state.userState?.history || []).slice(0, 7);
    html = `<div class="mm-sub-head">최근 방문 기록</div>` +
      (items.length
        ? items.map((h) => `<button class="mm-item" data-mm-open-url="${escapeHtml(h.url)}"><span class="mm-ico">${faviconImg(h.url, 'globe')}</span><span class="mm-lbl" data-no-translate>${escapeHtml(h.title || h.url)}</span></button>`).join('')
        : `<div class="mm-sub-head" style="text-transform:none;font-weight:400;">방문 기록이 없습니다.</div>`) +
      `<div class="mm-sep"></div><button class="mm-item" data-mm-open-url="tau://history"><span class="mm-ico">${icon('clock')}</span><span class="mm-lbl">전체 방문 기록</span><kbd class="mm-kbd">Ctrl+H</kbd></button>` +
      `<button class="mm-item" data-mm-act="clear-history"><span class="mm-ico">${icon('trash')}</span><span class="mm-lbl">방문 기록 지우기</span></button>`;
  } else if (kind === 'bookmarks') {
    const bms = (state.userState?.bookmarks || []).slice(0, 8);
    html = `<div class="mm-sub-head">북마크</div>` +
      `<button class="mm-item" data-mm-act="toggle-bookmark"><span class="mm-ico">${icon('bookmark')}</span><span class="mm-lbl">현재 탭 북마크 추가/제거</span></button>` +
      `<button class="mm-item" data-mm-open-url="tau://bookmarks"><span class="mm-ico">${icon('folder')}</span><span class="mm-lbl">북마크 관리자</span><kbd class="mm-kbd">Ctrl+Shift+B</kbd></button>` +
      `<button class="mm-item" data-mm-act="open-pinboard"><span class="mm-ico">${icon('pin')}</span><span class="mm-lbl">Pinboard 열기</span></button>` +
      `<div class="mm-sep"></div>` +
      (bms.length
        ? bms.map((b) => `<button class="mm-item" data-mm-open-url="${escapeHtml(b.url)}"><span class="mm-ico">${faviconImg(b.url, 'starFilled')}</span><span class="mm-lbl" data-no-translate>${escapeHtml(b.title || b.url)}</span></button>`).join('')
        : `<div class="mm-sub-head" style="text-transform:none;font-weight:400;">저장된 북마크가 없습니다.</div>`);
  } else if (kind === 'more-tools') {
    html = `<div class="mm-sub-head">도구 및 개발자</div>` +
      `<button class="mm-item" data-mm-act="devtools"><span class="mm-ico">${icon('code')}</span><span class="mm-lbl">개발자 도구 / 워크벤치</span><kbd class="mm-kbd">F12</kbd></button>` +
      `<button class="mm-item" data-mm-act="inspector"><span class="mm-ico">${icon('inspect')}</span><span class="mm-lbl">요소 검사 HUD</span><kbd class="mm-kbd">Ctrl+Shift+C</kbd></button>` +
      `<button class="mm-item" data-mm-act="ai-summary"><span class="mm-ico">${icon('spark')}</span><span class="mm-lbl">이 페이지 AI 요약</span></button>` +
      `<button class="mm-item" data-mm-act="boosts"><span class="mm-ico">${icon('wand')}</span><span class="mm-lbl">Page Boosts</span></button>` +
      `<button class="mm-item" data-mm-act="share"><span class="mm-ico">${icon('qr')}</span><span class="mm-lbl">클린 공유 & QR</span></button>` +
      `<button class="mm-item" data-mm-act="showcase"><span class="mm-ico">${icon('spark')}</span><span class="mm-lbl">기능 쇼케이스 (tau://showcase)</span></button>` +
      `<button class="mm-item" data-mm-act="core-reactor"><span class="mm-ico">${icon('gauge')}</span><span class="mm-lbl">Resource Monitor (RAM/CPU)</span></button>` +
      `<div class="mm-sep"></div><div class="mm-sub-head">보기</div>` +
      `<button class="mm-item" data-mm-act="tab-search"><span class="mm-ico">${icon('search')}</span><span class="mm-lbl">탭 검색</span><kbd class="mm-kbd">Ctrl+Shift+A</kbd></button>` +
      `<button class="mm-item" data-mm-open-url="tau://archive"><span class="mm-ico">${icon('archive')}</span><span class="mm-lbl">보관한 탭</span></button>` +
      `<button class="mm-item" data-mm-click="#btn-autodark"><span class="mm-ico">${icon('moon')}</span><span class="mm-lbl">웹사이트 강제 다크모드</span></button>` +
      `<button class="mm-item" data-mm-click="#btn-split-cycle"><span class="mm-ico">${icon('split')}</span><span class="mm-lbl">분할 화면 순환 (1 / 2 / 4)</span></button>` +
      `<button class="mm-item" data-mm-click="#btn-tab-overview"><span class="mm-ico">${icon('grid')}</span><span class="mm-lbl">탭 그리드 오버뷰</span><kbd class="mm-kbd">Ctrl+Shift+O</kbd></button>` +
      `<button class="mm-item" data-mm-click="#btn-privacy-curtain"><span class="mm-ico">${icon('eyeOff')}</span><span class="mm-lbl">프라이버시 블러 커튼</span><kbd class="mm-kbd">Alt+L</kbd></button>` +
      `<button class="mm-item" data-mm-click="#btn-zen-mode"><span class="mm-ico">${icon('zen')}</span><span class="mm-lbl">포커스 몰입 모드</span><kbd class="mm-kbd">Alt+Z</kbd></button>` +
      `<button class="mm-item" data-mm-click="#btn-glass-quick"><span class="mm-ico">${icon('droplet')}</span><span class="mm-lbl">글래스 투명 빠른 전환</span></button>`;
  } else if (kind === 'help') {
    html = `<div class="mm-sub-head">Tau Browser 정보</div>` +
      `<button class="mm-item" data-mm-act="showcase"><span class="mm-ico">${icon('spark')}</span><span class="mm-lbl">새로운 기능 쇼케이스</span></button>` +
      `<button class="mm-item" data-mm-act="replay-intro"><span class="mm-ico">${icon('rocket')}</span><span class="mm-lbl">초기 설정 마법사 다시 열기</span></button>` +
      `<button class="mm-item" data-mm-act="settings-dev"><span class="mm-ico">${icon('terminal')}</span><span class="mm-lbl">단축키 · 백업 · 진단</span></button>` +
      `<div class="mm-sep"></div>` +
      `<button class="mm-item" data-mm-act="feedback"><span class="mm-ico">${icon('send')}</span><span class="mm-lbl">의견 보내기</span></button>` +
      `<button class="mm-item" data-mm-open-url="tau://whatsnew"><span class="mm-ico">${icon('spark')}</span><span class="mm-lbl">새로운 점</span></button>` +
      `<button class="mm-item" data-mm-open-url="https://tau-browser.vercel.app/changelog"><span class="mm-ico">${icon('book')}</span><span class="mm-lbl">변경 기록 (새로운 점)</span></button>` +
      `<button class="mm-item" data-mm-open-url="https://tau-browser.vercel.app/privacy"><span class="mm-ico">${icon('lock')}</span><span class="mm-lbl">개인정보 처리방침</span></button>`;
  }

  setUiHtml(sub, html);
  sub.classList.remove('hidden');
  if (anchorEl) {
    // Line the submenu up with its row, but keep it fully inside the window.
    const popRect = $('#main-menu-popover')?.getBoundingClientRect();
    const rowRect = anchorEl.getBoundingClientRect();
    if (popRect && rowRect) {
      const subH = sub.offsetHeight;
      let top = rowRect.top - popRect.top - 6;
      top = Math.min(top, window.innerHeight - popRect.top - subH - 8);
      sub.style.top = `${Math.max(8 - popRect.top, top)}px`;
    }
  }

  for (const b of sub.querySelectorAll('[data-mm-open-url]')) {
    b.addEventListener('click', () => {
      const u = b.getAttribute('data-mm-open-url');
      closeAllFloatingPopovers();
      if (u) createTab({ url: u, workspace: state.workspace });
    });
  }
  for (const b of sub.querySelectorAll('[data-mm-act]')) {
    b.addEventListener('click', () => handleMainMenuAction(b.getAttribute('data-mm-act')));
  }
  for (const b of sub.querySelectorAll('[data-mm-click]')) {
    b.addEventListener('click', () => { const target = $(b.getAttribute('data-mm-click')); closeAllFloatingPopovers(); target?.click(); });
  }
}

function toggleMainMenuPopover(forceOpen = null) {
  const pop = $('#main-menu-popover');
  if (!pop) return;
  const willOpen = forceOpen !== null ? Boolean(forceOpen) : pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'main-menu-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) {
    renderMainMenuSubmenu(null);
    return;
  }
  const prof = state.userState?.profile || {};
  const profLbl = $('#mm-profile-label');
  if (profLbl) profLbl.textContent = prof.email ? `${prof.name || 'User'} · ${prof.email}` : '동기화 및 데이터 저장';
  updateMainMenuZoomLabel();
  renderMainMenuSubmenu(null);
}

async function handleMainMenuAction(act) {
  const tab = getActiveTab();
  closeAllFloatingPopovers();
  if (act === 'new-tab') createTab({ url: 'tau://home', workspace: state.workspace });
  else if (act === 'new-window') window.veynx.window.openNew({ url: 'tau://home', workspace: state.workspace });
  else if (act === 'new-blank-window') window.veynx.window.openNew({ url: 'about:blank', workspace: state.workspace });
  else if (act === 'new-private-window') window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
  else if (act === 'downloads') createTab({ url: 'tau://downloads', workspace: state.workspace });
  else if (act === 'passwords') openSettingsTab('autofill');
  else if (act === 'extensions') openHub('extensions');
  else if (act === 'print') {
    if (tab?.webContentsId) await window.veynx.wc.print(tab.webContentsId);
    else window.print();
  } else if (act === 'save-page') {
    if (!tab?.webContentsId) { showToast('웹페이지 탭에서만 페이지를 저장할 수 있습니다.', true); return; }
    const res = await window.veynx.wc.savePage(tab.webContentsId, tab.title || 'page');
    if (res?.ok) showToast(`페이지 저장 완료: ${res.filePath}`);
  } else if (act === 'translate') toggleTranslatePopover(true);
  else if (act === 'find') {
    if (!tab?.webContentsId) { showToast('웹페이지 탭에서만 페이지 내 검색을 사용할 수 있습니다.', true); return; }
    $('#find-bar').classList.remove('hidden');
    $('#find-input').focus();
    $('#find-input').select();
  } else if (act === 'settings') openSettingsTab('general');
  else if (act === 'settings-dev') openSettingsTab('developer');
  else if (act === 'devtools') toggleDevDrawer();
  else if (act === 'inspector') {
    if (!tab?.webContentsId) { showToast('웹페이지 탭에서 요소 검사를 사용할 수 있습니다.', true); return; }
    toggleDevInspectorOverlay(tab);
  } else if (act === 'boosts') openHub('boosts');
  else if (act === 'ai-summary') { toggleAiDrawer(true); sendAiPrompt('Summarize this webpage cleanly.', 'summarize'); }
  else if (act === 'share') toggleSharePopover();
  else if (act === 'showcase') openShowcaseTab();
  else if (act === 'core-reactor') openHub('gx');
  else if (act === 'replay-intro') openOnboardingWizard(0, { showIntro: true });
  else if (act === 'toggle-bookmark') $('#btn-bookmark-toggle')?.click();
  else if (act === 'open-pinboard') openHub('pinboard');
  else if (act === 'clear-history') {
    state.userState.history = [];
    saveUserState();
    if (tab && getInternalRoute(tab.url) === 'home') renderTabHomeSurface(tab);
    showToast('방문 기록을 모두 지웠습니다.');
  } else if (act === 'exit') {
    await window.veynx.window.quitApp();
  }
}

/* ==================== KEYCHAIN SITE AUTOFILL POPOVER ==================== */

async function toggleKeychainFillPopover() {
  const pop = $('#keychain-fill-popover');
  const willOpen = pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'keychain-fill-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) return;

  const tab = getActiveTab();
  const afCfg = state.userState?.autofill || {};
  const listEl = $('#kc-fill-list');

  if (tab?.isVault) {
    setUiHtml(listEl, `<div class="audit-item"><strong>보안탭(Vault) 보호 활성</strong><span>Zero-Trace 보안탭에서는 자동 완성이 차단되어 있습니다.</span></div>`);
    return;
  }

  const af = await window.veynx.keychain.getSiteAutofill(tab?.url || '');
  const rows = [];

  for (const cred of af.credentials || []) {
    rows.push({
      label: `${cred.displayName} · ${cred.username}`,
      sub: '비밀번호 자동 입력',
      fill: { kind: 'password', id: cred.id },
    });
  }
  for (const addr of af.addresses || []) {
    rows.push({
      label: `주소 · ${addr.fullName}`,
      sub: `${addr.street} ${addr.email}`,
      fill: { kind: 'address', id: addr.id },
    });
  }
  for (const card of af.cards || []) {
    rows.push({
      label: `카드 · ${card.label} (•••• ${card.last4})`,
      sub: `${card.holder} ${card.expMonth}/${card.expYear}`,
      fill: { kind: 'card', id: card.id },
    });
  }

  setUiHtml(listEl, rows.length
    ? rows.map((r, i) => `
        <div class="audit-item" style="flex-direction:row;align-items:center;justify-content:space-between;gap:8px;">
          <div style="min-width:0;flex:1;"><strong>${escapeHtml(r.label)}</strong><br/><span>${escapeHtml(r.sub)}</span></div>
          <button class="apple-pill-btn primary" data-kc-fill-idx="${i}">입력</button>
        </div>`).join('')
    : `<div class="audit-item"><strong>일치하는 키체인 항목 없음</strong><span>비밀번호 · 자동 완성 관리에서 항목을 추가하거나 Chrome CSV를 가져오세요.</span></div>`);

  for (const b of listEl.querySelectorAll('[data-kc-fill-idx]')) {
    b.addEventListener('click', () => {
      const idx = Number(b.getAttribute('data-kc-fill-idx'));
      const item = rows[idx];
      if (item?.fill && tab?.webContentsId && !tab.isVault && afCfg.autoFillForms !== false) {
        // All autofill payloads (passwords, addresses, cards) go through main process to validate real tab URL.
        window.veynx.keychain.fill(tab.webContentsId, item.fill.kind, item.fill.id).then((r) => {
          if (r?.insecure) showToast('암호화되지 않은 페이지(http)에는 자동 입력하지 않습니다.', true);
          else if (r?.authFailed) showToast('본인 확인이 취소되었거나 실패했습니다.', true);
        }).catch(() => {});
      }
      pop.classList.add('hidden');
    });
  }
}

/* ==================== MODULAR HUB (SIDESTAGE / PINDECK / REACTOR / BOOSTS) ==================== */

// Drag the drawer's right edge to resize it; the width is remembered per hub.
function initHubResize() {
  const handle = $('#hub-resize');
  const drawer = $('#hub-drawer');
  if (!handle || !drawer) return;
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = drawer.getBoundingClientRect().width;
    document.body.classList.add('hub-resizing');
    const move = (ev) => {
      const w = Math.max(280, Math.min(startW + ev.clientX - startX, Math.round(window.innerWidth * 0.6)));
      drawer.style.width = `${w}px`;
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      document.body.classList.remove('hub-resizing');
      if (state.hubOpen && state.userState) {
        state.userState.hubWidths = { ...(state.userState.hubWidths || {}), [state.hubOpen]: Math.round(drawer.getBoundingClientRect().width) };
        saveUserState();
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up, { once: true });
    handle.addEventListener('pointercancel', up, { once: true });
  });
}

function openHub(hubKey) {
  const same = state.hubOpen === hubKey;
  state.hubOpen = same ? null : hubKey;
  $('#hub-drawer').classList.toggle('hidden', !state.hubOpen);
  for (const b of $$('[data-hub]')) b.classList.toggle('active', b.getAttribute('data-hub') === state.hubOpen);
  for (const body of $$('.hub-body')) body.classList.toggle('hidden', body.id !== `hub-${state.hubOpen}`);

  if (state.gxPollTimer) { clearInterval(state.gxPollTimer); state.gxPollTimer = null; }
  if (!state.hubOpen) return;

  const titles = { webpanel: t('railWebPanel'), pinboard: t('railPinboard'), reading: t('railReading'), gx: t('railGx'), boosts: t('railBoosts') };
  $('#hub-title').textContent = titles[state.hubOpen] || 'Tau Hub';

  // The web panel needs room for real sites (most need 360px+); other hubs stay compact.
  const savedW = Number(state.userState?.hubWidths?.[state.hubOpen]) || (state.hubOpen === 'webpanel' ? 420 : 320);
  $('#hub-drawer').style.width = `${Math.max(280, Math.min(savedW, Math.round(window.innerWidth * 0.6)))}px`;
  if (state.hubOpen === 'webpanel') {
    const host = $('#wp-webview-host');
    if (!host.querySelector('webview')) {
      const wv = document.createElement('webview');
      wv.setAttribute('partition', 'persist:veynx');
      wv.src = 'https://devdocs.io';
      host.appendChild(wv);
    }
    renderFlowList();
  } else if (state.hubOpen === 'pinboard') renderPinboardList();
  else if (state.hubOpen === 'reading') renderReadingList();
  else if (state.hubOpen === 'gx') { refreshGxMetrics(); state.gxPollTimer = setInterval(refreshGxMetrics, 1800); }
  else if (state.hubOpen === 'boosts') { renderBoostsPanel(); renderSnapshotsList(); }
}

function renderBoostsPanel() {
  const host = getBoostHostKey(getActiveTab());
  $('#boost-host-badge').textContent = host.toUpperCase();
  const cfg = state.userState?.pageBoosts?.[host] || { presetIds: [], customCss: '' };
  for (const btn of $$('[data-boost-preset]')) {
    btn.classList.toggle('active', (cfg.presetIds || []).includes(btn.getAttribute('data-boost-preset')));
  }
  $('#boost-custom-css').value = cfg.customCss || '';
}

function renderSnapshotsList() {
  const list = (state.userState?.snapshots || []).filter((s) => s && Array.isArray(s.tabs));
  setUiHtml($('#snapshot-list'), list.length
    ? list.map((s) => `
      <div class="audit-item">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <strong>${escapeHtml(s.name || 'Snapshot')} (${s.tabs.length} tabs)</strong>
          <div style="display:flex;gap:4px;">
            <button class="chip-btn xs accent" data-snap-restore="${escapeHtml(s.id)}">복원</button>
            <button class="chip-btn xs" data-snap-del="${escapeHtml(s.id)}">삭제</button>
          </div>
        </div>
        <span>${s.createdAt ? new Date(s.createdAt).toLocaleString(uiLocale()) : ''}</span>
      </div>`).join('')
    : `<div class="audit-item">저장된 스냅샷이 없습니다.</div>`);

  for (const b of $$('[data-snap-restore]')) {
    b.addEventListener('click', () => {
      const snap = (state.userState.snapshots || []).find((x) => x.id === b.getAttribute('data-snap-restore'));
      if (snap) snap.tabs.forEach((tInfo, idx) => createTab({ url: tInfo.url, workspace: tInfo.workspace, activate: idx === 0 }));
    });
  }
  for (const b of $$('[data-snap-del]')) {
    b.addEventListener('click', () => {
      state.userState.snapshots = (state.userState.snapshots || []).filter((x) => x.id !== b.getAttribute('data-snap-del'));
      saveUserState();
      renderSnapshotsList();
    });
  }
}

async function refreshGxMetrics() {
  const m = await window.veynx.gx.getMetrics();
  if (!m) return;
  $('#gx-ram-val').textContent = `${m.ramMB} MB`;
  $('#gx-cpu-val').textContent = `${m.cpuPercent}%`;
  $('#gx-proc-val').textContent = String(m.processCount);
  $('#gx-sys-val').textContent = `${m.freeRamGB} / ${m.totalRamGB} GB`;
}

function renderFlowList() {
  setUiHtml($('#flow-list'), (state.userState.flowNotes || [])
    .map((f) => `<div class="audit-item"><strong>${escapeHtml(f.text)}</strong><span>${new Date(f.ts).toLocaleTimeString(uiLocale())}</span></div>`)
    .join(''));
}

function renderPinboardList() {
  setUiHtml($('#pinboard-list'), (state.userState.pinboards || [])
    .map((p) => `<div class="ext-card"><div class="ext-card-body"><div class="ext-card-name">${escapeHtml(p.title)}</div><div class="ext-card-meta">${escapeHtml(p.tag)} · ${escapeHtml(p.url)}</div></div><button class="chip-btn" data-pin-open="${escapeHtml(p.url)}">Open</button></div>`)
    .join(''));
  for (const b of $$('[data-pin-open]')) b.addEventListener('click', () => createTab({ url: b.getAttribute('data-pin-open') }));
}

function renderReadingList() {
  setUiHtml($('#reading-list'), (state.userState.readingList || [])
    .map((r) => `<div class="ext-card"><div class="ext-card-body"><div class="ext-card-name" style="${r.done ? 'text-decoration:line-through;opacity:0.6' : ''}">${escapeHtml(r.title)}</div><div class="ext-card-meta">${escapeHtml(r.url)}</div></div><button class="chip-btn" data-rl-open="${escapeHtml(r.url)}">Read</button><button class="chip-btn" data-rl-done="${escapeHtml(r.id)}">${r.done ? 'Undo' : 'Done'}</button></div>`)
    .join(''));
  for (const b of $$('[data-rl-open]')) b.addEventListener('click', () => createTab({ url: b.getAttribute('data-rl-open') }));
  for (const b of $$('[data-rl-done]')) b.addEventListener('click', () => {
    const item = state.userState.readingList.find((x) => x.id === b.getAttribute('data-rl-done'));
    if (item) item.done = !item.done;
    saveUserState();
    renderReadingList();
  });
}

/* ==================== QUICKPEEK, PUREREAD, OVERVIEW, CURTAIN & ONBOARDING ==================== */

function openZenGlance(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return; }
  if (!/^https?:$/i.test(u.protocol)) return;
  if (getActiveTab()?.isVault) {
    createTab({ url: u.href, isVault: true });
    return;
  }
  $('#glance-url-label').textContent = u.href;
  const host = $('#glance-host');
  setUiHtml(host, '');
  const wv = document.createElement('webview');
  wv.setAttribute('partition', getActiveTab()?.partition || 'persist:veynx');
  wv.src = u.href;
  host.appendChild(wv);
  $('#glance-overlay').dataset.glanceUrl = u.href;
  $('#glance-overlay').classList.remove('hidden');
}

async function openReaderMode() {
  const tab = getActiveTab();
  if (!tab?.webContentsId) {
    showToast('웹페이지 탭에서만 리더 모드를 사용할 수 있습니다.', true);
    return;
  }
  const res = await window.veynx.wc.getPageContext(tab.webContentsId);
  if (!res.ok || !res.data || !res.data.text?.trim()) {
    showToast('이 페이지에서 읽을 수 있는 본문을 찾지 못했습니다.', true);
    return;
  }
  const d = res.data;
  state.readerPlainText = `${d.title}. ${d.text}`;
  const words = d.text.trim().split(/\s+/).filter(Boolean).length;
  $('#reader-stats').textContent = `· ${words} words · ~${Math.max(1, Math.round(words / 220))} min read`;
  const art = $('#reader-article');
  art.style.fontSize = `${state.readerFontSize}px`;
  setUiHtml(art, `<h1>${escapeHtml(d.title || tab.url)}</h1><p style="opacity:0.65;font-size:12px">${escapeHtml(d.url)}</p><hr style="border-color:var(--border);margin:16px 0"/>${d.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}`);
  $('#reader-overlay').classList.remove('hidden');
}

function openTabOverview() {
  $('#tab-overview-overlay').classList.remove('hidden');
  $('#overview-search').value = '';
  renderTabOverviewGrid('');
  setTimeout(() => $('#overview-search').focus(), 30);
}

function renderTabOverviewGrid(query) {
  const q = String(query || '').trim().toLowerCase();
  const filtered = state.tabs.filter((t) => !q || t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q));
  setUiHtml($('#overview-grid'), filtered
    .map((t) => `<div class="overview-card ${t.id === state.activeTabId ? 'active' : ''}" data-ov-tab="${t.id}"><div class="overview-card-head"><span>${escapeHtml(t.title)}</span><button class="icon-btn xs" data-ov-close="${t.id}">${icon('close')}</button></div><div class="overview-card-url">${escapeHtml(t.isVault ? 'RAM-VAULT ISOLATED' : t.url)}</div></div>`)
    .join(''));
  for (const card of $$('[data-ov-tab]')) card.addEventListener('click', (e) => { if (!e.target.closest('[data-ov-close]')) { setActiveTab(card.getAttribute('data-ov-tab')); $('#tab-overview-overlay').classList.add('hidden'); } });
  for (const btn of $$('[data-ov-close]')) btn.addEventListener('click', async (e) => { e.stopPropagation(); await closeTab(btn.getAttribute('data-ov-close')); renderTabOverviewGrid($('#overview-search').value); });
}

function togglePrivacyCurtain(force) {
  const el = $('#privacy-curtain');
  el.classList.toggle('hidden', typeof force === 'boolean' ? !force : !el.classList.contains('hidden'));
}

function resetIdleTimer() {
  const now = Date.now();
  if (now - state.lastIdleResetAt < 3000) return;
  state.lastIdleResetAt = now;
  if (state.idleTimer) clearTimeout(state.idleTimer);
  const mins = state.userState?.autoCurtainMinutes || 0;
  if (mins > 0) {
    state.idleTimer = setTimeout(() => togglePrivacyCurtain(true), mins * 60000);
  }
}

const OB_STEP_COPY = [
  { title: '기본 언어와 검색을 맞춰볼까요', desc: '시스템 언어를 자동 감지해 가장 자연스러운 환경을 준비했습니다.' },
  { title: '브라우저의 색과 투명도를 고르세요', desc: '포인트 색상과 그라데이션, 유리 투명도를 실시간으로 조절합니다.' },
  { title: '기존 Chrome 데이터와 레이아웃', desc: '북마크·방문 기록·비밀번호를 가져오고 작업 공간 형태를 정합니다.' },
  { title: '모션 물리와 프리로드 가속', desc: '애니메이션 곡선과 비활성 탭 절전으로 빠르고 가볍게 유지합니다.' },
  { title: '보안·키체인 최종 점검', desc: '설정을 마치면 Tau의 핵심 기능을 담은 쇼케이스로 이동합니다.' },
];

async function openOnboardingWizard(step = 0, { showIntro = true } = {}) {
  state.onboardingStep = Math.max(0, Math.min(4, Number(step || 0)));
  state.onboardingIntroVisible = Boolean(showIntro);
  $('#onboarding-overlay').classList.remove('hidden');
  $('#ob-frame-shell')?.classList.toggle('is-fullscreen', !state.onboardingIntroVisible);
  $('#ob-intro-stage')?.classList.toggle('hidden', !state.onboardingIntroVisible);
  $('#ob-intro-stage')?.classList.remove('ob-fading-out');
  $('#ob-wizard-card')?.classList.toggle('hidden', state.onboardingIntroVisible);

  // Sync system locale badge & local Chrome profiles for Step 1 & Step 2
  window.veynx.i18n.getSystemLocale?.().then((sys) => {
    const b = $('#ob-detected-locale-badge');
    if (b && sys) b.textContent = `${sys.rawLocale || sys.detected} (${sys.detected.toUpperCase()})`;
  }).catch(() => {});

  window.veynx.chromeImport?.scanProfiles().then((list) => {
    state.chromeProfiles = list || [];
    const sel = $('#ob-chrome-prof-select');
    const desc = $('#ob-chrome-prof-desc');
    if (sel) {
      setUiHtml(sel, state.chromeProfiles.length
        ? state.chromeProfiles.map((p) => `<option value="${escapeHtml(p.dirName)}">${escapeHtml(p.name)}${p.email ? ` (${escapeHtml(p.email)})` : ''}</option>`).join('')
        : '<option value="">Chrome 프로필 없음</option>');
    }
    if (desc) {
      desc.textContent = state.chromeProfiles.length
        ? `${state.chromeProfiles.length}개의 Chrome 프로필을 찾았습니다. 지금 가져올 수 있습니다.`
        : '설치된 Chrome 프로필이 없더라도 CSV 파일로 비밀번호를 가져올 수 있습니다.';
    }
  }).catch(() => {});

  window.veynx.extensions.scanChrome().then((list) => {
    const el = $('#ob-chrome-ext-summary');
    if (el) el.textContent = `로컬 시스템에서 ${list.length}개의 호환 확장프로그램이 감지되었습니다.`;
  }).catch(() => {});

  renderOnboardingStep('next');
}

function renderOnboardingStep(dir = 'next') {
  const step = Math.max(0, Math.min(4, Number(state.onboardingStep || 0)));
  state.onboardingStep = step;
  for (const sec of $$('.ob-step')) {
    const isTarget = Number(sec.dataset.step) === step;
    sec.classList.toggle('hidden', !isTarget);
    sec.classList.toggle('dir-prev', isTarget && dir === 'prev');
  }
  for (const dot of $$('.ob-dot')) dot.classList.toggle('active', Number(dot.dataset.obStep) === step);
  if ($('#ob-step-counter')) $('#ob-step-counter').textContent = `0${step + 1} / 05`;
  const copy = OB_STEP_COPY[step] || OB_STEP_COPY[0];
  if ($('#ob-left-title')) $('#ob-left-title').textContent = copy.title;
  if ($('#ob-left-desc')) $('#ob-left-desc').textContent = copy.desc;
  $('#btn-ob-prev').disabled = step === 0;
  $('#btn-ob-next').classList.toggle('hidden', step === 4);
  $('#btn-ob-finish').classList.toggle('hidden', step !== 4);

  if (step === 1) {
    mountColorGradientStudio($('#ob-color-studio-mount'));
    $('#ob-pill-glass-all')?.classList.toggle('active', Boolean(state.userState?.appearance?.glassEnabled));
    $('#ob-pill-glass-top')?.classList.toggle('active', Boolean(state.userState?.appearance?.transparentTopbar));
    $('#ob-pill-glass-side')?.classList.toggle('active', Boolean(state.userState?.appearance?.transparentSidebar));
  }

  const curLang = getLanguage();
  if ($('#ob-auto-lang-toggle')) $('#ob-auto-lang-toggle').checked = state.userState?.languageMode !== 'manual';
  const langContainer = $('#ob-lang-choices');
  if (langContainer) {
    setUiHtml(langContainer, SUPPORTED_LANGUAGES.map((l) => `<button class="ob-choice ${curLang === l.code ? 'active' : ''}" data-ob-lang="${l.code}"><strong>${escapeHtml(l.nativeName)}</strong><span>${escapeHtml(l.englishName)}</span></button>`).join(''));
    for (const b of langContainer.querySelectorAll('[data-ob-lang]')) {
      b.addEventListener('click', () => applyLanguage(b.getAttribute('data-ob-lang'), true, 'manual'));
    }
  }

  const appCfg = state.userState.appearance;
  const motCfg = state.userState.motion;
  const perfCfg = state.userState.perf || {};
  const afCfg = state.userState.autofill || {};
  for (const b of $$('[data-ob-search]')) b.classList.toggle('active', b.dataset.obSearch === state.userState.searchEngine);
  for (const b of $$('[data-ob-layout]')) b.classList.toggle('active', b.dataset.obLayout === appCfg.layout);
  for (const b of $$('[data-ob-theme]')) b.classList.toggle('active', b.dataset.obTheme === appCfg.theme);
  if ($('#ob-glass-toggle')) $('#ob-glass-toggle').checked = Boolean(appCfg.glassEnabled);
  if ($('#ob-glass-topbar-toggle')) $('#ob-glass-topbar-toggle').checked = Boolean(appCfg.transparentTopbar);
  if ($('#ob-glass-sidebar-toggle')) $('#ob-glass-sidebar-toggle').checked = Boolean(appCfg.transparentSidebar);
  for (const b of $$('[data-ob-style]')) b.classList.toggle('active', b.dataset.obStyle === motCfg.style);
  for (const b of $$('[data-ob-intensity]')) {
    const on = b.dataset.obIntensity === motCfg.intensity;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  }
  if ($('#ob-mem-saver-toggle')) $('#ob-mem-saver-toggle').checked = perfCfg.memorySaver !== false;
  if ($('#ob-ext-preload-toggle')) $('#ob-ext-preload-toggle').checked = perfCfg.preloadMode === 'extended';
  if ($('#ob-autofill-toggle')) $('#ob-autofill-toggle').checked = afCfg.autoFillForms !== false;
  if ($('#ob-shred-exit-toggle')) $('#ob-shred-exit-toggle').checked = state.userState.shredVaultOnExit !== false;
}

function finishOnboarding({ openShowcase = true } = {}) {
  state.userState.onboardingCompleted = true;
  saveUserState(true);
  $('#onboarding-overlay').classList.add('hidden');
  $('#ob-frame-shell')?.classList.remove('is-fullscreen');
  $('#ob-intro-stage')?.classList.add('hidden');
  $('#ob-wizard-card')?.classList.add('hidden');
  if (openShowcase) openShowcaseTab();
}

/* ==================== SECURITY, DOWNLOADS & EXTENSIONS ==================== */

async function changeVaultProxy(mode, customRules = '') {
  if (state.securitySnapshot?.torStatus === 'connecting') return;
  const rules = String(customRules || state.userState?.vaultChainProxy || state.securitySnapshot?.vaultProxyRules || '').trim();
  if (mode === 'tor' || mode === 'tor-chain') {
    if (mode === 'tor-chain' && !rules) {
      $('#vault-chain-row')?.classList.remove('hidden');
      $('#vault-chain-rules')?.focus();
      showToast('출구 프록시 주소(예: socks5://host:1080)를 입력하세요.', true);
      return;
    }
    if (mode === 'tor-chain' && state.userState) {
      state.userState.vaultChainProxy = rules;
      saveUserState();
    }
    renderTorControls({ vaultProxyMode: mode, torStatus: 'connecting' });
  }
  try {
    const result = await window.veynx.security.setVaultProxy({ mode, rules });
    renderSecuritySnapshot(result);
    if (result?.error) showToast(result.error, true);
  } catch {
    renderTorControls({ vaultProxyMode: mode, torStatus: 'error' });
  }
}

function renderTorControls(snapshot) {
  const phase = snapshot?.torStatus || 'off';
  const label = { off: '꺼짐', connecting: 'Tor 연결 중…', connected: 'Tor 연결 확인됨', error: 'Tor 연결 실패 · 보안탭 차단됨' }[phase];
  for (const status of $$('[data-vault-tor-status], #tor-status-tag')) {
    status.textContent = label;
    status.classList.toggle('ok', phase === 'connected');
    status.classList.toggle('err', phase === 'error');
  }
  for (const button of $$('[data-vault-tor-toggle]')) {
    button.textContent = phase === 'connected' ? 'Tor 끄기' : phase === 'error' ? 'Tor 다시 연결' : 'Tor 켜기';
    button.disabled = phase === 'connecting';
    button.setAttribute('aria-pressed', String(phase === 'connected'));
  }
  for (const button of $$('[data-vault-tor-off]')) button.classList.toggle('hidden', phase !== 'error');
  if ($('#vault-proxy-select')) $('#vault-proxy-select').disabled = phase === 'connecting';
}

function renderSecuritySnapshot(snapshot) {
  if (!snapshot) return;
  state.securitySnapshot = snapshot;
  renderTorControls(snapshot);
  const totalBlocked = (snapshot.stats.trackersBlocked || 0) + (snapshot.stats.paramsScrubbed || 0) + (snapshot.stats.deAmpRedirects || 0);
  $('#shield-count').textContent = String(totalBlocked);
  $('#stat-trackers').textContent = String(snapshot.stats.trackersBlocked || 0);
  $('#stat-scrubbed').textContent = String((snapshot.stats.paramsScrubbed || 0) + (snapshot.stats.deAmpRedirects || 0));
  $('#stat-https').textContent = String(snapshot.stats.httpsUpgrades || 0);
  $('#stat-shredded').textContent = String(snapshot.stats.vaultSessionsShredded || 0);
  for (const cb of $$('[data-sec-setting]')) cb.checked = Boolean(snapshot.settings[cb.getAttribute('data-sec-setting')]);
  $('#vault-proxy-select').value = snapshot.vaultProxyMode || 'direct';
  const chainRow = $('#vault-chain-row');
  if (chainRow) chainRow.classList.toggle('hidden', snapshot.vaultProxyMode !== 'tor-chain');
  const chainInp = $('#vault-chain-rules');
  if (chainInp && document.activeElement !== chainInp && (snapshot.vaultProxyRules || state.userState?.vaultChainProxy)) {
    chainInp.value = snapshot.vaultProxyRules || state.userState?.vaultChainProxy || '';
  }
  const logs = snapshot.auditLog || [];
  setUiHtml($('#security-audit-list'), logs.length
    ? logs.slice(0, 20).map((item) => `<div class="audit-item"><strong>${escapeHtml(item.host || item.type)} · ${escapeHtml(item.detail)}</strong><span>${escapeHtml(item.isVault ? 'VAULT RAM' : 'STANDARD')} · ${new Date(item.timestamp).toLocaleTimeString(uiLocale())}</span></div>`).join('')
    : `<div class="audit-item">No blocked trackers yet.</div>`);
}

function renderDownloadsList(list) {
  state.downloads = list || [];
  const el = $('#downloads-list');
  if (!el) return;
  const fmtSpeed = (bps) => {
    if (!bps || bps <= 0) return '';
    return bps >= 1024 * 1024 ? ` · ${(bps / (1024 * 1024)).toFixed(1)} MB/s` : ` · ${Math.round(bps / 1024)} KB/s`;
  };
  setUiHtml(el, state.downloads.length
    ? state.downloads.map((d) => {
        const active = d.state === 'progressing' || d.state === 'interrupted' && d.canResume;
        const pct = d.totalBytes > 0 ? ` (${Math.min(100, Math.round(((d.receivedBytes || 0) / d.totalBytes) * 100))}%)` : '';
        const stateLabel = d.paused ? '일시 정지됨' : d.state === 'cancelled' ? '취소됨' : d.state;
        const scanBadge = d.scan === 'unavailable' ? ' · <span style="color:var(--warn,#fbbf24);">백신 검사 불가</span>' : '';
        return `<div class="audit-item">
          <strong data-no-translate>${escapeHtml(d.filename)} (${escapeHtml(stateLabel)}${pct})</strong>
          <span>${Math.round((d.receivedBytes || 0) / 1024)} KB${active && !d.paused ? fmtSpeed(d.speedBps) : ''}${scanBadge}</span>
          <div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;">
            ${d.state === 'progressing' && !d.paused ? `<button class="chip-btn xs" data-dl-pause="${escapeHtml(d.id)}">일시 정지</button>` : ''}
            ${d.paused && d.canResume ? `<button class="chip-btn xs" data-dl-resume="${escapeHtml(d.id)}">재개</button>` : ''}
            ${d.state === 'progressing' ? `<button class="chip-btn xs" data-dl-cancel="${escapeHtml(d.id)}">취소</button>` : ''}
            ${d.savePath ? `<button class="chip-btn xs" data-dl-show="${escapeHtml(d.savePath)}">폴더</button>` : ''}
          </div>
        </div>`;
      }).join('')
    : `<div class="audit-item">다운로드 기록이 없습니다.</div>`);
  for (const btn of el.querySelectorAll('[data-dl-pause]')) btn.addEventListener('click', () => window.veynx.downloads.pause(btn.getAttribute('data-dl-pause')));
  for (const btn of el.querySelectorAll('[data-dl-resume]')) btn.addEventListener('click', () => window.veynx.downloads.resume(btn.getAttribute('data-dl-resume')));
  for (const btn of el.querySelectorAll('[data-dl-cancel]')) btn.addEventListener('click', () => window.veynx.downloads.cancel(btn.getAttribute('data-dl-cancel')));
  for (const btn of el.querySelectorAll('[data-dl-show]')) btn.addEventListener('click', () => window.veynx.downloads.showInFolder(btn.getAttribute('data-dl-show')));
}

function renderExtensionToolbar() {
  const bar = $('#extension-toolbar');
  setUiHtml(bar, (state.extensions || []).map((ext) => `<button class="ext-icon-btn" data-ext-popup="${escapeHtml(ext.id)}" title="${escapeHtml(ext.name)}">${ext.iconDataUrl ? `<img src="${escapeHtml(ext.iconDataUrl)}" alt="" />` : icon('puzzle')}</button>`).join(''));
  for (const btn of bar.querySelectorAll('[data-ext-popup]')) btn.addEventListener('click', () => openExtensionPopup(btn.getAttribute('data-ext-popup')));
}

let currentExtPopupId = null;
let currentExtPopupUrl = null;

async function openExtensionPopup(extId) {
  const ext = state.extensions.find((e) => e.id === extId);
  if (!ext) return;
  const pop = $('#extension-popup-popover');
  if (!pop.classList.contains('hidden') && currentExtPopupId === extId) {
    pop.classList.add('hidden');
    setUiHtml($('#ext-popup-container'), '');
    currentExtPopupId = null;
    currentExtPopupUrl = null;
    return;
  }

  const activeTab = getActiveTab();
  // Extensions without a default_popup (e.g. BTRoblox) expect chrome.action.onClicked.
  if (!ext.popupUrl) {
    try {
      const res = await window.veynx.extensions.clickAction?.(ext.runtimeId || ext.id, activeTab?.webContentsId || null);
      if (res?.ok && res?.dispatched) {
        pop.classList.add('hidden');
        currentExtPopupId = null;
        currentExtPopupUrl = null;
        return;
      }
    } catch {}
  }

  const targetUrl = ext.popupUrl || ext.optionsUrl;
  if (!targetUrl) { openExtensionsModal(`${ext.name}: No popup UI.`); return; }

  currentExtPopupId = extId;
  currentExtPopupUrl = targetUrl;
  $('#ext-popup-title').textContent = ext.name;
  const container = $('#ext-popup-container');
  setUiHtml(container, '');

  const initW = Math.min(520, Math.max(360, window.innerWidth - 24));
  const initH = Math.min(520, Math.max(280, window.innerHeight - 130));
  pop.style.width = `${initW}px`;
  container.style.height = `${initH}px`;

  const wv = document.createElement('webview');
  const part = (activeTab && !activeTab.isVault && activeTab.partition) ? activeTab.partition : 'persist:veynx';
  wv.setAttribute('partition', part);
  wv.src = targetUrl;

  const fitPopupSize = async () => {
    if (currentExtPopupId !== extId || pop.classList.contains('hidden')) return;
    try {
      const dims = await wv.executeJavaScript(`(() => {
        const de = document.documentElement;
        const b = document.body;
        const w = Math.max(de ? de.scrollWidth : 0, b ? b.scrollWidth : 0, b ? Math.ceil(b.getBoundingClientRect().width) : 0);
        const h = Math.max(de ? de.scrollHeight : 0, b ? b.scrollHeight : 0, b ? Math.ceil(b.getBoundingClientRect().height) : 0);
        return { w, h };
      })()`, true);
      if (dims && Number.isFinite(dims.w) && Number.isFinite(dims.h)) {
        const maxW = Math.min(800, Math.max(360, window.innerWidth - 24));
        const maxH = Math.min(620, Math.max(260, window.innerHeight - 110));
        const targetW = Math.max(360, Math.min(maxW, Math.ceil(dims.w) + 18));
        const targetH = Math.max(240, Math.min(maxH, Math.ceil(dims.h) + 8));
        pop.style.width = `${targetW}px`;
        container.style.height = `${targetH}px`;
      }
    } catch {}
  };

  wv.addEventListener('dom-ready', () => {
    fitPopupSize();
    setTimeout(fitPopupSize, 250);
    setTimeout(fitPopupSize, 800);
  });

  container.appendChild(wv);
  pop.classList.remove('hidden');
}

async function openExtensionsModal(bannerMsg = '') {
  $('#modal-backdrop').classList.remove('hidden');
  $('#ext-modal').classList.remove('hidden');
  $('#ai-settings-modal').classList.add('hidden');
  $('#command-palette').classList.add('hidden');
  const banner = $('#ext-status-banner');
  banner.textContent = bannerMsg;
  banner.classList.toggle('hidden', !bannerMsg);
  state.extensions = await window.veynx.extensions.list();
  renderExtensionToolbar();
  renderInstalledExtensionsList();
  await renderLocalChromeExtensionsList();
}

function renderInstalledExtensionsList() {
  const list = state.extensions || [];
  $('#installed-ext-count').textContent = String(list.length);
  setUiHtml($('#installed-ext-list'), list.length
    ? list.map((ext) => `<div class="ext-card"><div class="ext-card-icon">${ext.iconDataUrl ? `<img src="${escapeHtml(ext.iconDataUrl)}" alt="" />` : icon('puzzle')}</div><div class="ext-card-body"><div class="ext-card-name">${escapeHtml(ext.name)}</div><div class="ext-card-meta">v${escapeHtml(ext.version)} · MV${ext.manifestVersion}</div></div><button class="chip-btn" data-ext-remove="${escapeHtml(ext.id)}">Remove</button></div>`).join('')
    : `<div style="color:var(--text-muted);font-size:12px;padding:8px;">No extensions installed.</div>`);
  for (const btn of $$('[data-ext-remove]')) {
    btn.addEventListener('click', async () => {
      const res = await window.veynx.extensions.remove(btn.getAttribute('data-ext-remove'));
      state.extensions = res.list || [];
      renderExtensionToolbar();
      renderInstalledExtensionsList();
      renderLocalChromeExtensionsList();
      showToast('확장프로그램을 제거했습니다.');
    });
  }
}

async function renderLocalChromeExtensionsList() {
  const el = $('#chrome-ext-list');
  const found = await window.veynx.extensions.scanChrome();
  setUiHtml(el, found.length
    ? found.map((ext) => `<div class="ext-card"><div class="ext-card-icon">${ext.iconDataUrl ? `<img src="${escapeHtml(ext.iconDataUrl)}" alt="" />` : icon('puzzle')}</div><div class="ext-card-body"><div class="ext-card-name">${escapeHtml(ext.name)}</div><div class="ext-card-meta">${escapeHtml(ext.profile)} · v${escapeHtml(ext.version)}</div></div><button class="chip-btn ${ext.installedInVeynx ? '' : 'accent'}" data-import-id="${escapeHtml(ext.id)}" data-import-dir="${escapeHtml(ext.sourceDir)}" ${ext.installedInVeynx ? 'disabled' : ''}>${ext.installedInVeynx ? 'Added' : 'Import'}</button></div>`).join('')
    : `<div style="color:var(--text-muted);font-size:12px;padding:8px;">No local Chrome extensions detected.</div>`);
  for (const btn of el.querySelectorAll('[data-import-id]')) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const res = await window.veynx.extensions.importChrome(btn.getAttribute('data-import-id'), btn.getAttribute('data-import-dir'));
        state.extensions = res.list || [];
        renderExtensionToolbar();
        renderInstalledExtensionsList();
        await renderLocalChromeExtensionsList();
        showToast('Chrome 확장프로그램을 Tau에 추가했습니다.');
      } catch (err) { btn.disabled = false; $('#ext-status-banner').textContent = err.message; $('#ext-status-banner').classList.remove('hidden'); }
    });
  }
}

/* ==================== DEV WORKBENCH & VISION AI ==================== */

function toggleDevDrawer(force) {
  const next = typeof force === 'boolean' ? force : !state.devDrawerOpen;
  state.devDrawerOpen = next;
  $('#dev-drawer').classList.toggle('hidden', !next);
  $('#btn-dev-drawer').classList.toggle('active', next);
  if (next) renderConsoleLogs();
}

function renderConsoleLogs() {
  const tab = getActiveTab();
  const listEl = $('#console-log-list');
  if (!tab) return;
  const logs = tab.consoleLogs.filter((l) => state.consoleFilter === 'all' || l.level === state.consoleFilter);
  setUiHtml(listEl, logs.length
    ? logs.map((l, i) => `<div class="console-row ${l.level}"><span style="color:var(--text-muted);margin-right:6px;">[${escapeHtml(l.ts)}]</span><span data-no-translate>${escapeHtml(l.message)}</span>${(l.level === 'error' || l.level === 'warn') && !state.lockdown ? `<button class="console-explain" data-explain="${i}">AI 설명</button>` : ''}</div>`).join('')
    : `<div class="console-row" style="color:var(--text-muted);">Console output appears here.</div>`);
  listEl.scrollTop = listEl.scrollHeight;
}

function decodeJwtToken(token) {
  const parts = String(token || '').trim().split('.');
  if (parts.length < 2) throw new Error('Invalid JWT format');
  const decodePart = (b64u) => JSON.parse(decodeURIComponent(escape(atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4)))));
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  if (payload.exp) { payload._expReadable = new Date(payload.exp * 1000).toISOString(); payload._isExpired = Date.now() > payload.exp * 1000; }
  return JSON.stringify({ header, payload }, null, 2);
}

function toggleAiDrawer(force) {
  const next = typeof force === 'boolean' ? force : !state.aiDrawerOpen;
  state.aiDrawerOpen = next;
  $('#ai-drawer').classList.toggle('hidden', !next);
  $('#btn-ai-drawer').classList.toggle('active', next);
  if (next) renderAiMessages();
}

let toastTimer = null;
function showToast(message, isError = false, onClick = null) {
  let el = document.getElementById('veynx-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'veynx-toast';
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.className = `veynx-toast${isError ? ' error' : ''}`;
  el.style.cursor = typeof onClick === 'function' ? 'pointer' : 'default';
  el.onclick = typeof onClick === 'function' ? () => { onClick(); el.classList.add('hidden'); } : null;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
}

function formatSimpleMarkdown(text) {
  const parts = String(text || '').split(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g);
  let out = '';
  for (let i = 0; i < parts.length; i += 3) {
    let chunk = escapeHtml(parts[i]);
    chunk = chunk.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    chunk = chunk.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
    chunk = chunk.replace(/__([\s\S]+?)__/g, '<strong>$1</strong>');
    chunk = chunk.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, '$1<em>$2</em>');
    chunk = chunk.replace(/^#{1,4}\s+(.+)$/gm, '<strong class="md-h">$1</strong>');
    chunk = chunk.replace(/^\s*[-*]\s+(.+)$/gm, '• $1');
    out += chunk;
    if (i + 2 < parts.length) out += `<pre><code>${escapeHtml(parts[i + 2].trim())}</code></pre>`;
  }
  return out;
}

function renderAiMessages() {
  const container = $('#ai-messages');
  if (state.aiHistory.length === 0) {
    setUiHtml(container, `<div class="ai-msg model"><div class="ai-msg-meta">Tau VISION AI · READY</div>코드 리뷰, 화면 시각 분석(Vision Scan), !ai 명령어를 바로 실행하세요.</div>`);
    return;
  }
  setUiHtml(container, state.aiHistory
    .map((m, i) => {
      if (m.request) {
        const r = m.request;
        const status = r.status === 'pending'
          ? `<button class="chip-btn accent" data-ai-page="${r.id}:once">이번만 허용</button><button class="chip-btn" data-ai-page="${r.id}:site">이 사이트 항상 허용</button><button class="chip-btn" data-ai-page="${r.id}:deny">거부</button>`
          : `<span class="ai-action-status ${r.status === 'denied' ? '' : 'ok'}">${r.status === 'denied' ? '거부함' : '허용함'}</span>`;
        return `<div class="ai-msg model"><div class="ai-action-card ai-page-request"><div class="ai-action-head">${icon('shield')}<span>AI가 이 페이지의 내용을 읽으려고 합니다</span></div>
          <div class="ai-action-url" data-no-translate><strong>${escapeHtml(r.host || '현재 페이지')}</strong><span>${escapeHtml(String(r.url || '').slice(0, 300))}</span></div>
          <div class="ai-action-sub">비밀번호·토큰·내부 주소는 보내기 전에 가려집니다.</div>
          <div class="ai-action-btns">${status}</div></div></div>`;
      }
      if (m.role !== 'user' && !m.actions) Object.assign(m, extractAiActions(m.text, m.allowActions !== false));
      const cards = (m.actions || []).map((a, j) => {
        let host = '';
        try { host = new URL(a.url).host; } catch {}
        const status = a.status === 'approved' ? '<span class="ai-action-status ok">열었습니다</span>'
          : a.status === 'denied' ? '<span class="ai-action-status">무시함</span>'
          : `<button class="chip-btn accent" data-ai-approve="${i}:${j}">승인하고 열기</button><button class="chip-btn" data-ai-deny="${i}:${j}">무시</button>`;
        return `<div class="ai-action-card"><div class="ai-action-head">${icon('shield')}<span>AI가 페이지 열기를 제안했습니다 · 승인해야 실행됩니다</span></div>
          <div class="ai-action-url" data-no-translate><strong>${escapeHtml(host)}</strong><span>${escapeHtml(a.url)}</span></div>
          <div class="ai-action-btns">${status}</div></div>`;
      }).join('');
      return `<div class="ai-msg ${m.role === 'user' ? 'user' : 'model'}">${m.meta ? `<div class="ai-msg-meta">${escapeHtml(m.meta)}</div>` : ''}${formatSimpleMarkdown(m.displayText ?? m.text)}${cards}</div>`;
    })
    .join(''));
  container.scrollTop = container.scrollHeight;
}

// Human-in-the-loop: the model can only propose actions with a
// [[tau:open URL]] line. Nothing runs until the user approves the card.
// Only plain http(s) URLs without embedded credentials are accepted.
function keychainAuthMessage(reason) {
  if (reason === 'unavailable' && window.veynx.app.isMac) return 'Touch ID를 사용할 수 없습니다.';
  if (reason === 'unavailable') return 'Windows Hello(PIN)가 설정되어 있지 않습니다. Windows 설정 > 계정 > 로그인 옵션에서 PIN을 설정하세요.';
  if (reason === 'canceled') return '본인 확인을 취소했습니다.';
  return '본인 확인에 실패했습니다.';
}

function extractAiActions(text, allow = true) {
  const actions = [];
  const displayText = String(text || '').replace(/\[\[\s*tau:open\s+([^\]\s]+)\s*\]\]/gi, (_, raw) => {
    try {
      const u = new URL(raw);
      if (allow && (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && raw.length <= 2048 && actions.length < 3) {
        actions.push({ url: u.href, status: 'pending' });
      }
    } catch {}
    return '';
  }).trim();
  return { actions, displayText };
}

function handleAiActionClick(e) {
  const pageBtn = e.target.closest('[data-ai-page]');
  if (pageBtn) {
    const [id, choice] = pageBtn.getAttribute('data-ai-page').split(':');
    const msg = state.aiHistory.find((m) => m.request?.id === Number(id));
    const resolve = aiPageRequests.get(Number(id));
    if (!msg || !resolve || msg.request.status !== 'pending') return;
    aiPageRequests.delete(Number(id));
    msg.request.status = choice === 'deny' ? 'denied' : 'allowed';
    if (choice === 'site' && msg.request.host) {
      state.userState.aiPageSites = [...new Set([...(state.userState.aiPageSites || []), msg.request.host])].slice(-200);
      saveUserState();
    }
    renderAiMessages();
    resolve(choice !== 'deny');
    return;
  }
  const approve = e.target.closest('[data-ai-approve]');
  const deny = e.target.closest('[data-ai-deny]');
  const key = (approve || deny)?.getAttribute(approve ? 'data-ai-approve' : 'data-ai-deny');
  if (!key) return;
  const [i, j] = key.split(':').map(Number);
  const action = state.aiHistory[i]?.actions?.[j];
  if (!action || action.status !== 'pending') return;
  if (approve) {
    action.status = 'approved';
    // Opens in the same kind of tab the user is in (a vault tab stays a vault tab).
    createTab({ url: action.url, isVault: Boolean(getActiveTab()?.isVault), workspace: state.workspace });
  } else {
    action.status = 'denied';
  }
  renderAiMessages();
}

// Web content (page text, selections, console output) is never mixed into the
// user's instruction: it travels separately as `context` and the main process
// wraps it as untrusted data and masks secrets before sending.
// Page access for the AI: 'allow' (always attach the page), 'ai' (the model asks
// with [[tau:read-page]] and Tau attaches it), 'ask' (the model or a quick action
// asks, and the user approves a request card), 'deny' (never).
const AI_PAGE_ACCESS = ['allow', 'ai', 'ask', 'deny'];
function getAiPageAccess() {
  const v = state.userState?.aiPageAccess;
  return AI_PAGE_ACCESS.includes(v) ? v : 'ask';
}

const aiPageRequests = new Map();
let aiPageRequestSeq = 0;
function requestAiPageAccess(tab) {
  let host = '';
  try { host = new URL(tab.url).host; } catch {}
  if (host && (state.userState?.aiPageSites || []).includes(host)) return Promise.resolve(true);
  const id = ++aiPageRequestSeq;
  state.aiHistory.push({ role: 'model', meta: 'PAGE ACCESS', text: '', actions: [], request: { id, host, url: tab.url, status: 'pending' } });
  renderAiMessages();
  return new Promise((resolve) => aiPageRequests.set(id, resolve));
}

async function readPageForAi(tab, mode) {
  const ctxRes = await window.veynx.wc.getPageContext(tab.webContentsId);
  if (!ctxRes.ok || !ctxRes.data) return null;
  const d = ctxRes.data;
  return {
    label: 'Active page',
    source: `${d.title} (${d.url})`,
    text: mode === 'code' ? d.selection || d.codeBlocks || d.text.slice(0, 4000) : d.text.slice(0, 6000),
  };
}

let uiModal = null;

// Chat commands: /clear (asks first) and /compact.
function runAiSlashCommand(raw) {
  const cmd = raw.trim().toLowerCase();
  if (cmd === '/clear') {
    if (!state.aiHistory.length) { showToast('지울 대화가 없습니다.'); return true; }
    const clear = () => {
      state.aiHistory = [];
      for (const resolve of aiPageRequests.values()) resolve(false);
      aiPageRequests.clear();
      renderAiMessages();
      showToast('AI 대화를 삭제했습니다.');
    };
    if (uiModal) {
      uiModal({
        title: '대화를 정말로 삭제하겠습니까?',
        bodyHtml: `<p class="lock-note">지금까지의 AI 대화 ${state.aiHistory.filter((m) => !m.request).length}개가 지워지며 되돌릴 수 없습니다.</p>`,
        actions: [{ label: '취소' }, { label: '삭제', primary: true, run: clear }],
      });
    } else if (window.confirm('대화를 정말로 삭제하겠습니까?')) clear();
    return true;
  }
  if (cmd === '/compact') {
    compactAiHistory();
    return true;
  }
  if (cmd === '/help' || cmd === '/') {
    state.aiHistory.push({ role: 'model', meta: 'COMMANDS', text: '**/clear** 대화 삭제 (확인 후)\n**/compact** 지금까지의 대화를 짧게 요약해 이어가기' });
    renderAiMessages();
    return true;
  }
  return false;
}

async function compactAiHistory() {
  const msgs = state.aiHistory.filter((m) => !m.request && m.text && m.meta !== 'ERROR');
  if (msgs.length < 2) { showToast('압축할 대화가 충분하지 않습니다.'); return; }
  $('#btn-ai-send').disabled = true;
  showToast('대화를 압축하는 중...');
  const res = await window.veynx.ai.ask({
    prompt: 'Summarize our conversation so far into a compact brief that lets us continue: the user\'s goals, key facts, decisions, code or answers that matter, and open questions. Use short bullet points. Do not add anything new.',
    history: msgs.slice(-20).map(({ role, text }) => ({ role, text })),
    pageAccess: 'unavailable',
    model: $('#ai-model-select').value,
    responseLanguage: getLanguageMeta(getLanguage()).targetName,
  });
  $('#btn-ai-send').disabled = false;
  if (!res.ok) { showToast(`압축하지 못했습니다: ${res.error}`, true); return; }
  state.aiHistory = [{ role: 'model', meta: `COMPACT · 대화 ${msgs.length}개 요약`, text: res.text }];
  renderAiMessages();
}

const READ_PAGE_MARK = /\[\[\s*tau:read-page\s*\]\]/i;

async function sendAiPrompt(userText, mode = 'chat', extraContext = []) {
  const promptText = String(userText || '').trim();
  if (!promptText) return;
  const activeTab = getActiveTab();
  const isVault = Boolean(activeTab?.isVault);
  const access = getAiPageAccess();
  // Vault tabs are never shared with the AI (the main process refuses them too).
  const canRead = Boolean(activeTab?.webContentsId) && !isVault && access !== 'deny';
  const needsPage = mode === 'summarize' || mode === 'code';

  const context = Array.isArray(extraContext) ? extraContext.slice() : [];
  if (mode === 'errors' && activeTab) {
    const errs = activeTab.consoleLogs.filter((l) => l.level === 'error').slice(-10);
    if (errs.length) context.push({ label: 'Console errors', text: errs.map((e) => `${e.source}: ${e.message}`).join('\n') });
  }

  state.aiHistory.push({ role: 'user', text: promptText });
  const userIdx = state.aiHistory.length - 1;
  renderAiMessages();
  $('#btn-ai-send').disabled = true;

  let attached = false;
  const attachPage = async () => {
    const page = await readPageForAi(activeTab, mode);
    if (page) { context.push(page); attached = true; }
  };
  if (canRead && (access === 'allow' || (needsPage && access === 'ai'))) await attachPage();
  else if (canRead && needsPage && access === 'ask' && await requestAiPageAccess(activeTab)) await attachPage();

  const ask = () => window.veynx.ai.ask({
    prompt: promptText,
    context,
    pageAccess: attached ? 'attached' : canRead ? 'can-request' : 'unavailable',
    allowActions: access !== 'deny',
    history: state.aiHistory.slice(0, userIdx).filter((m) => !m.request && m.text).map(({ role, text }) => ({ role, text })),
    model: $('#ai-model-select').value,
    responseLanguage: getLanguageMeta(getLanguage()).targetName,
  });

  let res = await ask();
  // The model asked to read the page: 'ai' grants it, 'ask' asks the user first.
  if (res.ok && !attached && canRead && READ_PAGE_MARK.test(res.text)) {
    const granted = access === 'ai' || access === 'allow' || (access === 'ask' && await requestAiPageAccess(activeTab));
    if (granted) {
      await attachPage();
      if (attached) res = await ask();
    }
  }

  $('#btn-ai-send').disabled = false;
  const maskedTotal = Object.values(res.masked || {}).reduce((a, b) => a + b, 0);
  if (res.ok) {
    let text = res.text;
    if (READ_PAGE_MARK.test(text)) text = text.replace(READ_PAGE_MARK, '').trim() || '페이지를 읽지 않고는 답할 수 없습니다. 페이지 읽기를 허용하면 다시 시도할 수 있습니다.';
    state.aiHistory.push({ role: 'model', text, allowActions: access !== 'deny', meta: `${res.modelUsed}${attached ? ' · 페이지 읽음' : ''}${maskedTotal ? ` · 민감 정보 ${maskedTotal}개 가림` : ''}` });
  } else state.aiHistory.push({ role: 'model', text: `API Error: ${res.error}`, meta: 'ERROR' });
  renderAiMessages();
}

async function runLensVisualAnalysis() {
  const tActive = getActiveTab();
  if (tActive?.isVault) {
    toggleAiDrawer(true);
    state.aiHistory.push({ role: 'model', meta: 'VAULT GUARD', text: '보안탭의 화면과 내용은 AI가 절대 읽을 수 없습니다.' });
    renderAiMessages();
    return;
  }
  toggleAiDrawer(true);
  state.aiHistory.push({ role: 'user', text: '[Vision AI] 현재 화면 시각 분석 요청' });
  renderAiMessages();
  const res = await window.veynx.ai.lensCapture(tActive?.webContentsId || 0, '', getLanguageMeta(getLanguage()).targetName);
  if (res.ok) state.aiHistory.push({ role: 'model', text: res.text, meta: `VISION · ${res.modelUsed}` });
  else state.aiHistory.push({ role: 'model', text: `Vision Error: ${res.error}`, meta: 'ERROR' });
  renderAiMessages();
}

/* ==================== COMMAND PALETTE ==================== */

function openCommandPalette() {
  $('#modal-backdrop').classList.remove('hidden');
  $('#command-palette').classList.remove('hidden');
  $('#ext-modal').classList.add('hidden');
  $('#ai-settings-modal').classList.add('hidden');
  $('#cmd-input').value = '';
  renderCommandResults('');
  setTimeout(() => $('#cmd-input').focus(), 20);
}

function closeAllModals() {
  $('#modal-backdrop').classList.add('hidden');
  $('#ext-modal').classList.add('hidden');
  $('#ai-settings-modal').classList.add('hidden');
  $('#command-palette').classList.add('hidden');
}

function renderCommandResults(query) {
  const q = String(query || '').trim().toLowerCase();
  const commands = [
    { label: 'New Zero-Trace Vault Tab', hint: 'Ctrl+Shift+N', run: () => createTab({ isVault: true }) },
    { label: 'Panic Shred All Vault Tabs', hint: 'Ctrl+Shift+X', run: () => panicShred() },
    { label: 'Settings · Apple System Preferences (13)', hint: 'Ctrl+,', run: () => openSettingsTab('profile') },
    { label: 'Profile & Import from Google Chrome', hint: 'Profile', run: () => openSettingsTab('profile') },
    { label: 'Password Manager · Keychain & Autofill', hint: 'Keychain', run: () => openSettingsTab('autofill') },
    { label: 'Performance · Memory Saver · CPU Tier', hint: 'Perf', run: () => openSettingsTab('performance') },
    { label: 'Downloads Folder & Preferences', hint: 'Downloads', run: () => openSettingsTab('downloads') },
    { label: 'Design & Glass Themes (10)', hint: 'Themes', run: () => openSettingsTab('appearance') },
    { label: 'Resource Monitor (RAM/CPU/Net)', hint: 'Reactor', run: () => openHub('gx') },
    { label: 'Page Boosts & Session Snapshots', hint: 'Boosts', run: () => openHub('boosts') },
    { label: 'Vision AI Visual Screen Scan', hint: 'Vision', run: () => runLensVisualAnalysis() },
    { label: 'Tau PureRead Mode', hint: 'Alt+R', run: () => openReaderMode() },
    { label: 'Clean URL Share & QR Matrix', hint: 'Share', run: () => toggleSharePopover() },
    { label: 'Cycle Focus Soundscape', hint: 'Audio', run: () => cycleFocusSound() },
    { label: 'Split View Cycle (1 / 2 / 4)', hint: 'Ctrl+\\', run: () => $('#btn-split-cycle').click() },
    { label: 'Developer Workbench', hint: 'Ctrl+Shift+D', run: () => toggleDevDrawer() },
    { label: 'Extensions Center (.crx)', hint: 'Extensions', run: () => openExtensionsModal() },
    ...state.tabs.map((tab) => ({ label: `Switch Tab: ${tab.title}`, hint: tab.isVault ? 'VAULT' : tab.workspace, run: () => setActiveTab(tab.id) })),
  ];
  const matched = commands.filter((c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
  const list = $('#cmd-results');
  setUiHtml(list, matched.slice(0, 12).map((c, i) => `<button class="cmd-row ${i === 0 ? 'selected' : ''}" data-cmd-idx="${i}"><span>${escapeHtml(c.label)}</span><span class="cmd-hint">${escapeHtml(c.hint)}</span></button>`).join(''));
  for (const row of list.querySelectorAll('[data-cmd-idx]')) row.addEventListener('click', () => { closeAllModals(); matched[Number(row.getAttribute('data-cmd-idx'))]?.run(); });
}

function toggleZenMode(force) {
  state.zenMode = typeof force === 'boolean' ? force : !state.zenMode;
  $('#app').classList.toggle('zen-mode', state.zenMode);
  $('#btn-zen-mode').classList.toggle('active', state.zenMode);
}

/* ==================== EVENT BINDINGS & INIT ==================== */

function bindEvents() {
  $('#win-min').addEventListener('click', () => window.veynx.window.minimize());
  $('#win-max').addEventListener('click', () => window.veynx.window.maximize());
  $('#win-close').addEventListener('click', () => window.veynx.window.close());

  $('#btn-ws-menu-top')?.addEventListener('click', (e) => toggleWorkspacePopover(e.currentTarget));
  $('#btn-ws-menu-side')?.addEventListener('click', (e) => toggleWorkspacePopover(e.currentTarget));
  $('#btn-close-ws-popover')?.addEventListener('click', () => $('#workspace-popover').classList.add('hidden'));
  $('#btn-ws-open-vault-tab')?.addEventListener('click', () => {
    $('#workspace-popover').classList.add('hidden');
    createTab({ isVault: true });
  });
  $('#btn-ws-open-vault-win')?.addEventListener('click', () => {
    $('#workspace-popover').classList.add('hidden');
    window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
  });

  $('#btn-clean-share')?.addEventListener('click', toggleSharePopover);
  $('#btn-close-share')?.addEventListener('click', () => $('#share-popover').classList.add('hidden'));
  $('#btn-copy-clean-url')?.addEventListener('click', async () => {
    await navigator.clipboard?.writeText($('#share-popover').dataset.cleanUrl || '').catch(() => {});
    showToast('추적 파라미터가 제거된 클린 URL을 복사했습니다.');
  });
  $('#btn-copy-md-link')?.addEventListener('click', async () => {
    const pop = $('#share-popover');
    const md = `[${pop.dataset.cleanTitle || 'Link'}](${pop.dataset.cleanUrl || ''})`;
    await navigator.clipboard?.writeText(md).catch(() => {});
    showToast('마크다운 링크를 복사했습니다.');
  });

  // Keychain Save & Autofill Popover events
  $('#btn-keychain-fill')?.addEventListener('click', toggleKeychainFillPopover);
  $('#btn-close-kc-fill')?.addEventListener('click', () => $('#keychain-fill-popover').classList.add('hidden'));
  $('#btn-kc-open-mgr')?.addEventListener('click', () => { $('#keychain-fill-popover').classList.add('hidden'); openSettingsTab('autofill'); });
  $('#btn-close-pw-save')?.addEventListener('click', () => $('#password-save-popover').classList.add('hidden'));
  $('#btn-pw-save-dismiss')?.addEventListener('click', () => $('#password-save-popover').classList.add('hidden'));
  $('#btn-pw-save-eye')?.addEventListener('click', (e) => {
    const input = $('#pw-save-pass');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.classList.toggle('active', show);
    e.currentTarget.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
  });
  $('#btn-pw-save-confirm')?.addEventListener('click', async () => {
    const pop = $('#password-save-popover');
    const url = pop.dataset.targetUrl || getActiveTab()?.url || '';
    const username = $('#pw-save-user').value.trim();
    const password = $('#pw-save-pass').value;
    if (url && password) {
      const res = await window.veynx.keychain.upsertPassword({ url, username, password, source: 'captured' });
      state.keychainOverview = res.overview;
      syncChromeToActiveTab();
    }
    pop.classList.add('hidden');
  });

  // Perf alert toast events
  $('#btn-perf-alert-close')?.addEventListener('click', () => $('#perf-alert-banner').classList.add('hidden'));
  $('#btn-perf-alert-sleep')?.addEventListener('click', () => {
    sleepInactiveTabs();
    $('#perf-alert-banner').classList.add('hidden');
  });

  $('#btn-focus-sound')?.addEventListener('click', cycleFocusSound);

  $('#btn-sidebar-toggle').addEventListener('click', () => {
    const app = $('#app');
    if (app.getAttribute('data-layout') !== 'monolith') app.classList.toggle('force-sidebar');
    else { state.sidebarCollapsed = !state.sidebarCollapsed; app.classList.toggle('sidebar-collapsed', state.sidebarCollapsed); }
  });

  $('#btn-zen-mode').addEventListener('click', () => toggleZenMode());
  $('#btn-open-settings').addEventListener('click', () => openSettingsTab('profile'));
  $('#btn-tab-overview').addEventListener('click', () => openTabOverview());
  $('#btn-reader-mode').addEventListener('click', () => openReaderMode());
  $('#btn-privacy-curtain').addEventListener('click', () => togglePrivacyCurtain());
  $('#privacy-curtain').addEventListener('click', () => togglePrivacyCurtain(false));
  $('#btn-auto-islands').addEventListener('click', () => autoGroupTabIslands());
  $('#btn-lens-capture').addEventListener('click', () => runLensVisualAnalysis());
  $('#btn-ai-lens').addEventListener('click', () => runLensVisualAnalysis());

  $('#btn-translate-page').addEventListener('click', () => toggleTranslatePopover());
  $('#btn-close-translate')?.addEventListener('click', () => toggleTranslatePopover(false));
  $('#btn-translate-more-toggle')?.addEventListener('click', () => {
    const drawer = $('#translate-lang-drawer');
    const willShow = drawer?.classList.contains('hidden');
    drawer?.classList.toggle('hidden', !willShow);
    const toggleBtn = $('#btn-translate-more-toggle');
    if (toggleBtn) toggleBtn.textContent = willShow ? '접기 ▴' : '다른 언어 ▾';
    if (willShow) $('#inp-translate-lang-search')?.focus();
  });
  $('#inp-translate-lang-search')?.addEventListener('input', (e) => {
    renderTranslatePopover(e.target.value);
  });
  $('#btn-translate-restore')?.addEventListener('click', () => restorePageTranslation());
  $('#chk-translate-preserve-code')?.addEventListener('change', (e) => {
    state.userState.preserveCodeOnTranslate = e.target.checked;
    saveUserState();
  });

  // 3-Dot Zen / Chrome Main Menu events
  $('#btn-main-menu')?.addEventListener('click', () => toggleMainMenuPopover());
  $('#mm-btn-profile')?.addEventListener('click', () => { closeAllFloatingPopovers(); openSettingsTab('profile'); });
  for (const b of $$('#main-menu-popover [data-mm-act]')) {
    b.addEventListener('click', () => handleMainMenuAction(b.getAttribute('data-mm-act')));
  }
  // Submenus open on hover and close shortly after the pointer leaves both the row and the submenu.
  let mmSubTimer = 0;
  const mmSubKeep = () => clearTimeout(mmSubTimer);
  const mmSubClose = () => { clearTimeout(mmSubTimer); mmSubTimer = setTimeout(() => renderMainMenuSubmenu(null), 220); };
  for (const b of $$('#main-menu-popover [data-mm-sub]')) {
    b.addEventListener('mouseenter', () => { mmSubKeep(); renderMainMenuSubmenu(b.getAttribute('data-mm-sub'), b); });
    b.addEventListener('mouseleave', mmSubClose);
    b.addEventListener('click', () => { mmSubKeep(); renderMainMenuSubmenu(b.getAttribute('data-mm-sub'), b); });
  }
  for (const b of $$('#main-menu-popover .mm-scroll .mm-item:not(.mm-has-sub), #main-menu-popover .mm-zoom-row, #main-menu-popover .mm-profile-row')) {
    b.addEventListener('mouseenter', () => { mmSubKeep(); renderMainMenuSubmenu(null); });
  }
  $('#mm-submenu')?.addEventListener('mouseenter', mmSubKeep);
  $('#mm-submenu')?.addEventListener('mouseleave', mmSubClose);
  $('#main-menu-popover .mm-scroll')?.addEventListener('scroll', () => renderMainMenuSubmenu(null), { passive: true });
  $('#mm-zoom-in')?.addEventListener('click', () => {
    const t = getActiveTab();
    if (!t) return;
    t.zoom = Math.min(2.4, Number(((t.zoom || 1) + 0.1).toFixed(2)));
    if (t.webContentsId) window.veynx.wc.setZoom(t.webContentsId, t.zoom);
    updatePaneBars();
    updateMainMenuZoomLabel();
  });
  $('#mm-zoom-out')?.addEventListener('click', () => {
    const t = getActiveTab();
    if (!t) return;
    t.zoom = Math.max(0.4, Number(((t.zoom || 1) - 0.1).toFixed(2)));
    if (t.webContentsId) window.veynx.wc.setZoom(t.webContentsId, t.zoom);
    updatePaneBars();
    updateMainMenuZoomLabel();
  });
  $('#mm-fullscreen')?.addEventListener('click', async () => {
    closeAllFloatingPopovers();
    await window.veynx.window.toggleFullscreen();
  });

  $('#btn-split-cycle').addEventListener('click', () => {
    const order = ['single', '2col', '4quad'];
    setSplitMode(order[(order.indexOf(state.splitMode) + 1) % order.length]);
  });
  for (const closePaneBtn of $$('[data-close-pane]')) closePaneBtn.addEventListener('click', () => setSplitMode('single'));
  for (const paneEl of $$('.viewport-pane')) {
    paneEl.addEventListener('mousedown', () => {
      const idx = Number(paneEl.getAttribute('data-pane-idx'));
      state.activePaneIdx = idx;
      if (state.paneTabIds[idx]) { state.activeTabId = state.paneTabIds[idx]; syncChromeToActiveTab(); scheduleRenderTabLists(); updatePaneBars(); }
    });
  }

  for (const btn of $$('[data-hub]')) btn.addEventListener('click', () => openHub(btn.getAttribute('data-hub')));
  $('#btn-close-hub').addEventListener('click', () => openHub(state.hubOpen));
  for (const b of $$('[data-wp-url]')) b.addEventListener('click', () => $('#wp-webview-host webview')?.loadURL(b.getAttribute('data-wp-url')));
  const wpView = () => $('#wp-webview-host webview');
  const syncWpNav = () => {
    const wv = wpView();
    let back = false, fwd = false;
    try { back = Boolean(wv?.canGoBack()); fwd = Boolean(wv?.canGoForward()); } catch {}
    $('#btn-wp-back').disabled = !back;
    $('#btn-wp-forward').disabled = !fwd;
    try { if (wv && document.activeElement !== $('#wp-custom-url')) $('#wp-custom-url').value = wv.getURL(); } catch {}
  };
  $('#btn-wp-back').addEventListener('click', () => { try { wpView()?.goBack(); } catch {} });
  $('#btn-wp-forward').addEventListener('click', () => { try { wpView()?.goForward(); } catch {} });
  $('#btn-wp-reload').addEventListener('click', () => { try { wpView()?.reload(); } catch {} });
  new MutationObserver(() => {
    const wv = wpView();
    if (!wv || wv.dataset.navBound) return;
    wv.dataset.navBound = '1';
    for (const ev of ['did-navigate', 'did-navigate-in-page', 'dom-ready', 'did-stop-loading']) wv.addEventListener(ev, () => { syncWpNav(); setTimeout(syncWpNav, 300); });
  }).observe($('#wp-webview-host'), { childList: true });
  syncWpNav();
  $('#btn-wp-go').addEventListener('click', () => $('#wp-webview-host webview')?.loadURL(normalizeInputToUrl($('#wp-custom-url').value)));
  $('#wp-custom-url')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#btn-wp-go')?.click();
    }
  });
  $('#btn-flow-add').addEventListener('click', () => {
    const inp = $('#flow-input');
    if (!inp.value.trim()) return;
    state.userState.flowNotes.unshift({ id: uid('flow'), text: inp.value.trim(), ts: new Date().toISOString() });
    inp.value = '';
    saveUserState();
    renderFlowList();
  });
  $('#btn-pin-current').addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab) return;
    state.userState.pinboards.unshift({ id: uid('pin'), title: tab.title, tag: state.workspace, url: tab.url });
    saveUserState();
    renderPinboardList();
  });
  $('#btn-reading-add').addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab || tab.url.startsWith('veynx://')) return;
    state.userState.readingList.unshift({ id: uid('rl'), title: tab.title, url: tab.url, done: false });
    saveUserState();
    renderReadingList();
  });

  // Page Boosts & Session Snapshots
  for (const bbtn of $$('[data-boost-preset]')) {
    bbtn.addEventListener('click', () => {
      const host = getBoostHostKey(getActiveTab());
      if (!state.userState.pageBoosts) state.userState.pageBoosts = {};
      const cfg = state.userState.pageBoosts[host] || { presetIds: [], customCss: '' };
      const pid = bbtn.getAttribute('data-boost-preset');
      const idx = cfg.presetIds.indexOf(pid);
      if (idx >= 0) cfg.presetIds.splice(idx, 1);
      else cfg.presetIds.push(pid);
      state.userState.pageBoosts[host] = cfg;
      saveUserState();
      renderBoostsPanel();
      applyPageBoostToTab(getActiveTab());
    });
  }
  $('#btn-apply-boost')?.addEventListener('click', () => {
    const host = getBoostHostKey(getActiveTab());
    if (!state.userState.pageBoosts) state.userState.pageBoosts = {};
    const cfg = state.userState.pageBoosts[host] || { presetIds: [], customCss: '' };
    cfg.customCss = $('#boost-custom-css').value;
    state.userState.pageBoosts[host] = cfg;
    saveUserState();
    applyPageBoostToTab(getActiveTab());
    showToast(`Page Boosts 적용됨 (${host})`);
  });
  $('#btn-reset-boost')?.addEventListener('click', () => {
    const tab = getActiveTab();
    const host = getBoostHostKey(tab);
    if (state.userState?.pageBoosts) delete state.userState.pageBoosts[host];
    if ($('#boost-custom-css')) $('#boost-custom-css').value = '';
    saveUserState();
    renderBoostsPanel();
    applyPageBoostToTab(tab);
    showToast(`Page Boosts 초기화됨 (${host})`);
  });
  const saveSnapshotNow = () => {
    const name = $('#snapshot-name-input').value.trim() || `Snapshot ${new Date().toLocaleTimeString(uiLocale())}`;
    const extTabs = state.tabs.filter((t) => !t.isVault && !isInternalUrl(t.url));
    const sourceTabs = extTabs.length > 0 ? extTabs : state.tabs.filter((t) => !t.isVault);
    const snapTabs = sourceTabs.map((t) => ({ title: t.title, url: t.url, workspace: t.workspace }));
    if (!state.userState.snapshots) state.userState.snapshots = [];
    state.userState.snapshots.unshift({ id: uid('snap'), name, createdAt: new Date().toISOString(), tabs: snapTabs });
    $('#snapshot-name-input').value = '';
    saveUserState();
    renderSnapshotsList();
    showToast(`스냅샷 저장됨 (${snapTabs.length} tabs)`);
  };
  $('#btn-save-snapshot')?.addEventListener('click', saveSnapshotNow);
  $('#snapshot-name-input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveSnapshotNow(); } });

  $('#gx-memory-saver').addEventListener('change', (e) => { state.userState.gx.memorySaver = e.target.checked; saveUserState(); });
  $('#gx-energy-saver').addEventListener('change', async (e) => { state.userState.gx.energySaver = e.target.checked; saveUserState(); await window.veynx.gx.setEnergySaver(e.target.checked); });
  $('#btn-gx-sleep-now').addEventListener('click', () => sleepInactiveTabs());
  for (const btn of $$('[data-gx-net]')) {
    btn.addEventListener('click', async () => {
      for (const b of $$('[data-gx-net]')) b.classList.toggle('active', b === btn);
      const tab = getActiveTab();
      if (tab?.webContentsId) await window.veynx.gx.setNetworkThrottle(tab.webContentsId, btn.getAttribute('data-gx-net'));
    });
  }

  $('#btn-glass-quick').addEventListener('click', () => { state.userState.appearance.glassEnabled = !state.userState.appearance.glassEnabled; saveUserState(); applyAppearanceAndMotion(); });
  $('#btn-capture-page').addEventListener('click', async () => {
    const tab = getActiveTab();
    const res = await window.veynx.wc.captureScreenshot(tab?.webContentsId || 0);
    if (res.ok) {
      const fileName = String(res.path || '').split(/[\\/]/).pop() || 'capture.png';
      if ($('#dom-output')) $('#dom-output').textContent = `Saved: ${res.path}`;
      if (state.userState) {
        state.userState.screenshots = state.userState.screenshots || [];
        state.userState.screenshots.unshift({
          id: uid('cap'),
          title: tab?.title || 'Tau Capture',
          url: tab?.url || '',
          path: res.path,
          ts: new Date().toISOString(),
        });
        if (state.userState.screenshots.length > 30) state.userState.screenshots.length = 30;
        saveUserState();
      }
      showToast(`스크린샷 저장됨: ${fileName} (클릭하여 폴더 열기)`, false, () => window.veynx.downloads.showInFolder(res.path));
    } else {
      showToast(`스크린샷 실패: ${res.error || '캡처 오류'}`, true);
    }
  });
  $('#btn-downloads').addEventListener('click', async () => {
    const pop = $('#downloads-popover');
    const willOpen = pop.classList.contains('hidden');
    closeAllFloatingPopovers(willOpen ? 'downloads-popover' : null);
    pop.classList.toggle('hidden', !willOpen);
    if (willOpen) renderDownloadsList(await window.veynx.downloads.list());
  });
  $('#btn-close-downloads').addEventListener('click', () => $('#downloads-popover').classList.add('hidden'));

  $('#btn-glance-close').addEventListener('click', () => { $('#glance-overlay').classList.add('hidden'); setUiHtml($('#glance-host'), ''); });
  $('#glance-overlay').addEventListener('click', (e) => { if (e.target === $('#glance-overlay')) $('#btn-glance-close').click(); });
  $('#btn-glance-promote').addEventListener('click', () => { const u = $('#glance-overlay').dataset.glanceUrl; $('#glance-overlay').classList.add('hidden'); setUiHtml($('#glance-host'), ''); if (u) createTab({ url: u, isVault: Boolean(getActiveTab()?.isVault) }); });
  $('#btn-reader-close').addEventListener('click', () => { window.speechSynthesis?.cancel(); $('#reader-overlay').classList.add('hidden'); });
  $('#btn-reader-tts').addEventListener('click', () => {
    if (!('speechSynthesis' in window)) return;
    if (window.speechSynthesis.speaking) { window.speechSynthesis.cancel(); return; }
    const utt = new SpeechSynthesisUtterance(state.readerPlainText.slice(0, 4000));
    utt.lang = getLanguageMeta(getLanguage()).region;
    window.speechSynthesis.speak(utt);
  });
  $('#btn-reader-smaller').addEventListener('click', () => { state.readerFontSize = Math.max(13, state.readerFontSize - 2); $('#reader-article').style.fontSize = `${state.readerFontSize}px`; });
  $('#btn-reader-larger').addEventListener('click', () => { state.readerFontSize = Math.min(26, state.readerFontSize + 2); $('#reader-article').style.fontSize = `${state.readerFontSize}px`; });
  for (const pb of $$('[data-reader-paper]')) pb.addEventListener('click', () => $('#reader-overlay').classList.toggle('sepia', pb.getAttribute('data-reader-paper') === 'sepia'));

  $('#btn-overview-close').addEventListener('click', () => $('#tab-overview-overlay').classList.add('hidden'));
  $('#overview-search').addEventListener('input', (e) => renderTabOverviewGrid(e.target.value));
  $('#btn-overview-new').addEventListener('click', () => { $('#tab-overview-overlay').classList.add('hidden'); createTab({ isVault: false }); });
  $('#btn-overview-vault').addEventListener('click', () => { $('#tab-overview-overlay').classList.add('hidden'); createTab({ isVault: true }); });

  const runFind = (forward = true, findNext = false) => {
    const q = $('#find-input').value;
    const tab = getActiveTab();
    if (!q) { $('#find-count').textContent = '0/0'; if (tab?.webContentsId) window.veynx.wc.stopFind(tab.webContentsId); return; }
    if (tab?.webContentsId) window.veynx.wc.findInPage({ webContentsId: tab.webContentsId, text: q, forward, findNext });
    else {
      const ok = window.find(q, false, !forward, true, false, false, false);
      $('#find-count').textContent = ok ? '1+' : '0';
    }
  };
  $('#btn-find-close').addEventListener('click', () => { $('#find-bar').classList.add('hidden'); const tab = getActiveTab(); if (tab?.webContentsId) window.veynx.wc.stopFind(tab.webContentsId); });
  $('#find-input').addEventListener('input', () => runFind(true, false));
  $('#find-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runFind(!e.shiftKey, true); }
    else if (e.key === 'Escape') { e.preventDefault(); $('#btn-find-close').click(); }
  });
  $('#btn-find-next').addEventListener('click', () => runFind(true, true));
  $('#btn-find-prev').addEventListener('click', () => runFind(false, true));

  const adjustZoom = async (delta) => {
    const tab = getActiveTab();
    if (!tab) return;
    tab.zoom = delta === 0 ? 1 : Math.max(0.5, Math.min(2.2, Number((tab.zoom + delta).toFixed(2))));
    if (tab.webContentsId) await window.veynx.wc.setZoom(tab.webContentsId, tab.zoom);
    updatePaneBars();
  };
  $('#btn-zoom-in').addEventListener('click', () => adjustZoom(0.1));
  $('#btn-zoom-out').addEventListener('click', () => adjustZoom(-0.1));

  $('#btn-back').addEventListener('click', () => getActiveTab()?.webviewEl?.goBack());
  $('#btn-forward').addEventListener('click', () => getActiveTab()?.webviewEl?.goForward());
  $('#btn-reload').addEventListener('click', () => { const tab = getActiveTab(); if (!tab?.webviewEl) return; if (tab.loading) tab.webviewEl.stop(); else tab.webviewEl.reload(); });

  const urlInput = $('#url-input');
  urlInput.addEventListener('input', (e) => {
    const isDeleting = Boolean((e.inputType || '').startsWith('delete') || state.omniLastKeyWasDelete);
    state.omniLastKeyWasDelete = false;
    const isComposing = Boolean(e.isComposing);
    const typed = urlInput.value;
    state.omniTypedQuery = typed;

    let inlineMatch = null;
    if (!isDeleting && !isComposing && typed.trim().length >= 1 && !/\s/.test(typed) && urlInput.selectionStart === typed.length) {
      inlineMatch = findInlineAutocomplete(typed);
      if (inlineMatch && inlineMatch.completion.length > typed.length) {
        urlInput.value = inlineMatch.completion;
        try { urlInput.setSelectionRange(typed.length, inlineMatch.completion.length); } catch {}
      }
    }
    updateOmniMatchIcon(inlineMatch);
    renderOmniboxDropdown(typed, inlineMatch);

    if (state.preconnectTimer) clearTimeout(state.preconnectTimer);
    state.preconnectTimer = setTimeout(() => {
      if (getActiveTab()?.isVault || /\s/.test(urlInput.value.trimStart())) return;
      const val = urlInput.value.trim();
      if (/^https?:\/\//i.test(val) || (!/\s/.test(val) && /\.[a-z]{2,}/i.test(val))) {
        preconnectUrl(/^https?:\/\//i.test(val) ? val : `https://${val}`);
      }
    }, 140);
  });
  urlInput.addEventListener('keydown', (e) => {
    state.omniLastKeyWasDelete = e.key === 'Backspace' || e.key === 'Delete';
    const dd = $('#omnibox-dropdown');
    const ddOpen = !dd.classList.contains('hidden') && state.omniItems.length > 0;
    if ((e.key === 'Tab' || e.key === 'ArrowRight') && urlInput.selectionStart < urlInput.selectionEnd) {
      if (e.key === 'Tab') e.preventDefault();
      try { urlInput.setSelectionRange(urlInput.value.length, urlInput.value.length); } catch {}
      return;
    }
    if (e.key === 'ArrowDown' && ddOpen) {
      e.preventDefault();
      state.omniSelectedIdx = (state.omniSelectedIdx + 1) % state.omniItems.length;
      for (const [idx, row] of dd.querySelectorAll('.omni-row').entries()) row.classList.toggle('selected', idx === state.omniSelectedIdx);
      const chosen = state.omniItems[state.omniSelectedIdx];
      if (chosen?.fillValue) urlInput.value = chosen.fillValue;
      updateOmniMatchIcon(chosen?.favicon ? { favicon: chosen.favicon } : null);
    } else if (e.key === 'ArrowUp' && ddOpen) {
      e.preventDefault();
      state.omniSelectedIdx = (state.omniSelectedIdx - 1 + state.omniItems.length) % state.omniItems.length;
      for (const [idx, row] of dd.querySelectorAll('.omni-row').entries()) row.classList.toggle('selected', idx === state.omniSelectedIdx);
      const chosen = state.omniItems[state.omniSelectedIdx];
      if (chosen?.fillValue) urlInput.value = chosen.fillValue;
      updateOmniMatchIcon(chosen?.favicon ? { favicon: chosen.favicon } : null);
    } else if (e.key === 'Enter') {
      const top = ddOpen ? state.omniItems[state.omniSelectedIdx] : null;
      if (top) {
        e.preventDefault();
        dd.classList.add('hidden');
        urlInput.blur();
        top.run();
        return;
      }
      dd.classList.add('hidden');
      const tab = getActiveTab();
      if (tab) navigateTab(tab.id, urlInput.value);
      urlInput.blur();
    } else if (e.key === 'Escape') {
      dd.classList.add('hidden');
    }
  });
  $('#omnibox')?.addEventListener('mousedown', () => closeAllFloatingPopovers('omnibox-dropdown'));
  urlInput.addEventListener('focus', () => {
    closeAllFloatingPopovers('omnibox-dropdown');
    urlInput.select();
  });
  urlInput.addEventListener('blur', () => setTimeout(() => {
    $('#omnibox-dropdown').classList.add('hidden');
  }, 120));

  $('#btn-bookmark-toggle').addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab || tab.isVault || isInternalUrl(tab.url)) {
      showToast('내장/보안탭이 아닌 웹페이지에서만 북마크할 수 있습니다.', true);
      return;
    }
    const list = state.userState.bookmarks || [];
    const idx = list.findIndex((b) => b.url === tab.url);
    const added = idx < 0;
    if (idx >= 0) list.splice(idx, 1);
    else list.unshift({ title: tab.title || tab.url, url: tab.url });
    state.userState.bookmarks = list;
    saveUserState();
    renderBookmarksBar();
    syncChromeToActiveTab();
    showToast(added ? '북마크에 추가했습니다.' : '북마크에서 제거했습니다.');
  });

  $('#btn-cws-install').addEventListener('click', async () => {
    const tab = getActiveTab();
    if (!tab) return;
    installFromStoreUrl(tab.url);
  });

  $('#btn-new-tab').addEventListener('click', () => createTab({ isVault: false }));
  $('#btn-top-new-tab').addEventListener('click', () => createTab({ isVault: false }));
  $('#btn-nav-new-tab')?.addEventListener('click', () => createTab({ url: 'tau://home', workspace: state.workspace }));
  $('#btn-rail-add')?.addEventListener('click', openRailAddPopover);
  // Favicons that fail to load fall back to a plain icon.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img?.classList?.contains('fav-img')) {
      const span = document.createElement('span');
      span.className = 'fav-fallback';
      setUiHtml(span, icon(img.dataset.fb || 'globe'));
      img.replaceWith(span);
    }
  }, true);
  $('#top-tabs-list')?.addEventListener('dblclick', (e) => {
    if (!e.target.closest('[data-tab-id]')) createTab({ isVault: false });
  });
  $('#btn-new-vault-tab').addEventListener('click', () => createTab({ isVault: true }));
  $('#btn-top-new-vault-pill').addEventListener('click', (e) => {
    if (e.shiftKey) window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
    else createTab({ isVault: true });
  });
  $('#btn-top-new-vault-pill').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.veynx.window.openNew({ url: 'tau://vault', isVault: true });
  });
  $('#btn-panic-shred').addEventListener('click', () => panicShred());
  $('#btn-autodark').addEventListener('click', async () => {
    const tab = getActiveTab();
    if (!tab) return;
    tab.autoDark = !tab.autoDark;
    if (tab.webContentsId) await window.veynx.security.setAutoDark(tab.webContentsId, tab.autoDark);
    syncChromeToActiveTab();
  });

  $('#btn-security-shield').addEventListener('click', async () => {
    const pop = $('#security-popover');
    const willOpen = pop.classList.contains('hidden');
    closeAllFloatingPopovers(willOpen ? 'security-popover' : null);
    pop.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      renderSecuritySnapshot(await window.veynx.security.getSnapshot());
    }
  });
  $('#btn-close-security').addEventListener('click', () => $('#security-popover').classList.add('hidden'));
  $('#toggle-site-shield').addEventListener('change', async (e) => {
    const host = getHostname(getActiveTab()?.url || '');
    if (host) renderSecuritySnapshot(await window.veynx.security.setSiteShield(host, e.target.checked));
    syncChromeToActiveTab();
  });
  $('#toggle-tab-noscript').addEventListener('change', async (e) => {
    const tab = getActiveTab();
    if (!tab?.webContentsId) return;
    tab.scriptBlocked = e.target.checked;
    await window.veynx.security.setScriptDisabled(tab.webContentsId, tab.scriptBlocked);
  });
  $('#vault-proxy-select').addEventListener('change', async (e) => {
    const mode = e.target.value;
    $('#vault-chain-row')?.classList.toggle('hidden', mode !== 'tor-chain');
    if (mode === 'tor-chain') {
      const rules = ($('#vault-chain-rules')?.value || state.userState?.vaultChainProxy || '').trim();
      if (!rules) { $('#vault-chain-rules')?.focus(); return; }
      await changeVaultProxy('tor-chain', rules);
    } else {
      await changeVaultProxy(mode);
    }
  });
  $('#btn-vault-chain-apply')?.addEventListener('click', async () => {
    const rules = ($('#vault-chain-rules')?.value || '').trim();
    if (state.userState) { state.userState.vaultChainProxy = rules; saveUserState(); }
    await changeVaultProxy('tor-chain', rules);
  });
  for (const cb of $$('[data-sec-setting]')) cb.addEventListener('change', async () => renderSecuritySnapshot(await window.veynx.security.updateSettings({ [cb.getAttribute('data-sec-setting')]: cb.checked })));

  // Zen Splash -> Slow Fullscreen Expansion -> 5-Step Wizard
  $('#btn-ob-arrow-enter')?.addEventListener('click', () => {
    state.onboardingIntroVisible = false;
    $('#ob-frame-shell')?.classList.add('is-fullscreen');
    const intro = $('#ob-intro-stage');
    if (intro) intro.style.opacity = '0';
    setTimeout(() => {
      intro?.classList.add('hidden');
      if (intro) intro.style.opacity = '';
      $('#ob-wizard-card')?.classList.remove('hidden');
      state.onboardingStep = 0;
      renderOnboardingStep('next');
    }, 360);
  });
  $('#btn-ob-intro-skip')?.addEventListener('click', () => finishOnboarding({ openShowcase: true }));
  $('#btn-ob-back-intro')?.addEventListener('click', () => {
    state.onboardingIntroVisible = true;
    $('#ob-frame-shell')?.classList.remove('is-fullscreen');
    $('#ob-wizard-card')?.classList.add('hidden');
    $('#ob-intro-stage')?.classList.remove('hidden');
  });
  $('#ob-pill-glass-all')?.addEventListener('click', () => {
    state.userState.appearance.glassEnabled = !state.userState.appearance.glassEnabled;
    applyAppearanceAndMotion();
    saveUserState();
    renderOnboardingStep();
  });
  $('#ob-pill-glass-top')?.addEventListener('click', () => {
    state.userState.appearance.transparentTopbar = !state.userState.appearance.transparentTopbar;
    applyAppearanceAndMotion();
    saveUserState();
    renderOnboardingStep();
  });
  $('#ob-pill-glass-side')?.addEventListener('click', () => {
    state.userState.appearance.transparentSidebar = !state.userState.appearance.transparentSidebar;
    applyAppearanceAndMotion();
    saveUserState();
    renderOnboardingStep();
  });
  $('#ob-auto-lang-toggle')?.addEventListener('change', async (e) => {
    if (e.target.checked) {
      const sys = await window.veynx.i18n.getSystemLocale();
      applyLanguage(sys?.detected || 'ko', true, 'auto');
    } else {
      state.userState.languageMode = 'manual';
      saveUserState();
    }
  });
  $('#btn-ob-import-chrome')?.addEventListener('click', async () => {
    const prof = $('#ob-chrome-prof-select')?.value || 'Default';
    const res = await window.veynx.chromeImport.importProfile({ profileDir: prof });
    if (res?.ok) {
      if (res.bookmarks?.length) {
        const cur = state.userState.bookmarks || [];
        for (const bm of res.bookmarks) if (!cur.some((x) => x.url === bm.url)) cur.push(bm);
        state.userState.bookmarks = cur.slice(0, 40);
        renderBookmarksBar();
      }
      if (res.history?.length) state.userState.history = [...res.history, ...(state.userState.history || [])].slice(0, 120);
      saveUserState();
      const s = $('#ob-chrome-import-status');
      if (s) s.textContent = (res.loginsCount || 0) > 0
        ? `완료! 북마크 ${res.bookmarks?.length || 0}개 · 기록 ${res.history?.length || 0}개 · 로그인 사이트 ${res.loginsCount || 0}개 (비밀번호는 CSV로 가져오기)`
        : `완료! 북마크 ${res.bookmarks?.length || 0}개 · 기록 ${res.history?.length || 0}개 · 로그인 ${res.loginsCount || 0}개 가져옴`;
      showToast('Chrome 데이터 가져오기 완료');
    }
  });
  $('#btn-ob-import-csv')?.addEventListener('click', async () => {
    const res = await window.veynx.keychain.importCsvDialog();
    if (res?.ok) showToast(`비밀번호 ${res.imported}개를 DPAPI 키체인에 저장했습니다.`);
  });
  for (const b of $$('[data-ob-search]')) b.addEventListener('click', () => { state.userState.searchEngine = b.dataset.obSearch; renderOnboardingStep(); });
  for (const b of $$('[data-ob-layout]')) b.addEventListener('click', () => { state.userState.appearance.layout = b.dataset.obLayout; applyAppearanceAndMotion(); scheduleRenderTabLists(); renderOnboardingStep(); });
  for (const b of $$('[data-ob-theme]')) b.addEventListener('click', () => { state.userState.appearance.theme = b.dataset.obTheme; if (['aether-glass', 'lumen-frost', 'prism-aurora'].includes(b.dataset.obTheme)) state.userState.appearance.glassEnabled = true; applyAppearanceAndMotion(); renderOnboardingStep(); });
  $('#ob-glass-toggle')?.addEventListener('change', (e) => { state.userState.appearance.glassEnabled = e.target.checked; applyAppearanceAndMotion(); });
  $('#ob-glass-topbar-toggle')?.addEventListener('change', (e) => { state.userState.appearance.transparentTopbar = e.target.checked; applyAppearanceAndMotion(); });
  $('#ob-glass-sidebar-toggle')?.addEventListener('change', (e) => { state.userState.appearance.transparentSidebar = e.target.checked; applyAppearanceAndMotion(); });
  for (const b of $$('[data-ob-style]')) b.addEventListener('click', () => { state.userState.motion.style = b.dataset.obStyle; applyAppearanceAndMotion(); renderOnboardingStep(); });
  for (const b of $$('[data-ob-intensity]')) b.addEventListener('click', () => { state.userState.motion.intensity = b.dataset.obIntensity; applyAppearanceAndMotion(); renderOnboardingStep(); });
  $('#btn-ob-test-motion')?.addEventListener('click', () => { const pill = $('#ob-motion-preview-pill'); pill.classList.remove('playing'); void pill.offsetWidth; pill.classList.add('playing'); });
  $('#ob-mem-saver-toggle')?.addEventListener('change', (e) => { state.userState.perf.memorySaver = e.target.checked; saveUserState(); });
  $('#ob-ext-preload-toggle')?.addEventListener('change', (e) => { state.userState.perf.preloadMode = e.target.checked ? 'extended' : 'standard'; saveUserState(); pushConfigToAllWebviews(); });
  $('#ob-shield-toggle')?.addEventListener('change', (e) => { window.veynx.security.updateSettings({ blockTrackers: e.target.checked }); });
  $('#ob-autofill-toggle')?.addEventListener('change', (e) => { state.userState.autofill.autoFillForms = e.target.checked; saveUserState(); });
  $('#ob-shred-exit-toggle')?.addEventListener('change', (e) => { state.userState.shredVaultOnExit = e.target.checked; saveUserState(); });
  for (const dot of $$('.ob-dot')) dot.addEventListener('click', () => { const nxt = Number(dot.dataset.obStep); const d = nxt < state.onboardingStep ? 'prev' : 'next'; state.onboardingStep = nxt; renderOnboardingStep(d); });
  $('#btn-ob-prev').addEventListener('click', () => { state.onboardingStep = Math.max(0, state.onboardingStep - 1); renderOnboardingStep('prev'); });
  $('#btn-ob-next').addEventListener('click', () => { state.onboardingStep = Math.min(4, state.onboardingStep + 1); renderOnboardingStep('next'); });
  $('#btn-ob-skip').addEventListener('click', () => finishOnboarding({ openShowcase: true }));
  $('#btn-ob-finish').addEventListener('click', () => finishOnboarding({ openShowcase: true }));

  // Extensions
  $('#btn-ext-modal').addEventListener('click', () => openExtensionsModal());
  $('#btn-close-ext-modal').addEventListener('click', closeAllModals);
  $('#btn-close-ext-popup').addEventListener('click', () => {
    $('#extension-popup-popover').classList.add('hidden');
    setUiHtml($('#ext-popup-container'), '');
    currentExtPopupId = null;
    currentExtPopupUrl = null;
  });
  $('#btn-ext-popup-tab')?.addEventListener('click', () => {
    if (currentExtPopupUrl) {
      createTab({ url: currentExtPopupUrl, activate: true });
      $('#extension-popup-popover').classList.add('hidden');
      setUiHtml($('#ext-popup-container'), '');
      currentExtPopupId = null;
      currentExtPopupUrl = null;
    }
  });
  $('#btn-rescan-chrome').addEventListener('click', renderLocalChromeExtensionsList);
  $('#btn-cws-fetch').addEventListener('click', async () => {
    const val = $('#cws-url-input').value.trim();
    if (!val) return;
    try { const res = await window.veynx.extensions.installWebStore(val); state.extensions = res.list || []; renderExtensionToolbar(); renderInstalledExtensionsList(); $('#cws-url-input').value = ''; }
    catch (err) { $('#ext-status-banner').textContent = err.message; $('#ext-status-banner').classList.remove('hidden'); }
  });
  $('#btn-load-unpacked').addEventListener('click', async () => { const res = await window.veynx.extensions.loadUnpacked(); if (!res.canceled) { state.extensions = res.list || []; renderExtensionToolbar(); renderInstalledExtensionsList(); } });

  // Dev Workbench
  $('#btn-dev-drawer').addEventListener('click', () => toggleDevDrawer());
  $('#btn-close-dev').addEventListener('click', () => toggleDevDrawer(false));
  $('#btn-open-chromium-devtools').addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab?.webContentsId) { showToast('웹페이지 탭에서 Chromium DevTools를 열 수 있습니다.', true); return; }
    window.veynx.wc.toggleDevTools(tab.webContentsId);
  });
  for (const dtab of $$('.dtab')) dtab.addEventListener('click', () => {
    const target = dtab.dataset.devtab;
    for (const b of $$('.dtab')) b.classList.toggle('active', b === dtab);
    for (const p of $$('.dev-panel')) p.classList.toggle('hidden', p.id !== `devpanel-${target}`);
  });
  for (const fp of $$('.fpill')) fp.addEventListener('click', () => { state.consoleFilter = fp.dataset.level; for (const b of $$('.fpill')) b.classList.toggle('active', b === fp); renderConsoleLogs(); });
  $('#btn-clear-console').addEventListener('click', () => { const tab = getActiveTab(); if (tab) { tab.consoleLogs = []; renderConsoleLogs(); } });
  $('#console-eval-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('#console-eval-input').value.trim();
    const tab = getActiveTab();
    if (!code) return;
    if (!tab?.webContentsId) { showToast('웹페이지 탭에서만 Console JS를 실행할 수 있습니다.', true); return; }
    $('#console-eval-input').value = '';
    const res = await window.veynx.wc.executeJs(tab.webContentsId, code);
    tab.consoleLogs.push({ level: res.ok ? 'result' : 'error', message: res.ok ? JSON.stringify(res.result) : res.error, ts: new Date().toLocaleTimeString(uiLocale()) });
    renderConsoleLogs();
  });
  $('#btn-api-send').addEventListener('click', async () => {
    let headers = {};
    try { headers = JSON.parse($('#api-headers').value || '{}'); } catch {}
    $('#api-status-badge').textContent = 'SENDING...';
    $('#api-status-badge').className = 'status-badge';
    const res = await window.veynx.dev.httpRequest({ method: $('#api-method').value, url: $('#api-url').value.trim(), headers, body: $('#api-body').value });
    if (res.ok) { $('#api-status-badge').textContent = `${res.data.status} ${res.data.statusText}`; $('#api-status-badge').className = `status-badge ${res.data.ok ? 'ok' : 'err'}`; $('#api-timing').textContent = `${res.data.durationMs} ms`; $('#api-response').textContent = res.data.body; }
    else { $('#api-status-badge').textContent = 'ERROR'; $('#api-status-badge').className = 'status-badge err'; $('#api-response').textContent = res.error; }
  });
  $('#btn-sec-audit').addEventListener('click', async () => {
    const res = await window.veynx.dev.auditSecurityHeaders($('#api-url').value.trim() || getActiveTab()?.url);
    if (res.ok) { $('#api-status-badge').textContent = `GRADE ${res.grade} (${res.score}/100)`; $('#api-response').textContent = JSON.stringify(res, null, 2); }
  });
  $('#btn-run-scratchpad').addEventListener('click', () => {
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent($('#scratchpad-html').value)}`;
    if (state.splitMode === 'single') setSplitMode('2col');
    if (state.paneTabIds[1]) navigateTab(state.paneTabIds[1], dataUrl);
  });
  $('#btn-gen-secret')?.addEventListener('click', async () => {
    const res = await window.veynx.dev.generateSecret({ length: 24, mode: $('#secret-mode').value });
    $('#util-output').textContent = `${res.value}\n\n[Entropy ~${res.entropyBits} bits]`;
  });
  $('#btn-copy-secret')?.addEventListener('click', async () => {
    const first = ($('#util-output').textContent || '').split('\n\n[')[0];
    if (first) {
      await navigator.clipboard?.writeText(first).catch(() => {});
      showToast('클립보드에 복사했습니다.');
    }
  });
  $('#btn-json-pretty').addEventListener('click', () => { try { $('#util-output').textContent = JSON.stringify(JSON.parse($('#util-input').value), null, 2); } catch (err) { $('#util-output').textContent = err.message; } });
  $('#btn-jwt-decode').addEventListener('click', () => { try { $('#util-output').textContent = decodeJwtToken($('#util-input').value); } catch (err) { $('#util-output').textContent = err.message; } });
  $('#btn-b64-encode').addEventListener('click', () => { try { $('#util-output').textContent = btoa(unescape(encodeURIComponent($('#util-input').value))); } catch (err) { $('#util-output').textContent = err.message; } });
  $('#btn-sha256').addEventListener('click', async () => { $('#util-output').textContent = await window.veynx.dev.sha256($('#util-input').value); });
  $('#btn-regex-test').addEventListener('click', () => { try { $('#util-output').textContent = JSON.stringify(Array.from($('#util-input').value.matchAll(new RegExp($('#regex-pattern-input').value, 'g'))).map((m) => m[0]), null, 2); } catch (err) { $('#util-output').textContent = err.message; } });
  $('#btn-scan-ports').addEventListener('click', async () => {
    const open = await window.veynx.dev.scanPorts();
    setUiHtml($('#port-scan-list'), open.length ? open.map((p) => `<button class="chip-btn accent" data-port-url="${p.url}">localhost:${p.port}</button>`).join('') : `<span style="color:var(--text-muted);font-size:11.5px;">No local dev ports open</span>`);
    for (const b of $$('[data-port-url]')) b.addEventListener('click', () => createTab({ url: b.getAttribute('data-port-url') }));
  });
  $('#btn-web-vitals')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    if (!tab?.webContentsId) { $('#dom-output').textContent = 'Webpage tab required.'; return; }
    const res = await window.veynx.wc.executeJs(tab.webContentsId, `(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        domNodes: document.getElementsByTagName('*').length,
        scripts: document.scripts.length,
        stylesheets: document.styleSheets.length,
        images: document.images.length,
        ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
        loadMs: nav ? Math.round(nav.loadEventEnd) : 0
      };
    })()`);
    $('#dom-output').textContent = res.ok ? JSON.stringify(res.result, null, 2) : res.error;
  });
  $('#btn-pane-rotate')?.addEventListener('click', () => {
    const tab = getActiveTab();
    if (!tab) return;
    if (tab.deviceMode === 'desktop') tab.deviceMode = 'mobile';
    tab.deviceRotated = !tab.deviceRotated;
    syncVisibleSlots();
    updatePaneBars();
    showToast(tab.deviceRotated ? '뷰포트 가로 모드 (Landscape)' : '뷰포트 세로 모드 (Portrait)');
  });
  $('#btn-dev-inspector')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    if (!tab?.webContentsId) {
      const counts = `Tau Shell DOM: ${document.getElementsByTagName('*').length} nodes · Active Route: ${tab?.url || 'tau://home'}`;
      $('#dom-output').textContent = counts;
      return;
    }
    state.devInspectorActive = !state.devInspectorActive;
    const script = state.devInspectorActive
      ? `(() => {
          if (window.__tauInspectorOn) return 'HUD Already Active';
          window.__tauInspectorOn = true;
          const hud = document.createElement('div');
          hud.id = '__tau_inspector_hud';
          hud.style.cssText = 'position:fixed;bottom:14px;right:14px;z-index:2147483647;padding:8px 12px;border-radius:10px;background:rgba(15,23,42,0.94);color:#e2e8f0;font:11.5px/1.4 monospace;border:1px solid rgba(56,189,248,0.5);pointer-events:none;box-shadow:0 10px 30px rgba(0,0,0,0.45);max-width:340px';
          hud.textContent = 'Tau Inspector Active — Hover any element';
          document.body.appendChild(hud);
          window.__tauInspMove = (ev) => {
            const el = ev.target;
            if (!el || el === hud) return;
            if (window.__tauLastEl) window.__tauLastEl.style.outline = '';
            window.__tauLastEl = el;
            el.style.outline = '2px solid #38bdf8';
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            hud.textContent = '<' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '> ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' | display:' + cs.display + ' | font:' + cs.fontSize + ' ' + cs.color;
          };
          document.addEventListener('mousemove', window.__tauInspMove, true);
          return 'DOM Inspector HUD: ON (Move mouse over page)';
        })()`
      : `(() => {
          window.__tauInspectorOn = false;
          if (window.__tauInspMove) document.removeEventListener('mousemove', window.__tauInspMove, true);
          if (window.__tauLastEl) { window.__tauLastEl.style.outline = ''; window.__tauLastEl = null; }
          document.getElementById('__tau_inspector_hud')?.remove();
          return 'DOM Inspector HUD: OFF';
        })()`;
    const res = await window.veynx.wc.executeJs(tab.webContentsId, script);
    $('#dom-output').textContent = res.ok ? String(res.result) : res.error;
  });
  $('#btn-dev-grid-flex')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    state.devGridFlexActive = !state.devGridFlexActive;
    if (!tab?.webContentsId) {
      document.body.classList.toggle('tau-shell-grid-debug', state.devGridFlexActive);
      $('#dom-output').textContent = `Grid/Flex Overlay (Internal): ${state.devGridFlexActive ? 'ON' : 'OFF'}`;
      return;
    }
    const script = state.devGridFlexActive
      ? `(() => {
          let n = 0;
          for (const el of document.querySelectorAll('*')) {
            const d = getComputedStyle(el).display;
            if (d.includes('grid')) { el.setAttribute('data-tau-layout-debug', 'grid'); el.style.outline = '1.5px dashed #a855f7'; n++; }
            else if (d.includes('flex')) { el.setAttribute('data-tau-layout-debug', 'flex'); el.style.outline = '1.5px dashed #38bdf8'; n++; }
          }
          return 'Grid/Flex containers highlighted: ' + n;
        })()`
      : `(() => {
          for (const el of document.querySelectorAll('[data-tau-layout-debug]')) { el.style.outline = ''; el.removeAttribute('data-tau-layout-debug'); }
          return 'Grid/Flex Overlay: OFF';
        })()`;
    const res = await window.veynx.wc.executeJs(tab.webContentsId, script);
    $('#dom-output').textContent = res.ok ? String(res.result) : res.error;
  });
  $('#btn-dev-palette')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    const extractLocal = () => {
      const cols = new Set();
      const fonts = new Set();
      const els = Array.from(document.querySelectorAll('*')).slice(0, 180);
      for (const el of els) {
        const cs = getComputedStyle(el);
        for (const c of [cs.color, cs.backgroundColor]) {
          if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') cols.add(c);
        }
        if (cs.fontFamily) fonts.add(cs.fontFamily.split(',')[0].replace(/['"]/g, '').trim());
      }
      return { colors: Array.from(cols).slice(0, 12), fonts: Array.from(fonts).slice(0, 6) };
    };
    let data = null;
    if (tab?.webContentsId) {
      const res = await window.veynx.wc.executeJs(tab.webContentsId, `(${extractLocal.toString()})()`);
      data = res.ok ? res.result : null;
    } else {
      data = extractLocal();
    }
    const chipsBox = $('#dom-color-chips');
    if (chipsBox && data?.colors?.length) {
      chipsBox.classList.remove('hidden');
      setUiHtml(chipsBox, data.colors.map((c) => `<button type="button" class="dom-color-swatch" data-copy-color="${escapeHtml(c)}"><i style="background:${escapeHtml(c)}"></i><span>${escapeHtml(c)}</span></button>`).join(''));
      for (const sb of chipsBox.querySelectorAll('[data-copy-color]')) {
        sb.addEventListener('click', async () => {
          await navigator.clipboard?.writeText(sb.dataset.copyColor).catch(() => {});
          showToast(`색상 복사됨: ${sb.dataset.copyColor}`);
        });
      }
    }
    $('#dom-output').textContent = data ? `Fonts:\n${data.fonts.join(', ')}\n\nColors (${data.colors.length}):\n${data.colors.join('\n')}` : 'Extraction unavailable';
  });
  $('#btn-dev-storage')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    if (!tab?.webContentsId) {
      $('#dom-output').textContent = `Shell Storage Keys: ${Object.keys(localStorage).length} localStorage · Bookmarks: ${(state.userState?.bookmarks || []).length}`;
      return;
    }
    const res = await window.veynx.wc.executeJs(tab.webContentsId, `(() => ({ origin: location.origin, cookies: document.cookie ? document.cookie.split(';').length : 0, localStorageKeys: Object.keys(localStorage).slice(0, 20), sessionStorageKeys: Object.keys(sessionStorage).slice(0, 20) }))()`);
    $('#dom-output').textContent = res.ok ? JSON.stringify(res.result, null, 2) : res.error;
  });
  $('#btn-dev-clear-site')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    const res = await window.veynx.wc.clearSiteData?.({ webContentsId: tab?.webContentsId || 0, url: tab?.url || '' });
    if (res?.ok) showToast('현재 사이트 쿠키·스토리지·캐시를 삭제했습니다.');
    $('#dom-output').textContent = res?.ok ? `Cleared site data for ${tab?.url || 'session'}` : 'Clear site data error';
  });
  $('#btn-hard-reload')?.addEventListener('click', async () => {
    const tab = getActiveTab();
    if (tab?.webContentsId) {
      await window.veynx.wc.hardReload?.(tab.webContentsId);
      showToast('캐시 무시 하드 리로드 실행');
    } else if (tab) {
      renderTabSurface(tab);
      showToast('내장 페이지 새로고침됨');
    }
  });
  $('#btn-dom-outline').addEventListener('click', async () => {
    const tab = getActiveTab(); if (!tab?.webContentsId) { showToast('웹페이지 탭에서 실행해 주세요.', true); return; }
    state.cssOutlineActive = !state.cssOutlineActive;
    const res = await window.veynx.wc.executeJs(tab.webContentsId, state.cssOutlineActive ? `(() => { let s=document.getElementById('__veynx_outline'); if(!s){s=document.createElement('style');s.id='__veynx_outline';s.textContent='*{outline:1px solid rgba(56,189,248,0.45)!important;}';document.head.appendChild(s);} return 'ON'; })()` : `(() => { document.getElementById('__veynx_outline')?.remove(); return 'OFF'; })()`);
    $('#dom-output').textContent = `CSS Outline: ${res.result}`;
  });
  $('#btn-dom-meta').addEventListener('click', async () => {
    const tab = getActiveTab(); if (!tab?.webContentsId) { showToast('웹페이지 탭에서 실행해 주세요.', true); return; }
    const res = await window.veynx.wc.executeJs(tab.webContentsId, `({ title: document.title, url: location.href, scripts: document.scripts.length, links: document.links.length })`);
    $('#dom-output').textContent = JSON.stringify(res.result, null, 2);
  });
  $('#btn-eyedropper').addEventListener('click', async () => { if (!('EyeDropper' in window)) return; try { const { sRGBHex } = await new window.EyeDropper().open(); $('#dom-output').textContent = `Color: ${sRGBHex}`; showToast(`색상 추출: ${sRGBHex}`); } catch {} });
  $('#btn-design-mode').addEventListener('click', async () => { const tab = getActiveTab(); if (!tab?.webContentsId) { showToast('웹페이지 탭에서 실행해 주세요.', true); return; } state.designModeActive = !state.designModeActive; const res = await window.veynx.wc.executeJs(tab.webContentsId, `document.designMode='${state.designModeActive ? 'on' : 'off'}'; document.designMode;`); $('#dom-output').textContent = `designMode: ${res.result}`; });
  $('#btn-pip-video').addEventListener('click', async () => { const tab = getActiveTab(); if (!tab?.webContentsId) { showToast('웹페이지 탭에서 실행해 주세요.', true); return; } const res = await window.veynx.wc.executeJs(tab.webContentsId, `(() => { const v=document.querySelector('video'); if(!v) return 'No video'; v.requestPictureInPicture(); return 'PIP'; })()`); $('#dom-output').textContent = res.result || res.error; });
  $('#btn-ua-mobile').addEventListener('click', async () => { const tab = getActiveTab(); if (!tab?.webContentsId) { showToast('웹페이지 탭에서 실행해 주세요.', true); return; } await window.veynx.wc.setUserAgent(tab.webContentsId, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'); tab.webviewEl?.reload(); showToast('모바일 User-Agent 적용 및 새로고침'); });

  const notesEl = $('#dev-notes-area');
  notesEl.value = state.userState?.notes || '';
  notesEl.addEventListener('input', () => { state.userState.notes = notesEl.value; saveUserState(); });
  $('#btn-run-snippet-active').addEventListener('click', async () => { const tab = getActiveTab(); if (!tab?.webContentsId) return; const res = await window.veynx.wc.executeJs(tab.webContentsId, $('#dev-snippet-code').value); tab.consoleLogs.push({ level: res.ok ? 'result' : 'error', message: String(res.result ?? res.error), ts: new Date().toLocaleTimeString(uiLocale()) }); renderConsoleLogs(); });
  $('#pomodoro-pill').addEventListener('click', () => {
    const pill = $('#pomodoro-pill');
    if (state.pomodoroTimer) { clearInterval(state.pomodoroTimer); state.pomodoroTimer = null; pill.classList.remove('running'); return; }
    pill.classList.add('running');
    state.pomodoroTimer = setInterval(() => { state.pomodoroSeconds = Math.max(0, state.pomodoroSeconds - 1); $('#pomodoro-time').textContent = `${String(Math.floor(state.pomodoroSeconds / 60)).padStart(2, '0')}:${String(state.pomodoroSeconds % 60).padStart(2, '0')}`; }, 1000);
  });

  for (const sel of $$('.device-select')) {
    sel.addEventListener('change', () => { const tab = getTabById(state.paneTabIds[Number(sel.getAttribute('data-pane-idx'))]); if (tab) { tab.deviceMode = sel.value; syncVisibleSlots(); updatePaneBars(); } });
  }

  // AI Copilot
  $('#btn-ai-drawer').addEventListener('click', () => toggleAiDrawer());
  $('#btn-close-ai').addEventListener('click', () => toggleAiDrawer(false));
  initHubResize();
  initUserscripts();
  initSecurityCenter();
  initChromeParity();
  window.veynx.hangGuard?.onStopped(({ webContentsId, reason }) => {
    const t = state.tabs.find((x) => x.webContentsId === webContentsId);
    if (!t) return;
    t.stoppedReason = reason;
    showToast(reason === 'hang' ? '응답하지 않는 페이지를 중지했습니다.' : reason === 'cpu' ? 'CPU를 과도하게 쓰는 탭을 중지했습니다.' : '메모리를 과도하게 쓰는 페이지를 중지했습니다.', true);
  });
  $('#ai-messages').addEventListener('click', handleAiActionClick);
  $('#ai-page-access').value = getAiPageAccess();
  $('#ai-page-access').addEventListener('change', (e) => {
    state.userState.aiPageAccess = AI_PAGE_ACCESS.includes(e.target.value) ? e.target.value : 'ask';
    saveUserState();
  });
  $('#ai-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const txt = $('#ai-input').value;
    if (!txt.trim()) return;
    $('#ai-input').value = '';
    if (runAiSlashCommand(txt)) return;
    sendAiPrompt(txt, 'chat');
  });
  $('#ai-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ai-form').dispatchEvent(new Event('submit')); } });
  for (const qbtn of $$('[data-ai-quick]')) qbtn.addEventListener('click', () => { const act = qbtn.getAttribute('data-ai-quick'); sendAiPrompt(act === 'summarize' ? 'Summarize this webpage cleanly.' : act === 'code' ? 'Review the code or technical content on this page.' : 'Diagnose and fix these console errors.', act); });
  $('#btn-ai-settings').addEventListener('click', async () => {
    const cfg = await window.veynx.ai.getConfig();
    $('#ai-key-input').value = '';
    $('#ai-key-input').placeholder = cfg.hasOwnKey ? cfg.keyHint : 'AIza... (선택)';
    $('#ai-default-model').value = cfg.model;
    $('#modal-backdrop').classList.remove('hidden');
    $('#ai-settings-modal').classList.remove('hidden');
    $('#ext-modal').classList.add('hidden');
    $('#command-palette').classList.add('hidden');
  });
  $('#btn-close-ai-settings').addEventListener('click', closeAllModals);
  $('#btn-save-ai-settings').addEventListener('click', async () => { const next = await window.veynx.ai.updateConfig({ apiKey: $('#ai-key-input').value, model: $('#ai-default-model').value }); $('#ai-key-input').value = ''; state.aiConfig = next; $('#ai-model-select').value = next.model; closeAllModals(); showToast('Vision AI 설정을 저장했습니다.'); });

  // Command Palette
  $('#btn-command-palette').addEventListener('click', openCommandPalette);
  $('#cmd-input').addEventListener('input', (e) => renderCommandResults(e.target.value));
  $('#cmd-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#cmd-results .cmd-row')?.click(); });
  $('#modal-backdrop').addEventListener('click', (e) => { if (e.target === $('#modal-backdrop')) closeAllModals(); });

  window.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#tab-context-menu')) $('#tab-context-menu').classList.add('hidden');
    if (!e.target.closest('#quicklaunch-context-menu')) $('#quicklaunch-context-menu')?.classList.add('hidden');
    if (!e.target.closest('#rail-site-menu')) $('#rail-site-menu')?.classList.add('hidden');
    if (e.button === 3) { e.preventDefault(); getActiveTab()?.webviewEl?.goBack(); }
    else if (e.button === 4) { e.preventDefault(); getActiveTab()?.webviewEl?.goForward(); }
  });

  window.addEventListener('mousemove', resetIdleTimer, { passive: true });
  window.addEventListener('keydown', resetIdleTimer, { passive: true });

  document.addEventListener('mousedown', (e) => {
    if (
      !e.target.closest('.floating-popover, .omnibox-dropdown, .tab-context-menu, #btn-ws-menu-top, #btn-ws-menu-side, #btn-security-shield, #btn-downloads, #btn-clean-share, #btn-translate-page, #btn-main-menu, #btn-keychain-fill, #btn-rail-add, [data-ext-popup]')
    ) {
      closeAllFloatingPopovers();
    }
  });

  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey && !e.altKey) {
      const tab = getActiveTab();
      if (tab?.webContentsId) {
        e.preventDefault();
        tab.zoom = Math.max(0.4, Math.min(2.4, Number(((tab.zoom || 1) + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
        window.veynx.wc.setZoom(tab.webContentsId, tab.zoom);
        updatePaneBars();
      }
    }
  }, { passive: false });

  window.addEventListener('keydown', async (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      closeAllModals();
      closeAllFloatingPopovers();
      if (!$('#find-bar').classList.contains('hidden')) $('#btn-find-close')?.click();
      if (!$('#reader-overlay').classList.contains('hidden')) $('#btn-reader-close')?.click();
      $('#tab-overview-overlay').classList.add('hidden');
      if (!$('#glance-overlay').classList.contains('hidden')) $('#btn-glance-close')?.click();
      return;
    }
    if (ctrl && e.key === ',') { e.preventDefault(); openSettingsTab('profile'); }
    else if (ctrl && e.key === '0') { e.preventDefault(); const t0 = getActiveTab(); if (t0) { t0.zoom = 1; if (t0.webContentsId) window.veynx.wc.setZoom(t0.webContentsId, 1); updatePaneBars(); } }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      try {
        const clip = await navigator.clipboard.readText();
        const tCur = getActiveTab();
        if (clip && tCur) navigateTab(tCur.id, clip.trim());
      } catch {}
    }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'r') { e.preventDefault(); $('#btn-hard-reload')?.click(); }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); toggleDevDrawer(true); $('#btn-dev-inspector')?.click(); }
    else if ((ctrl && e.key.toLowerCase() === 'l') || (e.altKey && e.key.toLowerCase() === 'd') || e.key === 'F6') { e.preventDefault(); closeAllFloatingPopovers('omnibox-dropdown'); $('#url-input').focus(); $('#url-input').select(); }
    else if (ctrl && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#find-bar').classList.remove('hidden'); $('#find-input').focus(); $('#find-input').select(); }
    else if (e.key === 'F3') {
      e.preventDefault();
      if ($('#find-bar').classList.contains('hidden')) {
        $('#find-bar').classList.remove('hidden');
        $('#find-input').focus();
        $('#find-input').select();
      } else {
        $(e.shiftKey ? '#btn-find-prev' : '#btn-find-next')?.click();
      }
    }
    else if ((ctrl || e.shiftKey) && e.key === 'F5') { e.preventDefault(); $('#btn-hard-reload')?.click(); }
    else if ((ctrl && e.key.toLowerCase() === 'r') || e.key === 'F5') { e.preventDefault(); const tCur = getActiveTab(); if (tCur?.webviewEl) tCur.webviewEl.reload(); else if (tCur) renderTabSurface(tCur); }
    else if (e.key === 'F1') { e.preventDefault(); openSettingsTab('profile'); }
    else if (e.key === 'F10') { e.preventDefault(); $('#btn-main-menu')?.click(); }
    else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); getActiveTab()?.webviewEl?.goBack(); }
    else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); getActiveTab()?.webviewEl?.goForward(); }
    else if (ctrl && e.key === 'Tab') {
      e.preventDefault();
      const wsTabs = state.tabs.filter((t) => (t.isVault ? t.id === state.activeTabId : t.workspace === state.workspace));
      if (wsTabs.length > 1) {
        const curIdx = wsTabs.findIndex((t) => t.id === state.activeTabId);
        const nxtIdx = (curIdx + (e.shiftKey ? -1 : 1) + wsTabs.length) % wsTabs.length;
        setActiveTab(wsTabs[nxtIdx].id);
      }
    } else if (ctrl && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const wsTabs = state.tabs.filter((t) => !t.isVault && t.workspace === state.workspace);
      const targetTab = e.key === '9' ? wsTabs[wsTabs.length - 1] : wsTabs[Number(e.key) - 1];
      if (targetTab) setActiveTab(targetTab.id);
    }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); createTab({ isVault: true }); }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'x') { e.preventDefault(); panicShred(); }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 't') {
      e.preventDefault();
      const last = state.closedTabs.shift();
      if (last) {
        if (state.userState) state.userState.recentlyClosedTabs = state.closedTabs;
        window.veynx.browser?.syncClosedTabs?.(state.closedTabs).catch(() => {});
        createTab({ url: last.url, workspace: last.workspace });
      }
    }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); openTabOverview(); }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); $('#btn-capture-page').click(); }
    else if (ctrl && e.key.toLowerCase() === 't') { e.preventDefault(); createTab({ isVault: false }); }
    else if (ctrl && e.key.toLowerCase() === 'w') { e.preventDefault(); if (state.activeTabId) closeTab(state.activeTabId); }
    else if (ctrl && e.key.toLowerCase() === 'b') { e.preventDefault(); $('#btn-sidebar-toggle').click(); }
    else if (ctrl && e.key === '\\') { e.preventDefault(); $('#btn-split-cycle').click(); }
    else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); toggleDevDrawer(); }
    else if (ctrl && e.key.toLowerCase() === 'j') { e.preventDefault(); toggleAiDrawer(); }
    else if (ctrl && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandPalette(); }
    else if (e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); toggleZenMode(); }
    else if (e.altKey && e.key.toLowerCase() === 'r') { e.preventDefault(); openReaderMode(); }
    else if (e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); togglePrivacyCurtain(); }
    else if (e.key === 'F11') { e.preventDefault(); const fsNow = await window.veynx.window.toggleFullscreen(); if (fsNow) showToast('전체 화면 모드입니다. F11을 누르면 해제됩니다.'); }
    else if (e.key === 'F12' || (ctrl && e.shiftKey && e.key.toLowerCase() === 'i')) { e.preventDefault(); const tab = getActiveTab(); if (tab?.webContentsId) window.veynx.wc.toggleDevTools(tab.webContentsId); }
  });
}


/* ==================== v1.1: FAVICONS + RAIL SITES ==================== */

// <img> for a site's favicon; if it fails to load, an error listener swaps in the fallback icon.
function faviconImg(url, fallback = 'globe') {
  const host = siteHost(url);
  // Local dev servers have no public favicon.
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)|\.local$|\.test$/.test(host)) return `<span class="fav-fallback fav-local">${icon('code')}</span>`;
  const src = faviconUrlForDomain(url);
  if (!src) return icon(fallback);
  return `<img class="fav-img" src="${escapeHtml(src)}" alt="" data-fb="${escapeHtml(fallback)}" referrerpolicy="no-referrer" />`;
}

function siteHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function isBookmarkedUrl(url) {
  const n = normalizeQlUrl(url);
  return (state.userState?.bookmarks || []).some((b) => normalizeQlUrl(b.url) === n);
}

function toggleBookmarkUrl(url, title) {
  const n = normalizeQlUrl(url);
  const list = state.userState.bookmarks || [];
  const idx = list.findIndex((b) => normalizeQlUrl(b.url) === n);
  if (idx >= 0) list.splice(idx, 1);
  else list.unshift({ title: title || siteHost(url) || url, url });
  state.userState.bookmarks = list;
  saveUserState();
  renderBookmarksBar();
  syncChromeToActiveTab();
  showToast(idx >= 0 ? '북마크에서 제거했습니다.' : '북마크에 추가했습니다.');
}

// Accepts "github.com", "localhost:3000", "https://..." and returns a full http(s) URL, or ''.
function normalizeSiteInput(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    if (/^localhost(:\d+)?(\/.*)?$/i.test(v) || /^127\.0\.0\.1(:\d+)?(\/.*)?$/.test(v)) v = `http://${v}`;
    else if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(v)) v = `https://${v}`;
    else return '';
  }
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}

function railSites() {
  if (!Array.isArray(state.userState.railSites)) state.userState.railSites = [];
  return state.userState.railSites;
}

function addRailSite(rawUrl, title) {
  const href = normalizeSiteInput(rawUrl);
  if (!href) { showToast('올바른 사이트 주소를 입력하세요.', true); return false; }
  const list = railSites();
  if (list.some((s) => normalizeQlUrl(s.url) === normalizeQlUrl(href))) { showToast('이미 레일에 있는 사이트입니다.'); return false; }
  if (list.length >= 24) { showToast('레일에는 사이트를 24개까지 추가할 수 있습니다.', true); return false; }
  list.push({ id: uid('rs'), url: href, title: String(title || '').trim() || siteHost(href) });
  saveUserState();
  renderRailSites();
  showToast('레일에 사이트를 추가했습니다.');
  return true;
}

function removeRailSite(id) {
  state.userState.railSites = railSites().filter((s) => s.id !== id);
  saveUserState();
  renderRailSites();
  showToast('레일에서 사이트를 제거했습니다.');
}

function openRailSite(site, { background = false, vault = false } = {}) {
  if (vault) { createTab({ url: site.url, isVault: true }); return; }
  if (!background) {
    const n = normalizeQlUrl(site.url);
    const host = siteHost(site.url);
    const mine = state.tabs.filter((t) => !t.isVault && (t.workspace || state.workspace) === state.workspace);
    const existing = mine.find((t) => normalizeQlUrl(t.url) === n) || mine.find((t) => host && siteHost(t.url) === host);
    if (existing) { setActiveTab(existing.id); return; }
  }
  createTab({ url: site.url, workspace: state.workspace, activate: !background });
}

function updateRailActive() {
  const host = siteHost(getActiveTab()?.url || '');
  for (const b of $$('#rail-sites .rail-site')) {
    const s = railSites().find((x) => x.id === b.dataset.railSite);
    b.classList.toggle('active', Boolean(host && s && siteHost(s.url) === host));
  }
}

function renderRailSites() {
  const wrap = $('#rail-sites');
  if (!wrap || !state.userState) return;
  const list = railSites();
  setUiHtml(wrap, list.map((s) => {
    const star = isBookmarkedUrl(s.url);
    return `<button class="rail-btn rail-site" draggable="true" data-rail-site="${escapeHtml(s.id)}" title="${escapeHtml(`${s.title}\n${siteHost(s.url)}`)}" data-no-translate>${faviconImg(s.url)}${star ? `<span class="rail-star">${icon('starFilled')}</span>` : ''}</button>`;
  }).join(''));
  wrap.classList.toggle('empty', !list.length);
  $('#app')?.classList.toggle('has-rail-sites', list.length > 0);
  updateRailActive();

  let dragId = null;
  for (const b of wrap.querySelectorAll('[data-rail-site]')) {
    const site = () => railSites().find((x) => x.id === b.dataset.railSite);
    b.addEventListener('click', () => { const s = site(); if (s) openRailSite(s); });
    b.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); const s = site(); if (s) openRailSite(s, { background: true }); } });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); const s = site(); if (s) showRailSiteMenu(s, e.clientX, e.clientY); });
    b.addEventListener('dragstart', (e) => { dragId = b.dataset.railSite; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
    b.addEventListener('dragend', () => { b.classList.remove('dragging'); for (const x of wrap.querySelectorAll('.drop-before')) x.classList.remove('drop-before'); });
    b.addEventListener('dragover', (e) => { if (!dragId || dragId === b.dataset.railSite) return; e.preventDefault(); for (const x of wrap.querySelectorAll('.drop-before')) x.classList.remove('drop-before'); b.classList.add('drop-before'); });
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      const list2 = railSites();
      const from = list2.findIndex((x) => x.id === dragId);
      if (from < 0) return;
      const [moved] = list2.splice(from, 1);
      const to = list2.findIndex((x) => x.id === b.dataset.railSite);
      list2.splice(to < 0 ? list2.length : to, 0, moved);
      dragId = null;
      saveUserState();
      renderRailSites();
    });
  }
}

function showRailSiteMenu(site, x, y) {
  closeAllFloatingPopovers('rail-site-menu');
  const menu = $('#rail-site-menu');
  const starred = isBookmarkedUrl(site.url);
  setUiHtml(menu, `
    <div class="ctx-head" data-no-translate>${faviconImg(site.url)}<span>${escapeHtml(site.title)}</span></div>
    <button class="ctx-item" data-rsm="open">${icon('arrowRight')}<span>열기</span></button>
    <button class="ctx-item" data-rsm="open-bg">${icon('plus')}<span>새 탭에서 열기</span></button>
    <button class="ctx-item" data-rsm="open-vault">${icon('vault')}<span>보안탭으로 열기</span></button>
    <div class="ctx-sep"></div>
    <button class="ctx-item" data-rsm="bookmark">${icon(starred ? 'starFilled' : 'star')}<span>${starred ? '북마크에서 제거' : '북마크에 추가'}</span></button>
    <button class="ctx-item" data-rsm="copy">${icon('copy')}<span>URL 복사</span></button>
    <div class="ctx-sep"></div>
    <button class="ctx-item danger" data-rsm="remove">${icon('trash')}<span>레일에서 제거</span></button>`);
  menu.classList.remove('hidden');
  const h = menu.offsetHeight || 260;
  menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 220, x + 4))}px`;
  menu.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, y))}px`;
  for (const b of menu.querySelectorAll('[data-rsm]')) {
    b.addEventListener('click', async () => {
      menu.classList.add('hidden');
      const act = b.dataset.rsm;
      if (act === 'open') openRailSite(site);
      else if (act === 'open-bg') openRailSite(site, { background: true });
      else if (act === 'open-vault') openRailSite(site, { vault: true });
      else if (act === 'bookmark') toggleBookmarkUrl(site.url, site.title);
      else if (act === 'copy') { await navigator.clipboard?.writeText(site.url).catch(() => {}); showToast('URL을 복사했습니다.'); }
      else if (act === 'remove') removeRailSite(site.id);
    });
  }
}

function openRailAddPopover() {
  const pop = $('#rail-add-popover');
  const willOpen = pop.classList.contains('hidden');
  closeAllFloatingPopovers(willOpen ? 'rail-add-popover' : null);
  pop.classList.toggle('hidden', !willOpen);
  if (!willOpen) return;
  const tab = getActiveTab();
  const canAddCurrent = Boolean(tab && !tab.isVault && !isInternalUrl(tab.url) && /^https?:/i.test(tab.url || ''));
  const added = new Set(railSites().map((s) => normalizeQlUrl(s.url)));
  const bms = (state.userState.bookmarks || []).slice(0, 60);
  setUiHtml(pop, `
    <div class="popover-header">
      <div class="popover-title">${icon('pin')}<span>레일에 사이트 추가</span></div>
      <button class="icon-btn xs" id="btn-close-rail-add">${icon('close')}</button>
    </div>
    <button class="rail-add-current" id="btn-rail-add-current" ${canAddCurrent ? '' : 'disabled'}>
      <span class="rail-add-fav">${canAddCurrent ? faviconImg(tab.url) : icon('globe')}</span>
      <span class="rail-add-text"><strong>현재 페이지 추가</strong><span ${canAddCurrent ? 'data-no-translate' : ''}>${canAddCurrent ? escapeHtml(`${tab.title || siteHost(tab.url)} · ${siteHost(tab.url)}`) : '웹페이지 탭에서 사용할 수 있습니다.'}</span></span>
    </button>
    <form class="rail-add-form" id="rail-add-form" autocomplete="off">
      <input id="rail-add-url" class="text-input" type="text" spellcheck="false" placeholder="사이트 주소 (예: github.com)" />
      <div class="rail-add-form-row">
        <input id="rail-add-name" class="text-input" type="text" placeholder="이름 (선택)" />
        <button class="apple-pill-btn primary" type="submit">추가</button>
      </div>
    </form>
    <div class="rail-add-head">북마크에서 추가</div>
    <div class="rail-add-list">
      ${bms.length ? bms.map((b, i) => {
        const on = added.has(normalizeQlUrl(b.url));
        return `<button class="rail-add-row${on ? ' added' : ''}" data-rail-bm="${i}" ${on ? 'disabled' : ''}>
          <span class="rail-add-fav">${faviconImg(b.url)}<span class="rail-star">${icon('starFilled')}</span></span>
          <span class="rail-add-text" data-no-translate><strong>${escapeHtml(b.title || siteHost(b.url))}</strong><span>${escapeHtml(siteHost(b.url))}</span></span>
          <span class="rail-add-state">${on ? icon('check') : icon('plus')}</span>
        </button>`;
      }).join('') : '<div class="rail-add-empty">아직 북마크가 없습니다. 주소창의 북마크 버튼으로 추가하세요.</div>'}
    </div>
    <p class="rail-add-hint">우클릭: 열기 방식 · 북마크 · 제거 &nbsp;/&nbsp; 끌어서 순서 바꾸기</p>`);
  const btn = $('#btn-rail-add').getBoundingClientRect();
  const h = pop.offsetHeight;
  pop.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 12, btn.top - 40))}px`;
  pop.querySelector('#btn-close-rail-add').addEventListener('click', () => pop.classList.add('hidden'));
  pop.querySelector('#btn-rail-add-current')?.addEventListener('click', () => {
    if (canAddCurrent && addRailSite(tab.url, tab.title)) pop.classList.add('hidden');
  });
  pop.querySelector('#rail-add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (addRailSite(pop.querySelector('#rail-add-url').value, pop.querySelector('#rail-add-name').value)) pop.classList.add('hidden');
  });
  for (const r of pop.querySelectorAll('[data-rail-bm]')) {
    r.addEventListener('click', () => {
      const b = bms[Number(r.dataset.railBm)];
      if (b && addRailSite(b.url, b.title)) openRailAddPopover(), openRailAddPopover();
    });
  }
  setTimeout(() => pop.querySelector('#rail-add-url')?.focus(), 30);
}

// Earlier builds seeded four bookmarks the user never made. Remove them once.
function cleanSeedBookmarks() {
  const us = state.userState;
  if (!us || us.seedBookmarksCleaned) return;
  const seeds = new Set([
    'GitHub|https://github.com',
    'MDN Web Docs|https://developer.mozilla.org',
    'Chrome Web Store|https://chromewebstore.google.com',
    'Can I Use|https://caniuse.com',
  ]);
  us.bookmarks = (us.bookmarks || []).filter((b) => !seeds.has(`${b.title}|${b.url}`));
  us.seedBookmarksCleaned = true;
  saveUserState();
}


/* ==================== v1.2: PERMISSION PROMPTS + UPDATE STATUS ==================== */

const PERM_KIND_LABEL = { camera: '카메라', microphone: '마이크', geolocation: '위치', notifications: '알림', 'clipboard-read': '클립보드 읽기' };
const PERM_KIND_ICON = { camera: 'camera', microphone: 'volume', geolocation: 'mapPin', notifications: 'activity', 'clipboard-read': 'copy' };
const permQueue = [];

function renderPermPrompt() {
  const box = $('#perm-prompt');
  if (!box) return;
  const p = permQueue[0];
  if (!p) { box.classList.add('hidden'); setUiHtml(box, ''); return; }
  const tab = state.tabs.find((t) => t.webContentsId === p.webContentsId);
  let host = p.origin;
  try { host = new URL(p.origin).host; } catch {}
  setUiHtml(box, `
    <div class="perm-head">${faviconImg(p.origin)}<div><strong data-no-translate>${escapeHtml(host)}</strong><span>다음 권한을 요청합니다. 허용하시겠습니까?</span></div></div>
    <ul class="perm-kinds">${p.kinds.map((k) => `<li>${icon(PERM_KIND_ICON[k] || 'lock')}<span>${escapeHtml(PERM_KIND_LABEL[k] || k)}</span></li>`).join('')}</ul>
    ${tab && tab.id !== state.activeTabId ? `<p class="perm-note" data-no-translate>${escapeHtml(tab.title || '')}</p>` : ''}
    <div class="perm-actions">
      <button class="chip-btn" data-perm-choice="block">차단</button>
      <button class="chip-btn" data-perm-choice="allow-once">이번만 허용</button>
      <button class="apple-pill-btn primary" data-perm-choice="allow">허용</button>
    </div>
    ${permQueue.length > 1 ? `<p class="perm-note">대기 중인 요청 ${permQueue.length - 1}개</p>` : ''}`);
  const omni = $('#omnibox')?.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(window.innerWidth - 348, (omni?.left || 60)))}px`;
  box.classList.remove('hidden');
  for (const b of box.querySelectorAll('[data-perm-choice]')) {
    b.addEventListener('click', async () => {
      const cur = permQueue.shift();
      clearTimeout(cur?.timer);
      if (cur) await window.veynx.permissions.respond(cur.id, b.dataset.permChoice).catch(() => {});
      renderPermPrompt();
    });
  }
  box.querySelector('[data-perm-choice="block"]')?.focus();
}

function initPermissionPrompts() {
  window.veynx.permissions?.onPrompt((payload) => {
    const p = { id: String(payload.id), origin: String(payload.origin), kinds: [...(payload.kinds || [])], webContentsId: payload.webContentsId };
    // The main process denies after 60s; drop the prompt at the same time.
    p.timer = setTimeout(() => {
      const i = permQueue.indexOf(p);
      if (i >= 0) { permQueue.splice(i, 1); renderPermPrompt(); }
    }, 59000);
    permQueue.push(p);
    try {
      renderPermPrompt();
    } catch (err) {
      window.__permErr = String(err?.stack || err);
      console.error('[Tau] permission prompt failed to render', err);
    }
  });
}

const extProtoQueue = [];

function renderExtProtocolPrompt() {
  const box = $('#ext-protocol-prompt');
  if (!box) return;
  const p = extProtoQueue[0];
  if (!p) { box.classList.add('hidden'); setUiHtml(box, ''); return; }
  const s = p.strings || {};
  let host = p.origin || '';
  try { if (host && host !== 'unknown') host = new URL(host).host; } catch {}
  setUiHtml(box, `
    <div class="perm-head">${p.origin && p.origin !== 'unknown' ? faviconImg(p.origin) : icon('external')}<div><strong data-no-translate>${escapeHtml(host || p.appName)}</strong><span data-no-translate>${escapeHtml(s.message || '')}</span></div></div>
    <ul class="perm-kinds"><li data-no-translate>${icon('external')}<span>${escapeHtml(p.appName)} (${escapeHtml(p.scheme)}://)</span></li></ul>
    <div class="perm-actions">
      <button class="chip-btn" data-extp-choice="block" data-no-translate>${escapeHtml(s.block || '차단')}</button>
      <button class="chip-btn" data-extp-choice="once" data-no-translate>${escapeHtml(s.once || '한 번만 허용')}</button>
      <button class="apple-pill-btn primary" data-extp-choice="always" data-no-translate>${escapeHtml(s.always || '항상 허용')}</button>
    </div>`);
  const omni = $('#omnibox')?.getBoundingClientRect();
  const boxW = Math.min(390, window.innerWidth - 24);
  const topPx = omni ? Math.round(omni.bottom + 8) : 54;
  const leftPx = omni
    ? Math.max(12, Math.min(window.innerWidth - boxW - 12, Math.round(omni.left + (omni.width - boxW) / 2)))
    : Math.max(12, Math.round((window.innerWidth - boxW) / 2));
  box.style.top = `${topPx}px`;
  box.style.left = `${leftPx}px`;
  box.classList.remove('hidden');
  for (const b of box.querySelectorAll('[data-extp-choice]')) {
    b.addEventListener('click', async () => {
      const cur = extProtoQueue.shift();
      clearTimeout(cur?.timer);
      if (cur) await window.veynx.externalProtocol?.respond(cur.id, b.dataset.extpChoice).catch(() => {});
      renderExtProtocolPrompt();
    });
  }
  box.querySelector('[data-extp-choice="once"]')?.focus();
}

function initExternalProtocolPrompts() {
  window.veynx.externalProtocol?.onPrompt((payload) => {
    const p = {
      id: String(payload.id || ''),
      origin: String(payload.origin || ''),
      scheme: String(payload.scheme || ''),
      appName: String(payload.appName || ''),
      webContentsId: payload.webContentsId,
      strings: payload.strings || {},
    };
    p.timer = setTimeout(() => {
      const i = extProtoQueue.indexOf(p);
      if (i >= 0) { extProtoQueue.splice(i, 1); renderExtProtocolPrompt(); }
    }, 59000);
    extProtoQueue.push(p);
    try { renderExtProtocolPrompt(); } catch {}
  });
}

let displayVersion = '';
let updateStatus = { state: 'idle' };
function renderUpdateBanner() {
  const text = $('#mm-status-text');
  const badge = $('#mm-status-badge');
  if (!text || !badge) return;
  const v = displayVersion;
  const st = updateStatus.state;
  $('#btn-main-menu')?.classList.toggle('has-update', st === 'ready');
  let label = `Tau Browser ${v} · 최신 상태`;
  let mark = '✓';
  let cls = '';
  if (st === 'checking') { label = '업데이트 확인 중...'; mark = '…'; }
  else if (st === 'downloading') { label = `업데이트 다운로드 중 ${updateStatus.percent || 0}%`; mark = '↓'; cls = 'busy'; }
  else if (st === 'ready') { label = `업데이트 준비됨 · 다시 시작하여 설치`; mark = '↑'; cls = 'ready'; }
  else if (st === 'error') { label = `Tau Browser ${v} · 업데이트 확인 실패`; mark = '!'; cls = 'error'; }
  text.textContent = label;
  badge.textContent = mark;
  badge.className = `mm-status-dot-badge ${cls}`;
  const banner = $('.mm-status-banner');
  if (banner) banner.disabled = st !== 'ready';
}

async function initUpdateStatus() {
  const setDisplayVersion = (label) => {
    displayVersion = label;
    for (const element of document.querySelectorAll('[data-tau-display-version]')) element.textContent = label;
    renderUpdateBanner();
  };
  window.veynx.app.onDisplayVersion(setDisplayVersion);
  const updates = window.veynx.updates;
  const banner = $('.mm-status-banner');
  let receivedStatus = false;
  let toldReady = false;
  const applyStatus = (status) => {
    updateStatus = status;
    renderUpdateBanner();
    if (status.state === 'ready' && !toldReady) {
      toldReady = true;
      showToast('Tau 업데이트가 준비됐습니다. 메뉴에서 다시 시작하면 설치됩니다.');
    }
  };
  updates?.onStatus((status) => {
    receivedStatus = true;
    applyStatus(status);
  });
  banner?.addEventListener('click', async () => {
    if (updateStatus.state !== 'ready' || banner.disabled) return;
    banner.disabled = true;
    const result = await updates.install().catch(() => null);
    if (!result?.ok) renderUpdateBanner();
  });

  const [label, status] = await Promise.all([
    window.veynx.app.getDisplayVersion().catch(() => ''),
    updates?.getStatus().catch(() => null),
  ]);
  if (!displayVersion) setDisplayVersion(label);
  if (!receivedStatus && status) applyStatus(status);
}

async function init() {
  hydrateIcons();
  initPermissionPrompts();
  initExternalProtocolPrompts();
  initUpdateStatus();

  const [userState, secSnap, exts, aiCfg, kcOv, cpuInfo] = await Promise.all([
    window.veynx.storage.getState(),
    window.veynx.security.getSnapshot(),
    window.veynx.extensions.list(),
    window.veynx.ai.getConfig(),
    window.veynx.keychain.getOverview(),
    window.veynx.perf.getCpuInfo(),
  ]);

  state.userState = userState;
  state.closedTabs = Array.isArray(userState.recentlyClosedTabs) ? [...userState.recentlyClosedTabs] : [];
  state.extensions = exts || [];
  state.aiConfig = aiCfg;
  state.keychainOverview = kcOv;
  state.cpuInfo = cpuInfo;

  cleanSeedBookmarks();
  applyLanguage(userState.language || 'ko', false);
  applyAppearanceAndMotion();
  renderRailSites();
  resetIdleTimer();

  if (userState.turbo?.preconnect !== false && userState.perf?.preloadEnabled !== false) {
    preconnectUrl('https://duckduckgo.com');
    for (const bm of (userState.bookmarks || []).slice(0, 3)) preconnectUrl(bm.url);
  }

  const refreshWeatherClocks = () => {
    const now = new Date();
    for (const stage of document.querySelectorAll('.home-weather-stage')) updateWeatherClock(stage, getLanguage(), now);
  };
  setInterval(refreshWeatherClocks, 10_000);
  window.addEventListener('focus', refreshWeatherClocks);

  // Background auto-hibernate + performance monitor every 60s
  setInterval(async () => {
    const mins = state.userState?.gx?.autoSleepMinutes || 0;
    if (mins && state.userState?.gx?.memorySaver) {
      const cutoff = Date.now() - mins * 60000;
      for (const tab of state.tabs) {
        if (tab.id !== state.activeTabId && !state.paneTabIds.includes(tab.id) && !tab.pinned && !tab.muted && tab.webviewEl && tab.lastActiveAt < cutoff) {
          hibernateSingleTab(tab);
        }
      }
    }
    if (state.userState?.perf?.perfAlertEnabled !== false && Date.now() - state.lastPerfAlertAt > 300000) {
      const m = await window.veynx.gx.getMetrics().catch(() => null);
      const activeTabsCount = state.tabs.filter((t) => t.webviewEl && !t.sleeping).length;
      const perf = state.userState?.perf;
      const threshold = perf?.perfAlertRamMB === 50000 ? 50000 : 10000;
      if (m && perf?.perfAlertEnabled !== false && m.ramMB > threshold) {
        state.lastPerfAlertAt = Date.now();
        $('#perf-alert-text').textContent = `브라우저 RAM ${m.ramMB} MB 사용 중 (활성 탭 ${activeTabsCount}개). 비활성 탭을 절전해 속도를 높이세요.`;
        $('#perf-alert-banner').classList.remove('hidden');
      }
    }
  }, 60000);

  const models = aiCfg?.availableModels || [];
  const optionsHtml = models.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join('');
  setUiHtml($('#ai-model-select'), optionsHtml);
  setUiHtml($('#ai-default-model'), optionsHtml);
  if (aiCfg?.model) { $('#ai-model-select').value = aiCfg.model; $('#ai-default-model').value = aiCfg.model; }

  renderWorkspaceLabel();
  renderSecuritySnapshot(secSnap);
  renderExtensionToolbar();
  renderAiMessages();

  window.veynx.security.onUpdate(({ snapshot }) => renderSecuritySnapshot(snapshot));
  window.veynx.downloads.onUpdate((list) => {
    renderDownloadsList(list);
    if (state.userState?.downloadAutoOpen) $('#downloads-popover').classList.remove('hidden');
  });
  window.veynx.downloads.onCompleted(() => {
    if (state.userState?.downloads?.showOnComplete !== false) {
      $('#downloads-popover').classList.remove('hidden');
    }
  });
  window.veynx.wc.onFoundInPage(({ activeMatchOrdinal, matches }) => { $('#find-count').textContent = `${activeMatchOrdinal || 0}/${matches || 0}`; });
  window.veynx.browser.onOpenUrlInTab(({ url, isVault, activate }) => createTab({ url, isVault: Boolean(isVault), activate: activate !== false }));
  // chrome.tabs.update / remove from extensions.
  window.veynx.browser.onExtTabRequest?.(({ webContentsId, action }) => {
    const t = state.tabs.find((x) => x.webContentsId === webContentsId && !x.isVault);
    if (!t) return;
    if (action === 'select') setActiveTab(t.id);
    else if (action === 'close') closeTab(t.id);
  });
  window.veynx.browser.onContextAction((payload) => {
    const { action, url, text, isVault } = payload || {};
    if (action === 'menu') { handleMainMenuAction(payload.act); return; }
    if (action === 'view-source' && url) { openSourceView(url); return; }
    if (action === 'qr' && url && /^data:image\/png;base64,/.test(String(payload.image || ''))) { showQrCode(url, payload.image); return; }
    if (action === 'open-tab' && url) createTab({ url, isVault: Boolean(isVault) });
    else if (action === 'open-vault' && url) createTab({ url, isVault: true });
    else if (action === 'open-split' && url) {
      if (state.splitMode === 'single') setSplitMode('2col');
      const t2 = createTab({ url, isVault: Boolean(isVault), paneIdx: 1, activate: false });
      state.paneTabIds[1] = t2.id;
      syncVisibleSlots();
      updatePaneBars();
    } else if (action === 'quick-peek' && url && !isVault && !getActiveTab()?.isVault) openZenGlance(url);
    else if (action === 'ai-ask' && text && !isVault && !getActiveTab()?.isVault) { toggleAiDrawer(true); sendAiPrompt('Explain or analyze the selected text.', 'chat', [{ label: 'Selected text', text: String(text).slice(0, 8000) }]); }
    else if (action === 'search-text' && text) createTab({ url: normalizeInputToUrl(text), isVault: Boolean(isVault) });
  });
  const handleShortcutAction = async (action) => {
    if (action === 'fullscreen') {
      const fsNow = await window.veynx.window.toggleFullscreen();
      if (fsNow) showToast('전체 화면 모드입니다. F11을 누르면 해제됩니다.');
    } else if (action === 'new-tab') createTab({ isVault: false });
    else if (action === 'close-tab') { if (state.activeTabId) closeTab(state.activeTabId); }
    else if (action === 'reopen-tab') {
      const last = state.closedTabs.shift();
      if (last) {
        if (state.userState) state.userState.recentlyClosedTabs = state.closedTabs;
        window.veynx.browser?.syncClosedTabs?.(state.closedTabs).catch(() => {});
        createTab({ url: last.url, workspace: last.workspace });
      }
    } else if (action === 'focus-url') { closeAllFloatingPopovers('omnibox-dropdown'); $('#url-input').focus(); $('#url-input').select(); }
    else if (action === 'find') { $('#find-bar').classList.remove('hidden'); $('#find-input').focus(); $('#find-input').select(); }
    else if (action === 'find-next' || action === 'find-prev') {
      if ($('#find-bar').classList.contains('hidden')) {
        $('#find-bar').classList.remove('hidden');
        $('#find-input').focus();
        $('#find-input').select();
      } else {
        $(action === 'find-prev' ? '#btn-find-prev' : '#btn-find-next')?.click();
      }
    }
    else if (action === 'open-menu') $('#btn-main-menu')?.click();
    else if (action === 'print' || action === 'save-page' || action === 'new-window') handleMainMenuAction(action);
    else if (action === 'view-source') { const t = getActiveTab(); if (t?.webContentsId && /^https?:/i.test(t.url)) openSourceView(t.url); }
    else if (action === 'bookmark') { const t = getActiveTab(); if (t && /^https?:/i.test(t.url)) { toggleBookmarkUrl(t.url, t.title); syncChromeToActiveTab(); } }
    else if (action === 'history') createTab({ url: 'tau://history', workspace: state.workspace });
    else if (action === 'clear-data') openSettingsTab('security');
    else if (action === 'toggle-bookmarks-bar') { const a = state.userState.appearance = state.userState.appearance || {}; a.showBookmarksBar = !a.showBookmarksBar; saveUserState(); renderBookmarksBar(); }
    else if (/^tab-[1-9]$/.test(action)) {
      const n = Number(action.slice(4));
      const wsTabs = state.tabs.filter((t) => (t.isVault ? t.id === state.activeTabId : t.workspace === state.workspace));
      const target = n === 9 ? wsTabs[wsTabs.length - 1] : wsTabs[n - 1];
      if (target) setActiveTab(target.id);
    }
    else if (action === 'zoom-in') $('#btn-zoom-in')?.click();
    else if (action === 'zoom-out') $('#btn-zoom-out')?.click();
    else if (action === 'zoom-reset') { const t = getActiveTab(); if (t?.webContentsId) { t.zoom = 1; window.veynx.wc.setZoom(t.webContentsId, 1); updateMainMenuZoomLabel?.(); } }
    else if (action === 'back') { try { getActiveTab()?.webviewEl?.goBack(); } catch {} }
    else if (action === 'forward') { try { getActiveTab()?.webviewEl?.goForward(); } catch {} }
    else if (action === 'home') { const t = getActiveTab(); if (t) navigateTab(t.id, 'tau://home'); }
    else if (action === 'devtools') { const tab = getActiveTab(); if (tab?.webContentsId) window.veynx.wc.toggleDevTools(tab.webContentsId); }
    else if (action === 'reload') { const tCur = getActiveTab(); if (tCur?.webviewEl) tCur.webviewEl.reload(); else if (tCur) renderTabSurface(tCur); }
    else if (action === 'hard-reload') $('#btn-hard-reload')?.click();
    else if (action === 'settings') openSettingsTab('profile');
    else if (action === 'next-tab' || action === 'prev-tab') {
      const wsTabs = state.tabs.filter((t) => (t.isVault ? t.id === state.activeTabId : t.workspace === state.workspace));
      if (wsTabs.length > 1) {
        const curIdx = wsTabs.findIndex((t) => t.id === state.activeTabId);
        const nxtIdx = (curIdx + (action === 'prev-tab' ? -1 : 1) + wsTabs.length) % wsTabs.length;
        setActiveTab(wsTabs[nxtIdx].id);
      }
    }
  };
  window.veynx.browser.onShortcut?.(({ action } = {}) => handleShortcutAction(action));

  bindEvents();

  const qp = new URLSearchParams(window.location.search || '');
  const paramUrl = qp.get('initialUrl') || '';
  const paramVault = qp.get('initialVault') === '1';
  const paramWs = qp.get('initialWorkspace') || '';
  const skipOb = qp.get('skipOnboarding') === '1';

  if (paramWs && WORKSPACES.some((w) => w.id === paramWs)) {
    state.workspace = paramWs;
    renderWorkspaceLabel();
  }

  state.lockdown = Boolean((await window.veynx.lockdown.get().catch(() => null))?.enabled);
  // Keep the previous session before new tabs overwrite it (used for restore after a crash).
  state.prevSessionTabs = state.lockdown ? [] : [...(userState.lastSessionTabs || [])];

  if (paramUrl) {
    createTab({ url: paramUrl, isVault: paramVault, workspace: paramWs || state.workspace });
  } else if (userState.startupAction === 'restore' && state.prevSessionTabs.length > 0) {
    state.prevSessionTabs.forEach((item, idx) => {
      const tb = createTab({ url: item.url, workspace: item.workspace, activate: idx === 0, pinned: Boolean(item.pinned) });
      if (tb && item.lastActiveAt && idx !== 0) tb.lastActiveAt = item.lastActiveAt;
    });
  } else if (userState.startupAction === 'url' && userState.homeUrl) {
    createTab({ url: userState.homeUrl, isVault: false });
  } else {
    createTab({ url: 'tau://home', isVault: false });
  }

  if (userState.defaultSplit && userState.defaultSplit !== 'single') {
    setSplitMode(userState.defaultSplit);
  }

  if (!skipOb && !state.userState.onboardingCompleted) openOnboardingWizard(0);

  window.addEventListener('blur', hideTabHoverCard);
  document.addEventListener('mousedown', hideTabHoverCard);
  document.addEventListener('pointerleave', hideTabHoverCard);
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!state.hoveredTabId && $('#tab-hover-card')?.classList.contains('hidden')) return;
      const hit = e.target?.closest?.('.tab-item[data-tab-id], .top-tab-pill[data-tab-id]');
      if (!hit || hit.getAttribute('data-tab-id') !== state.hoveredTabId) hideTabHoverCard();
    },
    { passive: true }
  );
  $('#viewport-grid')?.addEventListener('mouseenter', hideTabHoverCard);
  $('#topbar')?.addEventListener('mouseenter', hideTabHoverCard);
  $('#side-rail')?.addEventListener('mouseenter', hideTabHoverCard);
  installTau14({
    exposeModal: (fn) => { uiModal = fn; },
    state, $, $$, icon, escapeHtml, showToast, uiLocale, createTab, getActiveTab, setActiveTab, navigateTab, closeTab,
    saveUserState, renderBookmarksBar, openSettingsTab, renderTabSettingsSurface, closeAllFloatingPopovers, faviconImg,
    siteHost, isInternalUrl, getInternalRoute, registerInternalPage, registerSettingsExtra, sendAiPrompt, toggleAiDrawer,
    applyLanguage, applyAppearanceAndMotion, getLanguage,
  });
  installTau13({
    state, $, $$, icon, escapeHtml, showToast, t, uiLocale,
    createTab, getActiveTab, setActiveTab, navigateTab, saveUserState, renderBookmarksBar, syncChromeToActiveTab,
    openSettingsTab, renderTabSettingsSurface, closeAllFloatingPopovers, faviconImg, siteHost, normalizeQlUrl,
    isInternalUrl, getInternalRoute, registerInternalPage, registerSettingsExtra,
  });
  if (window.veynx.app.testHooks) window.__veynxTest = {
    shortcut: (a) => handleShortcutAction(a),
    qr: (url, image) => showQrCode(url, image),
    // v1.1 test helpers
    setLang: (code) => { applyLanguage(code, true, 'manual'); return getLanguage(); },
    openSettings: async (sec) => { const tab = openSettingsTab(sec); await renderTabSettingsSurface(tab); return ALL_SETTINGS_SECTIONS; },
    openUrl: (u) => { createTab({ url: u, workspace: state.workspace }); return true; },
    onboarding: (i, intro = false) => { openOnboardingWizard(i, { showIntro: intro }); return true; },
    closeOnboarding: () => { $('#onboarding-overlay')?.classList.add('hidden'); return true; },
    // Shows a model reply as if it came from the AI (no network), to test action approval.
    fakeAiReply: (text) => { toggleAiDrawer(true); state.aiHistory.push({ role: 'model', text, meta: 'TEST' }); renderAiMessages(); return state.aiHistory.length - 1; },
    koreanLeft: () => {
      const out = new Set();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const el = n.parentElement;
        if (!el || el.closest('[data-no-translate], script, style, webview, textarea, .hidden')) continue;
        if (/[가-힣]/.test(n.data) && el.getClientRects().length) out.add(n.data.replace(/\s+/g, ' ').trim());
      }
      for (const el of document.querySelectorAll('[title],[placeholder],[aria-label]')) {
        if (el.closest('[data-no-translate]')) continue;
        for (const a of ['title', 'placeholder', 'aria-label']) { const v = el.getAttribute(a); if (v && /[가-힣]/.test(v)) out.add('@' + a + ': ' + v); }
      }
      return [...out];
    },
    verifyI18n: () => verifyAllLanguages(),
    verifyAllSettingsCategories: async () => {
      const tab = openSettingsTab('profile');
      let rendered = 0;
      for (const secId of ALL_SETTINGS_SECTIONS) {
        state.settingsSection = secId;
        await renderTabSettingsSurface(tab);
        if (tab.slotEl.querySelectorAll('.apple-group').length > 0 && tab.slotEl.querySelectorAll('.apple-profile-card').length > 0) {
          rendered += 1;
        }
      }
      return rendered;
    },
    verifyFeatures: async () => {
      const math = evalOmniboxMathOrColor('256 * 1024');
      const bang = parseBangCommand('!gh electron');
      const tab = openSettingsTab('appearance');
      await renderTabSettingsSurface(tab);
      const text = tab.slotEl.textContent || '';
      const legacyTerms = ['Opera GX Neon', 'Brave Shields', 'Safari Frost', 'Tokyo Night', 'Solarized Dark'];
      const noLegacyBrands = legacyTerms.every((term) => !text.includes(term));
      const appleUiOk = tab.slotEl.querySelectorAll('.apple-settings-shell').length === 1 && tab.slotEl.querySelectorAll('.apple-nav-icon').length >= 10;
      const qr = generateMatrixSvg('https://example.com');
      return {
        mathOk: Boolean(math && math.title === '= 262144'),
        bangOk: Boolean(bang && bang.url === 'https://github.com/search?q=electron'),
        noLegacyBrands,
        appleUiOk,
        qrOk: qr.includes('<svg') && qr.includes('<rect'),
      };
    },
    openProfileChromeShowcase: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      $('#security-popover').classList.add('hidden');
      if (state.hubOpen) openHub(state.hubOpen);
      setSplitMode('single');
      toggleDevDrawer(false);
      toggleAiDrawer(false);
      state.settingsSection = 'profile';
      const tab = openSettingsTab('profile');
      await renderTabSettingsSurface(tab);
    },
    openAutofillKeychainShowcase: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      setSplitMode('single');
      state.settingsSection = 'autofill';
      const tab = openSettingsTab('autofill');
      await renderTabSettingsSurface(tab);
    },
    openPerformanceCpuShowcase: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      setSplitMode('single');
      state.settingsSection = 'performance';
      const tab = openSettingsTab('performance');
      await renderTabSettingsSurface(tab);
    },
    openDownloadsSettingsShowcase: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      setSplitMode('single');
      state.settingsSection = 'downloads';
      const tab = openSettingsTab('downloads');
      await renderTabSettingsSurface(tab);
    },
    openThemesShowcase: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      setSplitMode('single');
      state.settingsSection = 'appearance';
      const tab = openSettingsTab('appearance');
      await renderTabSettingsSurface(tab);
    },
    openIntroSplashShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      setSplitMode('single');
      await openOnboardingWizard(0, { showIntro: true });
      return $('#ob-intro-stage')?.querySelector('.ob-splash-title')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    },
    openOnboarding5StepsShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      setSplitMode('single');
      await openOnboardingWizard(0, { showIntro: false });
      return $$('.ob-step').length;
    },
    openOnboardingColorStudioShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      setSplitMode('single');
      await openOnboardingWizard(1, { showIntro: false });
      return Boolean($('.tau-color-studio .studio-canvas'));
    },
    openFeatureShowcaseTabTest: async () => {
      $('#toast')?.classList.add('hidden');
      $('#onboarding-overlay').classList.add('hidden');
      if (state.hubOpen) openHub(state.hubOpen);
      state.userState.appearance.theme = 'aether-glass';
      applyAppearanceAndMotion();
      setSplitMode('single');
      const tab = openShowcaseTab();
      renderTabShowcaseSurface(tab);
      return tab.slotEl.querySelectorAll('[data-sc-feature]').length;
    },
    openHomeDevDashboardShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      if (state.hubOpen) openHub(state.hubOpen);
      state.userState.appearance.theme = 'aether-glass';
      applyAppearanceAndMotion();
      setSplitMode('single');
      const tab = createTab({ url: 'tau://home', isVault: false });
      renderTabHomeSurface(tab);
      await hydrateHomeWeatherStage(tab);
      const surf = tab.slotEl.querySelector('.tab-home-surface');
      if (surf) surf.scrollTop = surf.scrollHeight;
      return {
        logoTransparentImg: Boolean(document.querySelector('.brand-mark .tau-logo-img')),
        hasBottomSplit: Boolean(tab.slotEl.querySelector('.home-bottom-split')),
        hasWeatherStage: Boolean(tab.slotEl.querySelector('#home-weather-stage .weather-greeting') && tab.slotEl.querySelector('#home-weather-stage .weather-hero-row')),
      };
    },
    openWeatherSettingsShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      if (state.hubOpen) openHub(state.hubOpen);
      state.userState.appearance.theme = 'aether-glass';
      applyAppearanceAndMotion();
      setSplitMode('single');
      state.settingsSection = 'general';
      const tab = openSettingsTab('general');
      await renderTabSettingsSurface(tab);
      const grp = tab.slotEl.querySelector('#weather-settings-group');
      grp?.scrollIntoView({ behavior: 'instant', block: 'start' });
      return {
        approxCard: Boolean(tab.slotEl.querySelector('[data-set-weather-mode="approximate"]')),
        preciseCard: Boolean(tab.slotEl.querySelector('[data-set-weather-mode="precise"]')),
        manualCard: Boolean(tab.slotEl.querySelector('[data-set-weather-mode="manual"]')),
      };
    },
    verifyTauV6Interactions: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      // 1) Workspace popover closes on omnibox mousedown
      toggleWorkspacePopover($('#btn-ws-menu-top'));
      const wsWasOpen = !$('#workspace-popover').classList.contains('hidden');
      $('#omnibox')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      const wsClosedOnOmnibox = $('#workspace-popover').classList.contains('hidden');
      // 2) Internal Page Boost & Reset + Snapshots
      const homeTab = createTab({ url: 'tau://home', isVault: false });
      openHub('boosts');
      $('#boost-custom-css').value = 'h1 { letter-spacing: 0.04em; }';
      $('#btn-apply-boost').click();
      const boostApplied = Boolean(homeTab.slotEl.querySelector('#__tau_internal_boost'));
      $('#btn-reset-boost').click();
      const boostCleared = !homeTab.slotEl.querySelector('#__tau_internal_boost');
      $('#snapshot-name-input').value = 'Tau Smoke Snap';
      $('#btn-save-snapshot').click();
      const snapSaved = (state.userState.snapshots || []).some((s) => s.name === 'Tau Smoke Snap');
      state.userState.snapshots = (state.userState.snapshots || []).filter((s) => s.name !== 'Tau Smoke Snap');
      // 3) Quick Launch Star, Exclusive Context Menu, Inline Delete & Bulk Clear (bookmarks+history)
      const origBookmarks = JSON.parse(JSON.stringify(state.userState.bookmarks || []));
      const origHistory = JSON.parse(JSON.stringify(state.userState.history || []));
      const origStarred = [...(state.userState.starredUrls || [])];
      const testUrl = 'https://tau-quicklaunch-test.local';
      const unstarredBmUrl = 'https://unstarred-bookmark.local';
      const inlineDelUrl = 'https://inline-delete-bm.local';
      state.userState.bookmarks = [
        { title: 'Unstarred BM', url: unstarredBmUrl },
        { title: 'Inline Del BM', url: inlineDelUrl },
        ...origBookmarks,
      ];
      state.userState.history = [{ title: 'Tau QL Item', url: testUrl, visitedAt: new Date().toISOString() }, ...origHistory];
      state.userState.starredUrls = [...origStarred, testUrl];
      renderTabHomeSurface(homeTab);
      const qlChip = homeTab.slotEl.querySelector(`[data-home-nav="${testUrl}"]`);
      const starredFirst = Boolean(qlChip && qlChip.classList.contains('starred'));
      qlChip?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
      const qlMenuExclusiveOk =
        !$('#quicklaunch-context-menu').classList.contains('hidden') &&
        $('#tab-context-menu').classList.contains('hidden');
      $('#quicklaunch-context-menu [data-qlctx="delete"]')?.click();
      const qlDeleted = !homeTab.slotEl.querySelector(`[data-home-nav="${testUrl}"]`);
      homeTab.slotEl.querySelector(`[data-ql-del="${inlineDelUrl}"]`)?.click();
      const qlInlineDelOk =
        !homeTab.slotEl.querySelector(`[data-home-nav="${inlineDelUrl}"]`) &&
        !(state.userState.bookmarks || []).some((b) => b.url === inlineDelUrl);
      homeTab.slotEl.querySelector('#btn-ql-clear-unstarred')?.click();
      const qlBulkClearOk = !(state.userState.bookmarks || []).some((b) => b.url === unstarredBmUrl);
      state.userState.bookmarks = origBookmarks;
      state.userState.history = origHistory;
      state.userState.starredUrls = origStarred;
      renderTabHomeSurface(homeTab);

      // 4) Chrome-style Inline Omnibox URL Autocomplete & Backspace safety
      const urlInput = $('#url-input');
      urlInput.focus();
      urlInput.value = 'you';
      urlInput.setSelectionRange(3, 3);
      urlInput.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'u' }));
      const omniVal = urlInput.value;
      const omniSelStart = urlInput.selectionStart;
      const omniSelEnd = urlInput.selectionEnd;
      const topOmniText = $('#omnibox-dropdown .omni-row.selected')?.textContent?.replace(/\s+/g, ' ').trim() || '';
      const omniInlineAutocompleteOk =
        omniVal === 'youtube.com' &&
        omniSelStart === 3 &&
        omniSelEnd === 11 &&
        topOmniText.includes('YouTube') &&
        topOmniText.includes('youtube.com');
      urlInput.value = 'you';
      urlInput.setSelectionRange(3, 3);
      urlInput.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
      const omniBackspaceSafeOk = urlInput.value === 'you';
      $('#omnibox-dropdown').classList.add('hidden');
      urlInput.blur();

      // 5) Color Studio gradient chrome activation check
      mountColorGradientStudio($('#ob-color-studio-mount'));
      $('.tau-color-studio [data-studio-preset="0"]')?.click();
      const gradientActive = document.body.getAttribute('data-custom-chrome-gradient') === 'on';
      $('#studio-reset-default')?.click();
      saveUserState();
      return {
        wsWasOpen,
        wsClosedOnOmnibox,
        boostApplied,
        boostCleared,
        snapSaved,
        starredFirst,
        qlMenuExclusiveOk,
        qlDeleted,
        qlInlineDelOk,
        qlBulkClearOk,
        omniInlineAutocompleteOk,
        omniBackspaceSafeOk,
        gradientActive,
      };
    },
    openQuickLaunchMenuShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      if (state.hubOpen) openHub(state.hubOpen);
      state.userState.appearance.theme = 'aether-glass';
      applyAppearanceAndMotion();
      setSplitMode('single');
      const tab = createTab({ url: 'tau://home', isVault: false });
      renderTabHomeSurface(tab);
      const chip = tab.slotEl.querySelector('[data-home-nav]');
      const rect = chip ? chip.getBoundingClientRect() : { left: 320, bottom: 380 };
      chip?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left + 24, clientY: rect.bottom - 4 }));
      return {
        qlMenuOpen: !$('#quicklaunch-context-menu').classList.contains('hidden'),
        tabMenuHidden: $('#tab-context-menu').classList.contains('hidden'),
      };
    },
    openOmniboxAutocompleteShowcase: async () => {
      $('#toast')?.classList.add('hidden');
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers('omnibox-dropdown');
      const urlInput = $('#url-input');
      urlInput.focus();
      urlInput.value = 'you';
      urlInput.setSelectionRange(3, 3);
      urlInput.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'u' }));
      return {
        value: urlInput.value,
        selStart: urlInput.selectionStart,
        selEnd: urlInput.selectionEnd,
        ddVisible: !$('#omnibox-dropdown').classList.contains('hidden'),
      };
    },
    runDogfoodAudit: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      const origAppearance = JSON.parse(JSON.stringify(state.userState.appearance || {}));
      const origOnboarded = state.userState.onboardingCompleted;
      const report = { layoutsOk: 0, hubsOk: 0, markdownOk: false, findBarOk: false, splitOk: false, keychainSubTabsOk: 0, devToolsOk: false, onboardingToShowcaseOk: false, liveNavOk: false };
      for (const l of ['horizon', 'monolith', 'nexus', 'vector']) {
        state.userState.appearance.layout = l;
        applyAppearanceAndMotion();
        scheduleRenderTabLists();
        if ($('#app').getAttribute('data-layout') === l) report.layoutsOk += 1;
      }
      for (const h of ['flow', 'pinboard', 'reading', 'gx', 'boosts']) {
        openHub(h);
        if (!$('#hub-drawer').classList.contains('hidden')) report.hubsOk += 1;
      }
      if (state.hubOpen) openHub(state.hubOpen);
      setSplitMode('2col');
      report.splitOk = state.tabs.length >= 2 && !$('#pane-1').classList.contains('hidden');
      $('#find-bar').classList.remove('hidden');
      $('#find-input').value = 'Tau';
      $('#find-input').dispatchEvent(new Event('input'));
      report.findBarOk = !$('#find-bar').classList.contains('hidden');
      $('#btn-find-close').click();
      state.aiHistory.push({
        role: 'model',
        meta: 'DOGFOOD · MARKDOWN CHECK',
        text: '**Tau AI** 마크다운 검증: `const turbo = true;` *이탤릭*\n### 요약\n- 항목 1\n```js\nconsole.log("ok");\n```',
      });
      toggleAiDrawer(true);
      report.markdownOk = Boolean($('#ai-messages')?.querySelector('strong') && $('#ai-messages')?.querySelector('pre code'));
      toggleAiDrawer(false);
      // Keychain all 6 collections check
      const kcTab = openSettingsTab('autofill');
      for (const sub of ['passwords', 'passkeys', 'cards', 'addresses', 'identities', 'travel']) {
        state.autofillSubTab = sub;
        await renderTabSettingsSurface(kcTab);
        if (kcTab.slotEl.querySelector('.keychain-list')) report.keychainSubTabsOk += 1;
      }
      // Dev Workbench check (SHA256 & secret)
      const sha = await window.veynx.dev.sha256('veynx-dogfood');
      const sec = await window.veynx.dev.generateSecret({ length: 16, mode: 'hex256' });
      report.devToolsOk = Boolean(sha && sha.length === 64 && sec?.value?.length >= 32);
      // Onboarding Finish -> Showcase transition check
      await openOnboardingWizard(4, { showIntro: false });
      finishOnboarding({ openShowcase: true });
      report.onboardingToShowcaseOk = getInternalRoute(getActiveTab()?.url) === 'showcase';
      // Live data URL webview & Ctrl+Shift+T restore check
      const prevLen = state.tabs.length;
      const webTab = createTab({ url: 'data:text/html,<h1>Tau Live Dogfood</h1>' });
      report.liveNavOk = Boolean(webTab?.webviewEl);
      await closeTab(webTab.id);
      if (state.tabs.length !== prevLen) report.liveNavOk = false;
      setSplitMode('single');
      state.userState.appearance = origAppearance;
      state.userState.onboardingCompleted = origOnboarded;
      applyAppearanceAndMotion();
      saveUserState(true);
      return report;
    },
    dogfoodShotMonolithDarkGlass: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      if (state.hubOpen) openHub(state.hubOpen);
      toggleDevDrawer(false);
      toggleAiDrawer(false);
      setSplitMode('single');
      state.userState.appearance.layout = 'monolith';
      state.userState.appearance.theme = 'aether-glass';
      state.userState.appearance.transparentTopbar = true;
      state.userState.appearance.transparentSidebar = true;
      state.userState.appearance.glassEnabled = true;
      applyAppearanceAndMotion();
      openShowcaseTab();
    },
    dogfoodShotAiMarkdownSplit: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      closeAllModals();
      closeAllFloatingPopovers();
      state.userState.appearance.layout = 'horizon';
      state.userState.appearance.theme = 'lumen-frost';
      state.userState.appearance.transparentTopbar = false;
      state.userState.appearance.transparentSidebar = false;
      applyAppearanceAndMotion();
      setSplitMode('2col');
      toggleAiDrawer(true);
      renderAiMessages();
    },
    dogfoodShotCommandPalette: async () => {
      $('#onboarding-overlay').classList.add('hidden');
      toggleAiDrawer(false);
      setSplitMode('single');
      openCommandPalette();
    },
    dogfoodShotHubBoosts: async () => {
      closeAllModals();
      state.userState.appearance.theme = 'cobalt-eclipse';
      applyAppearanceAndMotion();
      openHub('boosts');
    },
    openTranslatePopoverShowcase: async () => {
      $('#onboarding-overlay')?.classList.add('hidden');
      closeAllModals();
      toggleTranslatePopover(true);
      $('#translate-lang-drawer')?.classList.remove('hidden');
      renderTranslatePopover('');
      return {
        popoverVisible: !$('#translate-popover')?.classList.contains('hidden'),
        quickPillsCount: $$('#translate-quick-pills .translate-pill').length,
        gridLangsCount: $$('#translate-lang-grid .translate-lang-item').length,
      };
    },
    openMainMenuShowcase: async () => {
      $('#onboarding-overlay')?.classList.add('hidden');
      closeAllModals();
      toggleMainMenuPopover(true);
      const vaultBtnRect = $('#btn-top-new-vault-pill')?.getBoundingClientRect();
      const shredBtnRect = $('#btn-panic-shred')?.getBoundingClientRect();
      const menuBtnRect = $('#btn-main-menu')?.getBoundingClientRect();
      return {
        menuVisible: !$('#main-menu-popover')?.classList.contains('hidden'),
        itemCount: $$('#main-menu-popover .mm-item').length,
        vaultHeight: Math.round(vaultBtnRect?.height || 0),
        shredHeight: Math.round(shredBtnRect?.height || 0),
        menuBtnHeight: Math.round(menuBtnRect?.height || 0),
        heightsAligned: Math.abs((vaultBtnRect?.height || 0) - (shredBtnRect?.height || 0)) <= 1 && Math.abs((vaultBtnRect?.height || 0) - (menuBtnRect?.height || 0)) <= 1,
      };
    },
  };
}

init();
