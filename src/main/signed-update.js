const { createHash, verify } = require('node:crypto');
const { createReadStream } = require('node:fs');
const semver = require('semver');

const MAX_MANIFEST_BYTES = 16384;
const MAX_VALIDITY_MS = 31 * 86400000;

function verifyUpdateManifest(envelope, { publicKey, now = Date.now(), channel, installedVersion }) {
  if (typeof envelope?.payload !== 'string' || envelope.payload.length > MAX_MANIFEST_BYTES ||
    typeof envelope.signature !== 'string' || envelope.signature.length !== 88) {
    throw new Error('Missing or invalid Tau update signature');
  }
  const payload = Buffer.from(envelope.payload, 'base64');
  const signature = Buffer.from(envelope.signature, 'base64');
  if (signature.length !== 64 || !verify(null, payload, publicKey, signature)) {
    throw new Error('Tau update signature verification failed');
  }
  const data = JSON.parse(payload);
  const expires = Date.parse(data.expires);
  const file = data.file;
  if (data.schema !== 1 || data.channel !== channel || !semver.valid(data.version) ||
    !semver.gt(data.version, installedVersion) || !Number.isFinite(expires) ||
    expires <= now || expires - now > MAX_VALIDITY_MS ||
    file?.url !== `Tau-Setup-${data.version}.exe` ||
    typeof file.sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) ||
    !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 1024 ** 3) {
    throw new Error('Invalid, expired or older Tau update');
  }
  return data;
}

function authorizeUpdate(manifest, updateInfo) {
  const file = manifest.file;
  const candidate = updateInfo?.files?.[0];
  if (updateInfo?.version !== manifest.version || updateInfo.files?.length !== 1 ||
    candidate?.url !== file.url || candidate.sha512 !== file.sha512 || candidate.size !== file.size) {
    throw new Error('Update feed does not match the signed Tau release');
  }
  return file;
}

async function fetchSignedManifest(url, request = fetch) {
  const res = await request(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!res.ok || !res.body) throw new Error('Tau update signature unavailable');
  const parts = [];
  let size = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MANIFEST_BYTES) throw new Error('Tau update manifest exceeds size limit');
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

async function hashInstaller(path) {
  const digest = createHash('sha512');
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    digest.update(chunk);
    size += chunk.length;
  }
  return { sha512: digest.digest('base64'), size };
}

module.exports = { verifyUpdateManifest, authorizeUpdate, fetchSignedManifest, hashInstaller };
