// Security Center (Major Security Update): user-adjustable protections that are
// on by default. Separate from Maximum security mode, which is a stricter, fixed
// lockdown. Prefs live in the user state (securityCenter) and apply live.
const path = require('path');
const fs = require('fs');
const { domainToUnicode } = require('url');

const DEFAULTS = {
  fingerprint: true,        // canvas/WebGL noise, generic hardware values
  thirdPartyCookies: true,  // block cookies in third-party requests
  trackingSignals: true,    // send Sec-GPC / DNT
  crossSiteReferrer: false, // drop the Referer header on cross-site requests
  webrtcIp: true,           // don't expose the local IP through WebRTC
  markOfTheWeb: true,       // tag downloads so Windows SmartScreen checks them
  idnWarning: true,         // warn about look-alike (mixed-script) domains
  httpPasswordWarning: true, // warn before typing a password on an http page
  virusScan: true,          // scan finished downloads with Microsoft Defender & magic-byte check
  privateNetworkBlock: true, // block public websites from sending requests to localhost / private LAN
  strictDoh: false,          // enforce secure-only DoH with no plaintext DNS fallback
  blockExternalProtocols: false // block all external app protocol launches (roblox-player:, steam:, etc.)
};

let prefs = { ...DEFAULTS };

function load(saved) { prefs = { ...DEFAULTS, ...(saved || {}) }; }
function get(key) { return prefs[key] !== false && prefs[key] !== undefined ? Boolean(prefs[key]) : false; }
function all() { return { ...prefs }; }
function set(next) {
  for (const k of Object.keys(DEFAULTS)) if (typeof next?.[k] === 'boolean') prefs[k] = next[k];
  return all();
}

// ----- fingerprinting protection (frame preload, applies on next page load) -----
const FP_ID = 'tau-fingerprint';
const fpSessions = new WeakSet();
function applyFingerprint(ses) {
  if (!ses?.registerPreloadScript) return;
  const on = get('fingerprint');
  if (on && !fpSessions.has(ses)) {
    try { ses.registerPreloadScript({ type: 'frame', id: FP_ID, filePath: path.join(__dirname, '..', 'preload', 'fingerprint-preload.js') }); fpSessions.add(ses); } catch {}
  } else if (!on && fpSessions.has(ses)) {
    try { ses.unregisterPreloadScript(FP_ID); } catch {}
    fpSessions.delete(ses);
  }
}

// ----- look-alike domains -----
// Flags a hostname whose Unicode form mixes Latin with Cyrillic/Greek/Armenian
// letters in one label (e.g. "аpple.com" with a Cyrillic а).
function isLookalike(hostname) {
  const host = String(hostname || '');
  if (!host.includes('xn--')) return false;
  const uni = domainToUnicode(host);
  return uni.split('.').some((label) => {
    const latin = /[a-z]/i.test(label);
    const other = /[Ͱ-ϿЀ-ӿ԰-֏]/.test(label);
    return (latin && other) || (other && /^[Ѐ-ӿa-z0-9-]+$/i.test(label) && /[аеорсухі]/.test(label));
  }) ? uni : false;
}

// ----- Mark of the Web -----
function markOfTheWeb(savePath, url, referrer) {
  if (!get('markOfTheWeb') || process.platform !== 'win32' || !savePath) return;
  const clean = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? `${x.origin}${x.pathname}` : ''; } catch { return ''; } };
  try {
    fs.writeFileSync(`${savePath}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nReferrerUrl=${clean(referrer)}\r\nHostUrl=${clean(url)}\r\n`);
  } catch {}
}

module.exports = { DEFAULTS, load, get, set, all, applyFingerprint, isLookalike, markOfTheWeb };
