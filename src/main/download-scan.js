// Virus scan for finished downloads using Microsoft Defender's command-line
// scanner (built into Windows, works without admin rights). A file Defender
// flags is quarantined by Defender and, if still present, deleted by Tau.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

function findScanner() {
  if (process.platform !== 'win32') return '';
  const candidates = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform', 'CurrentVersion', 'MpCmdRun.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe'),
  ];
  return candidates.find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || '';
}

const SAFE_DOC_MEDIA_EXT = new Set([
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico',
  'mp3', 'mp4', 'wav', 'flac', 'ogg', 'webm', 'avi', 'mov',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', '7z', 'rar',
]);
const BINARY_NO_SCRIPT_EXT = new Set([
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico',
  'mp3', 'mp4', 'wav', 'docx', 'xlsx', 'pptx',
]);

function detectMasquerade(file) {
  try {
    const ext = path.extname(String(file || '')).slice(1).toLowerCase();
    if (!ext || !SAFE_DOC_MEDIA_EXT.has(ext)) return null;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(64);
    const n = fs.readSync(fd, buf, 0, 64, 0);
    fs.closeSync(fd);
    if (n < 2) return null;
    const slice = buf.subarray(0, n);
    if (slice[0] === 0x4d && slice[1] === 0x5a) return `Windows PE/MZ executable disguised as .${ext}`;
    if (n >= 4 && slice[0] === 0x7f && slice[1] === 0x45 && slice[2] === 0x4c && slice[3] === 0x46) return `ELF binary disguised as .${ext}`;
    if (n >= 4) {
      const m = slice.readUInt32BE(0);
      if (m === 0xfeedface || m === 0xfeedfacf || m === 0xcefaedfe || m === 0xcffaedfe) return `Mach-O binary disguised as .${ext}`;
    }
    if (BINARY_NO_SCRIPT_EXT.has(ext)) {
      const head = slice.toString('utf8').trimStart();
      if (head.startsWith('#!')) return `Shell script disguised as .${ext}`;
      if (/^<(?:!doctype\s+svg|svg\b|html\b|script\b)/i.test(head)) return `Active HTML/SVG disguised as .${ext}`;
    }
    return null;
  } catch {
    return null;
  }
}

// Resolves to { status: 'clean' | 'threat' | 'unavailable' | 'error', threat? }.
function scanFile(file, { remove = true } = {}) {
  const scanner = findScanner();
  if (!file) return Promise.resolve({ status: 'unavailable' });
  // The download finished but the file is gone: real-time antivirus removed it.
  if (!fs.existsSync(file)) return Promise.resolve(remove ? { status: 'threat', threat: '', removedByAntivirus: true } : { status: 'missing' });
  const masq = detectMasquerade(file);
  if (masq) {
    if (remove) { try { if (fs.existsSync(file)) fs.rmSync(file, { force: true }); } catch {} }
    return Promise.resolve({ status: 'threat', threat: masq, masqueraded: true });
  }
  if (!scanner) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    execFile(scanner, ['-Scan', '-ScanType', '3', '-File', file], { windowsHide: true, timeout: 120000 }, (err, stdout) => {
      const out = String(stdout || '');
      const code = err ? err.code : 0;
      if (code === 0 && /found no threats/i.test(out)) { resolve({ status: 'clean' }); return; }
      if (code === 2 || /found \d+ threats?/i.test(out)) {
        const threat = (out.match(/Threat\s*:\s*(.+)/i) || [])[1]?.trim() || '';
        if (remove) { try { if (fs.existsSync(file)) fs.rmSync(file, { force: true }); } catch {} }
        resolve({ status: 'threat', threat });
        return;
      }
      // Defender turned off (another antivirus in charge) or the scan failed.
      resolve({ status: code === 0 ? 'clean' : 'unavailable' });
    });
  });
}

module.exports = { scanFile, detectMasquerade };
