// Translates Korean UI text that is hard-coded in app.js / index.html.
//
// When the UI language is not Korean, every text node and a few attributes
// (title, placeholder, aria-label) are looked up in EN_CATALOG and replaced.
// A MutationObserver catches anything rendered later (settings pages, toasts,
// menus). Only exact matches are replaced, either for the whole string or for
// one " · " / " / " / " — " separated part, so page titles, history entries and
// other user content in Korean are left alone.
import { EN_CATALOG } from './ui-catalog.js';
import { MESSAGES } from './i18n.js';
import { CATALOG as JA } from './ui-catalog-ja.js';
import { CATALOG as ZH } from './ui-catalog-zh.js';
import { CATALOG as ES } from './ui-catalog-es.js';
import { CATALOG as DE } from './ui-catalog-de.js';

const KO = /[가-힣]/;
const ATTRS = ['title', 'placeholder', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'WEBVIEW', 'CODE', 'PRE']);
const SEPARATORS = /(\s+·\s+|\s+\/\s+|\s+—\s+|\s+\|\s+)/;

// Each language falls back to English for any string it doesn't have.
const BY_LANG = { en: EN_CATALOG, ja: JA, zh: ZH, es: ES, de: DE };

let exact = new Map();
let patterns = [];
let builtFor = '';
function buildMaps(lang) {
  if (builtFor === lang) return;
  builtFor = lang;
  exact = new Map();
  patterns = [];
  const merged = { ...EN_CATALOG, ...(BY_LANG[lang] || {}) };
  // Text rendered from i18n.js while the UI was Korean (t('key')) maps to the same key in the new language.
  const target = MESSAGES[lang] || MESSAGES.en;
  for (const [k, v] of Object.entries(MESSAGES.ko || {})) if (target[k]) merged[v] = target[k];
  for (const [ko, out] of Object.entries(merged)) {
    const key = norm(ko);
    if (/\{\d\}/.test(key)) {
      const src = key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\d)\\?\}/g, '(.+?)');
      patterns.push({ re: new RegExp(`^${src}$`), out, len: key.length });
    } else {
      exact.set(key, out);
    }
  }
  // Most specific (longest) patterns first.
  patterns.sort((a, b) => b.len - a.len);
}

let active = false; // true when the UI language is not Korean
const textState = new WeakMap(); // Text node -> { orig, out }
const attrState = new WeakMap(); // Element -> { [attr]: { orig, out } }
let observer = null;

function norm(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

function lookupCore(core) {
  const hit = exact.get(core);
  if (hit != null) return hit;
  for (const p of patterns) {
    const m = core.match(p.re);
    if (m) return p.out.replace(/\{(\d)\}/g, (_, i) => lookupArg(m[Number(i) + 1]));
  }
  return null;
}

// Exact lookup, then the same text without decorative marks around it ("열기 →", "★ 고정").
const DECOR = /^([+★☆•→←▾·\s]*)(.*?)([\s→←▾…:]*)$/;
function lookup(core) {
  const hit = lookupCore(core);
  if (hit != null) return hit;
  const m = core.match(DECOR);
  if (m && m[2] && m[2] !== core) {
    const inner = lookupCore(m[2]);
    if (inner != null) return m[1] + inner + m[3];
  }
  return null;
}

function lookupArg(v) {
  if (!KO.test(v)) return v;
  return exact.get(norm(v)) ?? v;
}

export function translateString(s) {
  if (!active || !s || !KO.test(s)) return s;
  const lead = s.match(/^\s*/)[0];
  const trail = s.match(/\s*$/)[0];
  const core = norm(s);
  let out = lookup(core);
  if (out == null && SEPARATORS.test(core)) {
    const parts = core.split(SEPARATORS);
    let changed = false;
    for (let i = 0; i < parts.length; i += 2) {
      if (!KO.test(parts[i])) continue;
      const hit = lookup(parts[i]);
      if (hit != null) { parts[i] = hit; changed = true; }
    }
    if (changed) out = parts.join('');
  }
  return out == null ? s : lead + out + trail;
}

function skip(el) {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName)) return true;
    if (e.isContentEditable) return true;
    if (e.hasAttribute && e.hasAttribute('data-no-translate')) return true;
  }
  return false;
}

function doText(node) {
  const cur = node.data;
  const st = textState.get(node);
  if (st && cur === st.out) return;
  if (!KO.test(cur)) { if (st) textState.delete(node); return; }
  if (skip(node.parentElement)) return;
  const out = translateString(cur);
  if (out !== cur) {
    textState.set(node, { orig: cur, out });
    node.data = out;
  }
}

function doAttrs(el) {
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur == null) continue;
    let map = attrState.get(el);
    const st = map?.[a];
    if (st && cur === st.out) continue;
    if (!KO.test(cur)) continue;
    const out = translateString(cur);
    if (out !== cur) {
      if (!map) { map = {}; attrState.set(el, map); }
      map[a] = { orig: cur, out };
      el.setAttribute(a, out);
    }
  }
}

function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) {
    if (skip(root)) return;
    doAttrs(root);
  }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === 1 && (SKIP_TAGS.has(n.tagName) || n.hasAttribute('data-no-translate') || n.isContentEditable)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) doText(n);
    else doAttrs(n);
  }
}

function restore(root) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = tw.currentNode; n; n = tw.nextNode()) {
    if (n.nodeType === 3) {
      const st = textState.get(n);
      if (st && n.data === st.out) n.data = st.orig;
      textState.delete(n);
    } else if (n.nodeType === 1) {
      const map = attrState.get(n);
      if (map) {
        for (const [a, st] of Object.entries(map)) if (n.getAttribute(a) === st.out) n.setAttribute(a, st.orig);
        attrState.delete(n);
      }
    }
  }
}

let pending = new Set();
let pendingAttrs = new Set();
let scheduled = false;
function flush() {
  scheduled = false;
  const batch = pending;
  const attributes = pendingAttrs;
  pending = new Set();
  pendingAttrs = new Set();
  for (const n of batch) if (n.isConnected) walk(n);
  // Changing an attribute cannot change the text or attributes on descendants.
  for (const el of attributes) {
    if (el.isConnected && !skip(el)) doAttrs(el);
  }
}

function startObserver() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (!active) return;
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => pending.add(n));
      else if (r.type === 'characterData') pending.add(r.target);
      else if (r.type === 'attributes') pendingAttrs.add(r.target);
    }
    if (!scheduled && (pending.size || pendingAttrs.size)) { scheduled = true; queueMicrotask(flush); }
  });
  observer.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS,
  });
}

// Called whenever the UI language changes.
let currentLang = 'ko';
export function setDomLanguage(code) {
  startObserver();
  // Switching between two non-Korean languages: put the Korean back first.
  if (active && code !== currentLang) restore(document.body);
  currentLang = code;
  active = code !== 'ko';
  if (active) { buildMaps(code); walk(document.body); }
  else restore(document.body);
}
