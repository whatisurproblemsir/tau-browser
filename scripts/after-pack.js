const path = require('path');
const fs = require('fs');
const { displayVersion } = require('../package.json');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  try {
    const exeName = `${context.packager.appInfo.productFilename}.exe`;
    const exePath = path.join(context.appOutDir, exeName);
    const icoPath = path.join(context.packager.projectDir, 'assets', 'icon.ico');

    if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
      console.log('[afterPack] Skipped icon patch: missing exe or ico');
      return;
    }

    const rceditMod = require('rcedit');
    const rcedit = typeof rceditMod === 'function' ? rceditMod : rceditMod.rcedit;
    await rcedit(exePath, {
      icon: icoPath,
      'version-string': {
        ProductName: 'Tau Browser',
        ProductVersion: displayVersion,
        FileVersion: displayVersion,
        FileDescription: 'Tau — Calm & Secure Developer Browser',
        CompanyName: 'Tau',
        LegalCopyright: 'MIT',
      },
    });
    console.log('[afterPack] Patched executable icon and metadata:', exePath);
  } catch (err) {
    console.warn('[afterPack] Non-fatal rcedit warning:', err.message);
  }
};
