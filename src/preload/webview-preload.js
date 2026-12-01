const { webFrame, ipcRenderer, contextBridge } = require('electron');

// Sites like Roblox ask for a passkey automatically ("conditional mediation") as
// soon as a sign-in field appears. Electron can't show that inline, so Windows
// would pop up its security dialog on its own. Tau has its own saved-login list,
// so these background requests just never resolve (like a browser where the user
// never picks a passkey). A passkey button the user presses still works.
try {
  contextBridge.executeInMainWorld({
    func: () => {
      try {
        const PKC = window.PublicKeyCredential;
        if (PKC) Object.defineProperty(PKC, 'isConditionalMediationAvailable', { value: () => Promise.resolve(false), configurable: true, writable: true });
        const proto = window.CredentialsContainer && window.CredentialsContainer.prototype;
        const original = proto && proto.get;
        if (!original) return;
        Object.defineProperty(proto, 'get', {
          configurable: true,
          writable: true,
          value: function get(options) {
            if (options && options.mediation === 'conditional') {
              return new Promise((_resolve, reject) => {
                const sig = options.signal;
                if (sig) sig.addEventListener('abort', () => reject(sig.reason || new DOMException('Aborted', 'AbortError')), { once: true });
              });
            }
            return original.call(this, options);
          },
        });
      } catch {}
    },
  });
} catch {}

function setInputValueReactSafe(el, value) {
  if (!el) return;
  try {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (desc && typeof desc.set === 'function') {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } catch {}
}

function findUsernameNear(pwInput) {
  const scope = pwInput.form || pwInput.closest('form, main, section, body') || document;
  const candidates = Array.from(
    scope.querySelectorAll(
      'input[autocomplete="username"], input[autocomplete="email"], input[type="email"], input[name*="user" i], input[name*="id" i], input[name*="email" i], input[type="text"]'
    )
  ).filter((el) => el.offsetParent !== null && !el.disabled && !el.readOnly && el !== pwInput);

  const filled = candidates.find((el) => String(el.value || '').trim().length > 0);
  return (filled || candidates[0])?.value?.trim() || '';
}

let lastSentSig = '';

// Sign-in flows like Google's ask for the email on one step and the password on
// the next, so the email field is gone by the time the password is entered.
// Remember the last username-like value typed on this page (and tell the host,
// which keeps it across page loads in the same tab).
const USERNAME_FIELD = 'input[type="email"], input[autocomplete~="username"], input[autocomplete~="email"], input[name*="user" i], input[name*="email" i], input[name*="login" i], input[name="identifier"], input[id*="user" i], input[id*="email" i], input[id*="login" i], input[type="tel"][autocomplete~="username"]';
let lastUsername = { value: '', at: 0 };
function noteUsername(el) {
  try {
    if (!el || el.type === 'password' || !el.matches || !el.matches(USERNAME_FIELD)) return;
    const value = String(el.value || '').trim();
    if (!value || value.length > 200) return;
    lastUsername = { value, at: Date.now() };
    ipcRenderer.sendToHost('veynx-wv:username-seen', { origin: location.origin, username: value });
  } catch {}
}
for (const type of ['change', 'blur']) {
  window.addEventListener(type, (e) => noteUsername(e.target), true);
}
window.addEventListener('keydown', (e) => { if (e.key === 'Enter') noteUsername(e.target); }, true);
window.addEventListener('submit', (e) => {
  try { for (const el of e.target.querySelectorAll(USERNAME_FIELD)) noteUsername(el); } catch {}
}, true);

function capturePasswordFromInput(pwInput) {
  if (!pwInput || !pwInput.value || pwInput.value.length < 1) return;
  let username = findUsernameNear(pwInput);
  if (!username && lastUsername.value && Date.now() - lastUsername.at < 15 * 60 * 1000) username = lastUsername.value;
  const password = pwInput.value;
  const sig = `${location.origin}|${username}|${password.length}`;
  if (sig === lastSentSig) return;
  lastSentSig = sig;
  setTimeout(() => { lastSentSig = ''; }, 3000);
  try {
    ipcRenderer.sendToHost('veynx-wv:password-submitted', {
      origin: location.origin,
      url: location.href,
      username,
      password,
    });
  } catch {}
}

window.addEventListener(
  'submit',
  (e) => {
    try {
      const form = e.target;
      const pw = form && form.querySelector ? form.querySelector('input[type="password"]') : null;
      if (pw && pw.value) capturePasswordFromInput(pw);
    } catch {}
  },
  true
);

window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Enter' && e.target && e.target.type === 'password' && e.target.value) {
      capturePasswordFromInput(e.target);
    }
  },
  true
);

