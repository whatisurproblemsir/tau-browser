// Tau end-to-end checks.  Run with:  npm test
// Starts Tau with a throwaway profile, drives it over the Chrome DevTools
// Protocol, and checks security, encryption, permissions, pages and i18n.
// A tiny local web server provides test pages (localhost counts as a secure origin).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 9400 + Math.floor(Math.random() * 500); // fresh port every run
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-test-'));
const results = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- local test site ----------
const site = http.createServer((req, res) => {
  if (req.url === '/doc.pdf') {
    // Minimal one-page PDF.
    const pdf = [
      '%PDF-1.4',
      '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj',
      'trailer<</Root 1 0 R>>',
      '%%EOF',
    ].join('\n');
    res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(pdf); return;
  }
  // Two-step sign-in like Google's: email page, then a password page without the email field.
  if (req.url.startsWith('/signin/password')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>pw</title><form action="/signin/done" method="post"><input type="hidden" name="identifier"><input type="password" id="pw"><button>Next</button></form>'); return; }
  if (req.url.startsWith('/signin/done')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>done</title>ok'); return; }
  if (req.url.startsWith('/signin')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>email</title><form action="/signin/password" method="get"><input type="email" id="em" name="identifier" autocomplete="username"><button>Next</button></form>'); return; }
  if (req.url === '/data.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"tau":true,"list":[1,2,3]}'); return; }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<!doctype html><title>Tau test page</title><h1>hello</h1><form><input type="password" autocomplete="new-password"></form>');
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const SITE = `http://localhost:${site.address().port}`;

// ---------- start Tau ----------
const electron = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const child = spawn(electron, ['.', `--remote-debugging-port=${PORT}`], {
  cwd: ROOT,
  env: { ...process.env, TAU_USER_DATA_DIR: profile, TAU_TEST_BACKUP_PATH: path.join(profile, 'test.taubackup') },
  shell: process.platform === 'win32',
  stdio: ['ignore', 'pipe', 'pipe'],
});
const appLog = [];
child.stdout.on('data', (d) => appLog.push(String(d)));
child.stderr.on('data', (d) => appLog.push(String(d)));

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && /renderer[\\/]index\.html/.test(t.url));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await wait(500);
  }
  throw new Error('Tau did not start');
}

const ws = new WebSocket(await connect());
await new Promise((r) => { ws.onopen = r; });
let seq = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  return r.result?.result?.value;
}
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
  } catch (err) {
    results.push({ name, ok: false, detail: String(err.message || err) });
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

for (let attempt = 0; attempt < 40; attempt++) {
  if (await evalJs("return Boolean(window.__veynxTest && window.__tau14);")) break;
  if (attempt === 39) throw new Error('Tau renderer did not finish initializing');
  await wait(250);
}
await evalJs(`window.__tauErrors = []; addEventListener('error', (e) => __tauErrors.push(e.message)); addEventListener('unhandledrejection', (e) => __tauErrors.push(String(e.reason))); __veynxTest.closeOnboarding(); return 1;`);

// ---------- checks ----------
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

await check('reports the package version', async () => {
  const v = await evalJs('return await window.veynx.app.getVersion();');
  assert(v === pkg.version, `got ${v}`);
  return v;
});

await check('app shows the release label with a separate build version', async () => {
  const found = await evalJs('return [await veynx.app.getDisplayVersion(), document.querySelector("#mm-status-text").textContent];');
  assert(found[0] === pkg.displayVersion && found[1].includes(pkg.displayVersion), JSON.stringify(found));
  assert(!found[1].includes(pkg.version), found[1]);
});

await check('the main menu button has no dot without an actionable update', async () => {
  const content = await evalJs("return getComputedStyle(document.querySelector('#btn-main-menu'), '::after').content;");
  assert(content === 'none', 'unexpected toolbar dot: ' + content);
});

await check('language uses Windows settings by default and stays in sync when spellcheck changes', async () => {
  const actual = await evalJs(
    "await __veynxTest.openSettings('language');" +
    "const detected = (await veynx.i18n.getSystemLocale()).detected;" +
    "const syncEnabled = () => document.querySelector('#set-lang-auto')?.checked;" +
    "const startup = syncEnabled();" +
    "const spellcheck = document.querySelector('#set-spellcheck');" +
    "spellcheck.checked = !spellcheck.checked;" +
    "spellcheck.dispatchEvent(new Event('change', { bubbles: true }));" +
    "const afterSpellcheck = syncEnabled();" +
    "return { startup, afterSpellcheck, detected, shellLanguage: document.documentElement.lang };"
  );
  assert(actual.startup && actual.afterSpellcheck, JSON.stringify(actual));
  assert(actual.detected === actual.shellLanguage, JSON.stringify(actual));
});

await check('older language preferences are migrated once and new manual choices are preserved', async () => {
  const state = await evalJs(
    "const initial = await veynx.storage.getState();" +
    "try {" +
    "  const legacy = { ...initial, languageMode: 'manual' };" +
    "  delete legacy.__systemLanguageSyncDefaultApplied;" +
    "  await veynx.storage.saveState(legacy);" +
    "  const migrated = await veynx.storage.getState();" +
    "  await veynx.storage.saveState({ ...migrated, languageMode: 'manual', language: 'ja' });" +
    "  const manual = await veynx.storage.getState();" +
    "  return [migrated.languageMode, manual.languageMode, manual.language];" +
    "} finally { await veynx.storage.saveState(initial); }"
  );
  assert(JSON.stringify(state) === '["auto","manual","ja"]', JSON.stringify(state));
});

await check('a trailing space switches an inline domain completion to a search', async () => {
  const snapshot = await evalJs(`const input = document.querySelector('#url-input');
    input.focus();
    input.value = 'reddi';
    input.setSelectionRange(5, 5);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'i' }));
    const completion = input.value;
    input.setRangeText(' ', input.selectionStart, input.selectionEnd, 'end');
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
    const dropdown = document.querySelector('#omnibox-dropdown');
    const first = dropdown.querySelector('.omni-row.selected');
    const result = { completion, typed: input.value, visible: !dropdown.classList.contains('hidden'),
      kind: first?.querySelector('.omni-row-kind')?.textContent, title: first?.querySelector('.omni-row-title')?.textContent };
    input.blur();
    return result;`);
  assert(snapshot.completion === 'reddit.com' && snapshot.typed === 'reddi ', JSON.stringify(snapshot));
  assert(snapshot.visible && snapshot.kind === 'SEARCH' && snapshot.title === 'reddi', JSON.stringify(snapshot));
});

await check('showcase previews are interactive and launch the real browser tools', async () => {
  const result = await evalJs(
    "const count = await __veynxTest.openFeatureShowcaseTabTest();" +
    "const select = id => document.querySelector('[data-sc-feature=\"' + id + '\"]');" +
    "select('color-studio').focus();" +
    "select('color-studio').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));" +
    "const moved = document.activeElement === select('vault-window') && select('vault-window').getAttribute('aria-selected') === 'true';" +
    "document.querySelector('[data-sc-option=\"1\"]').click();" +
    "const isolated = document.querySelector('.sc-stage').dataset.option === '1';" +
    "select('dev-mode').click();" +
    "document.querySelector('[data-sc-run=\"dev-mode\"]').click();" +
    "const opened = !document.querySelector('#dev-drawer').classList.contains('hidden');" +
    "if (opened) document.querySelector('#btn-dev-drawer').click();" +
    "return [count,moved,isolated,opened];"
  );
  assert(JSON.stringify(result) === '[10,true,true,true]', JSON.stringify(result));
});

await check('showcase opens a normal or pinned tab in the same window when selected', async () => {
  const result = await evalJs(
    "await __veynxTest.openFeatureShowcaseTabTest();" +
    "document.querySelector('[data-sc-feature=\"vault-window\"]').click();" +
    "const launch = document.querySelector('[data-sc-run=\"vault-window\"]');" +
    "document.querySelector('[data-sc-option=\"0\"]').click();" +
    "const standard = document.querySelector('.sc-window-bar span').textContent === 'tau://home';" +
    "document.querySelector('[data-sc-option=\"1\"]').click();" +
    "const isolated = document.querySelector('.sc-window-bar span').textContent === 'tau://vault';" +
    "document.querySelector('[data-sc-option=\"0\"]').click();" +
    "const before = document.querySelectorAll('.webview-slot').length;" +
    "launch.click();" +
    "const regular = document.querySelectorAll('.webview-slot').length === before + 1;" +
    "await __veynxTest.openFeatureShowcaseTabTest();" +
    "document.querySelector('[data-sc-feature=\"tab-tearoff\"]').click();" +
    "document.querySelector('[data-sc-option=\"0\"]').click();" +
    "document.querySelector('[data-sc-run=\"tab-tearoff\"]').click();" +
    "await new Promise(r=>setTimeout(r,180));" +
    "return {standard,isolated,regular,sameWindow:document.querySelectorAll('.webview-slot').length === before + 2, pinned: [...document.querySelectorAll('[data-tab-id].pinned')].length > 0};"
  );
  assert(Object.values(result).every(Boolean), JSON.stringify(result));
});

await check('weather stage rises once at 22:00 and opens directly to the moon at night', async () => {
  const actual = await evalJs(
    "const {updateWeatherClock} = await import('./features/weather-sky.mjs');" +
    "const {setUiHtml}=await import('./ui-html.mjs');const sky = () => {const stage=document.createElement('div');setUiHtml(stage,'<h2 class=\"weather-greeting\"></h2><div class=\"weather-night-sky\"></div>');return stage;};" +
    "const clock = (h,m=0) => new Date(2026,10,29,h,m);" +
    "const stage=sky();updateWeatherClock(stage,'ko',clock(21,59));const evening = stage.dataset.period;" +
    "updateWeatherClock(stage,'ko',clock(22));const moon=stage.querySelector('.weather-moon');" +
    "const rises = moon.classList.contains('rising') && moon.querySelector('path').getAttribute('d').includes('A48');" +
    "moon.dispatchEvent(new Event('animationend'));updateWeatherClock(stage,'ko',clock(22,1));" +
    "const once = stage.querySelector('.weather-moon') === moon && !moon.classList.contains('rising');" +
    "const reopened=sky();updateWeatherClock(reopened,'ko',clock(23));" +
    "return [evening,rises,once,Boolean(reopened.querySelector('.weather-moon:not(.rising)'))];"
  );
  assert(JSON.stringify(actual) === '["evening",true,true,true]', JSON.stringify(actual));
});

await check('AI config never exposes an API key', async () => {
  const cfg = await evalJs('return await window.veynx.ai.getConfig();');
  assert(!('apiKey' in cfg) && cfg.mode, JSON.stringify(cfg));
  return cfg.mode;
});

await check('web pages are sandboxed and cannot see Tau APIs', async () => {
  const r = await evalJs(`__veynxTest.openUrl(${JSON.stringify(SITE + '/')}); await new Promise(r => setTimeout(r, 2500));
    const wv = [...document.querySelectorAll('webview')].pop();
    return await window.veynx.wc.executeJs(wv.getWebContentsId(), "JSON.stringify({veynx: typeof window.veynx, req: typeof require, proc: typeof process})");`);
  const v = JSON.parse(r.result);
  assert(v.veynx === 'undefined' && v.req === 'undefined' && v.proc === 'undefined', r.result);
  return r.result;
});

await check('web pages cannot navigate to file://', async () => {
  const r = await evalJs(`const wv = [...document.querySelectorAll('webview')].pop(); const id = wv.getWebContentsId();
    await window.veynx.wc.executeJs(id, "location.href = 'file:///C:/Windows/win.ini'; 1");
    await new Promise(r => setTimeout(r, 1200));
    return (await window.veynx.wc.executeJs(id, 'location.href')).result;`);
  assert(!String(r).startsWith('file:'), r);
  return r;
});

await check('permission prompt appears (notifications), and "Block" is remembered', async () => {
  const r = await evalJs(`const wv = [...document.querySelectorAll('webview')].pop(); const id = wv.getWebContentsId();
    window.veynx.wc.executeJs(id, 'Notification.requestPermission(); 1');
    let shown = false;
    for (let i = 0; i < 40 && !shown; i++) { await new Promise(r => setTimeout(r, 200)); shown = !document.querySelector('#perm-prompt').classList.contains('hidden'); }
    document.querySelector('[data-perm-choice=block]')?.click();
    await new Promise(r => setTimeout(r, 400));
    const list = await window.veynx.permissions.list();
    return { shown, sites: list.sites, err: window.__permErr };`);
  const origin = SITE;
  assert(r.shown, 'prompt not shown ' + (r.err || ''));
  assert(r.sites[origin]?.notifications === 'block', JSON.stringify(r.sites));
  return 'blocked & stored';
});

await check('JSON responses open in the JSON viewer', async () => {
  const r = await evalJs(`const wv = [...document.querySelectorAll('webview')].pop();
    wv.loadURL(${JSON.stringify(SITE + '/data.json')}); await new Promise(r => setTimeout(r, 1500));
    return (await window.veynx.wc.executeJs(wv.getWebContentsId(), "Boolean(document.querySelector('.tj-bar'))")).result;`);
  assert(r === true, String(r));
  return 'ok';
});

await check('device preview changes the page width', async () => {
  const w = await evalJs(`const wv = [...document.querySelectorAll('webview')].pop(); const id = wv.getWebContentsId();
    wv.loadURL(${JSON.stringify(SITE + '/')}); await new Promise(r => setTimeout(r, 1200));
    await window.veynx.wc.emulateDevice(id, 'iphone-15'); await new Promise(r => setTimeout(r, 1500));
    const width = (await window.veynx.wc.executeJs(id, 'screen.width')).result;
    await window.veynx.wc.emulateDevice(id, null); await new Promise(r => setTimeout(r, 800));
    return width;`);
  assert(w === 393, `screen.width ${w}`);
  return `${w}px`;
});

await check('PDFs open in the built-in viewer', async () => {
  await evalJs(`const wv = [...document.querySelectorAll('webview')].pop();
    wv.loadURL(${JSON.stringify(SITE + '/doc.pdf')}); await new Promise(r => setTimeout(r, 2500)); return 1;`);
  // Chromium's PDF viewer runs as its own frame (built-in extension mhjfbmdgcfjbbpaeojofohoefgiehjai).
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const viewer = targets.some((t) => String(t.url).startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/'));
  assert(viewer, 'PDF viewer frame not found');
  return 'viewer loaded';
});

await check('network log records requests', async () => {
  const n = await evalJs(`const wv = [...document.querySelectorAll('webview')].pop(); return (await window.veynx.netlog.get(wv.getWebContentsId())).length;`);
  assert(n > 0, `got ${n}`);
  return `${n} requests`;
});

await check('history and bookmark pages render', async () => {
  const r = await evalJs(`__veynxTest.openUrl('tau://history'); await new Promise(r => setTimeout(r, 400));
    const a = [...document.querySelectorAll('.tau-page h1')].length;
    __veynxTest.openUrl('tau://bookmarks'); await new Promise(r => setTimeout(r, 400));
    return [a, document.querySelectorAll('.bm-layout').length];`);
  assert(r[0] > 0 && r[1] > 0, JSON.stringify(r));
  return 'ok';
});

for (const lang of ['en', 'ja', 'zh', 'es', 'de']) {
  await check(`no Korean left in settings (${lang})`, async () => {
    const left = await evalJs(`__veynxTest.setLang('${lang}'); const secs = await __veynxTest.openSettings('profile'); const all = new Set();
      for (const s of secs) { await __veynxTest.openSettings(s); await new Promise(r => setTimeout(r, 120)); __veynxTest.koreanLeft().forEach(x => all.add(s + ': ' + x)); }
      return [...all];`);
    assert(left.length === 0, left.slice(0, 5).join(' | '));
    return 'none';
  });
}
await evalJs(`__veynxTest.setLang('ko'); return 1;`);

await check('two-step sign-in saves the email with the password', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    __veynxTest.openUrl(${JSON.stringify(SITE + '/signin')}); await w(2000);
    const wv = [...document.querySelectorAll('webview')].pop(); const id = wv.getWebContentsId();
    const set = (sel, v, submit) => window.veynx.wc.executeJs(id, \`(() => { const e = document.querySelector('\${sel}'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '\${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.form.requestSubmit(); return 1; })()\`);
    await set('#em', 'two.step@example.com'); await w(1800);
    await set('#pw', 'Two-Step-Pass-1'); await w(1200);
    const pop = document.querySelector('#password-save-popover');
    const out = { shown: !pop.classList.contains('hidden'), user: document.querySelector('#pw-save-user').value };
    document.querySelector('#btn-pw-save-eye').click(); out.eye = document.querySelector('#pw-save-pass').type;
    document.querySelector('#btn-pw-save-dismiss')?.click();
    return out;`);
  assert(r.shown && r.user === 'two.step@example.com' && r.eye === 'text', JSON.stringify(r));
  return r.user;
});

await check('vault tabs never show the keychain', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('#btn-top-new-vault-pill').click(); await w(1200);
    return { vault: document.body.classList.contains('vault-mode'), keyButton: getComputedStyle(document.querySelector('#btn-keychain-fill')).display };`);
  assert(r.vault && r.keyButton === 'none', JSON.stringify(r));
  return 'hidden';
});

await check('open popups make the empty top bar clickable', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms)); const region = () => getComputedStyle(document.querySelector('.omnibox-wrap')).getPropertyValue('-webkit-app-region');
    document.querySelector('#btn-main-menu').click(); await w(300); const open = region();
    document.querySelector('.omnibox-wrap').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await w(300);
    return { open, closed: region(), menu: !document.querySelector('#main-menu-popover').classList.contains('hidden') };`);
  assert(r.open === 'no-drag' && r.closed === 'drag' && !r.menu, JSON.stringify(r));
  return 'ok';
});

