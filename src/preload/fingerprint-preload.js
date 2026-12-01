// Fingerprinting protection (Security Center). Runs before page scripts and
// changes, in the page's own world, the values trackers combine into a
// "fingerprint": canvas and WebGL read-backs get tiny per-visit noise, the GPU
// name is generic, and hardware details are rounded to common values.
const { contextBridge } = require('electron');

try {
  contextBridge.executeInMainWorld({
    func: (seed) => {
      try {
        const rand = (i) => { let x = (seed ^ (i * 2654435761)) >>> 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
        const noise = (data) => {
          // Nudge a sparse, seeded set of channel values by ±1: invisible, but
          // the hash of the image changes on every visit.
          // Only visible pixels: fully transparent ones are dropped when the
          // canvas is encoded, so noise there would have no effect.
          for (let p = 0, n = 0; p < data.length; p += 4) {
            if (data[p + 3] === 0 || rand(p) > 0.03) continue;
            const c = p + (n++ % 3);
            data[c] = data[c] >= 255 ? 254 : data[c] <= 0 ? 1 : data[c] + (rand(p + 1) < 0.5 ? -1 : 1);
          }
        };
        const CRC = window.CanvasRenderingContext2D?.prototype;
        const origGet = CRC?.getImageData;
        if (origGet) {
          Object.defineProperty(CRC, 'getImageData', { configurable: true, writable: true, value: function getImageData(...a) { const img = origGet.apply(this, a); try { noise(img.data); } catch (e) {} return img; } });
        }
        const HCE = window.HTMLCanvasElement?.prototype;
        const noisyCopy = (canvas) => {
          try {
            if (!canvas.width || !canvas.height || canvas.width * canvas.height > 4096 * 4096) return canvas;
            const c = document.createElement('canvas');
            c.width = canvas.width; c.height = canvas.height;
            const ctx = c.getContext('2d');
            ctx.drawImage(canvas, 0, 0);
            const img = origGet.call(ctx, 0, 0, c.width, c.height);
            noise(img.data);
            ctx.putImageData(img, 0, 0);
            return c;
          } catch (e) { return canvas; }
        };
        for (const name of ['toDataURL', 'toBlob']) {
          const orig = HCE?.[name];
          if (!orig) continue;
          Object.defineProperty(HCE, name, { configurable: true, writable: true, value: function (...a) { return orig.apply(noisyCopy(this), a); } });
        }
        for (const GL of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
          const proto = GL?.prototype;
          const orig = proto?.getParameter;
          if (!orig) continue;
          Object.defineProperty(proto, 'getParameter', { configurable: true, writable: true, value: function getParameter(p) {
            if (p === 37445) return 'Google Inc. (Intel)';        // UNMASKED_VENDOR_WEBGL
            if (p === 37446) return 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'; // UNMASKED_RENDERER_WEBGL
            return orig.call(this, p);
          } });
        }
        const NP = window.Navigator?.prototype;
        if (NP) {
          if (navigator.webdriver) Object.defineProperty(NP, 'webdriver', { configurable: true, get: () => false });
          Object.defineProperty(NP, 'hardwareConcurrency', { configurable: true, get: () => 4 });
          if ('deviceMemory' in NP) Object.defineProperty(NP, 'deviceMemory', { configurable: true, get: () => 8 });
          if ('getBattery' in NP) Object.defineProperty(NP, 'getBattery', { configurable: true, writable: true, value: () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError')) });
        }
      } catch (e) {}
    },
    args: [Math.floor(Math.random() * 4294967296)],
  });
} catch {}