ipcRenderer.on('veynx-wv:autofill', (_e, payload) => {
  try {
    if (!payload) return;
    // Never fill into a frame or page other than the one the user chose the entry for.
    if (window.top !== window || !payload.expectHost || location.hostname !== payload.expectHost || !/^https?:$/.test(location.protocol)) return;
    if (payload.type === 'password' && location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
    if (payload.type === 'password') {
      // Visible fields only: hidden fields are a classic trick to harvest autofilled passwords.
      const pwInputs = Array.from(document.querySelectorAll('input[type="password"]')).filter(
        (el) => el.offsetParent !== null && !el.disabled && isVisibleField(el)
      );
      const focused = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'password' && pwInputs.includes(document.activeElement) ? document.activeElement : null;
      const pw = focused || pwInputs[0] || null;
      const scope = (pw && pw.form) || document;
      const userEl = Array.from(
        scope.querySelectorAll(
          'input[autocomplete="username"], input[autocomplete="email"], input[type="email"], input[name*="user" i], input[name*="id" i], input[name*="email" i], input[type="text"]'
        )
      ).find((el) => !el.disabled && el !== pw && el.type !== 'hidden' && isVisibleField(el));
      if (userEl && payload.username) setInputValueReactSafe(userEl, payload.username);
      if (pw && payload.password) setInputValueReactSafe(pw, payload.password);
    } else if (payload.type === 'address') {
      const tryFill = (sel, val) => {
        if (!val) return;
        const el = document.querySelector(sel);
        if (el && !el.disabled) setInputValueReactSafe(el, val);
      };
      tryFill('input[autocomplete="name"], input[name*="name" i]', payload.fullName);
      tryFill('input[type="email"], input[autocomplete="email"], input[name*="email" i]', payload.email);
      tryFill('input[type="tel"], input[autocomplete="tel"], input[name*="phone" i], input[name*="tel" i]', payload.phone);
      tryFill('input[autocomplete="street-address"], input[name*="address" i], input[name*="street" i]', payload.street);
      tryFill('input[autocomplete="address-level2"], input[name*="city" i]', payload.city);
      tryFill('input[autocomplete="postal-code"], input[name*="zip" i], input[name*="postal" i]', payload.postalCode);
    } else if (payload.type === 'card') {
      const tryFill = (sel, val) => {
        if (!val) return;
        const el = document.querySelector(sel);
        if (el && !el.disabled) setInputValueReactSafe(el, val);
      };
      tryFill('input[autocomplete="cc-name"], input[name*="cardholder" i], input[name*="ccname" i]', payload.holder);
      tryFill('input[autocomplete="cc-number"], input[name*="cardnumber" i], input[name*="cc-num" i]', payload.number);
      tryFill('input[autocomplete="cc-exp-month"], input[name*="expmonth" i]', payload.expMonth);
      tryFill('input[autocomplete="cc-exp-year"], input[name*="expyear" i]', payload.expYear);
    }
  } catch {}
});

// Saved-login suggestions: when a sign-in field gets focus, tell the host where it
// is. The host draws the list outside the page (the page never sees the saved
// accounts) and only sends one credential back when the user picks it.
const LOGIN_FIELD = 'input[type="password"], input[type="email"], input[autocomplete~="username"], input[autocomplete~="email"], input[name*="user" i], input[name*="login" i], input[name*="email" i], input[name="identifier"], input[id*="user" i], input[id*="login" i], input[id*="email" i]';
let loginFieldShown = false;
function loginFieldRect(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}
function isVisibleField(el) {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return r.width >= 40 && r.height >= 14 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
    && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) >= 0.3;
}
function isLoginField(el) {
  try {
    return el instanceof HTMLInputElement && !el.disabled && !el.readOnly && el.matches(LOGIN_FIELD)
      && !/one-time-code|new-password|cc-/.test(el.autocomplete || '') && el.offsetParent !== null && isVisibleField(el);
  } catch { return false; }
}
const secureForLogins = () => location.protocol === 'https:' || (location.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));
function hideLoginSuggestions() {
  if (!loginFieldShown) return;
  loginFieldShown = false;
  ipcRenderer.sendToHost('veynx-wv:login-field-blur');
}
if (window.top === window) {
  // Typing a password on a plain-http page: tell the host so it can warn.
  let warnedInsecure = false;
  window.addEventListener('focusin', (e) => {
    if (warnedInsecure || location.protocol !== 'http:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
    if (e.target instanceof HTMLInputElement && e.target.type === 'password') { warnedInsecure = true; ipcRenderer.sendToHost('veynx-wv:insecure-password', { host: location.hostname }); }
  }, true);
  window.addEventListener('focusin', (e) => {
    // Only when the user clicked or tabbed into the field, never on script focus() or autofocus.
    if (!isLoginField(e.target) || !secureForLogins() || !navigator.userActivation?.isActive) { hideLoginSuggestions(); return; }
    loginFieldShown = true;
    ipcRenderer.sendToHost('veynx-wv:login-field-focus', { origin: location.origin, rect: loginFieldRect(e.target) });
  }, true);
  window.addEventListener('mousedown', (e) => { if (!isLoginField(e.target)) hideLoginSuggestions(); }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (loginFieldShown && e.key.length === 1)) hideLoginSuggestions(); }, true);
  window.addEventListener('scroll', hideLoginSuggestions, { capture: true, passive: true });
  window.addEventListener('pagehide', hideLoginSuggestions);
}