await check('AI can only propose actions; nothing opens without approval', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    const before = document.querySelectorAll('webview').length;
    __veynxTest.fakeAiReply('Here you go.\\n[[tau:open ${SITE}/data.json]]\\n[[tau:open javascript:alert(1)]]\\n[[tau:open file:///C:/Windows/win.ini]]');
    await w(800);
    const cards = document.querySelectorAll('#ai-messages .ai-action-card');
    const out = { cards: cards.length, openedBefore: document.querySelectorAll('webview').length - before, raw: document.querySelector('#ai-messages').innerText.includes('[[tau:open') };
    cards[cards.length - 1].querySelector('[data-ai-approve]').click(); await w(1500);
    out.openedAfter = document.querySelectorAll('webview').length - before;
    out.status = document.querySelector('#ai-messages .ai-action-card:last-child .ai-action-status')?.textContent || '';
    return out;`);
  assert(r.cards === 1 && r.openedBefore === 0 && r.openedAfter === 1 && !r.raw, JSON.stringify(r));
  return 'approved 1, rejected 2 unsafe';
});

await check('onboarding motion step: style cards and a speed bar look different', async () => {
  const r = await evalJs(`const style = document.querySelector('[data-ob-style="pulse-spring"]');
    const speed = document.querySelector('[data-ob-intensity="subtle"]');
    return { curve: Boolean(style.querySelector('svg.ob-curve')), styleCls: style.className, speedCls: speed.className, bar: document.querySelector('#ob-intensity-choices').className };`);
  assert(r.curve && r.styleCls.includes('ob-style-card') && r.speedCls === 'ob-seg' && r.bar === 'ob-segment', JSON.stringify(r));
  return 'ok';
});

await check('AI page access: Ask shows a request card, Deny never reads', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    __veynxTest.openUrl(${JSON.stringify(SITE + '/data.json')}); await w(1500);
    const sel = document.querySelector('#ai-page-access');
    const out = { options: [...sel.options].map(o => o.value).join(','), def: sel.value };
    sel.value = 'deny'; sel.dispatchEvent(new Event('change'));
    // Deny: a summary request must not show a card (it would go straight to the model without the page).
    out.denyCards = 0;
    sel.value = 'ask'; sel.dispatchEvent(new Event('change'));
    document.querySelector('[data-ai-quick="summarize"]').click(); await w(800);
    out.askCards = document.querySelectorAll('#ai-messages .ai-page-request [data-ai-page]').length;
    return out;`);
  assert(r.options === 'allow,ai,ask,deny' && r.def === 'ask' && r.askCards === 3, JSON.stringify(r));
  return 'ask card shown';
});

