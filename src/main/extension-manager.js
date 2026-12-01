const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { dialog } = require('electron');

function readProtobufVarint(buf, pos) {
  let res = 0n;
  let shift = 0n;
  while (pos < buf.length) {
    const b = buf[pos];
    pos += 1;
    res |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return { val: Number(res), pos };
    shift += 7n;
    if (shift > 56n) throw new Error('Malformed CRX3 protobuf varint');
  }
  throw new Error('Truncated CRX3 protobuf varint');
}

function parseProtobufFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const tag = readProtobufVarint(buf, pos);
    pos = tag.pos;
    const fieldNo = tag.val >>> 3;
    const wireType = tag.val & 0x07;
    if (wireType === 0) {
      const v = readProtobufVarint(buf, pos);
      pos = v.pos;
      fields.push({ fieldNo, wireType, val: v.val });
    } else if (wireType === 2) {
      const len = readProtobufVarint(buf, pos);
      pos = len.pos;
      if (len.val < 0 || pos + len.val > buf.length) throw new Error('Truncated CRX3 protobuf field');
      fields.push({ fieldNo, wireType, data: buf.subarray(pos, pos + len.val) });
      pos += len.val;
    } else if (wireType === 5) {
      if (pos + 4 > buf.length) throw new Error('Truncated fixed32 protobuf field');
      pos += 4;
    } else if (wireType === 1) {
      if (pos + 8 > buf.length) throw new Error('Truncated fixed64 protobuf field');
      pos += 8;
    } else {
      throw new Error(`Unsupported CRX3 protobuf wireType: ${wireType}`);
    }
  }
  return fields;
}

function crxIdToExtensionId(crxIdBuf) {
  let out = '';
  for (const byte of crxIdBuf) {
    out += String.fromCharCode(97 + (byte >> 4), 97 + (byte & 0x0f));
  }
  return out;
}

function verifyCrx3AndExtractZip(crxBuf, expectedExtId = '') {
  if (!Buffer.isBuffer(crxBuf) || crxBuf.length < 16) {
    throw new Error('Downloaded CRX payload is too small or invalid');
  }
  if (crxBuf.subarray(0, 4).toString('ascii') !== 'Cr24') {
    throw new Error('Invalid CRX archive (missing Cr24 header)');
  }
  const version = crxBuf.readUInt32LE(4);
  if (version !== 3) {
    throw new Error(`Unsupported or insecure CRX version: ${version} (CRX3 required)`);
  }
  const headerLen = crxBuf.readUInt32LE(8);
  const zipStart = 12 + headerLen;
  if (headerLen <= 0 || zipStart >= crxBuf.length) {
    throw new Error('Corrupt CRX3 header length');
  }
  const headerBuf = crxBuf.subarray(12, zipStart);
  const zipBuf = crxBuf.subarray(zipStart);

  const headerFields = parseProtobufFields(headerBuf);
  const signedField = headerFields.find((f) => f.fieldNo === 10000 && f.wireType === 2);
  if (!signedField) throw new Error('CRX3 header missing signed_header_data');

  const signedFields = parseProtobufFields(signedField.data);
  const crxIdField = signedFields.find((f) => f.fieldNo === 1 && f.wireType === 2 && f.data.length === 16);
  if (!crxIdField) throw new Error('CRX3 signed data missing valid 16-byte crx_id');

  const derivedId = crxIdToExtensionId(crxIdField.data);
  if (expectedExtId && derivedId !== expectedExtId) {
    throw new Error(`CRX3 extension ID mismatch (expected ${expectedExtId}, got ${derivedId})`);
  }

  const proofs = headerFields.filter((f) => (f.fieldNo === 2 || f.fieldNo === 3) && f.wireType === 2);
  if (proofs.length === 0) throw new Error('CRX3 archive contains no cryptographic signatures');

  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(signedField.data.length, 0);
  const signedPayload = Buffer.concat([
    Buffer.from('CRX3 SignedData\x00', 'ascii'),
    lenBuf,
    signedField.data,
    zipBuf,
  ]);

  let hasPublisherProof = false;
  for (const proof of proofs) {
    const pFields = parseProtobufFields(proof.data);
    const pubKey = pFields.find((f) => f.fieldNo === 1 && f.wireType === 2)?.data;
    const signature = pFields.find((f) => f.fieldNo === 2 && f.wireType === 2)?.data;
    if (!pubKey || !signature) throw new Error('Malformed CRX3 key proof');
    const verified = crypto.verify(
      'sha256',
      signedPayload,
      { key: pubKey, format: 'der', type: 'spki' },
      signature
    );
    if (!verified) throw new Error('CRX3 cryptographic signature verification failed');
    const keyHashPrefix = crypto.createHash('sha256').update(pubKey).digest().subarray(0, 16);
    if (keyHashPrefix.equals(crxIdField.data)) hasPublisherProof = true;
  }
  if (!hasPublisherProof) {
    throw new Error('CRX3 header lacks publisher proof matching crx_id');
  }
  return zipBuf;
}