// Chrome Web Store: the store disables its own "Add to Chrome" button outside
// Chrome. Turn it into "Add to Tau" (only on the store itself, only for real
// clicks); Tau then asks the user to confirm before installing.
if (window.top === window && location.hostname === 'chromewebstore.google.com') {
  const ADD_RE = /^(Chrome에 추가|Add to Chrome|Chrome に追加|添加至 Chrome|Añadir a Chrome|Agregar a Chrome|Zu Chrome hinzufügen|Hinzufügen)$/;
  const BANNER_RE = /(Chrome으로 전환|Switch to Chrome|Chrome に切り替え|切换到 Chrome|Cambia a Chrome|Zu Chrome wechseln)/;
  const extId = () => (location.pathname.match(/\/detail\/(?:[^/]+\/)?([a-p]{32})/) || [])[1] || '';
  const label = () => (document.documentElement?.lang || navigator.language || '').startsWith('ko') ? 'Tau에 추가' : 'Add to Tau';
  const patch = () => {
    if (!extId()) return;
    for (const btn of document.querySelectorAll('button')) {
      const text = (btn.textContent || '').trim();
      if (btn.dataset.tauAdd || !ADD_RE.test(text)) continue;
      btn.dataset.tauAdd = '1';
      btn.disabled = false;
      btn.removeAttribute('disabled');
      btn.removeAttribute('aria-disabled');
      btn.style.opacity = '1';
      btn.style.pointerEvents = 'auto';
      btn.style.cursor = 'pointer';
      const span = [...btn.querySelectorAll('span')].find((s) => ADD_RE.test((s.textContent || '').trim()));
      if (span) span.textContent = label(); else btn.textContent = label();
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.isTrusted) return; // page scripts can't trigger an install
        ipcRenderer.sendToHost('veynx-wv:cws-install', { id: extId(), name: (document.querySelector('h1')?.textContent || '').trim().slice(0, 80) });
      }, true);
    }
    // The "Switch to Chrome" banner: climb from its text to the largest box that
    // still only holds the banner, then hide that box.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!BANNER_RE.test(n.data)) continue;
      let box = n.parentElement;
      while (box.parentElement && box.parentElement !== document.body && (box.parentElement.textContent || '').length < 140) box = box.parentElement;
      if (!box.dataset.tauHidden) { box.dataset.tauHidden = '1'; box.style.display = 'none'; }
    }
  };
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; patch(); }, 120); };
  document.addEventListener('DOMContentLoaded', () => {
    patch();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

// ---------- Userscripts (built-in Tampermonkey-style manager) ----------
// Matching scripts come from the main process. Scripts that do not reference
// `unsafeWindow` execute in the isolated preload world so page JS never sees
// the bridge object or token; others clean up the bridge immediately on entry.
(() => {
  if (!/^https?:$/.test(location.protocol)) return;
  const bridgeName = `__tauUS_${Math.random().toString(36).slice(2)}`;
  let token = '';
  let bridgeExposed = false;
  const ensureMainBridge = () => {
    if (bridgeExposed) return true;
    try {
      contextBridge.exposeInMainWorld(bridgeName, {
        setValue: (t, id, key, value) => (t === token ? ipcRenderer.invoke('userscripts:set-value', { token, id, key, value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) }) : Promise.resolve(false)),
        xhr: (t, id, req) => (t === token ? ipcRenderer.invoke('userscripts:xhr', { token, id, req }) : Promise.resolve({ error: 'denied' })),
      });
      bridgeExposed = true;
      return true;
    } catch { return false; }
  };
  const buildGmApi = (s, values, setValueFn, xhrFn) => {
    const GM_info = {
      script: {
        name: s.meta.name, namespace: s.meta.namespace, version: s.meta.version,
        description: s.meta.description, matches: s.meta.match, includes: s.meta.include,
        excludes: s.meta.exclude, 'run-at': s.meta.runAt, grant: s.meta.grant,
      },
      scriptHandler: 'Tau', version: '1.0',
    };
    const GM_getValue = (k, d) => (Object.prototype.hasOwnProperty.call(values, k) ? values[k] : d);
    const GM_setValue = (k, v) => { values[k] = v; setValueFn(k, v); };
    const GM_deleteValue = (k) => { delete values[k]; setValueFn(k, undefined); };
    const GM_listValues = () => Object.keys(values);
    const GM_addStyle = (css) => { const e = document.createElement('style'); e.textContent = css; (document.head || document.documentElement).appendChild(e); return e; };
    const GM_addElement = (p, t, a) => {
      if (typeof p === 'string') { a = t; t = p; p = document.head || document.documentElement; }
      const e = document.createElement(t);
      Object.entries(a || {}).forEach(([k, v]) => { if (k === 'textContent') e.textContent = v; else e.setAttribute(k, v); });
      p.appendChild(e);
      return e;
    };
    const GM_xmlhttpRequest = (d) => {
      let ab = false;
      const rt = d.responseType || '';
      xhrFn({ url: d.url, method: d.method, headers: d.headers, data: typeof d.data === 'string' ? d.data : undefined, binary: rt === 'arraybuffer' || rt === 'blob' }).then((r) => {
        if (ab) return;
        if (r.error) { d.onerror && d.onerror({ error: r.error, status: 0 }); d.onloadend && d.onloadend({ status: 0 }); return; }
        let res = r.text;
        if (rt === 'json') { try { res = JSON.parse(r.text); } catch { res = null; } }
        else if (r.base64) { const b = atob(r.base64); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i += 1) u[i] = b.charCodeAt(i); res = rt === 'blob' ? new Blob([u]) : u.buffer; }
        const o = { status: r.status, statusText: r.statusText, finalUrl: r.finalUrl, responseHeaders: r.responseHeaders, responseText: r.text, response: res, readyState: 4 };
        d.onreadystatechange && d.onreadystatechange(o); d.onload && d.onload(o); d.onloadend && d.onloadend(o);
      });
      return { abort() { ab = true; d.onabort && d.onabort(); } };
    };
    const GM_openInTab = (u) => { window.open(u, '_blank'); return { close() {} }; };
    const GM_setClipboard = (t) => { try { navigator.clipboard.writeText(String(t)); } catch {} };
    const GM_notification = (o, t) => {
      const text = typeof o === 'string' ? o : o.text;
      const title = typeof o === 'string' ? t : o.title;
      try { new Notification(title || GM_info.script.name, { body: text }); } catch { console.log('[Tau userscript]', title, text); }
    };
    const GM_registerMenuCommand = () => 0;
    const GM_unregisterMenuCommand = () => {};
    const GM_getResourceText = () => '';
    const GM_getResourceURL = () => '';
    const GM_log = (...a) => console.log(...a);
    const GM = {
      info: GM_info, getValue: async (k, d) => GM_getValue(k, d), setValue: async (k, v) => GM_setValue(k, v),
      deleteValue: async (k) => GM_deleteValue(k), listValues: async () => GM_listValues(),
      addStyle: GM_addStyle, addElement: GM_addElement, xmlHttpRequest: GM_xmlhttpRequest,
      openInTab: GM_openInTab, setClipboard: GM_setClipboard, notification: GM_notification, registerMenuCommand: GM_registerMenuCommand,
    };
    return { GM_info, GM_getValue, GM_setValue, GM_deleteValue, GM_listValues, GM_addStyle, GM_addElement, GM_xmlhttpRequest, GM_openInTab, GM_setClipboard, GM_notification, GM_registerMenuCommand, GM_unregisterMenuCommand, GM_getResourceText, GM_getResourceURL, GM_log, GM };
  };
  const wrapMainWorld = (s) => {
    const NL = String.fromCharCode(10);
    const header = `(function(){const __B=window[${JSON.stringify(bridgeName)}];try{delete window[${JSON.stringify(bridgeName)}];}catch{}const __T=${JSON.stringify(token)};const __ID=${JSON.stringify(s.id)};const __V=${JSON.stringify(s.values || {})};`
      + `const GM_info={script:${JSON.stringify({ name: s.meta.name, namespace: s.meta.namespace, version: s.meta.version, description: s.meta.description, matches: s.meta.match, includes: s.meta.include, excludes: s.meta.exclude, 'run-at': s.meta.runAt, grant: s.meta.grant })},scriptHandler:'Tau',version:'1.0'};`
      + 'const GM_getValue=(k,d)=>(Object.prototype.hasOwnProperty.call(__V,k)?__V[k]:d);'
      + 'const GM_setValue=(k,v)=>{__V[k]=v;__B.setValue(__T,__ID,k,v);};'
      + 'const GM_deleteValue=(k)=>{delete __V[k];__B.setValue(__T,__ID,k,undefined);};'
      + 'const GM_listValues=()=>Object.keys(__V);'
      + 'const GM_addStyle=(css)=>{const e=document.createElement("style");e.textContent=css;(document.head||document.documentElement).appendChild(e);return e;};'
      + 'const GM_addElement=(p,t,a)=>{if(typeof p==="string"){a=t;t=p;p=document.head||document.documentElement;}const e=document.createElement(t);Object.entries(a||{}).forEach(([k,v])=>{if(k==="textContent")e.textContent=v;else e.setAttribute(k,v);});p.appendChild(e);return e;};'
      + 'const GM_xmlhttpRequest=(d)=>{let ab=false;const rt=d.responseType||"";__B.xhr(__T,__ID,{url:d.url,method:d.method,headers:d.headers,data:typeof d.data==="string"?d.data:undefined,binary:rt==="arraybuffer"||rt==="blob"}).then((r)=>{if(ab)return;if(r.error){d.onerror&&d.onerror({error:r.error,status:0});d.onloadend&&d.onloadend({status:0});return;}let res=r.text;if(rt==="json"){try{res=JSON.parse(r.text);}catch(e){res=null;}}else if(r.base64){const b=atob(r.base64);const u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);res=rt==="blob"?new Blob([u]):u.buffer;}const o={status:r.status,statusText:r.statusText,finalUrl:r.finalUrl,responseHeaders:r.responseHeaders,responseText:r.text,response:res,readyState:4};d.onreadystatechange&&d.onreadystatechange(o);d.onload&&d.onload(o);d.onloadend&&d.onloadend(o);});return{abort(){ab=true;d.onabort&&d.onabort();}};};'
      + 'const GM_openInTab=(u)=>{window.open(u,"_blank");return{close(){}};};'
      + 'const GM_setClipboard=(t)=>{try{navigator.clipboard.writeText(String(t));}catch(e){}};'
      + 'const GM_notification=(o,t)=>{const text=typeof o==="string"?o:o.text;const title=typeof o==="string"?t:o.title;try{new Notification(title||GM_info.script.name,{body:text});}catch(e){console.log("[Tau userscript]",title,text);}};'
      + 'const GM_registerMenuCommand=()=>0;const GM_unregisterMenuCommand=()=>{};const GM_getResourceText=()=>"";const GM_getResourceURL=()=>"";const GM_log=(...a)=>console.log(...a);'
      + 'const GM={info:GM_info,getValue:async(k,d)=>GM_getValue(k,d),setValue:async(k,v)=>GM_setValue(k,v),deleteValue:async(k)=>GM_deleteValue(k),listValues:async()=>GM_listValues(),addStyle:GM_addStyle,addElement:GM_addElement,xmlHttpRequest:GM_xmlhttpRequest,openInTab:GM_openInTab,setClipboard:GM_setClipboard,notification:GM_notification,registerMenuCommand:GM_registerMenuCommand};'
      + 'const unsafeWindow=window;try{';
    const footer = `${NL}}catch(e){console.error(${JSON.stringify(`[Tau userscript] ${s.meta.name}:`)},e);}})();`;
    return header + NL + (s.requires || []).join(`${NL};${NL}`) + NL + s.code + footer;
  };
  const runIsolated = (s) => {
    const vals = { ...(s.values || {}) };
    const api = buildGmApi(
      s,
      vals,
      (k, v) => ipcRenderer.invoke('userscripts:set-value', { token, id: s.id, key: k, value: v === undefined ? undefined : JSON.parse(JSON.stringify(v)) }),
      (req) => ipcRenderer.invoke('userscripts:xhr', { token, id: s.id, req })
    );
    const names = Object.keys(api);
    const body = `"use strict";\n${(s.requires || []).join('\n;\n')}\n${s.code}`;
    try {
      const fn = new Function(...names, body);
      fn(...names.map((n) => api[n]));
    } catch (e) {
      console.error(`[Tau userscript] ${s.meta.name}:`, e);
    }
  };
  ipcRenderer.invoke('userscripts:for-page', { url: location.href, top: window.top === window }).then((res) => {
    if (!res?.scripts?.length) return;
    token = res.token;
    const run = (s) => {
      try {
        const needsMain = /\bunsafeWindow\b/.test(s.code) || (s.requires || []).some((r) => /\bunsafeWindow\b/.test(r));
        if (needsMain) {
          if (ensureMainBridge()) webFrame.executeJavaScript(wrapMainWorld(s));
        } else {
          runIsolated(s);
        }
      } catch {}
    };
    for (const s of res.scripts) {
      const at = s.meta.runAt;
      if (at === 'document-start' || document.readyState === 'complete' || (at !== 'document-idle' && document.readyState === 'interactive')) run(s);
      else if (at === 'document-idle') window.addEventListener('load', () => run(s), { once: true });
      else document.addEventListener('DOMContentLoaded', () => run(s), { once: true });
    }
  }).catch(() => {});
})();

