// Windows Hello verification (PIN, fingerprint, face) for the keychain.
//
// Uses the built-in WinRT UserConsentVerifier through Windows PowerShell, so no
// native module or admin rights are needed. The prompt message is passed in an
// environment variable, never spliced into the script.
const { execFile } = require('child_process');

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$v = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
$avail = Wait-Op ($v::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
if ("$avail" -ne 'Available') { Write-Output "UNAVAILABLE:$avail"; exit 0 }
$r = Wait-Op ($v::RequestVerificationAsync($env:TAU_AUTH_MSG)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
Write-Output "RESULT:$r"
`;

let pending = null; // one prompt at a time

function verifyUser(message = 'Tau 키체인을 열려면 본인 확인이 필요합니다.') {
  if (pending) return pending;
  if (process.platform === 'darwin') {
    pending = verifyTouchId(message).finally(() => { pending = null; });
    return pending;
  }
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, reason: 'unsupported' });
  const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  pending = new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
      timeout: 120000,
      env: { ...process.env, TAU_AUTH_MSG: String(message).slice(0, 200) },
    }, (err, stdout) => {
      const out = String(stdout || '').trim();
      if (/^RESULT:Verified/m.test(out)) resolve({ ok: true });
      else if (/^UNAVAILABLE:/m.test(out)) resolve({ ok: false, reason: 'unavailable', detail: out.split(':')[1] || '' });
      else if (/^RESULT:Canceled/m.test(out)) resolve({ ok: false, reason: 'canceled' });
      else resolve({ ok: false, reason: err ? 'error' : 'failed', detail: out.slice(0, 80) });
    });
  }).finally(() => { pending = null; });
  return pending;
}

async function verifyTouchId(message) {
  const { systemPreferences } = require('electron');
  try {
    if (!systemPreferences.canPromptTouchID()) return { ok: false, reason: 'unavailable' };
    await systemPreferences.promptTouchID(String(message).slice(0, 200));
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// Unlock window for the keychain list, and a short "fresh" window so revealing a
// password right after unlocking doesn't prompt twice.
const LIST_UNLOCK_MS = 5 * 60 * 1000;
const FRESH_MS = 60 * 1000;
let verifiedAt = 0;

const keychainGate = {
  isUnlocked: () => Date.now() - verifiedAt < LIST_UNLOCK_MS,
  isFresh: () => Date.now() - verifiedAt < FRESH_MS,
  lock: () => { verifiedAt = 0; },
  async unlock(message) {
    const r = await verifyUser(message);
    if (r.ok) verifiedAt = Date.now();
    return r;
  },
  // Re-verifies unless the user verified within the last minute.
  async requireFresh(message) {
    if (keychainGate.isFresh()) return { ok: true };
    return keychainGate.unlock(message);
  },
};

module.exports = { verifyUser, keychainGate, LIST_UNLOCK_MS };