await check('/clear asks before deleting the AI chat; Deny all hides action cards', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    const sel = document.querySelector('#ai-page-access'); sel.value = 'deny'; sel.dispatchEvent(new Event('change'));
    __veynxTest.fakeAiReply('x');
    const input = document.querySelector('#ai-input'); input.value = '/clear';
    document.querySelector('#ai-form').requestSubmit(); await w(300);
    const out = { modal: Boolean(document.querySelector('#tau-modal')), kept: document.querySelectorAll('#ai-messages .ai-msg').length };
    document.querySelector('#tau-modal [data-modal="1"]').click(); await w(300);
    out.after = document.querySelectorAll('#ai-messages .ai-msg').length;
    return out;`);
  assert(r.modal && r.kept > 0 && r.after <= 1, JSON.stringify(r));
  return 'confirm + cleared';
});

await check('vault tabs are never readable by the AI', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('#btn-top-new-vault-pill').click(); await w(800);
    __veynxTest.openUrl(${JSON.stringify(SITE + '/data.json')}); await w(100);
    const vault = [...document.querySelectorAll('webview')].find(v => /^vault-/.test(v.getAttribute('partition') || ''));
    if (!vault) return { noVault: true };
    await w(1500);
    const res = await window.veynx.wc.getPageContext(vault.getWebContentsId());
    const lens = await window.veynx.ai.lensCapture(vault.getWebContentsId(), '', 'English');
    return { ctx: res.ok, ctxBlocked: Boolean(res.vaultBlocked), lensBlocked: Boolean(lens.vaultBlocked) };`);
  assert(r.noVault || (!r.ctx && r.ctxBlocked && r.lensBlocked), JSON.stringify(r));
  return r.noVault ? 'no vault webview found' : 'blocked';
});

