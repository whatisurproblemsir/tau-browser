// Built-in userscript manager (Tampermonkey / Greasemonkey style).
//
// Scripts are installed from *.user.js links after the user confirms, stored in
// the profile, and injected into matching pages by the webview preload. Each
// script gets a small GM_* API; cross-origin requests (GM_xmlhttpRequest) are
// only allowed to hosts the script declares with @connect (or its own @match
// hosts), and every call is checked against a per-page secret token.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dns = require('dns').promises;
const nodeNet = require('net');
const { ipcMain, session } = require('electron');
const http = require('node:http');
const https = require('node:https');
const secure = require('./secure-store');

const MAX_SCRIPT = 2 * 1024 * 1024;

function parseMeta(code) {
  const block = String(code).match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/);
  if (!block) return null;
  const meta = { name: '', namespace: '', version: '', description: '', match: [], include: [], exclude: [], excludeMatch: [], require: [], grant: [], connect: [], runAt: 'document-end', noframes: false, icon: '', updateURL: '', downloadURL: '' };
  for (const line of block[1].split(/\r?\n/)) {
    const m = line.match(/^\s*\/\/\s*@([\w:-]+)(?:\s+(.*))?$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = (m[2] || '').trim();
    if (key === 'name' && !meta.name) meta.name = val;
    else if (key === 'namespace') meta.namespace = val;
    else if (key === 'version') meta.version = val;
    else if (key === 'description' && !meta.description) meta.description = val;
    else if (key === 'match') meta.match.push(val);
    else if (key === 'include') meta.include.push(val);
    else if (key === 'exclude') meta.exclude.push(val);
    else if (key === 'exclude-match') meta.excludeMatch.push(val);
    else if (key === 'require') meta.require.push(val);
    else if (key === 'grant') meta.grant.push(val);
    else if (key === 'connect') meta.connect.push(val.toLowerCase());
    else if (key === 'run-at') meta.runAt = val;
    else if (key === 'noframes') meta.noframes = true;
    else if (key === 'icon' || key === 'iconurl') meta.icon = val;
    else if (key === 'updateurl') meta.updateURL = val;
    else if (key === 'downloadurl') meta.downloadURL = val;
  }
  if (!meta.name) return null;
  return meta;
}

// @match pattern -> RegExp (Chrome match-pattern rules).
function matchToRegex(p) {
  if (p === '<all_urls>') return /^(https?|file|ftp):\/\//;
  const m = p.match(/^(\*|https?|file|ftp):\/\/(\*|\*\.[^/*]+|[^/*]+)?(\/.*)$/);
  if (!m) return null;
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  const scheme = m[1] === '*' ? 'https?' : m[1];
  let host = m[2] || '';
  if (host === '*') host = '[^/]+';
  else if (host.startsWith('*.')) host = `(?:[^/]+\\.)?${esc(host.slice(2))}`;
  else host = esc(host);
  const pathRe = esc(m[3]).replace(/\*/g, '.*');
  return new RegExp(`^${scheme}://${host}(?::\\d+)?${pathRe}$`);
}
// @include glob or /regex/ -> RegExp.
function includeToRegex(p) {
  if (/^\/.*\/[a-z]*$/i.test(p)) {
    try { const i = p.lastIndexOf('/'); return new RegExp(p.slice(1, i), p.slice(i + 1).replace(/[^gimsuy]/g, '')); } catch { return null; }
  }
  if (p === '*') return /^.*$/;
  const esc = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\.tld/g, '\\.[a-z.]{2,6}');
  return new RegExp(`^${esc}$`);
}
function urlMatches(meta, url) {
  const test = (list, fn) => list.some((p) => { const re = fn(p); return re ? re.test(url) : false; });
  if (test(meta.exclude, includeToRegex) || test(meta.excludeMatch, matchToRegex)) return false;
  if (!meta.match.length && !meta.include.length) return false;
  return test(meta.match, matchToRegex) || test(meta.include, includeToRegex);
}

function isPrivateIp(ip) {
  let clean = String(ip || '').trim().toLowerCase().split('%')[0];
  if (clean.startsWith('::ffff:')) clean = clean.slice(7);
  if (nodeNet.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (nodeNet.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (/^(fe[89ab]|fc|fd|ff)/i.test(clean)) return true;
    return false;
  }
  return true;
}

function isPrivateHost(host) {
  const h = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.arpa')) return true;
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h) || /^0[0-7]+\./.test(h)) return true;
  if (nodeNet.isIP(h)) return isPrivateIp(h);
  if (!h.includes('.')) return true;
  return false;
}

