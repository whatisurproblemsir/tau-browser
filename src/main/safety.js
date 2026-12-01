// Safety features:
//  - dangerous-site list (phishing + malware hosts), updated twice a day
//  - warning pages (dangerous site, no-HTTPS site) served from tau-warning://
//  - dangerous-download confirmation and encrypted download history
//  - leaked-password check (Have I Been Pwned, k-anonymity)
const { app, ipcMain, dialog, session, shell, webContents } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const secure = require('./secure-store');
const lockdown = require('./lockdown');
const { keychainGate } = require('./os-auth');

const LISTS = [
  'https://malware-filter.gitlab.io/malware-filter/phishing-filter-hosts.txt',
  'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts-online.txt',
];
const MAX_AGE = 12 * 60 * 60 * 1000;
const RISKY_EXT = new Set([
  'exe', 'msi', 'msp', 'msix', 'appx', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl',
  'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'jar', 'reg',
  'lnk', 'url', 'inf', 'dll', 'sys', 'gadget', 'iso', 'img', 'vhd', 'vhdx', 'xll',
  'docm', 'xlsm', 'pptm', 'application', 'settingcontent-ms', 'appinstaller', 'chm',
  'svg', 'scf', 'library-ms', 'searchconnector-ms', 'diagcab', 'py', 'sh', 'command', 'pkg', 'dmg',
]);

const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } };
const isLocalHost = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost') || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);

let threats = new Set();
let threatsAt = 0;
const tokens = new Map(); // warning token -> { url, kind, wcId }
const threatAllow = new Set(); // hosts the user chose to open anyway (this run only)
const httpAllow = new Set(); // hosts the user allowed over plain http (this run only)
const upgraded = new Map(); // webContentsId -> original http URL we upgraded
let uiLang = () => 'ko';

function threatFor(host) {
  let cur = host;
  while (cur && cur.includes('.')) {
    if (threats.has(cur)) return cur;
    cur = cur.slice(cur.indexOf('.') + 1);
  }
  return null;
}

