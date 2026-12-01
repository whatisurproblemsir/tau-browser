const crypto = require('crypto');
const net = require('net');
const os = require('os');

async function sendHttpRequest({ method = 'GET', url, headers = {}, body = '' }) {
  if (!url || typeof url !== 'string') {
    throw new Error('Request URL is required');
  }
  const normalizedUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  const start = performance.now();

  const reqHeaders = {};
  if (headers && typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      if (k && v !== undefined && v !== null) {
        reqHeaders[String(k)] = String(v);
      }
    }
  }

  const init = {
    method: method.toUpperCase(),
    headers: reqHeaders,
  };

  if (!['GET', 'HEAD'].includes(init.method) && body !== undefined && body !== '') {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  init.signal = controller.signal;

  try {
    const res = await fetch(normalizedUrl, init);
    const durationMs = Math.round(performance.now() - start);
    const rawText = await res.text();
    const resHeaders = {};
    res.headers.forEach((val, key) => {
      resHeaders[key] = val;
    });

    let formattedBody = rawText;
    let isJson = false;
    try {
      const parsed = JSON.parse(rawText);
      formattedBody = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch {}

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      durationMs,
      sizeBytes: Buffer.byteLength(rawText, 'utf8'),
      headers: resHeaders,
      body: formattedBody,
      isJson,
    };
  } finally {
    clearTimeout(timer);
  }
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input || ''), 'utf8').digest('hex');
}

const PASS_WORDS = [
  'aether', 'quartz', 'cobalt', 'vector', 'horizon', 'cipher', 'prism', 'monolith',
  'nebula', 'veridian', 'tachyon', 'zenith', 'glacier', 'nexus', 'amber', 'sentinel',
  'photon', 'matrix', 'vortex', 'krypton', 'solstice', 'polaris', 'aurora', 'lattice',
];

function generateSecureSecret({ length = 24, mode = 'password' } = {}) {
  const safeLen = Math.max(8, Math.min(128, Number(length) || 24));
  if (mode === 'uuid') {
    return { value: crypto.randomUUID(), entropyBits: 122 };
  }
  if (mode === 'hex256') {
    const bytes = crypto.randomBytes(Math.max(16, Math.ceil(safeLen / 2)));
    return { value: bytes.toString('hex').slice(0, Math.max(32, safeLen)), entropyBits: 256 };
  }
  if (mode === 'passphrase') {
    const words = [];
    for (let i = 0; i < 5; i++) {
      words.push(PASS_WORDS[crypto.randomInt(0, PASS_WORDS.length)]);
    }
    const suffix = crypto.randomInt(10, 99);
    return { value: `${words.join('-')}-${suffix}`, entropyBits: 29 };
  }
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*_-+=';
  let secret = '';
  for (let i = 0; i < safeLen; i++) {
    secret += charset[crypto.randomInt(0, charset.length)];
  }
  if (mode === 'env') {
    return {
      value: `TAU_SECRET_KEY="${secret}"\nSESSION_SIGNING_HEX="${crypto.randomBytes(16).toString('hex')}"`,
      entropyBits: Math.round(safeLen * 6.1),
    };
  }
  return { value: secret, entropyBits: Math.round(safeLen * 6.1) };
}

function checkPort(port, timeoutMs = 220) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(open ? { port, url: `http://localhost:${port}` } : null);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, '127.0.0.1');
  });
}

async function scanLocalPorts() {
  const ports = [3000, 3001, 4000, 4200, 5000, 5173, 5174, 8000, 8080, 8888, 9000];
  const results = await Promise.all(ports.map((p) => checkPort(p)));
  return results.filter(Boolean);
}

async function checkLocalTor() {
  const [p9050, p9150] = await Promise.all([checkPort(9050, 200), checkPort(9150, 200)]);
  return {
    available: Boolean(p9050 || p9150),
    port: p9050 ? 9050 : p9150 ? 9150 : null,
  };
}

const SECURITY_HEADER_CHECKS = [
  { key: 'strict-transport-security', label: 'HSTS (Strict-Transport-Security)', weight: 20 },
  { key: 'content-security-policy', label: 'Content-Security-Policy', weight: 25 },
  { key: 'x-frame-options', label: 'X-Frame-Options', weight: 15 },
  { key: 'x-content-type-options', label: 'X-Content-Type-Options', weight: 15 },
  { key: 'referrer-policy', label: 'Referrer-Policy', weight: 15 },
  { key: 'permissions-policy', label: 'Permissions-Policy', weight: 10 },
];

async function auditSecurityHeaders(rawUrl) {
  const normalizedUrl = /^https?:\/\//i.test(String(rawUrl || '').trim())
    ? String(rawUrl).trim()
    : `https://${String(rawUrl || '').trim()}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(normalizedUrl, { method: 'HEAD', redirect: 'follow', signal: controller.signal }).catch(
      () => fetch(normalizedUrl, { method: 'GET', redirect: 'follow', signal: controller.signal })
    );
    const headers = {};
    res.headers.forEach((val, key) => {
      headers[key.toLowerCase()] = val;
    });

    const present = [];
    const missing = [];
    let score = 0;

    for (const chk of SECURITY_HEADER_CHECKS) {
      if (headers[chk.key]) {
        score += chk.weight;
        present.push({ key: chk.key, label: chk.label, value: headers[chk.key] });
      } else {
        missing.push({ key: chk.key, label: chk.label });
      }
    }

    const grade =
      score >= 90 ? 'A+' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : score >= 20 ? 'D' : 'F';

    return { ok: true, url: res.url || normalizedUrl, status: res.status, score, grade, present, missing, headers };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

function getGxSystemMetrics(app) {
  const metrics = app.getAppMetrics();
  let ramKB = 0;
  let cpuPercent = 0;
  for (const m of metrics) {
    ramKB += m.memory?.workingSetSize || 0;
    cpuPercent += m.cpu?.percentCPUUsage || 0;
  }
  const totalRamGB = +(os.totalmem() / (1024 * 1024 * 1024)).toFixed(1);
  const freeRamGB = +(os.freemem() / (1024 * 1024 * 1024)).toFixed(1);
  return {
    ramMB: Math.round(ramKB / 1024),
    cpuPercent: +Math.min(100, cpuPercent).toFixed(1),
    processCount: metrics.length,
    totalRamGB,
    freeRamGB,
  };
}

const THROTTLE_PRESETS = {
  unlimited: { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  'gx-cap-1mb': { offline: false, latency: 20, downloadThroughput: 1024 * 1024, uploadThroughput: 512 * 1024 },
  fast4g: { offline: false, latency: 40, downloadThroughput: 1.5 * 1024 * 1024, uploadThroughput: 750 * 1024 },
  slow3g: { offline: false, latency: 250, downloadThroughput: 400 * 1024, uploadThroughput: 150 * 1024 },
  offline: { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
};

async function setNetworkThrottle(wc, preset = 'unlimited') {
  if (!wc || wc.isDestroyed()) return { ok: false, error: 'No active webContents' };
  const cfg = THROTTLE_PRESETS[preset] || THROTTLE_PRESETS.unlimited;
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Network.enable');
    await wc.debugger.sendCommand('Network.emulateNetworkConditions', cfg);
    return { ok: true, preset };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  sendHttpRequest,
  sha256Hex,
  generateSecureSecret,
  scanLocalPorts,
  checkLocalTor,
  auditSecurityHeaders,
  getGxSystemMetrics,
  setNetworkThrottle,
};