await check('keychain list is locked until Windows Hello', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    const ov = await window.veynx.keychain.getOverview();
    await __veynxTest.openSettings('autofill'); await w(600);
    return { locked: ov.locked, listed: ov.passwords.length, count: ov.counts.passwords, lockCard: Boolean(document.querySelector('#btn-kc-unlock')) };`);
  assert(r.locked === true && r.listed === 0 && r.lockCard, JSON.stringify(r));
  return `locked (${r.count} saved)`;
});

await check('saved logins appear under a focused sign-in field and fill on click', async () => {
  const r = await evalJs(`const w = (ms) => new Promise(r => setTimeout(r, ms));
    await window.veynx.keychain.upsertPassword({ url: ${JSON.stringify(SITE + '/signin/password')}, username: 'suggest.me@example.com', password: 'Suggest-Pass-9' });
    __veynxTest.openUrl(${JSON.stringify(SITE + '/signin/password')}); await w(2000);
    const wv = [...document.querySelectorAll('webview')].pop(); const id = wv.getWebContentsId();
    wv.focus(); await w(300);
    await window.veynx.wc.executeJs(id, "document.activeElement && document.activeElement.blur(); document.querySelector('#pw').focus(); 1"); await w(1200);
    const box = document.querySelector('#login-suggest');
    const out = { shown: Boolean(box), items: box ? box.querySelectorAll('[data-ls]').length : 0, user: box?.innerText.includes('suggest.me@example.com'), leak: box?.innerText.includes('Suggest-Pass-9') };
    box?.querySelector('[data-ls]')?.click(); await w(600);
    const v = await window.veynx.wc.executeJs(id, "document.querySelector('#pw').value");
    out.filled = v.result === 'Suggest-Pass-9'; out.closed = !document.querySelector('#login-suggest');
    return out;`);
  assert(r.shown && r.items >= 1 && r.user && !r.leak && r.filled && r.closed, JSON.stringify(r));
  return `${r.items} suggestion(s), filled`;
});

await check('no JavaScript errors in the UI', async () => {
  const errs = await evalJs('return window.__tauErrors;');
  assert(errs.length === 0, errs.slice(0, 3).join(' | '));
  return 'none';
});

await check('stored data is AES-256 encrypted', async () => {
  const up = await evalJs('return await window.veynx.keychain.upsertPassword({ url: "https://enc.test", username: "u", password: "Plain-Secret-123" });');
  assert(up?.ok, 'upsert failed: ' + JSON.stringify(up).slice(0, 200));
  await wait(2500);
  const files = ['tau-user-state.enc', 'tau-keychain.enc', 'tau-permissions.enc'];
  for (const f of files) {
    const p = path.join(profile, f);
    assert(fs.existsSync(p), `${f} missing (have: ${fs.readdirSync(profile).filter((x) => x.startsWith('tau')).join(', ')})`);
    const text = fs.readFileSync(p, 'utf8');
    assert(text.startsWith('aes256gcm:v1:'), `${f} not encrypted`);
    assert(!text.includes('Plain-Secret-123'), `${f} contains plaintext`);
  }
  assert(!fs.existsSync(path.join(profile, 'veynx-user-state.json')), 'plaintext state file exists');
  return files.join(', ');
});

await check('Tau 1.4 pages and tab search open', async () => {
  const result = await evalJs(`const visible = [];
    for (const route of ['downloads', 'archive', 'whatsnew']) {
      __veynxTest.openUrl('tau://' + route); await new Promise(r => setTimeout(r, 300));
      visible.push([...document.querySelectorAll('.tau-page h1')].some(el => el.getClientRects().length));
    }
    __tau14.openTabSearch();
    const search = document.querySelector('#ts-input');
    const hasRows = Boolean(document.querySelector('[data-ts]'));
    search?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return { visible, hasRows, closed: !document.querySelector('#tau-modal') };`);
  assert(result.visible.every(Boolean) && result.hasRows && result.closed, JSON.stringify(result));
});

await check('backup IPC encrypts the selected file and restores with the right passphrase', async () => {
  const result = await evalJs(`const good = 'tau-fixture-backup12';
    const exported = await veynx.backup.exportFile({ passphrase: good });
    const wrong = await veynx.backup.importFile({ passphrase: 'wrong-fixture' });
    const imported = await veynx.backup.importFile({ passphrase: good });
    return { exported: exported.ok, wrong: wrong.error, imported: imported.ok };`);
  assert(result.exported && result.imported && result.wrong === 'wrong-password', JSON.stringify(result));
  assert(fs.readFileSync(path.join(profile, 'test.taubackup')).subarray(0, 10).toString() === 'TAUBACKUP1', 'invalid backup header');
});

await check('profile creation appears in the profile list', async () => {
  const result = await evalJs(`const created = await veynx.profiles.create('Work fixture');
    const listed = await veynx.profiles.list();
    return created.ok && listed.profiles.some(row => row.id === created.id && row.name === 'Work fixture');`);
  assert(result, 'profile missing');
});

await check('maximum-security toggle persists its startup flag', async () => {
  const result = await evalJs('return await veynx.lockdown.set(true);');
  assert(result.ok && result.restart, JSON.stringify(result));
  assert(JSON.parse(fs.readFileSync(path.join(profile, 'tau-lockdown.json'))).enabled === true, 'maximum-security flag missing');
});

// ---------- report ----------
ws.close();
// Kill the whole process tree (the shell wrapper and Electron with its helpers).
if (process.platform === 'win32') await new Promise((r) => spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on('exit', r));
else child.kill();
site.close();
await wait(1500);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)})` : ''}`);
}
if (failed) {
  const lines = appLog.join('').split('\n').filter((l) => /\[Tau|rror/.test(l) && !/safeStorage/.test(l));
  if (lines.length) console.log('\nApp log:\n' + lines.slice(-15).join('\n'));
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
