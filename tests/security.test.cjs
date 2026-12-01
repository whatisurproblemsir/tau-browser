const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const lockdown = require('../src/main/lockdown');
const safety = require('../src/main/safety');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');
const data = require('../src/main/data-tools');
const psl = require('../src/main/psl');
const userscripts = require('../src/main/userscripts');
const { verifyCrx3AndExtractZip, safeExtractZip } = require('../src/main/extension-manager');
const { parseUpstreamProxy } = require('../src/main/tor-chain');
const { detectMasquerade } = require('../src/main/download-scan');

test('standard mode allows loopback development and upgrades public HTTP', () => {
  assert.equal(safety.guardRequest({ url: 'http://127.0.0.1:5173', resourceType: 'mainFrame' }), null);
  assert.equal(safety.guardRequest({ url: 'http://example.test/', resourceType: 'mainFrame' }).redirectURL, 'https://example.test/');
});

test('maximum security blocks plaintext including loopback, frames and WebSockets', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-lock-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const switches = new Map([['disable-features', 'AutofillServerCommunication']]);
  const app = { getPath: () => dir, commandLine: { appendSwitch: (key, value) => switches.set(key, value), getSwitchValue: key => switches.get(key) } };
  lockdown.writeFlag(app, true);
  assert.equal(lockdown.init(app), true);
  assert(switches.get('disable-features').includes('AutofillServerCommunication'));
  assert(switches.get('disable-features').includes('WebGPU'));
  assert.equal(switches.get('js-flags'), '--jitless');
  for (const [url, resourceType] of [
    ['http://127.0.0.1:5173', 'mainFrame'],
    ['http://192.168.1.7/', 'subFrame'],
    ['ws://example.test/socket', 'webSocket'],
  ]) assert.deepEqual(safety.guardRequest({ url, resourceType }), { cancel: true }, url);
  assert.equal(safety.guardRequest({ url: 'https://example.test/', resourceType: 'mainFrame' }), null);
});

test('backup round-trips and rejects a wrong passphrase and modified ciphertext', () => {
  const original = { bookmarks: [{ url: 'https://example.test/' }] };
  const file = data.seal(original, 'fixture-passphrase');
  assert.deepEqual(data.open(file, 'fixture-passphrase'), original);
  assert.throws(() => data.open(file, 'incorrect-password'), /wrong-password/);
  file[file.length - 1] ^= 1;
  assert.throws(() => data.open(file, 'fixture-passphrase'), /wrong-password/);
});


const { SecurityEngine } = require('../src/main/security-engine');

function capturePrivacyHooks() {
  const hooks = {};
  const noop = () => {};
  new SecurityEngine().attachToSession({
    protocol: { handle: noop },
    webRequest: {
      onBeforeRequest: (fn) => { hooks.request = fn; },
      onBeforeSendHeaders: (fn) => { hooks.headers = fn; },
      onSendHeaders: noop, onCompleted: noop, onErrorOccurred: noop, onHeadersReceived: noop,
    },
    setPermissionRequestHandler: noop, setPermissionCheckHandler: noop,
    setDevicePermissionHandler: noop, on: noop,
  });
  return hooks;
}

test('network hooks apply tracker blocking to secure WebSockets', () => {
  const { request } = capturePrivacyHooks();
  request({ url: 'wss://doubleclick.net/socket', resourceType: 'webSocket' },
    (result) => assert.equal(result.cancel, true));
  request({ url: 'wss://example.test/socket', resourceType: 'webSocket' },
    (result) => assert.deepEqual(result, {}));
});

test('passive resource requests carry privacy signals and omit client variations', () => {
  const { headers } = capturePrivacyHooks();
  for (const resourceType of ['image', 'font', 'stylesheet', 'media']) {
    headers({ resourceType, url: 'https://example.test/resource', requestHeaders: { 'x-client-data': 'fixture', Accept: '*/*' } },
      (result) => assert.deepEqual(result.requestHeaders, { Accept: '*/*', DNT: '1', 'Sec-GPC': '1' }));
  }
});


