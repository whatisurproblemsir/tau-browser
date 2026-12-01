const { webFrame } = require('electron');

// Strict Zero-Trace Vault Anti-Fingerprinting & Telemetry Suppression
try {
  webFrame.executeJavaScript(`
    (() => {
      try {
        // 1. Force GPC & DoNotTrack signals on Navigator.prototype (indistinguishable from native getters)
        Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });
        Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1', configurable: true });
        if (navigator.webdriver) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });

        // 2. Neutralize hardware fingerprinting signals on prototype
        Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 4, configurable: true });
        Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8, configurable: true });
        if ('getBattery' in Navigator.prototype) {
          Navigator.prototype.getBattery = () => Promise.reject(new DOMException('Blocked in Tau Vault', 'NotAllowedError'));
        }
        if ('connection' in Navigator.prototype) {
          Object.defineProperty(Navigator.prototype, 'connection', { get: () => undefined, configurable: true });
        }

        // 3. Block navigator.sendBeacon tracking exfiltration on prototype
        if (typeof Navigator.prototype.sendBeacon === 'function') {
          Navigator.prototype.sendBeacon = () => false;
        }

        // 4. Deterministic-per-session canvas readback perturbation without mutating visible canvas pixels
        const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
        const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
        const seed = (Math.floor(Math.random() * 7) + 1);
        CanvasRenderingContext2D.prototype.getImageData = function(x, y, w, h) {
          const img = origGetImageData.apply(this, arguments);
          if (img && img.data && img.data.length >= 4) {
            img.data[0] = (img.data[0] ^ (seed & 1));
          }
          return img;
        };
        HTMLCanvasElement.prototype.toDataURL = function() {
          try {
            if (this.width > 0 && this.height > 0 && this.getContext('2d')) {
              const clone = document.createElement('canvas');
              clone.width = this.width;
              clone.height = this.height;
              const cctx = clone.getContext('2d');
              if (cctx) {
                cctx.drawImage(this, 0, 0);
                const px = origGetImageData.call(cctx, 0, 0, 1, 1);
                px.data[3] = px.data[3] > 1 ? px.data[3] - 1 : px.data[3];
                cctx.putImageData(px, 0, 0);
                return origToDataURL.apply(clone, arguments);
              }
            }
          } catch {}
          return origToDataURL.apply(this, arguments);
        };
      } catch {}
    })();
  `);
} catch {}