async function assertPublicHost(host) {
  const h = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isPrivateHost(h)) throw new Error(`Blocked local/private host: ${h}`);
  const family = nodeNet.isIP(h);
  const addrs = family ? [{ address: h, family }] : await dns.lookup(h, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error(`Blocked private DNS resolution for: ${h}`);
  }
  return addrs;
}

async function requestPublicUrl(url, { method, headers, body, limit }) {
  if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method)) throw new Error('Unsupported userscript request method');
  if (url.username || url.password) throw new Error('Credentials in URLs are blocked');
  const proxy = await session.defaultSession.resolveProxy(url.href);
  if (proxy.trim() !== 'DIRECT') throw new Error('Userscript network access is unavailable through the configured proxy');
  const addresses = await assertPublicHost(url.hostname);
  const safeHeaders = Object.fromEntries(Object.entries(headers || {}).filter(([name]) =>
    !/^(host|cookie|connection|proxy-.*|transfer-encoding|accept-encoding|content-length|upgrade)$/i.test(name)));
  safeHeaders['accept-encoding'] = 'identity';
  const transport = url.protocol === 'https:' ? https : http;
  return await new Promise((resolve, reject) => {
    const request = transport.request(url, {
      method, headers: safeHeaders, agent: false, signal: AbortSignal.timeout(15000),
      lookup(_hostname, opts, done) {
        const matches = addresses.filter((entry) => !opts.family || Number(opts.family) === entry.family);
        if (!matches.length) return done(new Error('No approved DNS address for this connection'));
        if (opts.all) return done(null, matches);
        return done(null, matches[0].address, matches[0].family);
      },
    }, (response) => {
      const status = response.statusCode || 0;
      const headers = new Headers();
      for (const [name, value] of Object.entries(response.headers)) {
        for (const part of Array.isArray(value) ? value : [value]) if (part != null) headers.append(name, part);
      }
      if (status >= 300 && status < 400 && headers.has('location')) {
        response.destroy();
        resolve({ status, headers });
        return;
      }
      let size = 0;
      const chunks = [];
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > limit) response.destroy(new Error('Userscript response exceeds the size limit'));
        else chunks.push(chunk);
      });
      response.once('error', reject);
      response.once('end', () => {
        const bytes = Buffer.concat(chunks);
        resolve({
          status, statusText: response.statusMessage, headers, url: url.href, ok: status >= 200 && status < 300,
          text: async () => bytes.toString('utf8'), arrayBuffer: async () => bytes,
        });
      });
    });
    request.once('error', reject);
    request.end(method === 'GET' || method === 'HEAD' || body == null ? undefined : String(body));
  });
}