test('maximum security requires verified Tor for ordinary sessions and refuses direct mode', async (t) => {
  t.mock.method(lockdown, 'isOn', () => true);
  const engine = new SecurityEngine();
  const hooks = {};
  const configs = [];
  const noop = () => {};
  const ses = {
    protocol: { handle: noop },
    webRequest: {
      onBeforeRequest: fn => { hooks.request = fn; },
      onBeforeSendHeaders: noop, onSendHeaders: noop, onCompleted: noop,
      onErrorOccurred: noop, onHeadersReceived: noop,
    },
    setPermissionRequestHandler: noop, setPermissionCheckHandler: noop,
    setDevicePermissionHandler: noop, on: noop,
    setProxy: async config => { configs.push(config); },
    closeAllConnections: async () => {},
  };
  const request = () => {
    let result;
    hooks.request({ url: 'https://example.test/', resourceType: 'mainFrame' }, value => { result = value; });
    return result;
  };
  engine.attachToSession(ses);
  assert.deepEqual(request(), { cancel: true });
  engine.vaultTor = { ensure: async () => 9150 };
  await engine.setVaultProxy({ mode: 'tor' });
  assert.equal(configs.at(-1).proxyRules, 'socks5://127.0.0.1:9150');
  assert.deepEqual(request(), {});
  await engine.setVaultProxy({ mode: 'direct' });
  assert.equal(engine.vaultProxyMode, 'tor');
  engine.onTorDisconnected();
  assert.deepEqual(request(), { cancel: true });
});

test('psl protects multi-tenant hosting and multi-level public suffixes from sibling credential matches', () => {
  assert.equal(psl.registrableDomain('app.github.io'), 'app.github.io');
  assert.equal(psl.registrableDomain('login.example.co.uk'), 'example.co.uk');
  assert.equal(psl.isCredentialHostMatch('login.example.co.uk', 'example.co.uk'), true);
  assert.equal(psl.isCredentialHostMatch('a.github.io', 'b.github.io'), false);
  assert.equal(psl.isCredentialHostMatch('github.io', 'a.github.io'), false);
  assert.equal(psl.isCredentialHostMatch('co.uk', 'sub.co.uk'), false);
  assert.equal(psl.isCredentialHostMatch('evil.com', 'bank.com'), false);
});

test('userscripts blocks SSRF to loopback, metadata and RFC1918 hosts even with @connect *', () => {
  const script = { meta: { connect: ['*'], match: ['*://*/*'] } };
  for (const h of ['localhost', '127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.1.5', '0x7f000001', '[::1]']) {
    assert.equal(userscripts.isPrivateHost(h), true, h);
    assert.equal(userscripts.hostAllowed(script, h), false, h);
  }
  assert.equal(userscripts.hostAllowed(script, 'api.github.com'), true);
});

test('CRX3 signature verification rejects tampered archives, wrong IDs and Zip-Slip traversal', (t) => {
  function encodeVarint(n) {
    const out = [];
    let v = n;
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
    out.push(v);
    return Buffer.from(out);
  }
  function fieldBytes(fieldNo, buf) {
    return Buffer.concat([encodeVarint((fieldNo << 3) | 2), encodeVarint(buf.length), buf]);
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ format: 'der', type: 'spki' });
  const crxId = crypto.createHash('sha256').update(spki).digest().subarray(0, 16);
  let expectedExtId = '';
  for (const b of crxId) expectedExtId += String.fromCharCode(97 + (b >> 4), 97 + (b & 0x0f));

  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from('{"name":"Test","version":"1.0","manifest_version":3}'));
  const zipBuf = zip.toBuffer();

  const signedData = fieldBytes(1, crxId);
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(signedData.length, 0);
  const payload = Buffer.concat([Buffer.from('CRX3 SignedData\x00', 'ascii'), lenBuf, signedData, zipBuf]);
  const sig = crypto.sign('sha256', payload, privateKey);
  const proof = Buffer.concat([fieldBytes(1, spki), fieldBytes(2, sig)]);
  const header = Buffer.concat([fieldBytes(2, proof), fieldBytes(10000, signedData)]);
  const hdrLen = Buffer.alloc(4);
  hdrLen.writeUInt32LE(header.length, 0);
  const crx = Buffer.concat([Buffer.from('Cr24\x03\x00\x00\x00'), hdrLen, header, zipBuf]);

  assert.equal(Buffer.compare(verifyCrx3AndExtractZip(crx, expectedExtId), zipBuf), 0);
  assert.throws(() => verifyCrx3AndExtractZip(crx, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), /ID mismatch/);
  assert.throws(() => verifyCrx3AndExtractZip(zipBuf, expectedExtId), /missing Cr24/);

  const badCrx = Buffer.from(crx);
  badCrx[badCrx.length - 5] ^= 1;
  assert.throws(() => verifyCrx3AndExtractZip(badCrx, expectedExtId), /signature verification failed/);

  const slipZip = new AdmZip();
  slipZip.addFile('evil.dll', Buffer.from('pwnd'));
  slipZip.getEntries()[0].entryName = '../evil.dll';
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-zip-'));
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));
  assert.throws(() => safeExtractZip(slipZip.toBuffer(), outDir), /Zip-Slip/);
});