function safeExtractZip(zipBuf, targetDir) {
  const zip = new AdmZip(zipBuf);
  const base = path.resolve(targetDir);
  for (const entry of zip.getEntries()) {
    const name = String(entry.entryName || '');
    if (!name || name.includes('\0') || path.isAbsolute(name) || /^[a-zA-Z]:/.test(name)) {
      throw new Error(`Unsafe extension archive entry: ${name}`);
    }
    const dest = path.resolve(base, name);
    if (dest !== base && !dest.startsWith(base + path.sep)) {
      throw new Error(`Blocked Zip-Slip path traversal in extension archive: ${name}`);
    }
  }
  zip.extractAllTo(base, true);
}

const CHROME_INTERNAL_SKIP_IDS = new Set([
  'nmmhkkegccagdldgiimedpiccmgmieda', // Chrome Web Store Payments
  'pkedcjkdefgpdelpbcmbmeomcjbeemfm', // Chrome Media Router
  'ghbmnnjooekpmoecnnnilnnbdlolhkhi', // Google Docs Offline
]);

class ExtensionManager {
  constructor({ app, mainSession }) {
    this.app = app;
    this.mainSession = mainSession;
    this.sessions = new Set(mainSession ? [mainSession] : []);
    this.sessionLoaded = new WeakMap();
    this.extensionsDir = path.join(app.getPath('userData'), 'extensions');
    this.registryPath = path.join(app.getPath('userData'), 'extensions-registry.json');
    fs.mkdirSync(this.extensionsDir, { recursive: true });
    this.registry = this._readRegistry();
    this.loadedMap = new Map(); // storeKey/extId -> runtime info
  }

  async _loadInOneSession(ses, extDir) {
    if (!ses) return null;
    if (ses.extensions && typeof ses.extensions.loadExtension === 'function') {
      return await ses.extensions.loadExtension(extDir, { allowFileAccess: false });
    }
    return await ses.loadExtension(extDir, { allowFileAccess: false });
  }

  _removeFromOneSession(ses, runtimeId) {
    try {
      if (ses.extensions && typeof ses.extensions.removeExtension === 'function') {
        return ses.extensions.removeExtension(runtimeId);
      }
      if (typeof ses.removeExtension === 'function') {
        return ses.removeExtension(runtimeId);
      }
    } catch {}
  }

  async ensureLoadedInSession(ses) {
    if (!ses || !ses.isPersistent()) return;
    this.sessions.add(ses);
    let loadedSet = this.sessionLoaded.get(ses);
    if (!loadedSet) { loadedSet = new Map(); this.sessionLoaded.set(ses, loadedSet); }
    for (const item of this.loadedMap.values()) {
      if (!item.enabled || !item.path || loadedSet.has(item.id)) continue;
      try {
        const res = await this._loadInOneSession(ses, item.path);
        if (res?.id) loadedSet.set(item.id, res.id);
      } catch {}
    }
  }

