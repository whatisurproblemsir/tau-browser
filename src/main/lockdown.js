// "최고 보안 모드" (Maximum security mode).
// The flag is read before Electron is ready because several protections are
// Chromium command-line switches; turning the mode on or off restarts Tau.
// It trades speed and site compatibility for a much smaller attack surface.
const fs = require('fs');
const path = require('path');

let enabled = false;

function flagPath(app) {
  return path.join(app.getPath('userData'), 'tau-lockdown.json');
}

// A flag file that exists but can't be parsed counts as ON (fail closed).
function readFlag(app) {
  const p = flagPath(app);
  if (!fs.existsSync(p)) return false;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')).enabled !== false;
  } catch {
    return true;
  }
}

function writeFlag(app, on) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(flagPath(app), JSON.stringify({ enabled: Boolean(on), changedAt: new Date().toISOString() }));
}

// Call once, before app 'ready'.
function init(app) {
  enabled = readFlag(app);
  if (!enabled) return false;
  const sw = (k, v) => (v === undefined ? app.commandLine.appendSwitch(k) : app.commandLine.appendSwitch(k, v));
  sw('js-flags', '--jitless'); // no JIT compiler, no WebAssembly: removes the largest class of browser exploits
  sw('proxy-server', 'socks5://127.0.0.1:1');
  sw('proxy-bypass-list', '<-loopback>');
  sw('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
  sw('disable-quic');
  sw('disable-background-networking');
  sw('disable-webgl');
  sw('disable-3d-apis');
  const disabledFeatures = app.commandLine.getSwitchValue('disable-features');
  sw('disable-features', [disabledFeatures, 'BackForwardCache,WebGPU,WebGPUService,WebUSB,WebBluetooth,Serial,WebHID,WebNFC,FedCm'].filter(Boolean).join(','));
  sw('disable-remote-fonts');
  sw('disable-speech-api');
  sw('site-per-process'); // every site in its own process
  sw('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
  return true;
}

const isOn = () => enabled;

// Features that send data off the computer or widen the attack surface.
const { registrableDomain } = require('./psl');

// The IPC wrapper in main.js answers these channels with the value here.
const MSG = '최고 보안 모드에서는 사용할 수 없습니다.';
const off = () => ({ ok: false, lockdown: true, error: MSG });
const BLOCKED_IPC = {
  'ai:ask': off,
  'dev:http-request': off,
  'dev:security-headers-audit': off,
  'safety:check-leaks': off,
  'safety:refresh': off,
  'blocklist:refresh': off,
  'site:info': off,
  'browser:record-closed-tab': off,
  'browser:sync-closed-tabs': off,
  'downloads:again': off,
  'inspect:cookies': () => [],
  'inspect:cookie-set': off,
  'inspect:cookie-remove': () => false,
  'ai:translate-page': off,
  'ai:lens-capture': off,
  'net:search-suggest': () => ({ ok: true, suggestions: [] }),
  'net:preconnect': off,
  'weather:get-forecast': off,
  'weather:search-city': () => ({ ok: false, lockdown: true, results: [] }),
  'keychain:get-site-autofill': () => ({ ok: true, lockdown: true, credentials: [], cards: [], addresses: [], identities: [] }),
  'keychain:export-csv-dialog': off,
  'ext:install-webstore': off,
  'ext:load-unpacked': off,
  'ext:import-chrome': off,
  'wc:emulate-device': off,
};

function siteOf(host) {
  return registrableDomain(host);
}

module.exports = { init, isOn, readFlag, writeFlag, BLOCKED_IPC, siteOf, MSG };