test('SecurityEngine._isThirdParty uses request initiator before tab URL and treats opaque initiator as third-party', () => {
  const engine = new SecurityEngine();
  assert.equal(engine._isThirdParty({ url: 'https://tracker.net/p.js', initiator: 'https://site.com' }), true);
  assert.equal(engine._isThirdParty({ url: 'https://site.com/api', initiator: 'https://app.site.com' }), false);
  assert.equal(engine._isThirdParty({ url: 'https://site.com/api', initiator: 'null' }), true);
});

test('tor-chain parseUpstreamProxy allows public proxies and blocks private/loopback exit targets', () => {
  const s = parseUpstreamProxy('socks5://alice:secret@proxy.example.net:1080');
  assert.equal(s.protocol, 'socks5');
  assert.equal(s.host, 'proxy.example.net');
  assert.equal(s.port, 1080);
  assert.equal(s.username, 'alice');
  assert.equal(s.password, 'secret');
  const h = parseUpstreamProxy('http://exit.example.org:8080');
  assert.equal(h.protocol, 'http');
  assert.equal(h.port, 8080);
  for (const bad of ['', 'socks5://127.0.0.1:1080', 'http://localhost:8080', 'socks5://192.168.1.1:1080', 'ftp://proxy.example.net:21']) {
    assert.throws(() => parseUpstreamProxy(bad));
  }
});

test('PNA blocks public websites from probing localhost and private LAN while allowing local dev', () => {
  const engine = new SecurityEngine();
  assert.equal(engine._isPrivateNetworkAccessBlocked({ url: 'http://127.0.0.1:3000/api', resourceType: 'xhr', initiator: 'https://evil.example' }), true);
  assert.equal(engine._isPrivateNetworkAccessBlocked({ url: 'ws://192.168.1.1/ws', resourceType: 'webSocket', initiator: 'https://evil.example' }), true);
  assert.equal(engine._isPrivateNetworkAccessBlocked({ url: 'http://169.254.169.254/latest', resourceType: 'xhr', initiator: 'null' }), true);
  assert.equal(engine._isPrivateNetworkAccessBlocked({ url: 'http://127.0.0.1:3000/api', resourceType: 'xhr', initiator: 'http://localhost:5173' }), false);
  assert.equal(engine._isPrivateNetworkAccessBlocked({ url: 'http://127.0.0.1:3000/', resourceType: 'mainFrame', initiator: 'https://evil.example' }), false);
});

test('download-scan detectMasquerade catches executable and script payloads disguised as docs or images', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-masq-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fakePdf = path.join(dir, 'invoice.pdf');
  fs.writeFileSync(fakePdf, Buffer.from('MZ\x90\x00\x03\x00'));
  assert.match(detectMasquerade(fakePdf) || '', /PE\/MZ/);

  const fakePng = path.join(dir, 'photo.png');
  fs.writeFileSync(fakePng, Buffer.from('<svg onload=alert(1)>'));
  assert.match(detectMasquerade(fakePng) || '', /SVG/);

  const realPdf = path.join(dir, 'real.pdf');
  fs.writeFileSync(realPdf, Buffer.from('%PDF-1.7\n'));
  assert.equal(detectMasquerade(realPdf), null);
});

test('external-protocol allows safe app protocols and blocks dangerous OS/script schemes', () => {
  const { classifyExternalProtocol } = require('../src/main/external-protocol');
  const rbx = classifyExternalProtocol('roblox-player:1+launchmode:play+gameinfo:abc');
  assert.equal(rbx.allowed, true);
  assert.equal(rbx.scheme, 'roblox-player');
  assert.equal(rbx.appName, 'Roblox Player');

  const steam = classifyExternalProtocol('steam://rungameid/730');
  assert.equal(steam.allowed, true);
  assert.equal(steam.appName, 'Steam');

  const custom = classifyExternalProtocol('my-custom-app://open?id=1');
  assert.equal(custom.allowed, true);
  assert.equal(custom.appName, 'My Custom App');

  for (const bad of [
    'javascript:alert(1)',
    'file:///C:/Windows/win.ini',
    'ms-msdt:/id PCWDiagnostic',
    'search-ms:query=test',
    'powershell:calc',
    'cmd:/c calc',
    'data:text/html,<h1>x</h1>',
    'tau://settings',
    'http://example.com',
  ]) {
    assert.equal(classifyExternalProtocol(bad).allowed, false, `Expected blocked: ${bad}`);
  }
});


