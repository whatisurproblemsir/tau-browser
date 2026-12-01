const { build, Platform } = require('electron-builder');
const { displayVersion } = require('../package.json');

function setInstallerVersion([defines, commands]) {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?(?: (?:Alpha|Beta|Preview))?$/.exec(displayVersion);
  if (!match) throw new Error('Invalid Tau display version');
  const [, major, minor, patch = '0'] = match;
  defines.TAU_DISPLAY_VERSION = displayVersion;
  defines.UNINSTALL_DISPLAY_NAME = defines.PRODUCT_NAME;
  commands.VIProductVersion = `${major}.${minor}.${patch}.0`;
  commands.VIAddVersionKey = commands.VIAddVersionKey.map((entry) =>
    / (?:ProductVersion|FileVersion) "/.test(entry)
      ? entry.replace(/"[^"]*"$/, `"${displayVersion}"`)
      : entry
  );
  return false;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--publish' || args[1] !== 'never')) {
    throw new Error('Usage: npm run dist [-- --publish never]');
  }
  build({
    targets: Platform.WINDOWS.createTarget(),
    publish: 'never',
    effectiveOptionComputed: async (options) => setInstallerVersion(options),
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { setInstallerVersion };