let prefetchCount = 0;
let extendedPrefetchBound = false;
const prefetchedUrls = new Set();

ipcRenderer.on('veynx-wv:config', (_e, { cpuCores, extendedPreload } = {}) => {
  if (cpuCores && Number(cpuCores) > 0 && Number(cpuCores) !== navigator.hardwareConcurrency) {
    try {
      webFrame.executeJavaScript(
        `try { Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => ${Number(cpuCores)}, configurable: true }); } catch {}`
      );
    } catch {}
  }
  if (extendedPreload && !extendedPrefetchBound) {
    extendedPrefetchBound = true;
    window.addEventListener(
      'mouseover',
      (e) => {
        if (prefetchCount >= 12) return;
        const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || !/^https?:\/\//i.test(a.href) || prefetchedUrls.has(a.href)) return;
        prefetchedUrls.add(a.href);
        prefetchCount += 1;
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = a.href;
        (document.head || document.documentElement).appendChild(link);
      },
      { passive: true }
    );
  }
});

// Privacy prototype helpers exposed to Main World; UI interaction shortcuts run
// directly in preload and report to host via ipcRenderer.sendToHost (unforgeable).
try {
  webFrame.executeJavaScript(`
    (() => {
      try {
        if (!('globalPrivacyControl' in Navigator.prototype)) {
          Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });
        }
        if ('getBattery' in Navigator.prototype) {
          Navigator.prototype.getBattery = () => Promise.reject(new DOMException('Disabled by Tau Privacy Shield', 'NotAllowedError'));
        }
      } catch {}
    })();
  `);
} catch {}

