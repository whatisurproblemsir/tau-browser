// Safe external application protocol handler (roblox-player:, steam:, discord:,
// vscode:, zoommtg:, mailto:, etc.) with Chrome-style confirmation dialog
// (Always allow / Allow once / Block) and a global Security Center kill switch.

const BLOCKED_SCHEMES = new Set([
  'http', 'https', 'ws', 'wss',
  'file', 'filesystem', 'ftp', 'sftp', 'smb', 'nfs',
  'javascript', 'vbscript', 'jscript', 'livescript', 'mocha',
  'data', 'blob', 'about', 'view-source', 'chrome', 'chrome-extension',
  'devtools', 'edge', 'opera', 'brave', 'vivaldi', 'tau', 'tau-warning', 'veynx',
  // Windows LOLBins / dangerous OS handlers
  'ms-msdt', 'search-ms', 'search', 'ms-officecmd', 'ms-cxh', 'ms-cxh-full',
  'shell', 'cmd', 'powershell', 'pwsh', 'wscript', 'cscript',
  'hcp', 'mk', 'mhtml', 'res', 'its', 'ms-its', 'jar', 'wyciwyg',
  'disk', 'disks', 'rlogin', 'telnet', 'afp', 'vnc',
]);

const KNOWN_APP_NAMES = {
  'roblox-player': 'Roblox Player',
  'roblox-studio': 'Roblox Studio',
  'roblox': 'Roblox',
  'steam': 'Steam',
  'discord': 'Discord',
  'vscode': 'Visual Studio Code',
  'vscode-insiders': 'VS Code Insiders',
  'cursor': 'Cursor',
  'zoommtg': 'Zoom',
  'zoomus': 'Zoom',
  'spotify': 'Spotify',
  'tg': 'Telegram',
  'mailto': 'Mail',
  'tel': 'Phone',
  'slack': 'Slack',
  'msteams': 'Microsoft Teams',
  'notion': 'Notion',
  'obsidian': 'Obsidian',
  'figma': 'Figma',
  'epicgames': 'Epic Games Launcher',
  'com.epicgames.launcher': 'Epic Games Launcher',
  'battlenet': 'Battle.net',
  'riotclient': 'Riot Client',
  'xbox': 'Xbox',
  'ms-windows-store': 'Microsoft Store',
  'itms-apps': 'App Store',
  'itunes': 'iTunes',
  'magnet': 'BitTorrent Client',
  'git': 'Git',
  'github-desktop': 'GitHub Desktop',
  'x-github-client': 'GitHub Desktop',
  'postman': 'Postman',
  'jetbrains': 'JetBrains Toolbox',
  'unityhub': 'Unity Hub',
  'kakaotalk': 'KakaoTalk',
  'line': 'LINE',
  'whatsapp': 'WhatsApp',
  'skype': 'Skype',
  'webex': 'Webex',
  'anydesk': 'AnyDesk',
  'teamviewer10': 'TeamViewer',
  'minecraft': 'Minecraft',
};

const PROMPT_STRINGS = {
  ko: {
    title: '외부 앱 실행 허용',
    message: (appName) => `이 웹사이트가 ${appName}을(를) 실행하는 것을 허용하시겠습니까?`,
    detail: (origin, scheme) => `요청 출처: ${origin}\n프로토콜: ${scheme}://`,
    always: '항상 허용',
    once: '한 번만 허용',
    block: '차단',
  },
  en: {
    title: 'Open external application',
    message: (appName) => `Allow this website to open ${appName}?`,
    detail: (origin, scheme) => `Origin: ${origin}\nProtocol: ${scheme}://`,
    always: 'Always allow',
    once: 'Allow once',
    block: 'Block',
  },
  ja: {
    title: '外部アプリの起動を許可',
    message: (appName) => `このウェブサイトが ${appName} を起動することを許可しますか？`,
    detail: (origin, scheme) => `リクエスト元: ${origin}\nプロトコル: ${scheme}://`,
    always: '常に許可',
    once: '今回のみ許可',
    block: 'ブロック',
  },
  zh: {
    title: '允许打开外部应用',
    message: (appName) => `是否允许此网站打开 ${appName}？`,
    detail: (origin, scheme) => `来源: ${origin}\n协议: ${scheme}://`,
    always: '始终允许',
    once: '仅允许一次',
    block: '阻止',
  },
  es: {
    title: 'Abrir aplicación externa',
    message: (appName) => `¿Permitir que este sitio web abra ${appName}?`,
    detail: (origin, scheme) => `Origen: ${origin}\nProtocolo: ${scheme}://`,
    always: 'Permitir siempre',
    once: 'Permitir una vez',
    block: 'Bloquear',
  },
  de: {
    title: 'Externe App öffnen',
    message: (appName) => `Darf diese Website ${appName} öffnen?`,
    detail: (origin, scheme) => `Quelle: ${origin}\nProtokoll: ${scheme}://`,
    always: 'Immer erlauben',
    once: 'Einmal erlauben',
    block: 'Blockieren',
  },
};

function parseScheme(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096) return '';
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return '';
  const match = trimmed.match(/^([a-z][a-z0-9+.-]{0,31}):/i);
  return match ? match[1].toLowerCase() : '';
}

