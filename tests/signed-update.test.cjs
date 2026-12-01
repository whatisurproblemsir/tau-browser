const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { verifyUpdateManifest, authorizeUpdate } = require('../src/main/signed-update');

test('signed updates reject tamper, expiry, rollback and mismatched artifacts', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const now = Date.parse('2026-12-01T10:00:00Z');
  const file = { url: 'Tau-Setup-1.9.9.exe', sha512: Buffer.alloc(64, 1).toString('base64'), size: 500 };
  const payload = { schema: 1, channel: 'latest', version: '1.9.9', expires: '2026-12-08T10:00:00.000Z', file };
  const encode = (value) => {
    const bytes = Buffer.from(JSON.stringify(value));
    return { payload: bytes.toString('base64'), signature: sign(null, bytes, privateKey).toString('base64') };
  };
  const options = { publicKey, now, channel: 'latest', installedVersion: '1.9.8' };
  const envelope = encode(payload);
  const verified = verifyUpdateManifest(envelope, options);
  assert.equal(verified.version, '1.9.9');
  assert.deepEqual(authorizeUpdate(verified, { version: verified.version, files: [file] }), file);
  assert.throws(() => verifyUpdateManifest({ ...envelope, payload: encode({ ...payload, version: '2.0.0' }).payload }, options));
  assert.throws(() => verifyUpdateManifest(envelope, { ...options, now: Date.parse(payload.expires) }));
  assert.throws(() => verifyUpdateManifest(envelope, { ...options, installedVersion: '2.0.0' }));
  assert.throws(() => verifyUpdateManifest(envelope, { ...options, channel: 'beta' }));
  assert.throws(() => authorizeUpdate(verified, { version: verified.version, files: [{ ...file, url: 'https://elsewhere.example/install.exe' }] }));
  assert.throws(() => authorizeUpdate(verified, { version: verified.version, files: [{ ...file, size: 501 }] }));
});