// ---------- warning pages ----------
const TEXT = {
  ko: {
    threatTitle: '위험한 사이트예요', threatBody: '이 사이트는 피싱 또는 악성코드 배포 목록에 올라 있어요. 들어가면 비밀번호나 개인정보를 빼앗기거나 PC가 감염될 수 있어요.',
    httpTitle: '안전하지 않은 연결이에요', httpBody: '이 사이트는 암호화 연결(HTTPS)을 지원하지 않아요. 입력하는 내용을 다른 사람이 보거나 바꿀 수 있어요.',
    back: '안전한 곳으로 돌아가기', proceed: '위험을 알지만 계속하기', blocked: '최고 보안 모드에서는 이 사이트에 들어갈 수 없어요.',
    dlRiskyMsg: '이 파일은 PC에 해를 끼칠 수 있어요', dlAskMsg: '이 파일을 받을까요?', dlDetail: '출처를 믿을 수 있을 때만 받으세요.',
    dlDiscard: '받지 않기', dlKeep: '받기',
  },
  en: {
    threatTitle: 'Dangerous site', threatBody: 'This site is on a phishing or malware list. Visiting it could steal your passwords or personal data, or infect your computer.',
    httpTitle: 'This connection is not secure', httpBody: "This site doesn't support HTTPS. Others could read or change what you send.",
    back: 'Go back to safety', proceed: 'I understand the risk, continue', blocked: 'Maximum security mode blocks this site.',
    dlRiskyMsg: 'This file could harm your computer', dlAskMsg: 'Download this file?', dlDetail: 'Only keep it if you trust the source.',
    dlDiscard: 'Discard', dlKeep: 'Keep',
  },
  ja: {
    threatTitle: '危険なサイトです', threatBody: 'このサイトはフィッシングまたはマルウェア配布リストに登録されています。開くとパスワードや個人情報が盗まれたり PC が感染したりするおそれがあります。',
    httpTitle: '安全ではない接続です', httpBody: 'このサイトは HTTPS 暗号化に対応していません。送信内容を第三者に見られたり改ざんされたりする可能性があります。',
    back: '安全な場所に戻る', proceed: '危険を理解して続行', blocked: '最高セキュリティモードではこのサイトを開けません。',
    dlRiskyMsg: 'このファイルは PC に害を及ぼす可能性があります', dlAskMsg: 'このファイルをダウンロードしますか？', dlDetail: '信頼できる提供元の場合のみ保存してください。',
    dlDiscard: '破棄', dlKeep: '保存',
  },
  zh: {
    threatTitle: '危险网站', threatBody: '该网站位于钓鱼或恶意软件黑名单中。访问可能会导致密码或隐私泄露，或使电脑感染病毒。',
    httpTitle: '连接不安全', httpBody: '该网站不支持 HTTPS 加密连接。你输入的内容可能被他人查看或篡改。',
    back: '返回安全页面', proceed: '我了解风险并继续', blocked: '最高安全模式下已阻止访问此网站。',
    dlRiskyMsg: '此文件可能会损害你的电脑', dlAskMsg: '要下载此文件吗？', dlDetail: '仅在你信任来源时才保留此文件。',
    dlDiscard: '舍弃', dlKeep: '保留',
  },
  es: {
    threatTitle: 'Sitio peligroso', threatBody: 'Este sitio figura en una lista de phishing o malware. Visitarlo podría robar tus contraseñas o datos personales, o infectar tu equipo.',
    httpTitle: 'Esta conexión no es segura', httpBody: 'Este sitio no admite HTTPS. Otros podrían leer o alterar lo que envías.',
    back: 'Volver a un lugar seguro', proceed: 'Entiendo el riesgo, continuar', blocked: 'El modo de seguridad máxima bloquea este sitio.',
    dlRiskyMsg: 'Este archivo podría dañar tu equipo', dlAskMsg: '¿Descargar este archivo?', dlDetail: 'Consérvalo solo si confías en su origen.',
    dlDiscard: 'Descartar', dlKeep: 'Conservar',
  },
  de: {
    threatTitle: 'Gefährliche Website', threatBody: 'Diese Seite steht auf einer Phishing- oder Malware-Liste. Ein Besuch könnte Passwörter oder Daten stehlen oder deinen PC infizieren.',
    httpTitle: 'Diese Verbindung ist nicht sicher', httpBody: 'Diese Seite unterstützt kein HTTPS. Andere könnten mitlesen oder Daten verändern.',
    back: 'Zurück zur Sicherheit', proceed: 'Risiko verstehen und fortfahren', blocked: 'Der maximale Sicherheitsmodus blockiert diese Seite.',
    dlRiskyMsg: 'Diese Datei könnte deinem PC schaden', dlAskMsg: 'Diese Datei herunterladen?', dlDetail: 'Behalte sie nur, wenn du der Quelle vertraust.',
    dlDiscard: 'Verwerfen', dlKeep: 'Behalten',
  },
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function warningHtml(token) {
  const w = tokens.get(token);
  const t = TEXT[uiLang()] || TEXT.en;
  if (!w) return '<!doctype html><meta charset="utf-8"><title>Tau</title>';
  const threat = w.kind === 'threat';
  const canProceed = !lockdown.isOn();
  return `<!doctype html><html lang="${uiLang()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(threat ? t.threatTitle : t.httpTitle)}</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:${threat ? '#2a0b12' : '#1d1608'};color:#f6eef0;font:16px/1.65 system-ui,'Segoe UI',sans-serif}
main{max-width:560px;padding:40px}
.badge{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;font-size:28px;font-weight:800;background:${threat ? '#e11d48' : '#d97706'}}
h1{font-size:28px;margin:22px 0 10px}p{color:#e3d6da;margin:0 0 14px}code{display:block;word-break:break-all;background:rgba(0,0,0,.35);padding:10px 12px;border-radius:10px;font-size:13px}
.row{display:flex;gap:12px;flex-wrap:wrap;margin-top:24px;align-items:center}
a{text-decoration:none;border-radius:999px;padding:11px 20px;font-weight:700}
.safe{background:#f6eef0;color:#1a0d10}.risk{color:#c9aab2;font-weight:500;text-decoration:underline;padding:11px 4px}</style></head>
<body><main><div class="badge">!</div><h1>${esc(threat ? t.threatTitle : t.httpTitle)}</h1><p>${esc(threat ? t.threatBody : t.httpBody)}</p><code>${esc(w.url.slice(0, 400))}</code>
${canProceed ? '' : `<p style="margin-top:16px"><strong>${esc(t.blocked)}</strong></p>`}
<div class="row"><a class="safe" href="tau-warning://back/">${esc(t.back)}</a>${canProceed ? `<a class="risk" href="tau-warning://proceed/?t=${token}">${esc(t.proceed)}</a>` : ''}</div></main></body></html>`;
}

function showWarning(wc, url, kind) {
  if (!wc || wc.isDestroyed()) return;
  const token = crypto.randomBytes(18).toString('hex');
  tokens.set(token, { url, kind, wcId: wc.id });
  if (tokens.size > 200) tokens.delete(tokens.keys().next().value);
  setImmediate(() => { if (!wc.isDestroyed()) wc.loadURL(`tau-warning://page/?t=${token}&u=${encodeURIComponent(url)}`).catch(() => {}); });
}

function registerProtocol(ses) {
  if (!ses || ses.__tauWarn) return;
  ses.__tauWarn = true;
  try {
    ses.protocol.handle('tau-warning', (request) => {
      const t = new URL(request.url).searchParams.get('t') || '';
      return new Response(warningHtml(t), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    });
  } catch (err) {
    console.warn('[Tau Safety] protocol', err.message);
  }
}

// Links on the warning page.
function handleWarningNav(wc, url) {
  let u;
  try { u = new URL(url); } catch { return; }
  if (u.host === 'back') {
    const nav = wc.navigationHistory;
    if (nav?.canGoBack()) nav.goBack(); else wc.loadURL('about:blank').catch(() => {});
    return;
  }
  if (u.host === 'proceed' && !lockdown.isOn()) {
    const w = tokens.get(u.searchParams.get('t') || '');
    if (!w || w.wcId !== wc.id) return;
    tokens.delete(u.searchParams.get('t'));
    const host = hostOf(w.url);
    if (w.kind === 'threat') threatAllow.add(host); else httpAllow.add(host);
    wc.loadURL(w.url).catch(() => {});
  }
}

// Called by the security engine for every web request, before anything else.
// Returns a webRequest response to apply, or null to continue.
function guardRequest(details) {
  const url = details.url || '';
  if (!/^(https?|wss?):/i.test(url)) return null;
  const host = hostOf(url);
  if (!host) return null;
  const hit = threatFor(host);
  if (hit && (lockdown.isOn() || !threatAllow.has(host))) {
    if (details.resourceType === 'mainFrame' && details.webContentsId) showWarning(webContents.fromId(details.webContentsId), url, 'threat');
    return { cancel: true };
  }
  if (lockdown.isOn() && /^(http|ws):/i.test(url)) {
    if (details.resourceType === 'mainFrame' && details.webContentsId) {
      showWarning(webContents.fromId(details.webContentsId), url, 'http');
    }
    return { cancel: true };
  }
  if (/^http:/i.test(url) && !isLocalHost(host) && !httpAllow.has(host)) {
    if (details.resourceType === 'mainFrame') {
      if (details.webContentsId) upgraded.set(details.webContentsId, url);
      return { redirectURL: `https://${url.slice(7)}` };
    }
    if (lockdown.isOn()) return { cancel: true };
  }
  return null;
}

const isHttpAllowed = (url) => httpAllow.has(hostOf(url));

function watchGuest(wc) {
  wc.on('did-fail-load', (_e, code, _desc, failedUrl, isMainFrame) => {
    const original = upgraded.get(wc.id);
    if (!isMainFrame || !original || code === -3 || code === -20) return;
    // The https upgrade failed (connection or certificate error): ask before using http.
    if (code <= -100 && code > -300 && failedUrl.replace(/^https:/, 'http:') === original) {
      upgraded.delete(wc.id);
      showWarning(wc, original, 'http');
    }
  });
  wc.on('did-finish-load', () => upgraded.delete(wc.id));
}

function initSafety({ getUiLang, keychainManager, broadcast }) {
  uiLang = getUiLang;
  const userData = app.getPath('userData');
  const listFile = path.join(userData, 'tau-threats.json');

  // ---------- threat list ----------
  const load = () => {
    try {
      const j = JSON.parse(fs.readFileSync(listFile, 'utf8'));
      threats = new Set(j.hosts);
      threatsAt = j.fetchedAt;
    } catch {}
    // Test hook (only with an unpackaged throwaway profile): extra hosts treated as dangerous.
    if (!app.isPackaged && process.env.TAU_USER_DATA_DIR) for (const h of String(process.env.TAU_TEST_THREATS || '').split(',').filter(Boolean)) threats.add(h);
  };
  const refresh = async (force = false) => {
    if (!force && Date.now() - threatsAt < MAX_AGE) return { ok: true, count: threats.size, fetchedAt: threatsAt };
    if (lockdown.isOn()) return { ok: false, lockdown: true, count: threats.size, fetchedAt: threatsAt };
    const hosts = new Set();
    try {
      for (const url of LISTS) {
        const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        for (const line of (await res.text()).split('\n')) {
          const m = line.match(/^0\.0\.0\.0\s+([a-z0-9.-]+\.[a-z0-9-]{2,})\s*$/i);
          if (m) hosts.add(m[1].toLowerCase());
        }
      }
      if (hosts.size < 500) throw new Error('list looks wrong');
      fs.writeFileSync(listFile, JSON.stringify({ fetchedAt: Date.now(), hosts: [...hosts] }));
      load();
      return { ok: true, count: threats.size, fetchedAt: threatsAt };
    } catch (err) {
      return { ok: false, error: err.message, count: threats.size, fetchedAt: threatsAt };
    }
  };
  load();
  setTimeout(() => refresh(false), 8000);
  setInterval(() => refresh(false), 60 * 60 * 1000);
  ipcMain.handle('safety:status', () => ({ count: threats.size, fetchedAt: threatsAt }));
  ipcMain.handle('safety:refresh', () => refresh(true));

  // ---------- leaked passwords ----------
  ipcMain.handle('safety:check-leaks', async () => {
    const gate = await keychainGate.unlock('저장된 비밀번호 유출 여부를 확인하려면 본인 확인이 필요합니다.');
    if (!gate.ok) return { ok: false, authFailed: true, reason: gate.reason };
    const items = keychainManager.data.passwords || [];
    const cache = new Map();
    const results = [];
    let checked = 0;
    for (const item of items) {
      const revealed = keychainManager.revealSecret({ collection: 'passwords', id: item.id });
      if (!revealed?.ok || !revealed.value) continue;
      const sha = crypto.createHash('sha1').update(revealed.value).digest('hex').toUpperCase();
      const prefix = sha.slice(0, 5);
      try {
        if (!cache.has(prefix)) {
          // Only the first 5 characters of the hash leave this computer.
          const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(15000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          cache.set(prefix, await res.text());
        }
      } catch (err) {
        return { ok: false, error: err.message };
      }
      checked += 1;
      const line = cache.get(prefix).split('\n').find((l) => l.startsWith(sha.slice(5)));
      const count = line ? Number(line.split(':')[1]) : 0;
      if (count > 0) results.push({ id: item.id, site: item.displayName || item.hostname || item.url, username: item.username || '', count });
    }
    return { ok: true, checked, leaked: results };
  });

  // ---------- download history ----------
  const dlFile = path.join(userData, 'tau-downloads.enc');
  let history = secure.readJson(dlFile, []) || [];
  const saveHistory = () => { try { secure.writeJson(dlFile, history.slice(0, 500)); } catch (err) { console.warn('[Tau Safety] downloads', err.message); } };
  const recordDownload = (record) => {
    if (record.isVault || lockdown.isOn()) return;
    history = [{ ...record, finishedAt: new Date().toISOString() }, ...history.filter((h) => h.id !== record.id)].slice(0, 500);
    saveHistory();
  };
  ipcMain.handle('downloads:history', () => history.map((h) => ({ ...h, exists: Boolean(h.savePath && fs.existsSync(h.savePath)), risky: RISKY_EXT.has(path.extname(h.filename || '').slice(1).toLowerCase()) })));
  ipcMain.handle('downloads:remove', (_e, id) => { history = history.filter((h) => h.id !== id); saveHistory(); return true; });
  ipcMain.handle('downloads:clear', () => { history = []; saveHistory(); return true; });
  ipcMain.handle('downloads:open', async (_e, id) => {
    const h = history.find((x) => x.id === id);
    if (!h?.savePath || !fs.existsSync(h.savePath)) return { ok: false };
    // Programs and scripts are never launched from here; only shown in their folder.
    if (RISKY_EXT.has(path.extname(h.savePath).slice(1).toLowerCase())) { shell.showItemInFolder(h.savePath); return { ok: true, shown: true }; }
    const err = await shell.openPath(h.savePath);
    return { ok: !err, error: err };
  });
  ipcMain.handle('downloads:again', (_e, id) => {
    const h = history.find((x) => x.id === id);
    if (!h || !/^https?:/i.test(h.url)) return { ok: false };
    session.fromPartition('persist:veynx').downloadURL(h.url);
    return { ok: true };
  });

  // ---------- dangerous downloads ----------
  // Returns nothing; pauses, asks, and resumes or cancels the item.
  const screenDownload = (item, record) => {
    const url = item.getURL();
    const ext = path.extname(record.filename).slice(1).toLowerCase();
    const listed = item.getURLChain().some((source) => threatFor(hostOf(source)));
    const risky = RISKY_EXT.has(ext);
    const block = (reason) => {
      record.blocked = reason;
      item.cancel();
      broadcast('safety:download-blocked', { filename: record.filename, reason });
    };
    if (listed) return block('threat');
    if (lockdown.isOn() && (risky || item.getURLChain().some((source) => /^http:/i.test(source)))) return block('lockdown');
    if (!risky && !lockdown.isOn()) return undefined;
    item.pause();
    const t = TEXT[uiLang()] || TEXT.en;
    const testChoice = !app.isPackaged && process.env.TAU_USER_DATA_DIR ? process.env.TAU_TEST_DOWNLOAD_CHOICE : '';
    const ask = testChoice
      ? Promise.resolve({ response: testChoice === 'keep' ? 1 : 0 })
      : dialog.showMessageBox({
        type: 'warning',
        title: 'Tau',
        message: risky ? t.dlRiskyMsg : t.dlAskMsg,
        detail: `${record.filename}\n${hostOf(url) || url.slice(0, 120)}\n\n${t.dlDetail}`,
        buttons: [t.dlDiscard, t.dlKeep],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
    ask.then(({ response }) => { if (response === 1) item.resume(); else block('user'); }).catch(() => block('user'));
    return undefined;
  };

  return { recordDownload, screenDownload };
}

module.exports = { initSafety, guardRequest, registerProtocol, handleWarningNav, watchGuest, isHttpAllowed, RISKY_EXT };
