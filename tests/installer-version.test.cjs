const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setInstallerVersion } = require('../scripts/build-windows');

test('setup metadata uses public branding while retaining the updater build version', () => {
  const defines = { VERSION: '1.4.3', PRODUCT_NAME: 'Tau', UNINSTALL_DISPLAY_NAME: 'Tau 1.4.3' };
  const commands = {
    VIProductVersion: '1.4.3.0',
    VIAddVersionKey: ['/LANG=1033 ProductVersion "1.4.3"', '/LANG=1033 FileVersion "1.4.3"', '/LANG=1033 ProductName "Tau"'],
  };
  setInstallerVersion([defines, commands]);
  assert.equal(defines.VERSION, '1.4.3');
  assert.equal(defines.TAU_DISPLAY_VERSION, '0.7 Beta');
  assert.equal(defines.UNINSTALL_DISPLAY_NAME, 'Tau');
  assert.equal(commands.VIProductVersion, '0.7.0.0');
  assert.deepEqual(commands.VIAddVersionKey, ['/LANG=1033 ProductVersion "0.7 Beta"', '/LANG=1033 FileVersion "0.7 Beta"', '/LANG=1033 ProductName "Tau"']);
});