window.addEventListener(
  'mouseup',
  (e) => {
    if (e.button === 3 || e.button === 4) {
      e.preventDefault();
      e.stopPropagation();
      ipcRenderer.sendToHost('tau-wv:mouse-nav', e.button === 3 ? 'back' : 'forward');
    }
  },
  true
);
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey && !e.altKey) {
      e.preventDefault();
      ipcRenderer.sendToHost('tau-wv:zoom', e.deltaY < 0 ? 'in' : 'out');
    }
  },
  { passive: false, capture: true }
);
window.addEventListener(
  'click',
  (e) => {
    if (e.altKey && !e.ctrlKey && !e.shiftKey) {
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (anchor && /^https?:/i.test(anchor.href)) {
        e.preventDefault();
        e.stopPropagation();
        ipcRenderer.sendToHost('tau-wv:quick-peek', anchor.href);
      }
    }
  },
  true
);
window.addEventListener('DOMContentLoaded', () => {
  try {
    const imgs = document.querySelectorAll('img');
    let idx = 0;
    for (const img of imgs) {
      if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
      if (idx > 6 && !img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
      idx += 1;
    }
  } catch {}
}, { once: true });

let scrollTimer = null;
window.addEventListener('scroll', () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    try { ipcRenderer.sendToHost('tau-wv:scroll'); } catch {}
  }, 650);
}, { passive: true });