async function fetchWithSafeRedirects(initialUrl, { allowHttp = false, method = 'GET', headers = {}, body = undefined, hostCheck = null } = {}) {
  let curUrl = String(initialUrl);
  let curMethod = method;
  let curBody = body;
  for (let hop = 0; hop <= 5; hop += 1) {
    const u = new URL(curUrl);
    if (allowHttp ? !/^https?:$/.test(u.protocol) : u.protocol !== 'https:') {
      throw new Error('Blocked URL scheme');
    }
    if (hostCheck && !hostCheck(u.hostname)) {
      throw new Error(`@connect does not allow ${u.hostname}`);
    }
    const res = await requestPublicUrl(u, { method: curMethod, headers, body: curBody, limit: allowHttp ? 16 * MAX_SCRIPT : MAX_SCRIPT });
    if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Redirect HTTP ${res.status} without location`);
      const next = new URL(loc, u.href);
      if (next.origin !== u.origin) {
        if (curBody != null && (res.status === 307 || res.status === 308)) throw new Error('Cross-origin body redirect blocked');
        headers = Object.fromEntries(Object.entries(headers).filter(([name]) => /^(accept|accept-language)$/i.test(name)));
      }
      curUrl = next.href;
      if ((res.status === 303 && curMethod !== 'HEAD') || ([301, 302].includes(res.status) && curMethod === 'POST')) { curMethod = 'GET'; curBody = undefined; }
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects');
}

async function fetchText(url) {
  if (!/^https:\/\//i.test(url)) throw new Error('Only https:// scripts can be installed');
  const res = await fetchWithSafeRedirects(url, { allowHttp: false });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_SCRIPT) throw new Error('Script is too large');
  return text;
}

function hostAllowed(script, host) {
  host = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || isPrivateHost(host)) return false;
  const ok = (h) => h === '*' || host === h || host.endsWith(`.${h}`);
  if (script.meta.connect.some(ok)) return true;
  // A script may talk to explicit hosts it runs on, never wildcard @match *.
  for (const p of script.meta.match) {
    const m = p.match(/^[^:]+:\/\/(\*\.)?([^/*]+)/);
    const mh = m ? m[2].toLowerCase() : '';
    if (mh && mh !== '*' && (host === mh || host.endsWith(`.${mh}`))) return true;
  }
  return false;
}

function createUserscripts({ app, isLockdown = () => false }) {
  const encFile = path.join(app.getPath('userData'), 'tau-userscripts.enc');
  const legacyFile = path.join(app.getPath('userData'), 'tau-userscripts.json');
  let data = { scripts: [], values: {} };
  const loadedEnc = secure.readJson(encFile, null);
  if (loadedEnc) {
    data = { scripts: [], values: {}, ...loadedEnc };
  } else {
    try {
      if (fs.existsSync(legacyFile)) {
        data = { scripts: [], values: {}, ...JSON.parse(fs.readFileSync(legacyFile, 'utf8')) };
        secure.writeJson(encFile, data);
        fs.rmSync(legacyFile, { force: true });
      }
    } catch {}
  }
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { secure.writeJson(encFile, data); } catch {} }, 300);
  };
  const tokens = new Map(); // `${wcId}:${routingId}` -> token
  const pending = new Map(); // offer id -> { url, code, meta, requires }

  ipcMain.handle('userscripts:fetch-offer', async (_e, url) => {
    try {
      const code = await fetchText(String(url));
      const meta = parseMeta(code);
      if (!meta) return { ok: false, error: 'Not a userscript (no ==UserScript== header)' };
      const requires = [];
      for (const r of meta.require.slice(0, 10)) requires.push(await fetchText(r));
      const id = crypto.randomBytes(8).toString('hex');
      pending.set(id, { url: String(url), code, meta, requires });
      const existing = data.scripts.find((s) => s.meta.name === meta.name && s.meta.namespace === meta.namespace);
      return { ok: true, id, meta, update: Boolean(existing), oldVersion: existing?.meta.version || '' };
    } catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
  ipcMain.handle('userscripts:install', (_e, id) => {
    const p = pending.get(id);
    if (!p) return { ok: false };
    pending.delete(id);
    const existing = data.scripts.find((s) => s.meta.name === p.meta.name && s.meta.namespace === p.meta.namespace);
    const entry = { id: existing?.id || crypto.randomBytes(8).toString('hex'), url: p.url, code: p.code, requires: p.requires, meta: p.meta, enabled: existing ? existing.enabled : true, installedAt: Date.now() };
    data.scripts = existing ? data.scripts.map((s) => (s === existing ? entry : s)) : [...data.scripts, entry];
    save();
    return { ok: true, script: { id: entry.id, name: entry.meta.name } };
  });
  ipcMain.handle('userscripts:list', () => data.scripts.map((s) => ({ id: s.id, name: s.meta.name, version: s.meta.version, description: s.meta.description, enabled: s.enabled, match: [...s.meta.match, ...s.meta.include].slice(0, 6), url: s.url })));
  ipcMain.handle('userscripts:set-enabled', (_e, { id, enabled }) => { const s = data.scripts.find((x) => x.id === id); if (s) { s.enabled = Boolean(enabled); save(); } return { ok: Boolean(s) }; });
  ipcMain.handle('userscripts:remove', (_e, id) => { data.scripts = data.scripts.filter((s) => s.id !== id); delete data.values[id]; save(); return { ok: true }; });

  const tokenKey = (e) => `${e.sender.id}:${e.senderFrame?.routingId ?? 0}`;
  const clearWcTokens = (wcId) => {
    const prefix = `${wcId}:`;
    for (const k of tokens.keys()) { if (k.startsWith(prefix)) tokens.delete(k); }
  };

  // Called by the webview preload at page start.
  ipcMain.handle('userscripts:for-page', (e, { url, top }) => {
    if (isLockdown()) return { token: '', scripts: [] };
    const scripts = data.scripts.filter((s) => s.enabled && (top || !s.meta.noframes) && urlMatches(s.meta, String(url)));
    if (!scripts.length) return { token: '', scripts: [] };
    const token = crypto.randomBytes(16).toString('hex');
    const wcId = e.sender.id;
    tokens.set(tokenKey(e), token);
    if (!e.sender.__tauUsCleanupBound) {
      e.sender.__tauUsCleanupBound = true;
      e.sender.on('did-start-navigation', (_ev, _u, _inPlace, isMainFrame) => { if (isMainFrame) clearWcTokens(wcId); });
      e.sender.once('destroyed', () => clearWcTokens(wcId));
    }
    return {
      token,
      scripts: scripts.map((s) => ({ id: s.id, code: s.code, requires: s.requires || [], meta: s.meta, values: data.values[s.id] || {} })),
    };
  });
  const checkToken = (e, token) => Boolean(token && tokens.get(tokenKey(e)) === token);
  ipcMain.handle('userscripts:set-value', (e, { token, id, key, value }) => {
    if (!checkToken(e, token) || !data.scripts.some((s) => s.id === id)) return false;
    const vals = (data.values[id] = data.values[id] || {});
    if (value === undefined) delete vals[String(key)]; else vals[String(key)] = value;
    if (JSON.stringify(vals).length > 5 * 1024 * 1024) { delete vals[String(key)]; return false; }
    save();
    return true;
  });
  ipcMain.handle('userscripts:xhr', async (e, { token, id, req }) => {
    if (!checkToken(e, token)) return { error: 'denied' };
    const script = data.scripts.find((s) => s.id === id);
    let u;
    try { u = new URL(String(req?.url || ''), e.sender.getURL()); } catch { return { error: 'bad url' }; }
    if (!script || !/^https?:$/.test(u.protocol) || !hostAllowed(script, u.hostname)) return { error: `@connect does not allow ${u.hostname}` };
    try {
      const res = await fetchWithSafeRedirects(u.href, {
        allowHttp: true,
        method: String(req.method || 'GET').toUpperCase(),
        headers: req.headers || {},
        body: req.data ?? undefined,
        hostCheck: (h) => hostAllowed(script, h),
      });
      const buf = Buffer.from(await res.arrayBuffer());
      const headers = [...res.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\r\n');
      return { status: res.status, statusText: res.statusText, finalUrl: res.url, responseHeaders: headers, text: buf.toString('utf8'), base64: req.binary ? buf.toString('base64') : '' };
    } catch (err) { return { error: String(err.message || err) }; }
  });

  return { isUserscriptUrl: (url) => /^https:\/\/[^?#]+\.user\.js(?:[?#]|$)/i.test(String(url)) };
}

module.exports = { createUserscripts, parseMeta, urlMatches, matchToRegex, hostAllowed, isPrivateHost, isPrivateIp };
