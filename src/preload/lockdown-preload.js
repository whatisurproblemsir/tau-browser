// Preload for web pages in 최고 보안 모드: no autofill, no password capture,
// and APIs that expose hardware or the local network are removed.
const { webFrame } = require('electron');

webFrame.executeJavaScript(`(() => {
  const gone = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport', 'SharedArrayBuffer'];
  for (const k of gone) {
    try { Object.defineProperty(window, k, { value: undefined, configurable: false, writable: false }); } catch {}
  }
  for (const k of ['serviceWorker', 'getBattery', 'bluetooth', 'usb', 'serial', 'hid', 'gpu', 'getGamepads']) {
    try { Object.defineProperty(Navigator.prototype, k, { get: () => undefined, configurable: false }); } catch {}
  }
})();`).catch(() => {});
