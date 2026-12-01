const securityCenter = require('./security-center');
const { proxyConfig } = require('./vault-tor');
const { TorChainServer, parseUpstreamProxy } = require('./tor-chain');
const { isPrivateHost } = require('./userscripts');
const { session, webContents } = require('electron');
const safety = require('./safety');
const lockdown = require('./lockdown');

const BLOCKED_DOMAIN_SUFFIXES = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com',
  'googletagmanager.com', 'googletagservices.com', 'adservice.google.com', 'pagead2.googlesyndication.com',
  'connect.facebook.net', 'analytics.tiktok.com', 'ads.tiktok.com', 'ads-twitter.com',
  'analytics.twitter.com', 'ads.linkedin.com', 'snap.licdn.com', 'bat.bing.com',
  'clarity.ms', 'hotjar.com', 'hotjar.io', 'mouseflow.com', 'fullstory.com', 'logrocket.com',
  'lr-ingest.io', 'mixpanel.com', 'api.mixpanel.com', 'segment.io', 'segment.com', 'cdn.segment.com',
  'amplitude.com', 'heapanalytics.com', 'intercom.io', 'criteo.com', 'criteo.net', 'taboola.com',
  'outbrain.com', 'scorecardresearch.com', 'quantserve.com', 'adnxs.com', 'rubiconproject.com',
  'pubmatic.com', 'openx.net', 'casalemedia.com', 'indexww.com', 'advertising.com',
  'adsafeprotected.com', 'moatads.com', 'doubleverify.com', 'chartbeat.com', 'newrelic.com',
  'nr-data.net', 'bam.nr-data.net', 'bugsnag.com', 'rollbar.com', 'sentry.io', 'sentry-cdn.com',
  'fingerprintjs.com', 'fpjs.io', 'fpnpmcdn.net', 'coinhive.com', 'coin-hive.com', 'jsecoin.com',
  'cryptoloot.pro', 'minero.cc', 'adcolony.com', 'applovin.com', 'chartboost.com', 'flurry.com',
  'inmobi.com', 'kochava.com', 'adjust.com', 'appsflyer.com', 'branch.io', 'app.link',
  'omtrdc.net', 'demdex.net', '2o7.net', 'everesttech.net', 'bluekai.com', 'krxd.net',
  'exelator.com', 'mathtag.com', 'rlcdn.com', 'tapad.com', 'turn.com', 'sharethrough.com',
  'triplelift.com', 'smartadserver.com', 'yieldmo.com', 'teads.tv', 'bidswitch.net', 'mediamath.com',
  'amazon-adsystem.com', 'assoc-amazon.com', 'adroll.com', 'pixel.wp.com', 'stats.wp.com',
  'mc.yandex.ru', 'yandexadexchange.net', 'onesignal.com', 'pushwoosh.com', 'crazyegg.com',
  'optimizely.com', 'kameleoon.eu', 'abtasty.com', 'vwo.com', 'visualwebsiteoptimizer.com',
  'clicktale.net', 'kissmetrics.com', 'pardot.com', 'marketo.net', 'mktoresp.com', 'hubspot.com',
  'hs-analytics.net', 'hsforms.net', 'hsadspixel.net', 'drift.com', 'zendesk.com', 'qualtrics.com',
  'liveperson.net', 'pendo.io', 'uservoice.com', 'datadoghq-browser-agent.com',
  'browser-intake-datadoghq.com', 'luckyorange.com', 'inspectlet.com', 'smartlook.com',
  'contentsquare.net', 'trustarc.com', 'cookiebot.com', 'onetrust.com', 'cookielaw.org',
  'adform.net', 'zedo.com', 'revcontent.com', 'mgid.com', 'propellerads.com', 'popads.net',
  'exoclick.com', 'juicyads.com', 'trafficjunky.net', 'spotxchange.com', 'springserve.com',
  'lijit.com', 'sovrn.com', 'contextweb.com', 'gumgum.com', 'kargo.com', 'nativo.com',
  'skimresources.com', 'viglink.com', 'awin1.com', 'pjatr.com', 'emjcd.com', 'anrdoezrs.net',
  'tkqlhce.com', 'dpbolvw.net', 'kqzyfj.com', 'jdoqocy.com',
];

const BLOCKED_DOMAIN_SET = new Set(BLOCKED_DOMAIN_SUFFIXES);
// Extra domains from the self-updating public blocklist (features.js).
let EXTRA_BLOCKED = new Set();