function prettySchemeName(scheme) {
  if (KNOWN_APP_NAMES[scheme]) return KNOWN_APP_NAMES[scheme];
  return scheme
    .split(/[-_.+]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function classifyExternalProtocol(rawUrl, osNameResolver) {
  const scheme = parseScheme(rawUrl);
  if (!scheme) return { allowed: false, scheme: '', appName: '', reason: 'invalid-scheme' };
  if (BLOCKED_SCHEMES.has(scheme)) {
    return { allowed: false, scheme, appName: '', reason: 'blocked-scheme' };
  }
  let appName = KNOWN_APP_NAMES[scheme] || '';
  if (!appName && typeof osNameResolver === 'function') {
    try {
      const osName = String(osNameResolver(rawUrl) || '').trim();
      if (osName && !/^(unknown|default)$/i.test(osName)) appName = osName;
    } catch {}
  }
  if (!appName) appName = prettySchemeName(scheme);
  return { allowed: true, scheme, appName };
}

function extractOrigin(pageUrl) {
  try {
    const u = new URL(String(pageUrl || ''));
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin;
  } catch {}
  return 'unknown';
}

// "Always allow" is remembered per site (e.g. roblox.com), so it applies to every
// page and subdomain of that site, not just the page where it was chosen.
function siteKey(origin) {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    if (/^[\d.]+$/.test(host) || host === 'localhost' || !host.includes('.')) return host;
    const parts = host.split('.');
    const twoLevel = /\.(co|com|net|org|ac|go|or|ne|gov|edu)\.[a-z]{2}$/.test(host);
    return parts.slice(twoLevel ? -3 : -2).join('.');
  } catch { return ''; }
}

function createExternalProtocolHandler({ app, promptUser, shell, getUserState, saveUserState, isLockdown, getLang }) {
  const recentKeys = new Map(); // `${wcId}|${scheme}` -> timestamp
  const inFlight = new Set();

  async function handle(contents, rawUrl, ownerWin) {
    const urlStr = String(rawUrl || '').trim();
    const info = classifyExternalProtocol(urlStr, (u) => {
      if (app && typeof app.getApplicationNameForProtocol === 'function') {
        return app.getApplicationNameForProtocol(u);
      }
      return '';
    });
    if (!info.allowed) return { launched: false, reason: info.reason };

    const st = typeof getUserState === 'function' ? (getUserState() || {}) : {};
    if ((typeof isLockdown === 'function' && isLockdown()) || st.blockExternalProtocols === true) {
      return { launched: false, reason: 'blocked-by-policy', scheme: info.scheme };
    }

    const wcId = contents && !contents.isDestroyed() ? contents.id : 0;
    const dedupeKey = `${wcId}|${info.scheme}`;
    const now = Date.now();
    if (inFlight.has(dedupeKey)) return { launched: false, reason: 'in-flight' };
    const last = recentKeys.get(dedupeKey) || 0;
    if (now - last < 1500) return { launched: false, reason: 'deduped' };
    recentKeys.set(dedupeKey, now);

    const origin = extractOrigin(contents && !contents.isDestroyed() ? contents.getURL() : '');
    const allowMap = st.externalProtocolAllow && typeof st.externalProtocolAllow === 'object'
      ? st.externalProtocolAllow
      : {};
    const site = origin !== 'unknown' ? siteKey(origin) : '';
    const allowKey = site ? `site:${site}|${info.scheme}` : `${origin}|${info.scheme}`;
    // Older choices were saved per exact origin; still honour those, and any
    // origin on the same site.
    const legacyAllowed = Object.keys(allowMap).some((k) => {
      if (allowMap[k] !== true || k.startsWith('site:')) return false;
      const [o, sch] = k.split('|');
      return sch === info.scheme && (o === origin || (site && siteKey(o) === site));
    });

    if (origin !== 'unknown' && (allowMap[allowKey] === true || legacyAllowed)) {
      try {
        await shell.openExternal(urlStr);
        return { launched: true, remembered: true, scheme: info.scheme };
      } catch (err) {
        return { launched: false, reason: String(err?.message || err) };
      }
    }

    inFlight.add(dedupeKey);
    try {
      const langCode = String((typeof getLang === 'function' ? getLang() : 'ko') || 'ko').toLowerCase();
      const strings = PROMPT_STRINGS[langCode] || PROMPT_STRINGS.en;
      const win = ownerWin && !ownerWin.isDestroyed() ? ownerWin : null;
      const choice = typeof promptUser === 'function'
        ? await promptUser({
            win,
            webContentsId: wcId,
            origin,
            scheme: info.scheme,
            appName: info.appName,
            strings: {
              title: strings.title,
              message: strings.message(info.appName),
              always: strings.always,
              once: strings.once,
              block: strings.block,
            },
          })
        : 'block';

      if (choice === 'always') {
        if (origin !== 'unknown') {
          if (!st.externalProtocolAllow || typeof st.externalProtocolAllow !== 'object') {
            st.externalProtocolAllow = {};
          }
          st.externalProtocolAllow[allowKey] = true;
          try { if (typeof saveUserState === 'function') saveUserState(); } catch {}
        }
        await shell.openExternal(urlStr);
        return { launched: true, choice: 'always', scheme: info.scheme };
      }
      if (choice === 'once') {
        await shell.openExternal(urlStr);
        return { launched: true, choice: 'once', scheme: info.scheme };
      }
      return { launched: false, choice: 'block', scheme: info.scheme };
    } catch (err) {
      return { launched: false, reason: String(err?.message || err) };
    } finally {
      inFlight.delete(dedupeKey);
      recentKeys.set(dedupeKey, Date.now());
    }
  }

  return { handle };
}

module.exports = {
  BLOCKED_SCHEMES,
  KNOWN_APP_NAMES,
  parseScheme,
  classifyExternalProtocol,
  createExternalProtocolHandler,
};
