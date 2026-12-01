// AES-256-GCM encryption for everything sensitive Tau keeps on disk
// (passwords and other keychain items, the user's own AI key, site permissions).
//
// A random 256-bit data key is wrapped by Electron safeStorage, backed by
// Windows DPAPI or the macOS Keychain. Every value gets its own
// random 96-bit IV and a 128-bit auth tag, so tampering is detected on read.
// If OS encryption is unavailable, Tau refuses to store secrets instead of
// falling back to plaintext.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const PREFIX = 'aes256gcm:v1:';
const AAD = Buffer.from('tau-secure-store-v1');

let dataKey = null;

function keyPath() {
  return path.join(app.getPath('userData'), 'tau-master.key');
}

function osEncryptionAvailable() {
  try {
    return Boolean(safeStorage && safeStorage.isEncryptionAvailable());
  } catch {
    return false;
  }
}

function getDataKey() {
  if (dataKey) return dataKey;
  if (!osEncryptionAvailable()) {
    throw new Error('OS encryption is unavailable; refusing to store secrets.');
  }
  const p = keyPath();
  if (fs.existsSync(p)) {
    const wrapped = fs.readFileSync(p);
    const key = Buffer.from(safeStorage.decryptString(wrapped), 'base64');
    if (key.length !== 32) throw new Error('Corrupted Tau master key.');
    dataKey = key;
    return dataKey;
  }
  const key = crypto.randomBytes(32);
  writeAtomic(p, safeStorage.encryptString(key.toString('base64')));
  dataKey = key;
  return dataKey;
}

function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function encrypt(plain) {
  const key = getDataKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(AAD);
  const ct = Buffer.concat([cipher.update(Buffer.from(String(plain), 'utf8')), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ct]).toString('base64');
}

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

function decrypt(value) {
  if (!isEncrypted(value)) throw new Error('Not an encrypted value.');
  const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', getDataKey(), iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

// Whole-file helpers: the JSON document itself is encrypted, not just its secret fields.
function writeJson(file, obj) {
  writeAtomic(file, encrypt(JSON.stringify(obj)));
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const text = fs.readFileSync(file, 'utf8');
    return JSON.parse(decrypt(text));
  } catch (err) {
    console.warn('[Tau SecureStore] could not read', path.basename(file), err.message);
    return fallback;
  }
}

module.exports = { encrypt, decrypt, isEncrypted, writeJson, readJson, osEncryptionAvailable, writeAtomic };
