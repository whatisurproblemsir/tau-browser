// Stops web pages that lock up or overload the browser.
//
// - A page whose renderer stops responding for 6 seconds (an endless loop, a
//   freeze attack) is stopped.
// - A tab in the background that keeps a CPU core above 90% for about 20
//   seconds (hidden crypto miners, runaway scripts) is stopped.
// - A page using more than 3.5 GB of memory is stopped.
// Stopping = ending that tab's renderer process only; the browser and other tabs
// keep running and the tab offers a reload. It can be turned off in Settings.
const { app } = require('electron');
const CORES = Math.max(1, require('os').cpus().length);

const HANG_MS = 6000;
const CPU_LIMIT = 90;          // percent of one core
const CPU_STRIKES = 7;         // samples of 3s each, about 20 seconds
const MEM_LIMIT_KB = 3.5 * 1024 * 1024;

function createHangGuard({ isEnabled, notify }) {
  const watched = new Map(); // webContents -> { hangTimer, strikes }

  const stop = (wc, reason) => {
    if (!isEnabled() || !wc || wc.isDestroyed()) return;
    try { notify(wc, reason); } catch {}
    try { wc.forcefullyCrashRenderer(); } catch {}
  };

  function watch(wc) {
    if (watched.has(wc)) return;
    const st = { hangTimer: null, strikes: 0, pingSince: 0 };
    watched.set(wc, st);
    wc.on('unresponsive', () => {
      clearTimeout(st.hangTimer);
      st.hangTimer = setTimeout(() => stop(wc, 'hang'), HANG_MS);
    });
    wc.on('responsive', () => { clearTimeout(st.hangTimer); st.hangTimer = null; });
    wc.once('destroyed', () => { clearTimeout(st.hangTimer); watched.delete(wc); });
  }

  // CPU and memory: sampled every 3 seconds from the process metrics.
  const timer = setInterval(() => {
    if (!isEnabled() || !watched.size) return;
    let metrics = [];
    try { metrics = app.getAppMetrics(); } catch { return; }
    const byPid = new Map(metrics.map((m) => [m.pid, m]));
    for (const [wc, st] of watched) {
      if (wc.isDestroyed()) continue;
      let pid = 0;
      try { pid = wc.getOSProcessId(); } catch {}
      const m = byPid.get(pid);
      if (!m) continue;
      if ((m.memory?.workingSetSize || 0) > MEM_LIMIT_KB) { stop(wc, 'memory'); continue; }
      // Windows reports usage across all cores; convert to "percent of one core".
      const cpu = Math.min(100, (m.cpu?.percentCPUUsage || 0) * (process.platform === 'win32' ? CORES : 1));
      // Heartbeat: webview tabs don't emit 'unresponsive', so ask the page for a
      // trivial answer. No answer for 6s while its CPU is pinned = frozen by script
      // (a slow network load keeps the CPU idle, so it isn't mistaken for a hang).
      const now = Date.now();
      if (st.pingSince && now - st.pingSince > HANG_MS && cpu > 70) { st.pingSince = 0; stop(wc, 'hang'); continue; }
      if (!st.pingSince) {
        st.pingSince = now;
        wc.executeJavaScript('1', false).then(() => { st.pingSince = 0; }, () => { st.pingSince = 0; });
      }
      const busy = cpu > CPU_LIMIT;
      if (!busy) { st.strikes = 0; continue; }
      // Only tabs that aren't on screen count; visible pages (games, editors)
      // are stopped only if they actually freeze. Pages playing sound are left alone.
      if (wc.isCurrentlyAudible?.()) { st.strikes = 0; continue; }
      wc.executeJavaScript('document.visibilityState', false).then((v) => {
        st.strikes = v === 'hidden' ? st.strikes + 1 : 0;
        if (st.strikes >= CPU_STRIKES) { st.strikes = 0; stop(wc, 'cpu'); }
      }).catch(() => {});
    }
  }, 3000);
  timer.unref?.();

  return { watch };
}

module.exports = { createHangGuard };