function matchBlockedDomain(hostLower) {
  let cur = hostLower;
  while (cur) {
    if (BLOCKED_DOMAIN_SET.has(cur) || EXTRA_BLOCKED.has(cur)) return cur;
    const dot = cur.indexOf('.');
    if (dot === -1) break;
    cur = cur.slice(dot + 1);
  }
  return null;
}

function fastExtractHost(rawUrl) {
  const schemeIdx = rawUrl.indexOf('://');
  if (schemeIdx === -1) return '';
  let start = schemeIdx + 3;
  const slash = rawUrl.indexOf('/', start);
  const q = rawUrl.indexOf('?', start);
  const end = slash === -1 ? (q === -1 ? rawUrl.length : q) : q === -1 ? slash : Math.min(slash, q);
  let authority = rawUrl.slice(start, end);
  const at = authority.lastIndexOf('@');
  if (at !== -1) authority = authority.slice(at + 1);
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']');
    return (close !== -1 ? authority.slice(0, close + 1) : authority).toLowerCase();
  }
  const colon = authority.indexOf(':');
  return (colon !== -1 ? authority.slice(0, colon) : authority).toLowerCase();
}

const TRACKING_SUBSTRING_HINTS = ['utm_', 'fbclid=', 'gclid=', 'dclid=', 'msclkid=', 'igshid=', 'twclid=', 'mc_eid='];

const BLOCKED_PATH_PATTERNS = [
  /\/facebook\.com\/tr\/?/i,
  /\/pixel\/track/i,
  /\/beacon\/collect/i,
];

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'mc_eid', 'mc_cid',
  'igshid', 'yclid', '_hsenc', '_hsmi', 'vero_id', '_gl', 'oly_anon_id', 'oly_enc_id',
  'rb_clickid', 'wickedid', 'twclid',
]);

const VAULT_DENIED_PERMISSIONS = new Set([
  'media', 'geolocation', 'notifications', 'midi', 'midiSysex', 'pointerLock',
  'openExternal', 'idle-detection', 'clipboard-read', 'hid', 'serial', 'usb',
  'speaker-selection', 'window-management', 'local-fonts',
]);

const STANDARD_DENIED_PERMISSIONS = new Set([
  'geolocation', 'notifications', 'midi', 'midiSysex', 'idle-detection',
  'hid', 'serial', 'usb', 'local-fonts',
]);

const COOKIE_BANNER_CSS = `
  #onetrust-consent-sdk, #CybotCookiebotDialog, .cc-window, .qc-cmp2-container,
  #cookie-law-info-bar, [id*="cookie-banner"], [class*="cookie-consent"],
  [aria-label*="cookie" i][role="dialog"] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
`;

class SecurityEngine {
  constructor() {
    this.settings = {
      adTrackerBlock: true,
      queryScrubbing: true,
      httpsOnly: true,
      deAmpEnabled: true,
      cookieBannerBlock: true,
      fingerprintShield: true,
      webrtcLeakProtection: true,
      autoDarkModeDefault: true,
      contentProtectionOnVault: true,
      turboBlockMediaTrackers: true,
    };

    this.stats = {
      trackersBlocked: 0,
      paramsScrubbed: 0,
      httpsUpgrades: 0,
      deAmpRedirects: 0,
      permissionsDenied: 0,
      vaultSessionsShredded: 0,
    };

    this.siteAllowlist = new Set(); // hostnames where Aegis Shields are DOWN
    this.vaultProxyMode = 'direct'; // 'direct' | 'tor' | custom proxyRules
    this.vaultProxyRules = '';
    this.vaultSessions = new Map();
    this.torStatus = 'off';
    this.torPort = null;
    this.chainPort = null;
    this.torChain = new TorChainServer();
    this.auditLog = [];
    this.listeners = new Set();
    this.tabBlockedCounts = new Map();
    this._emitTimer = null;
    this._pendingEvent = null;
  }

  onUpdate(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emitUpdate(eventPayload = null) {
    this._pendingEvent = eventPayload || this._pendingEvent;
    if (this._emitTimer) return;
    this._emitTimer = setTimeout(() => {
      this._emitTimer = null;
      const ev = this._pendingEvent;
      this._pendingEvent = null;
      const snapshot = this.getSnapshot();
      for (const cb of this.listeners) {
        try {
          cb({ snapshot, event: ev });
        } catch {}
      }
    }, 500);
  }

  pushAudit(entry) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.auditLog.unshift(item);
    if (this.auditLog.length > 150) this.auditLog.length = 150;
    this.emitUpdate(item);
    return item;
  }