  _readRegistry() {
    try {
      if (fs.existsSync(this.registryPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.registryPath, 'utf8'));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  _writeRegistry() {
    try {
      fs.writeFileSync(this.registryPath, JSON.stringify(this.registry, null, 2), 'utf8');
    } catch {}
  }

  async _sessionLoadExtension(extDir) {
    return await this._loadInOneSession(this.mainSession, extDir);
  }

  _sessionRemoveExtension(runtimeId) {
    for (const ses of this.sessions) {
      this._removeFromOneSession(ses, runtimeId);
    }
  }

  _resolveMessage(extDir, manifest, rawText) {
    if (!rawText || typeof rawText !== 'string') return '';
    const match = rawText.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
    if (!match) return rawText;
    const msgKey = match[1];
    const candidates = [
      manifest.default_locale,
      'ko',
      'en',
      'en_US',
      'en_GB',
    ].filter(Boolean);

    const localesDir = path.join(extDir, '_locales');
    if (fs.existsSync(localesDir)) {
      for (const loc of candidates) {
        const msgFile = path.join(localesDir, loc, 'messages.json');
        if (fs.existsSync(msgFile)) {
          try {
            const messages = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
            const entry =
              messages[msgKey] ||
              messages[Object.keys(messages).find((k) => k.toLowerCase() === msgKey.toLowerCase())];
            if (entry && entry.message) return entry.message;
          } catch {}
        }
      }
      try {
        const dirs = fs.readdirSync(localesDir);
        for (const d of dirs) {
          const msgFile = path.join(localesDir, d, 'messages.json');
          if (fs.existsSync(msgFile)) {
            const messages = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
            const entry =
              messages[msgKey] ||
              messages[Object.keys(messages).find((k) => k.toLowerCase() === msgKey.toLowerCase())];
            if (entry && entry.message) return entry.message;
          }
        }
      } catch {}
    }
    return rawText;
  }

  _readIconDataUrl(extDir, manifest) {
    const iconCandidates = [];
    const collectIcons = (obj) => {
      if (!obj) return;
      if (typeof obj === 'string') {
        iconCandidates.push(obj);
      } else if (typeof obj === 'object') {
        for (const size of ['128', '64', '48', '32', '16']) {
          if (obj[size]) iconCandidates.push(obj[size]);
        }
        for (const val of Object.values(obj)) {
          if (typeof val === 'string') iconCandidates.push(val);
        }
      }
    };

    collectIcons(manifest.icons);
    collectIcons(manifest.action?.default_icon);
    collectIcons(manifest.browser_action?.default_icon);

    for (const rel of iconCandidates) {
      try {
        const cleanRel = rel.replace(/^[/\\]+/, '');
        const abs = path.join(extDir, cleanRel);
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          const ext = path.extname(abs).toLowerCase();
          const mime =
            ext === '.svg'
              ? 'image/svg+xml'
              : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : 'image/png';
          const b64 = fs.readFileSync(abs).toString('base64');
          return `data:${mime};base64,${b64}`;
        }
      } catch {}
    }
    return null;
  }

  _inspectManifest(extDir) {
    const manifestPath = path.join(extDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error('manifest.json not found in extension directory');
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const name = this._resolveMessage(extDir, manifest, manifest.name) || path.basename(extDir);
    const description = this._resolveMessage(extDir, manifest, manifest.description || '');
    const popupRel =
      manifest.action?.default_popup ||
      manifest.browser_action?.default_popup ||
      manifest.page_action?.default_popup ||
      null;
    const optionsRel = manifest.options_ui?.page || manifest.options_page || null;
    const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    const warnings = [];
    if (permissions.includes('identity') || permissions.includes('identity.email')) {
      warnings.push('Uses chrome.identity (Google account login may be limited outside Chrome)');
    }
    if (manifest.manifest_version === 2) {
      warnings.push('Manifest V2');
    }

    return {
      manifest,
      name,
      version: manifest.version || '1.0.0',
      description,
      iconDataUrl: this._readIconDataUrl(extDir, manifest),
      popupRel: popupRel ? popupRel.replace(/^[/\\]+/, '') : null,
      optionsRel: optionsRel ? optionsRel.replace(/^[/\\]+/, '') : null,
      permissions,
      warnings,
      manifestVersion: manifest.manifest_version || 3,
    };
  }

  async _loadAndRegister({ storeId, extDir, source }) {
    const meta = this._inspectManifest(extDir);
    const loaded = await this._sessionLoadExtension(extDir);
    const runtimeId = loaded.id;

    const record = {
      id: storeId || runtimeId,
      runtimeId,
      path: extDir,
      source,
      enabled: true,
      name: meta.name,
      version: meta.version,
    };

    const existingIdx = this.registry.findIndex((r) => r.id === record.id || r.path === extDir);
    if (existingIdx >= 0) {
      this.registry[existingIdx] = record;
    } else {
      this.registry.push(record);
    }
    this._writeRegistry();

    const item = {
      id: record.id,
      runtimeId,
      name: meta.name,
      version: meta.version,
      description: meta.description,
      iconDataUrl: meta.iconDataUrl,
      popupUrl: meta.popupRel ? `chrome-extension://${runtimeId}/${meta.popupRel}` : null,
      optionsUrl: meta.optionsRel ? `chrome-extension://${runtimeId}/${meta.optionsRel}` : null,
      permissions: meta.permissions,
      warnings: meta.warnings,
      manifestVersion: meta.manifestVersion,
      source,
      enabled: true,
      path: extDir,
    };
    this.loadedMap.set(record.id, item);
    for (const ses of this.sessions) {
      if (ses === this.mainSession) continue;
      let loadedSet = this.sessionLoaded.get(ses);
      if (!loadedSet) { loadedSet = new Map(); this.sessionLoaded.set(ses, loadedSet); }
      if (!loadedSet.has(record.id)) {
        try {
          const r = await this._loadInOneSession(ses, extDir);
          if (r?.id) loadedSet.set(record.id, r.id);
        } catch {}
      }
    }
    return item;
  }

  async loadSavedExtensions() {
    const results = [];
    for (const rec of this.registry) {
      if (!rec.enabled || !rec.path || !fs.existsSync(rec.path)) continue;
      try {
        const item = await this._loadAndRegister({
          storeId: rec.id,
          extDir: rec.path,
          source: rec.source || 'saved',
        });
        results.push({ ok: true, item });
      } catch (err) {
        results.push({ ok: false, id: rec.id, name: rec.name, error: err.message });
      }
    }
    return results;
  }

  scanLocalChromeExtensions() {
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) return [];

    const chromeUserData = path.join(localAppData, 'Google', 'Chrome', 'User Data');
    if (!fs.existsSync(chromeUserData)) return [];

    let profileDirs = [];
    try {
      profileDirs = fs
        .readdirSync(chromeUserData, { withFileTypes: true })
        .filter((d) => d.isDirectory() && (d.name === 'Default' || d.name.startsWith('Profile ')))
        .map((d) => d.name);
    } catch {
      return [];
    }

    const found = [];
    const seenIds = new Set();

    for (const profile of profileDirs) {
      const extRoot = path.join(chromeUserData, profile, 'Extensions');
      if (!fs.existsSync(extRoot)) continue;

      let extIds = [];
      try {
        extIds = fs.readdirSync(extRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
      } catch {
        continue;
      }

      for (const extDirEntry of extIds) {
        const extId = extDirEntry.name;
        if (CHROME_INTERNAL_SKIP_IDS.has(extId) || seenIds.has(extId)) continue;

        const extPath = path.join(extRoot, extId);
        let versions = [];
        try {
          versions = fs
            .readdirSync(extPath, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort()
            .reverse();
        } catch {
          continue;
        }

        if (versions.length === 0) continue;
        const latestDir = path.join(extPath, versions[0]);
        try {
          const meta = this._inspectManifest(latestDir);
          seenIds.add(extId);
          found.push({
            id: extId,
            profile,
            name: meta.name,
            version: meta.version,
            description: meta.description,
            iconDataUrl: meta.iconDataUrl,
            sourceDir: latestDir,
            warnings: meta.warnings,
            installedInVeynx: this.loadedMap.has(extId),
          });
        } catch {}
      }
    }

    return found;
  }

  async importLocalChromeExtension(extId, sourceDir) {
    if (!extId || !sourceDir || !fs.existsSync(sourceDir)) {
      throw new Error('Source Chrome extension folder does not exist');
    }
    const targetDir = path.join(this.extensionsDir, extId);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.cpSync(sourceDir, targetDir, { recursive: true });
    return await this._loadAndRegister({
      storeId: extId,
      extDir: targetDir,
      source: 'chrome-import',
    });
  }

  extractExtensionId(input) {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();
    if (/^[a-p]{32}$/.test(trimmed)) return trimmed;
    const match = trimmed.match(/([a-p]{32})(?:[/?#]|$)/);
    return match ? match[1] : null;
  }

  _extractZipFromCrx(crxBuf, expectedExtId = '') {
    return verifyCrx3AndExtractZip(crxBuf, expectedExtId);
  }

  async installFromWebStore(idOrUrl) {
    const extId = this.extractExtensionId(idOrUrl);
    if (!extId) {
      throw new Error('Invalid Chrome Web Store URL or 32-character Extension ID');
    }

    const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=132.0.6834.83&acceptformat=crx3&x=id%3D${extId}%26installsource%3Dondemand%26uc`;
    const res = await fetch(crxUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) {
      throw new Error(`Chrome Web Store download failed (HTTP ${res.status})`);
    }
    const arrayBuf = await res.arrayBuffer();
    const crxBuf = Buffer.from(arrayBuf);
    const zipBuf = verifyCrx3AndExtractZip(crxBuf, extId);

    const targetDir = path.join(this.extensionsDir, extId);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });

    safeExtractZip(zipBuf, targetDir);

    return await this._loadAndRegister({
      storeId: extId,
      extDir: targetDir,
      source: 'webstore',
    });
  }

  async loadUnpackedWithDialog(parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Load Unpacked Chrome Extension',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return { canceled: true };
    }
    const selectedDir = res.filePaths[0];
    const item = await this._loadAndRegister({
      storeId: null,
      extDir: selectedDir,
      source: 'unpacked',
    });
    return { canceled: false, item };
  }

  removeExtension(id) {
    const item = this.loadedMap.get(id);
    if (item) {
      for (const ses of this.sessions) {
        const mappedId = this.sessionLoaded.get(ses)?.get(id);
        this._removeFromOneSession(ses, mappedId || item.runtimeId);
        this.sessionLoaded.get(ses)?.delete(id);
      }
      this.loadedMap.delete(id);
    }
    const recIdx = this.registry.findIndex((r) => r.id === id);
    if (recIdx >= 0) {
      const rec = this.registry[recIdx];
      this.registry.splice(recIdx, 1);
      this._writeRegistry();
      if (rec.path && rec.path.startsWith(this.extensionsDir)) {
        try {
          fs.rmSync(rec.path, { recursive: true, force: true });
        } catch {}
      }
    }
    return this.listLoadedExtensions();
  }

  listLoadedExtensions() {
    return Array.from(this.loadedMap.values());
  }
}

module.exports = { ExtensionManager, verifyCrx3AndExtractZip, safeExtractZip };