// ---------- Tau JSON viewer ----------
// When a page is a raw JSON response, show it as a collapsible tree (with a Raw toggle).
window.addEventListener('DOMContentLoaded', () => {
  try {
    const type = String(document.contentType || '');
    if (!/json/i.test(type)) return;
    const pre = document.body && document.body.querySelector('pre');
    const raw = pre ? pre.textContent : document.body.textContent;
    if (!raw || raw.length > 5 * 1024 * 1024) return;
    const data = JSON.parse(raw);

    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const render = (value, key) => {
      const row = el('div', 'tj-row');
      if (key != null) row.append(el('span', 'tj-key', JSON.stringify(String(key))), el('span', 'tj-p', ': '));
      if (value && typeof value === 'object') {
        const isArr = Array.isArray(value);
        const entries = isArr ? value.map((v, i) => [i, v]) : Object.entries(value);
        const det = document.createElement('details');
        det.open = true;
        const sum = el('summary');
        if (key != null) sum.append(el('span', 'tj-key', JSON.stringify(String(key))), el('span', 'tj-p', ': '));
        sum.append(el('span', 'tj-p', isArr ? `[ ${entries.length} ]` : `{ ${entries.length} }`));
        det.append(sum);
        const body = el('div', 'tj-body');
        for (const [k, v] of entries) body.append(render(v, isArr ? null : k));
        det.append(body);
        return det;
      }
      const cls = value === null ? 'tj-null' : typeof value === 'string' ? 'tj-str' : typeof value === 'number' ? 'tj-num' : 'tj-bool';
      row.append(el('span', cls, JSON.stringify(value)));
      return row;
    };

    const style = el('style');
    style.textContent = `
      body{margin:0;background:#0f1117;color:#e6e6ea;font:13px/1.6 ui-monospace,Consolas,monospace}
      .tj-bar{position:sticky;top:0;display:flex;gap:8px;align-items:center;padding:8px 14px;background:#161922;border-bottom:1px solid #262a36;font-family:system-ui,sans-serif}
      .tj-bar b{font-size:12px;color:#b07cff;letter-spacing:.06em}
      .tj-bar button{font:12px system-ui;padding:4px 10px;border-radius:7px;border:1px solid #333a4a;background:#1d2130;color:#e6e6ea;cursor:pointer}
      .tj-bar button.on{background:#7b2cff;border-color:#7b2cff}
      .tj-tree{padding:12px 16px}.tj-body{padding-left:18px;border-left:1px dashed #2a2f3d;margin-left:4px}
      summary{cursor:pointer;list-style:none}summary::before{content:'▾ ';color:#6b7280}details:not([open])>summary::before{content:'▸ '}
      .tj-key{color:#7dd3fc}.tj-str{color:#86efac;word-break:break-all}.tj-num{color:#fbbf24}.tj-bool{color:#f0abfc}.tj-null{color:#9ca3af}.tj-p{color:#9ca3af}
      .tj-raw{display:none;padding:12px 16px;white-space:pre-wrap;word-break:break-all;margin:0}
      body.tj-show-raw .tj-raw{display:block}body.tj-show-raw .tj-tree{display:none}`;
    const bar = el('div', 'tj-bar');
    const pretty = el('button', 'on', 'Pretty');
    const rawBtn = el('button', '', 'Raw');
    const copy = el('button', '', 'Copy');
    bar.append(el('b', '', 'JSON'), pretty, rawBtn, copy);
    const tree = el('div', 'tj-tree');
    tree.append(render(data, null));
    const rawPre = el('pre', 'tj-raw', JSON.stringify(data, null, 2));
    pretty.onclick = () => { document.body.classList.remove('tj-show-raw'); pretty.classList.add('on'); rawBtn.classList.remove('on'); };
    rawBtn.onclick = () => { document.body.classList.add('tj-show-raw'); rawBtn.classList.add('on'); pretty.classList.remove('on'); };
    copy.onclick = () => { navigator.clipboard.writeText(JSON.stringify(data, null, 2)).catch(() => {}); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1200); };
    document.head.append(style);
    document.body.replaceChildren(bar, tree, rawPre);
  } catch {
    // Not valid JSON: leave the page as it is.
  }
});
