// Keep the private key outside the repository. TAU_UPDATE_PRIVATE_KEY_FILE is its path.
const { createPrivateKey, createPublicKey, sign } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');
const { hashInstaller, verifyUpdateManifest } = require('../src/main/signed-update');

async function main() {
  const keyFile = process.env.TAU_UPDATE_PRIVATE_KEY_FILE;
  if (!keyFile) throw new Error('Set TAU_UPDATE_PRIVATE_KEY_FILE to the Tau signing key file.');
  const privateKey = createPrivateKey(readFileSync(keyFile));
  const publicKey = readFileSync(path.join(__dirname, '../src/main/update-public-key.pem'), 'utf8');
  if (createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }) !== publicKey.replace(/\r\n/g, '\n')) {
    throw new Error('Signing key does not match the key embedded in Tau.');
  }
  const directory = path.resolve(process.argv[2] || 'release');
  const url = `Tau-Setup-${version}.exe`;
  const file = { url, ...await hashInstaller(path.join(directory, url)) };
  for (const channel of ['latest', 'beta']) {
    const bytes = Buffer.from(JSON.stringify({ schema: 1, channel, version, expires: new Date(Date.now() + 30 * 86400000).toISOString(), file }));
    const envelope = { payload: bytes.toString('base64'), signature: sign(null, bytes, privateKey).toString('base64') };
    verifyUpdateManifest(envelope, { publicKey, channel, installedVersion: '0.0.0' });
    writeFileSync(path.join(directory, `${channel}.signed.json`), JSON.stringify(envelope) + '\n');
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