  getSnapshot() {
    return {
      settings: { ...this.settings },
      stats: { ...this.stats },
      siteAllowlist: Array.from(this.siteAllowlist),
      vaultProxyMode: this.vaultProxyMode,
      torStatus: this.torStatus,
      vaultProxyRules: this.vaultProxyRules,
      auditLog: this.auditLog.slice(0, 60),
    };
  }

  updateSettings(partial) {
    Object.assign(this.settings, partial || {});
    this.emitUpdate({ type: 'settings', detail: 'Security settings updated' });
    return this.getSnapshot();
  }

  setSiteShield(hostname, enabled) {
    if (!hostname) return this.getSnapshot();
    const h = hostname.toLowerCase();
    if (enabled) this.siteAllowlist.delete(h);
    else this.siteAllowlist.add(h);
    this.pushAudit({
      type: 'site-shield',
      isVault: false,
      host: h,
      detail: enabled ? 'Shields UP for site' : 'Shields DOWN (allowlisted)',
    });
    return this.getSnapshot();
  }

  isLocalDevHost(hostname) {
    if (!hostname) return true;
    const h = hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') return true;
    if (h.endsWith('.localhost') || h.endsWith('.local')) return true;
    if (/^192\.168\.\d+\.\d+$/.test(h)) return true;
    if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(h)) return true;
    return false;
  }

  setExtraBlockedDomains(set) {
    EXTRA_BLOCKED = set instanceof Set ? set : new Set();
  }

  // Per-tab network log for the developer workbench (last 300 requests per tab).
  _logNet(details, extra) {
    const id = details.webContentsId;
    if (!id) return;
    if (!this.netLog) this.netLog = new Map();
    let list = this.netLog.get(id);
    if (!list) { list = []; this.netLog.set(id, list); }
    list.push({
      url: String(details.url || '').slice(0, 500),
      method: details.method,
      type: details.resourceType,
      status: details.statusCode || 0,
      fromCache: Boolean(details.fromCache),
      ms: details.timestamp && this._netStart?.get(details.id) ? Math.round(details.timestamp - this._netStart.get(details.id)) : null,
      ts: Date.now(),
      requestHeaders: this._netHeaders?.get(details.id) || null,
      body: this._netBody?.get(details.id) || '',
      ...extra,
    });
    this._netHeaders?.delete(details.id);
    this._netBody?.delete(details.id);
    this._netStart?.delete(details.id);
    if (list.length > 300) list.splice(0, list.length - 300);
  }

  getNetLog(id) {
    return (this.netLog?.get(id) || []).slice(-300);
  }

  clearNetLog(id) {
    this.netLog?.delete(id);
  }

  isTrackerHost(hostname, fullUrl) {
    if (!hostname) return false;
    const h = hostname.toLowerCase();
    const matchedDomain = matchBlockedDomain(h);
    if (matchedDomain) return matchedDomain;
    if (fullUrl) {
      for (const pattern of BLOCKED_PATH_PATTERNS) {
        if (pattern.test(fullUrl)) return pattern.source;
      }
    }
    return null;
  }

  scrubUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      let changed = false;
      for (const key of Array.from(u.searchParams.keys())) {
        if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
          u.searchParams.delete(key);
          changed = true;
        }
      }
      return changed ? u.toString() : null;
    } catch {
      return null;
    }
  }

  deAmpUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      // Google AMP viewer: https://www.google.com/amp/s/example.com/path
      if (/^(www\.)?google\.[a-z.]+$/i.test(u.hostname) && u.pathname.startsWith('/amp/')) {
        const rest = u.pathname.replace(/^\/amp\/(s\/)?/, '');
        if (rest && rest.includes('.')) {
          const scheme = u.pathname.startsWith('/amp/s/') ? 'https://' : 'http://';
          return scheme + rest + (u.search || '');
        }
      }
      if (u.searchParams.has('amp')) {
        u.searchParams.delete('amp');
        return u.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  inspectRequestForTest(rawUrl, resourceType = 'script') {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { action: 'allow' };
    }

    if (this.siteAllowlist.has(parsed.hostname.toLowerCase())) {
      return { action: 'allow', reason: 'site-allowlisted' };
    }

    if (this.settings.deAmpEnabled && resourceType === 'mainFrame') {
      const canonical = this.deAmpUrl(rawUrl);
      if (canonical && canonical !== rawUrl) {
        return { action: 'redirect', redirectURL: canonical, reason: 'de-amp' };
      }
    }

    if (this.settings.adTrackerBlock) {
      const matched = this.isTrackerHost(parsed.hostname, rawUrl);
      if (matched) return { action: 'block', reason: matched };
    }

    if (
      this.settings.httpsOnly &&
      parsed.protocol === 'http:' &&
      resourceType === 'mainFrame' &&
      !this.isLocalDevHost(parsed.hostname)
    ) {
      parsed.protocol = 'https:';
      return { action: 'redirect', redirectURL: parsed.toString(), reason: 'https-upgrade' };
    }

    if (this.settings.queryScrubbing && (resourceType === 'mainFrame' || resourceType === 'subFrame')) {
      const scrubbed = this.scrubUrl(rawUrl);
      if (scrubbed) return { action: 'redirect', redirectURL: scrubbed, reason: 'query-scrub' };
    }

    return { action: 'allow' };
  }

  attachToSession(ses, { isVault = false, partitionName = 'persist:veynx' } = {}) {
    if (!ses || ses.__veynxSecured) return;
    ses.__veynxSecured = true;
    if (lockdown.isOn()) {
      this.vaultSessions.set(ses, { routed: false });
      if (this.torPort) void this.applyProxyToSession(ses).catch(() => this.onTorDisconnected());
    }

    ses.webRequest.onBeforeRequest((details, callback) => {
      try {
        const url = details.url || '';
        if (
          url.startsWith('chrome-extension://') ||
          url.startsWith('devtools://') ||
          url.startsWith('data:') ||
          url.startsWith('blob:') ||
          url.startsWith('about:')
        ) {
          return callback({});
        }

        if ((lockdown.isOn() || (isVault && (this.vaultProxyMode === 'tor' || this.vaultProxyMode === 'tor-chain'))) && !this.vaultSessions.get(ses)?.routed && /^(https?|wss?|ftp):/i.test(url)) {
          return callback({ cancel: true });
        }
        if (!/^(?:https?|wss?):\/\//i.test(url)) return callback({});

        const hostLower = fastExtractHost(url);
        if (!hostLower) return callback({});

        // Dangerous-site list and HTTPS handling run first and ignore per-site shield settings.
        safety.registerProtocol(ses);
        const guarded = safety.guardRequest(details);
        if (guarded) {
          if (guarded.redirectURL) this.stats.httpsUpgrades += 1;
          if (guarded.cancel) {
            this.pushAudit({ type: 'blocked', isVault, partition: partitionName, webContentsId: details.webContentsId || null, host: hostLower, detail: 'Blocked unsafe request', url: url.slice(0, 140) });
          }
          return callback(guarded);
        }
        // Maximum security mode: no web fonts from other sites.
        if (lockdown.isOn() && details.resourceType === 'font' && this._isThirdParty(details)) return callback({ cancel: true });
        // Private Network Access (PNA): block public websites from probing localhost / LAN / cloud metadata.
        if (this._isPrivateNetworkAccessBlocked(details)) {
          this.pushAudit({
            type: 'pna-block',
            isVault,
            partition: partitionName,
            webContentsId: details.webContentsId || null,
            host: hostLower,
            detail: 'Blocked public-to-private network request',
            url: url.slice(0, 140),
          });
          return callback({ cancel: true });
        }
        if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/])/i.test(url) && details.requestHeaders === undefined && !isVault && details.uploadData && !lockdown.isOn()) {
          const body = details.uploadData.map((u) => (u.bytes ? u.bytes.toString('utf8') : '')).join('');
          if (body) { this._netBody = this._netBody || new Map(); this._netBody.set(details.id, body.slice(0, 64 * 1024)); if (this._netBody.size > 300) this._netBody.delete(this._netBody.keys().next().value); }
        }

        if (!isVault && this.siteAllowlist.size > 0) {
          if (this.siteAllowlist.has(hostLower)) return callback({});
          if (details.referrer) {
            const refHost = fastExtractHost(details.referrer);
            if (refHost && this.siteAllowlist.has(refHost)) return callback({});
          }
        }

        const rType = details.resourceType;

        if (this.settings.deAmpEnabled && rType === 'mainFrame' && (url.includes('/amp/') || url.includes('amp='))) {
          const canonical = this.deAmpUrl(url);
          if (canonical && canonical !== url) {
            this.stats.deAmpRedirects += 1;
            this.pushAudit({
              type: 'de-amp',
              isVault,
              partition: partitionName,
              webContentsId: details.webContentsId || null,
              host: hostLower,
              detail: 'Bypassed AMP redirect to canonical URL',
              url: canonical.slice(0, 140),
            });
            return callback({ redirectURL: canonical });
          }
        }

        if (this.settings.adTrackerBlock && rType !== 'mainFrame') {
          const matched = this.isTrackerHost(hostLower, url);
          if (matched) {
            this.stats.trackersBlocked += 1;
            const wcId = details.webContentsId;
            if (wcId) {
              this.tabBlockedCounts.set(wcId, (this.tabBlockedCounts.get(wcId) || 0) + 1);
            }
            this.pushAudit({
              type: 'blocked',
              isVault,
              partition: partitionName,
              webContentsId: wcId || null,
              host: hostLower,
              detail: `Blocked tracker (${matched})`,
              url: url.slice(0, 140),
            });
            return callback({ cancel: true });
          }
        }

        if (
          false && // handled by safety.guardRequest above (with a warning page when HTTPS fails)
          url.startsWith('http://')
        ) {
          const upgraded = 'https://' + url.slice(7);
          this.stats.httpsUpgrades += 1;
          this.pushAudit({
            type: 'https-upgrade',
            isVault,
            partition: partitionName,
            webContentsId: details.webContentsId || null,
            host: hostLower,
            detail: 'Auto-upgraded HTTP to HTTPS',
            url: upgraded.slice(0, 140),
          });
          return callback({ redirectURL: upgraded });
        }

        if (
          this.settings.queryScrubbing &&
          (rType === 'mainFrame' || rType === 'subFrame') &&
          url.includes('?') &&
          TRACKING_SUBSTRING_HINTS.some((hint) => url.includes(hint))
        ) {
          const scrubbed = this.scrubUrl(url);
          if (scrubbed && scrubbed !== url) {
            this.stats.paramsScrubbed += 1;
            this.pushAudit({
              type: 'scrubbed',
              isVault,
              partition: partitionName,
              webContentsId: details.webContentsId || null,
              host: hostLower,
              detail: 'Stripped tracking query parameters',
              url: scrubbed.slice(0, 140),
            });
            return callback({ redirectURL: scrubbed });
          }
        }
      } catch {}
      callback({});
    });

    if (!isVault) {
      this._netStart = this._netStart || new Map();
      ses.webRequest.onSendHeaders((d) => {
        if (!d.webContentsId) return;
        this._netStart.set(d.id, d.timestamp);
        if (this._netStart.size > 5000) this._netStart.clear();
        if (!isVault && !lockdown.isOn() && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/])/i.test(d.url)) {
          this._netHeaders = this._netHeaders || new Map();
          this._netHeaders.set(d.id, Object.fromEntries(Object.entries(d.requestHeaders || {}).filter(([name]) => /^(accept|content-type)$/i.test(name))));
          if (this._netHeaders.size > 600) this._netHeaders.delete(this._netHeaders.keys().next().value);
        }
      });
      ses.webRequest.onCompleted((d) => this._logNet(d, {}));
      ses.webRequest.onErrorOccurred((d) => this._logNet(d, { error: d.error }));
    }

    // Third parties can't set cookies: always in Maximum security mode, and in
    // normal mode when the Security Center option is on (the default).
    {
      ses.webRequest.onHeadersReceived((details, callback) => {
        try {
          const isExtReq = String(details.initiator || details.referrer || '').startsWith('chrome-extension://');
          if (!isExtReq && (lockdown.isOn() || securityCenter.get('thirdPartyCookies')) && details.resourceType !== 'mainFrame' && this._isThirdParty(details)) {
            const responseHeaders = {};
            for (const [k, v] of Object.entries(details.responseHeaders || {})) if (k.toLowerCase() !== 'set-cookie') responseHeaders[k] = v;
            return callback({ responseHeaders });
          }
        } catch {}
        return callback({});
      });
    }

    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      try {
        const rType = details.resourceType;
        const isExtReq = String(details.initiator || details.referrer || '').startsWith('chrome-extension://');
        if (lockdown.isOn() && !isExtReq && rType !== 'mainFrame' && this._isThirdParty(details)) {
          const h = { ...(details.requestHeaders || {}) };
          for (const k of Object.keys(h)) {
            const l = k.toLowerCase();
            if (l === 'cookie' || l === 'x-client-data') delete h[k];
            if (l === 'referer') { try { h[k] = `${new URL(h[k]).origin}/`; } catch { delete h[k]; } }
          }
          h.DNT = '1';
          h['Sec-GPC'] = '1';
          return callback({ requestHeaders: h });
        }
        const headers = { ...(details.requestHeaders || {}) };
        if (securityCenter.get('trackingSignals')) {
          headers['DNT'] = '1';
          headers['Sec-GPC'] = '1';
        }
        delete headers['X-Client-Data'];
        delete headers['x-client-data'];
        const thirdParty = !isExtReq && rType !== 'mainFrame' && this._isThirdParty(details);
        if (thirdParty && securityCenter.get('thirdPartyCookies')) {
          for (const k of Object.keys(headers)) if (k.toLowerCase() === 'cookie') delete headers[k];
        }
        if (!isVault && securityCenter.get('crossSiteReferrer')) {
          const ref = headers['Referer'] || headers['referer'];
          try {
            if (ref && lockdown.siteOf(new URL(ref).hostname) !== lockdown.siteOf(new URL(details.url).hostname)) {
              delete headers['Referer'];
              delete headers['referer'];
            }
          } catch {}
        }

        if (isVault) {
          const ref = headers['Referer'] || headers['referer'];
          if (ref) {
            try {
              const refOrigin = new URL(ref).origin;
              const targetOrigin = new URL(details.url).origin;
              if (refOrigin !== targetOrigin) {
                delete headers['Referer'];
                delete headers['referer'];
              } else {
                headers['Referer'] = refOrigin + '/';
              }
            } catch {
              delete headers['Referer'];
              delete headers['referer'];
            }
          }
        }
        return callback({ requestHeaders: headers });
      } catch {
        return callback({ requestHeaders: details.requestHeaders });
      }
    });

    // Site permissions: ask-first for camera/mic/location/notifications/clipboard,
    // deny everything else, deny all in vault tabs (see permissions.js).
    ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
      if (this.permissionManager) {
        return this.permissionManager.request(webContents, permission, callback, details, isVault);
      }
      callback(false);
    });

    ses.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
      if (this.permissionManager) {
        return this.permissionManager.check(webContents, permission, requestingOrigin, details, isVault);
      }
      return false;
    });

    // USB / HID / serial / Bluetooth devices are never exposed to web pages.
    ses.setDevicePermissionHandler(() => false);
    ses.on('select-hid-device', (e, _d, cb) => { e.preventDefault(); cb(''); });
    ses.on('select-serial-port', (e, _l, _w, cb) => { e.preventDefault(); cb(''); });
    ses.on('select-usb-device', (e, _d, cb) => { e.preventDefault(); cb(); });
  }

  // Is this request going to a different site than its initiator/page?
  _isThirdParty(details) {
    try {
      const init = details.initiator || details.referrer;
      if (init === 'null') return true;
      let sourceUrl = init;
      if (!sourceUrl || !/^https?:/i.test(sourceUrl)) {
        const wc = details.webContentsId ? webContents.fromId(details.webContentsId) : null;
        sourceUrl = wc && !wc.isDestroyed() ? wc.getURL() : '';
      }
      if (!sourceUrl || !/^https?:/i.test(sourceUrl)) return false;
      return lockdown.siteOf(new URL(sourceUrl).hostname) !== lockdown.siteOf(new URL(details.url).hostname);
    } catch {
      return false;
    }
  }

  _isPrivateNetworkAccessBlocked(details) {
    try {
      if (!securityCenter.get('privateNetworkBlock')) return false;
      if (details.resourceType === 'mainFrame') return false;
      const targetHost = fastExtractHost(details.url || '');
      if (!targetHost || !isPrivateHost(targetHost)) return false;
      const init = details.initiator || details.referrer;
      if (init === 'null') return true;
      let sourceUrl = init;
      if (!sourceUrl || !/^https?:/i.test(sourceUrl)) {
        const wc = details.webContentsId ? webContents.fromId(details.webContentsId) : null;
        sourceUrl = wc && !wc.isDestroyed() ? wc.getURL() : '';
      }
      if (!sourceUrl || !/^https?:/i.test(sourceUrl)) return false;
      const sourceHost = new URL(sourceUrl).hostname;
      return !isPrivateHost(sourceHost);
    } catch {
      return false;
    }
  }

  async applyProxyToSession(ses) {
    const entry = this.vaultSessions.get(ses);
    const mode = this.vaultProxyMode;
    const port = mode === 'tor-chain' ? this.chainPort : this.torPort;
    entry.routed = false;
    if (mode === 'tor' || mode === 'tor-chain') {
      if (!port) return;
      await ses.setProxy(proxyConfig(port));
    } else if (mode === 'custom' && this.vaultProxyRules) {
      await ses.setProxy({ mode: 'fixed_servers', proxyRules: this.vaultProxyRules });
    } else {
      await ses.setProxy({ mode: 'direct' });
    }
    await ses.closeAllConnections();
    const expectedPort = mode === 'tor-chain' ? this.chainPort : this.torPort;
    if ((mode === 'tor' || mode === 'tor-chain') && this.vaultProxyMode === mode && expectedPort === port) entry.routed = true;
  }

  onTorDisconnected() {
    if (this.vaultProxyMode !== 'tor' && this.vaultProxyMode !== 'tor-chain') return;
    this.torPort = null;
    this.chainPort = null;
    void this.torChain?.stop().catch(() => {});
    this.torStatus = 'error';
    for (const [ses, entry] of this.vaultSessions) {
      entry.routed = false;
      void ses.closeAllConnections().catch(() => {});
    }
    this.pushAudit({ type: 'vault-proxy', isVault: true, host: 'VAULT-NET', detail: 'Tor disconnected' });
  }

  async setVaultProxy({ mode = 'direct', rules = '' }) {
    if (lockdown.isOn() && mode !== 'tor' && mode !== 'tor-chain') return this.getSnapshot();
    if (!['direct', 'tor', 'tor-chain', 'custom'].includes(mode) || this.torStatus === 'connecting') return this.getSnapshot();
    if (mode === 'tor' && this.torStatus === 'connected' && this.vaultProxyMode === 'tor') return this.getSnapshot();
    this.vaultProxyMode = mode;
    this.vaultProxyRules = String(rules || '').trim();
    const needsTor = mode === 'tor' || mode === 'tor-chain';
    this.torStatus = needsTor ? 'connecting' : 'off';
    try {
      if (needsTor) {
        let upstream = null;
        if (mode === 'tor-chain') upstream = parseUpstreamProxy(this.vaultProxyRules);
        for (const [ses, entry] of this.vaultSessions) {
          entry.routed = false;
          await ses.closeAllConnections();
        }
        this.torPort = await this.vaultTor.ensure();
        if (!this.torPort) throw new Error('tor-disconnected');
        if (mode === 'tor-chain') {
          this.chainPort = await this.torChain.start({ torPort: this.torPort, upstream });
        } else {
          this.chainPort = null;
          await this.torChain.stop();
        }
      }
      await Promise.all([...this.vaultSessions.keys()].map((ses) => this.applyProxyToSession(ses)));
      if (needsTor) {
        if (!this.torPort || (mode === 'tor-chain' && !this.chainPort)) throw new Error('tor-disconnected');
        this.torStatus = 'connected';
      } else {
        this.torPort = null;
        this.chainPort = null;
        await this.torChain.stop();
        this.vaultTor?.disconnect();
      }
    } catch (error) {
      if (needsTor) {
        if (process.env.TAU_USER_DATA_DIR) console.warn('[Tau Tor]', error.message);
        this.onTorDisconnected();
        return { ...this.getSnapshot(), error: error.message };
      }
    }
    this.pushAudit({ type: 'vault-proxy', isVault: true, host: 'VAULT-NET', detail: `Vault proxy mode: ${mode} (${this.torStatus})` });
    return this.getSnapshot();
  }

  createVaultSession(partitionName) {
    const ses = session.fromPartition(partitionName, { cache: false });
    this.attachToSession(ses, { isVault: true, partitionName });
    if (!this.vaultSessions.has(ses)) {
      this.vaultSessions.set(ses, { routed: false });
      if (this.vaultProxyMode !== 'direct') void this.applyProxyToSession(ses).catch(() => {
        if (this.vaultProxyMode === 'tor') this.onTorDisconnected();
      });
    }
    return ses;
  }

  async shredVaultPartition(partitionName) {
    if (!partitionName || !partitionName.startsWith('vault-')) {
      return { shredded: false, reason: 'Invalid vault partition' };
    }
    const ses = session.fromPartition(partitionName, { cache: false });
    try { await ses.clearStorageData(); } catch {}
    try { await ses.clearCache(); } catch {}
    try { await ses.clearAuthCache(); } catch {}
    try { await ses.clearHostResolverCache(); } catch {}
    this.stats.vaultSessionsShredded += 1;
    this.pushAudit({
      type: 'vault-shred',
      isVault: true,
      partition: partitionName,
      host: 'RAM-VAULT',
      detail: `Shredded RAM partition ${partitionName}`,
      url: '',
    });
    return { shredded: true, partition: partitionName };
  }

  getTabBlockedCount(wcId) {
    return this.tabBlockedCounts.get(wcId) || 0;
  }

  async setWebContentsAutoDark(wc, enabled) {
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'WebContents destroyed' };
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
      await wc.debugger.sendCommand('Emulation.setAutoDarkModeOverride', { enabled: Boolean(enabled) });
      return { ok: true, enabled: Boolean(enabled) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async setWebContentsScriptDisabled(wc, disabled) {
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'WebContents destroyed' };
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
      await wc.debugger.sendCommand('Emulation.setScriptExecutionDisabled', { value: Boolean(disabled) });
      this.pushAudit({
        type: 'script-blocker',
        isVault: false,
        webContentsId: wc.id,
        host: 'TAB',
        detail: disabled ? 'JavaScript Blocked (NoScript)' : 'JavaScript Restored',
      });
      return { ok: true, disabled: Boolean(disabled) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async injectCookieBannerHider(wc) {
    if (!this.settings.cookieBannerBlock || !wc || wc.isDestroyed()) return;
    try {
      await wc.insertCSS(COOKIE_BANNER_CSS);
    } catch {}
  }

  runSafetyCheck({ extensionsCount = 0, extensionWarnings = 0 } = {}) {
    const checks = [
      { id: 'adTrackerBlock', label: 'Aegis Ad & Tracker Firewall', ok: Boolean(this.settings.adTrackerBlock), weight: 20 },
      { id: 'httpsOnly', label: 'HTTPS-Only Auto Upgrade', ok: Boolean(this.settings.httpsOnly), weight: 20 },
      { id: 'queryScrubbing', label: 'Tracking Parameter Scrubber', ok: Boolean(this.settings.queryScrubbing), weight: 15 },
      { id: 'deAmpEnabled', label: 'HyperLink De-AMP Redirect', ok: Boolean(this.settings.deAmpEnabled), weight: 10 },
      { id: 'webrtcLeakProtection', label: 'WebRTC IP Leak Prevention', ok: Boolean(this.settings.webrtcLeakProtection), weight: 15 },
      { id: 'contentProtectionOnVault', label: 'Aegis Vault OS Capture Lock', ok: Boolean(this.settings.contentProtectionOnVault), weight: 10 },
      {
        id: 'extensionsAudit',
        label: `Extensions Audit (${extensionsCount} loaded, ${extensionWarnings} warnings)`,
        ok: extensionWarnings === 0,
        weight: 10,
      },
    ];
    const score = checks.reduce((acc, c) => acc + (c.ok ? c.weight : 0), 0);
    const grade = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 65 ? 'B' : 'C';
    const fixableCount = checks.filter((c) => !c.ok && c.id !== 'extensionsAudit').length;
    return { score, grade, checks, fixableCount };
  }

  fixSafetyIssues() {
    return this.updateSettings({
      adTrackerBlock: true,
      httpsOnly: true,
      queryScrubbing: true,
      deAmpEnabled: true,
      cookieBannerBlock: true,
      webrtcLeakProtection: true,
      contentProtectionOnVault: true,
    });
  }
}

module.exports = { SecurityEngine, BLOCKED_DOMAIN_SUFFIXES, TRACKING_QUERY_PARAMS };
